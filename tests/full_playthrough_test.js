// A bot plays the whole story on one save, from NEW GAME to the credits and past them, with keyboard events only:
// Owen's room, the flight, Astrid, the subway, the taxi, the log, the Forest Giant, Jjorvic Palace (two keys, the ice
// blocks, the knight, the switch, the big key, the Penguin King), the Drowned Barrow (key, Draugr Captain, Voodoo Dash,
// big key, the bell crypt, Hank) and the credits. Twice it shuts the page and presses CONTINUE.
// It never teleports, sets a flag, gives an item, heals itself or edits an enemy: it reads the game, looks 0.8 s ahead,
// and presses keys. If it dies it does what a player does: it wakes at the last runestone and tries again.
// Run: NODE_PATH=$(npm root -g) node tests/full_playthrough_test.js
//   SPEED=1  play at the real speed, about 7 minutes (default 4: the same 60 Hz game steps, run faster)
//   DIFF=easy   GAME=/path/to/index.html   SHOTS=/folder   LOG=/file.json
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const SPEED = +(process.env.SPEED || 4), DIFF = process.env.DIFF || 'normal', OUT = process.env.SHOTS || '/tmp';
const GAME = process.env.GAME || path.resolve(__dirname, '../web/index.html');

// ---------------- the bot's eyes and thumbs, put into the page ----------------
// The only thing it does to the game is dispatch KeyboardEvents on window, the events a keyboard makes.
function installBot(opts) {
  const B = window.BOT = { task: null, done: false, down: new Set(), taps: [], lines: 0, words: 0, lineLog: [], hurt: 0, hurtBy: {}, naps: 0, revives: 0, state: null, stateSince: 0, choose: [], n: 0, fail: null, jonT: 0, lastObj: '', objLog: [], noPath: 0, keysSent: 0, easy: opts && opts.easy };
  const send = (type, code) => { B.keysSent++; window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true })); };
  const press = code => { if (!B.down.has(code)) { send('keydown', code); B.down.add(code); } };
  const release = code => { if (B.down.has(code)) { send('keyup', code); B.down.delete(code); } };
  B.tap = code => { release(code); press(code); B.taps.push(code); };
  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const hold = (ix, iy) => { const want = new Set(); if (ix < 0) want.add('ArrowLeft'); if (ix > 0) want.add('ArrowRight'); if (iy < 0) want.add('ArrowUp'); if (iy > 0) want.add('ArrowDown'); for (const c of ARROWS) if (!want.has(c)) release(c); for (const c of want) press(c); };
  B.releaseAll = () => { for (const c of [...B.down]) release(c); B.taps = []; };

  // ---- where it can walk ----
  const HAZ = c => c === 'v' || c === '~';
  const hasKey = () => (G.save.keys[G.mapId] || 0) > 0, hasBig = () => !!G.save.bigkeys[G.mapId];
  function walkable(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= G.cols || ty >= G.nrows) return false;
    const c = tile(tx, ty);
    if (HAZ(c) || c === 'w' || c === 'y') return false;
    if (c === 'L') return hasKey(); if (c === 'K') return hasBig();
    return !solidTile(tx, ty, 'player');
  }
  function solidEnts() {
    const s = new Set();
    for (const e of G.ents) if (e.solid) s.add(Math.floor(e.x / 16) + ',' + Math.floor(e.y / 16));
    // people and signs on the other screens stand where the map says they stand
    for (const d of G.map.ents) { if (sameScreen(d.at[0], d.at[1])) continue; if (['sign', 'npc', 'runestone', 'tablet', 'taxi', 'plaque', 'exchange', 'chest'].includes(d.t) || (d.t === 'roadblock' && !flag('forest_arrival'))) s.add(d.at.join(',')); }
    return s;
  }
  const FIELD = { key: '', t: -9, D: null };
  // distance in pixels from every tile to the goal tiles (Dijkstra, diagonals only where both sides are open)
  function field(goals, key) {
    const k = key + '|' + G.mapId + '|' + G.scr.x + ',' + G.scr.y;
    if (FIELD.key === k && G.t - FIELD.t < 0.4) return FIELD.D;
    const D = new Float32Array(G.cols * G.nrows).fill(1e9), ents = solidEnts(), W = G.cols;
    const warps = new Set(G.map.ents.filter(d => ['warp', 'runedoor', 'flight'].includes(d.t)).map(d => d.at.join(','))), g0 = new Set(goals.map(g => g.join(',')));
    const free = (x, y) => walkable(x, y) && !ents.has(x + ',' + y) && !(warps.has(x + ',' + y) && !g0.has(x + ',' + y));
    let cur = goals.filter(([x, y]) => g0.has(x + ',' + y)).map(([x, y]) => [0, x, y]);
    for (const [d, x, y] of cur) D[y * W + x] = d;
    const buckets = [cur.map(([, x, y]) => [x, y])];
    for (let b = 0; b < buckets.length; b++) for (const [x, y] of buckets[b] || []) {
      const d0 = D[y * W + x]; if (Math.floor(d0 / 16) !== b) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx, ny = y + dy; if (!free(nx, ny)) continue;
        if (dx && dy && (!free(x + dx, y) || !free(x, y + dy))) continue;
        const slow = tile(nx, ny) === '%' ? 1.6 : 1, d = d0 + (dx && dy ? 22.6 : 16) * slow;
        if (d < D[ny * W + nx] - 0.01) { D[ny * W + nx] = d; const bi = Math.floor(d / 16); (buckets[bi] = buckets[bi] || []).push([nx, ny]); }
      }
    }
    FIELD.key = k; FIELD.t = G.t; FIELD.D = D; return D;
  }
  function fieldAt(D, x, y) {
    const tx = Math.floor(x / 16), ty = Math.floor(y / 16); let best = 1e9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const nx = tx + i, ny = ty + j; if (nx < 0 || ny < 0 || nx >= G.cols || ny >= G.nrows) continue;
      const d = D[ny * G.cols + nx]; if (d >= 1e9) continue;
      best = Math.min(best, d + Math.hypot(nx * 16 + 8 - x, ny * 16 + 8 - y));
    }
    return best;
  }

  // ---- what is coming at it ----
  const DT = 0.05, H = 16;   // looks 0.8 s ahead
  function threats() {
    const p = G.player, out = [];
    for (const e of G.ents) {
      if (!e.enemy || !e.alive || e.safe || e.under || e.bow || e.flipped > 0 || e.freeze > 0.8 || e.root > 9) continue;
      if (e.type === 'king' && e.st === 'daze') continue;
      if (e.type === 'giant' && (e.st === 'stuck' || e.hiding)) continue;
      if (e.type === 'pblion' && e.st === 'sleep') continue;
      const path = []; let x = e.x, y = e.y, fx = e.fx, fy = e.fy;
      const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, mr = e.r * 0.6;
      let sp = Math.min(60, e.speed || 25), vx = ux * sp, vy = uy * sp, wait = 0, len = 99;
      if (e.guardDown > 0) { vx = vy = 0; }
      if (e.type === 'hank') { vx = ux * 26; vy = uy * 26; if (e.st === 'daze') { vx = vy = 0; } }
      if (e.type === 'king') { const s = e.raged ? 240 : 190; if (e.st === 'slide') { vx = fx * s; vy = fy * s; } else if (e.st === 'wind') { vx = ux * s; vy = uy * s; wait = Math.max(0, (e.raged ? 0.45 : 0.65) - e.t); } else { vx = ux * 28; vy = uy * 28; } }
      if (e.type === 'knight' || e.type === 'captain') { if (e.st === 'charge') { vx = fx * 140; vy = fy * 140; len = 0.7 - e.t; } else if (e.st === 'wind') { const cx = e.t > 0.5 ? fx : ux, cy = e.t > 0.5 ? fy : uy; vx = cx * 140; vy = cy * 140; wait = Math.max(0, 0.55 - e.t); len = 0.7; } else { vx = ux * 30; vy = uy * 30; } }
      if (e.type === 'varg') { if (e.st === 'lunge') { vx = e.lx * 190; vy = e.ly * 190; len = 0.45 - e.t; } else if (e.st === 'howl') { vx = ux * 190; vy = uy * 190; wait = Math.max(0, 0.6 - e.t); len = 0.45; } else if (e.st === 'pant') vx = vy = 0; }
      if (e.type === 'cdog') { if (e.st === 'rush') { vx = e.lx * 175; vy = e.ly * 175; len = 0.45 - e.t; } else if (e.st === 'yip') { vx = ux * 175; vy = uy * 175; wait = Math.max(0, 0.4 - e.t); len = 0.45; } }
      let moved = 0;
      for (let i = 0; i < H; i++) {
        const t = (i + 1) * DT;
        if (t > wait && moved < len) {
          moved += DT;
          if (e.type === 'king' && (e.st === 'slide' || e.st === 'wind')) { if (blocked(x + vx * DT, y, mr, 'walker', e)) vx *= -1; if (blocked(x, y + vy * DT, mr, 'walker', e)) vy *= -1; }
          const who = e.fly ? 'flyer' : 'walker';
          if (!blocked(x + vx * DT, y, mr, who, e)) x += vx * DT; if (!blocked(x, y + vy * DT, mr, who, e)) y += vy * DT;
        }
        path.push([x, y]);
      }
      out.push({ path, r: e.r + 5, e });
    }
    for (const a of HK.axes) { const path = []; let { x, y, vx, vy, t } = a; for (let i = 0; i < H; i++) { t += DT; if (t > 0.85) { const dx = a.home.x - x, dy = a.home.y - 20 - y, d = Math.hypot(dx, dy) || 1; vx = dx / d * 170; vy = dy / d * 170; } x += vx * DT; y += vy * DT; path.push([x, y]); } out.push({ path, r: 9 }); }
    for (const s of [...(typeof SHOTS !== 'undefined' ? SHOTS : []), ...(CR.shots || []).filter(s => s.kind === 'acorn')]) { const path = []; for (let i = 0; i < H; i++) path.push([s.x + s.vx * DT * (i + 1), s.y + s.vy * DT * (i + 1)]); out.push({ path, r: 7 }); }
    for (const c of ICICLES) if (!c.hit) { const path = []; const k = Math.floor((c.warn - c.t) / DT); for (let i = 0; i < H; i++) path.push(Math.abs(i - k) <= 1 ? [c.x, c.y] : null); out.push({ path, r: 11 }); }
    for (const g of G.ents) if (g.type === 'giant' && g.alive && !g.hiding) {
      const zones = []; if (g.st === 'raise') zones.push([g.aim, 30, 0.9 - g.t]); if (g.st === 'slam' && g.t < 0.05) zones.push([g.slamAt, 30, 0]); if (g.st === 'wrap') zones.push([g.wrapAt, 26, 0.9 - g.t]);
      for (const [at, r, when] of zones) if (at) { const k = Math.floor(when / DT), path = []; for (let i = 0; i < H; i++) path.push(i >= k - 2 && i <= k + 3 ? [at.x, at.y] : null); out.push({ path, r: r + 2 }); }
    }
    return out;
  }
  const ACT = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]];
  // try each of the nine stick positions in its head, keep the best
  function steer(value, caution = 1) {
    const p = G.player, th = threats(), skates = G.save.charm === 'skates', k0 = B.task, WARPS = G.ents.filter(e => e.kind === 'warp' && !(k0 && k0.kind === 'goto' && Math.abs(e.x / 16 - k0.x - 0.5) < 2 && Math.abs(e.y / 16 - k0.y - 0.5) < 2));
    let best = null, bs = 1e18;
    ACT.forEach(([ix, iy], ai) => {
      let x = p.x, y = p.y, vx = p.vx, vy = p.vy, kx = p.kx, ky = p.ky, cost = 0, vEnd = 0, vMin = 1e9, iced = false;
      for (let i = 0; i < H; i++) {
        const ice = tileAt(x, y) === 'i' && !skates, spd = 72 * G.st.speed * (p.rooted > i * DT ? 0 : 1) * groundSpeed({ x, y });
        // past 0.35 s it is free to have changed its mind: coast
        const a = ix, b = iy;
        if (ice) { const k = Math.min(1, 2.2 * DT); vx += (a * spd * 1.1 - vx) * k; vy += (b * spd * 1.1 - vy) * k; } else { vx = a * spd; vy = b * spd; }
        if (!blocked(x + vx * DT, y, 5, 'player', p)) x += vx * DT; else vx *= -0.3;
        if (!blocked(x, y + vy * DT, 5, 'player', p)) y += vy * DT; else vy *= -0.3;
        const kl = Math.hypot(kx, ky); if (kl > 1) { if (!blocked(x + kx * DT, y, 5, 'player', p)) x += kx * DT; if (!blocked(x, y + ky * DT, 5, 'player', p)) y += ky * DT; const nl = Math.max(0, kl - 520 * DT); kx *= nl / kl; ky *= nl / kl; }
        const c = tileAt(x, y); if (HAZ(c)) { if (ice || iced || i < 4) cost += 4000 / (1 + i * 0.15); break; }   // off the ice he can stop in time
        const t = (i + 1) * DT;
        for (const w of WARPS) if (Math.abs(w.x - x) < 11 && Math.abs(w.y - y) < 11) cost += 60;   // not through a door or a portal by accident
        if (B.stay && (Math.floor((x + (x < G.cam.x + 128 ? -6 : 6)) / 256) !== G.scr.x || Math.floor((y + (y < G.cam.y + 112 ? -6 : 6)) / 224) !== G.scr.y)) cost += 300;   // a fight is finished in the room it started in
        for (const q of th) { const s = q.path[i]; if (!s) continue; const d = Math.hypot(s[0] - x, s[1] - y), R = q.r + 2; if (t < p.inv - 0.05) continue; if (d < R) cost += caution * 260 / (1 + i * 0.25); else if (d < R + 10) cost += caution * 14 * (R + 10 - d) / 10 / (1 + i * 0.2); }
        iced = iced || ice; if (i < 6) vMin = Math.min(vMin, value(x, y) + i * 0.3); if (i === 5) vEnd += value(x, y) * 1.2;
      }
      cost += (iced ? (vEnd || vMin * 1.2) : vMin * 1.2) + (B.lastAct === ai ? -0.6 : 0) + (ai === 0 ? 0.2 : 0);
      if (cost < bs) { bs = cost; best = ai; }
    });
    B.lastAct = best; hold(Math.sign(ACT[best][0]), Math.sign(ACT[best][1]));
    return best;
  }
  const dir8 = (dx, dy) => { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)); return [Math.round(Math.cos(a * Math.PI / 4)), Math.round(Math.sin(a * Math.PI / 4))]; };
  const faceAndTap = (dx, dy, code) => { const [a, b] = dir8(dx, dy); hold(a, b); B.tap(code); };
  const facingErr = (dx, dy) => { const p = G.player, a = Math.atan2(dy, dx) - Math.atan2(p.fy, p.fx); return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };

  // ---- fighting ----
  function hittable(e) {
    if (e.flash > 0.05 || e.under || e.safe && e.type !== 'pblion') return false;
    if (e.type === 'king') return e.st === 'daze';
    if (e.type === 'giant') return e.st === 'stuck' && !e.hiding;
    if (e.type === 'hank') return !e.frozen;
    if ((e.type === 'knight' || e.type === 'captain') && (e.st === 'wind' || e.st === 'intro')) return false;
    if (e.type === 'beetle') return e.flipped > 0;
    return true;
  }
  // returns true when it used this tick to swing or throw
  function strike(maxThrow) {
    const p = G.player, j = G.jon;
    if (p.cd > 0 || j.mode !== 'follow' || p.falling > 0 || p.launching || p.dashing > 0) return false;
    const es = G.ents.filter(e => e.enemy && e.alive && hittable(e) && !(e.type === 'pblion')).map(e => [dist(e, p), e]).sort((a, b) => a[0] - b[0]);
    for (const [d, e] of es) {
      const dx = e.x - p.x, dy = e.y - p.y;
      if (d < 22 + e.r) {
        const f = facing4({ fx: dir8(dx, dy)[0], fy: dir8(dx, dy)[1] }), px = p.x + f.x * 13, py = p.y + f.y * 13;
        if (G.ents.some(o => o.talk && Math.abs(o.x - px) < 13 && Math.abs(o.y - py) < 13)) continue;   // Z would talk to that instead
        faceAndTap(dx, dy, 'KeyZ'); return true;
      }
      if (d < maxThrow) {
        const [a, b] = dir8(dx, dy), off = Math.abs(dx * b - dy * a) / Math.hypot(a, b);
        if (G.save.items.homing || off < e.r + 3) { faceAndTap(dx, dy, 'KeyX'); return true; }
      }
    }
    const bt = es.length ? null : G.ents.find(e => e.type === 'beetle' && e.alive && !(e.flipped > 0) && dist(e, p) < 70);
    if (bt) { const dx = bt.x - p.x, dy = bt.y - p.y, [a, b] = dir8(dx, dy), off = Math.abs(dx * b - dy * a) / Math.hypot(a, b); if (off < 9) { faceAndTap(dx, dy, 'KeyX'); return true; } }
    return false;
  }
  function fightTick() {
    const p = G.player, foes = G.ents.filter(e => e.enemy && e.alive);
    if (!foes.length) { hold(0, 0); return true; }
    // nearest thing worth hitting; a boss only when it is open
    const pr = e => dist(e, p) + (e.boss ? 60 : 0) + (hittable(e) ? 0 : 120);
    const t = foes.sort((a, b) => pr(a) - pr(b))[0], boss = foes.find(e => e.boss);
    B.target = t.type + ':' + t.st + ':' + Math.round(t.hp * 10) / 10;
    // Hank: the Voodoo Dash is what breaks the frost
    if (boss && boss.type === 'hank' && boss.frozen && boss.st === 'float') {
      const d = dist(boss, p), dx = boss.x - p.x, dy = boss.y - p.y, [a, b] = dir8(dx, dy), off = Math.abs(dx * b - dy * a) / Math.hypot(a, b);
      if (d < 62 && d > 22 && off < 9 && !(p.dashCd > 0) && !(p.dashing > 0) && p.cd <= 0) { const l = Math.hypot(a, b); const land = tileAt(p.x + a / l * 75, p.y + b / l * 75); if (land !== 'w') { faceAndTap(dx, dy, 'KeyF'); return false; } }
      if (strike(0)) return false;
      steer((x, y) => { const q = Math.hypot(x - boss.x, y - boss.y), ox = Math.min(Math.abs(x - boss.x), Math.abs(y - boss.y), Math.abs(Math.abs(x - boss.x) - Math.abs(y - boss.y)) * 0.7); return Math.abs(q - 44) + ox * 1.5; });
      return false;
    }
    if (strike(boss && !hittable(boss) ? 60 : t.boss ? 0 : 80)) return false;
    const open = hittable(t) || t.flash > 0.05, D = field([[Math.floor(t.x / 16), Math.floor(t.y / 16)]], 'foe' + Math.floor(t.x / 16) + ',' + Math.floor(t.y / 16));
    const cx = G.cam.x + 128, cy = G.cam.y + 116;
    if (open) steer((x, y) => { const q = Math.hypot(x - t.x, y - t.y); return q < 60 ? Math.abs(q - (t.r + 16)) : Math.min(fieldAt(D, x, y), 900) - t.r; }, t.st === 'daze' ? 0.7 : 1);
    else steer((x, y) => Math.abs(Math.hypot(x - t.x, y - t.y) - 84) * 0.5 + Math.hypot(x - cx, y - cy) * 0.12);   // keep away, but not in a corner
    return false;
  }
  // the giant: stand clear, chop while the club is stuck, throw Jon at the tree that shivers
  function giantTick() {
    const p = G.player, g = G.ents.find(e => e.type === 'giant' && e.alive);
    if (!g) return flag('giant_done');
    B.target = 'giant:' + g.st + ':' + g.hp + (g.hiding ? ':hiding' : '');
    if (g.hiding) {
      const t = G.ents.find(e => e.kind === 'faketree' && e.real); if (!t) { hold(0, 0); return false; }
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d < 26 && G.jon.mode === 'follow' && p.cd <= 0) { faceAndTap(dx, dy, 'KeyZ'); return false; }
      const D = field([[Math.floor(t.x / 16), Math.floor(t.y / 16)]], 'tree'); steer((x, y) => fieldAt(D, x, y)); return false;
    }
    if (strike(0)) return false;
    if (g.st === 'stuck') { const D = field([[Math.floor(g.x / 16), Math.floor(g.y / 16)]], 'giant'); steer((x, y) => { const q = Math.hypot(x - g.x, y - g.y); return q < 40 ? Math.abs(q - 30) : fieldAt(D, x, y); }); }
    else steer((x, y) => { const q = Math.hypot(x - g.x, y - g.y); return Math.abs(q - 64) * 0.6 + Math.hypot(x - (G.cam.x + 110), y - (G.cam.y + 100)) * 0.1; });
    return false;
  }

  // ---- tasks ----
  const near = (tx, ty, tol) => Math.abs(G.player.x - (tx * 16 + 8)) < tol && Math.abs(G.player.y - (ty * 16 + 8)) < tol;
  function runTask() {
    const k = B.task, p = G.player; if (!k) { hold(0, 0); return; }
    B.stay = k.kind === 'fight' || k.kind === 'giant';
    if (p.falling > 0 || p.launching || p.dashing > 0) return;
    if (k.kind === 'fight') { if (fightTick() && !k.until) { B.done = true; B.task = null; } return; }
    if (k.kind === 'giant') { if (giantTick()) { B.done = true; B.task = null; } return; }
    if (k.kind === 'goto') {
      if (k.fight !== false && strike(k.throwAt === undefined ? 40 : k.throwAt)) return;
      const tol = k.tol || 5, slow = Math.hypot(p.vx, p.vy) < 25 || tileAt(p.x, p.y) !== 'i';
      if (near(k.x, k.y, tol) && slow) { hold(0, 0); if (!k.until) { B.done = true; B.task = null; } return; }
      const D = field([[k.x, k.y]], 'go' + k.x + ',' + k.y), here = fieldAt(D, p.x, p.y);
      if (here >= 1e9) { B.noPath++; hold(0, 0); return; } B.noPath = 0;
      // a locked door he holds the key to: lean on it
      const tx = Math.floor(p.x / 16), ty = Math.floor(p.y / 16);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = tile(tx + dx, ty + dy); if ((c === 'L' || c === 'K') && D[(ty + dy) * G.cols + tx + dx] < D[ty * G.cols + tx]) { const off = dx ? p.y - (ty * 16 + 8) : p.x - (tx * 16 + 8); if (Math.abs(off) > 4) { hold(dx ? 0 : -Math.sign(off), dx ? -Math.sign(off) : 0); } else hold(dx, dy); return; } }
      const gx = k.x * 16 + 8, gy = k.y * 16 + 8;
      steer((x, y) => Math.floor(x / 16) === k.x && Math.floor(y / 16) === k.y ? Math.hypot(x - gx, y - gy) : fieldAt(D, x, y)); return;
    }
    if (k.kind === 'use') {   // walk up to a thing, face it, press Z
      const e = k.find(); if (!e) { B.noPath++; hold(0, 0); return; }
      if (k.fight !== false && strike(40)) return;
      const tx = Math.floor(e.x / 16), ty = Math.floor(e.y / 16), dx = e.x - p.x, dy = e.y - p.y;
      const ax = Math.abs(dx), ay = Math.abs(dy);
      if ((ax < 7 && ay < 22) || (ay < 7 && ax < 22)) { if (p.cd <= 0 && (B.n - (k.pressed || -99)) > 12) { k.pressed = B.n; k.n = (k.n || 0) + 1; const v = ay > ax; hold(v ? 0 : Math.sign(dx), v ? Math.sign(dy) : 0); B.tap('KeyZ'); } else hold(0, 0); if (k.n > 0 && k.once) { B.done = true; B.task = null; } return; }
      const sides = (k.sides || [[0, 1], [0, -1], [1, 0], [-1, 0]]).map(([a, b]) => [tx + a, ty + b]).filter(([a, b]) => walkable(a, b) && !G.ents.some(o => o.solid && o !== e && Math.floor(o.x / 16) === a && Math.floor(o.y / 16) === b));
      const D = field(sides, 'use' + tx + ',' + ty); if (fieldAt(D, p.x, p.y) >= 1e9) { B.noPath++; hold(0, 0); return; } B.noPath = 0;
      steer((x, y) => fieldAt(D, x, y)); return;
    }
    if (k.kind === 'dash') {   // from a tile, facing a way, press the dash key once
      if (strike(40)) return;
      if (!near(k.x, k.y, 4)) { const D = field([[k.x, k.y]], 'da' + k.x + ',' + k.y); if (fieldAt(D, p.x, p.y) >= 1e9) { B.noPath++; hold(0, 0); return; } B.noPath = 0; const gx = k.x * 16 + 8, gy = k.y * 16 + 8; steer((x, y) => Math.floor(x / 16) === k.x && Math.floor(y / 16) === k.y ? Math.hypot(x - gx, y - gy) : fieldAt(D, x, y)); return; }
      if (p.dashCd > 0 || p.cd > 0) { hold(0, 0); return; }
      const off = k.dx ? p.y - (k.y * 16 + 8) : p.x - (k.x * 16 + 8);   // a dash slides along nothing: line up with the doorway first
      if (Math.abs(off) > 2.6) { if (B.n % 2) hold(0, 0); else hold(k.dx ? 0 : -Math.sign(off), k.dx ? -Math.sign(off) : 0); return; }
      hold(k.dx, k.dy); B.tap('KeyF'); B.done = true; B.task = null; return;
    }
    if (k.kind === 'push') { hold(k.dx, k.dy); return; }          // just lean on a direction until `until`
    if (k.kind === 'throw') { if (!near(k.x, k.y, 5)) { const D = field([[k.x, k.y]], 'th' + k.x + ',' + k.y); const gx = k.x * 16 + 8, gy = k.y * 16 + 8; steer((x, y) => Math.floor(x / 16) === k.x && Math.floor(y / 16) === k.y ? Math.hypot(x - gx, y - gy) : fieldAt(D, x, y)); return; } if (G.jon.mode === 'follow' && p.cd <= 0) { hold(k.dx, k.dy); B.tap('KeyX'); } else hold(0, 0); return; }
  }
  B.tick = () => {
    B.n++;
    for (const c of B.taps.splice(0)) release(c);
    const st = G.state, p = G.player;
    if (st !== B.state) { B.state = st; B.stateSince = G.t; if (st === 'over') B.naps++; }
    if (p && G.save && st !== 'title') {
      if (B.lastHp !== undefined && p.hp < B.lastHp && st !== 'over') { const d = B.lastHp - p.hp; B.hurt += d; const r = G.mapId + ':' + G.scr.x + ',' + G.scr.y; B.hurtBy[r] = (B.hurtBy[r] || 0) + d; }
      B.lastHp = p.hp;
      if (B.lastV && !G.save.voodoo && st !== 'title') B.revives++; B.lastV = G.save.voodoo;
      if (st === 'play') { const o = objective(), c = objectiveTarget(), s = o + ' >> ' + (c ? c.label : '-'); if (s !== B.lastObj) { B.lastObj = s; B.objLog.push([G.mapId, G.scr.x + ',' + G.scr.y, o, c ? c.label : null]); } }
    }
    if (B.pause) return;
    if (B.task && B.task.until && B.task.until()) { B.done = true; B.task = null; }
    if (st === 'play') { if (G.trans || G.hitstop > 0) return; runTask(); return; }
    hold(0, 0);
    if (st === 'talk') { if (G.talk && G.talk.cur && G.talk.cur !== B.cur) { B.cur = G.talk.cur; B.lines++; B.words += G.talk.cur[1].split(/\s+/).length; B.lineLog.push(G.talk.cur[0] + ': ' + G.talk.cur[1]); } if (B.n % (B.talkEvery || 5) === 0) B.tap('KeyZ'); return; }
    if (st === 'choice') { const c = G.choice; if (!c || c.t < 0.3 || B.n % 5) return; let i = -1; for (const r of B.choose) { i = c.opts.findIndex(o => r.test(o)); if (i >= 0) break; } if (i < 0) i = c.opts.length - 1; if (c.sel === i) B.tap('KeyZ'); else B.tap('ArrowDown'); return; }
    if (st === 'jonlevel') { if (G.jonLvT < 0.9 || B.n % 5) return; const pref = ['edge', 'fast', 'crit', 'wide', 'lucky', 'flight', 'rune', 'magnet'], i = G.jonChoices.map((c, k) => [pref.indexOf(c.id), k]).sort((a, b) => a[0] - b[0])[0][1]; if (G.menuSel === i) B.tap('KeyZ'); else B.tap('ArrowDown'); return; }
    if (st === 'over') { if (B.n % 20 === 0) B.tap('KeyZ'); return; }
  };
  const loop = () => { try { B.tick(); } catch (e) { B.fail = String(e && e.stack || e); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

// ---------------- the playthrough ----------------
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 560, height: 560 } });
  const errs = []; let fails = 0;
  pg.on('pageerror', e => errs.push('pageerror ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/fonts|net::|ERR_/.test(m.text())) errs.push(m.text()); });
  if (SPEED !== 1) await pg.addInitScript(N => { const raf = window.requestAnimationFrame.bind(window), pn = performance.now.bind(performance); window.requestAnimationFrame = cb => raf(t => cb(t * N)); performance.now = () => pn() * N; }, SPEED);
  const ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms), press = async (c, ms = 150) => { await pg.keyboard.press(c); await wait(ms); };
  const shot = n => pg.locator('canvas').screenshot({ path: `${OUT}/full_${n.replace(/[^a-z0-9]+/gi, '_')}.png` });
  const check = (name, ok, more) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; if (more) console.log('    ' + more); } };
  const stat = () => ev(() => ({ st: G.state, map: G.mapId, scr: G.scr && G.scr.x + ',' + G.scr.y, x: G.player && +(G.player.x / 16).toFixed(1), y: G.player && +(G.player.y / 16).toFixed(1), hp: G.player && G.player.hp + '/' + G.save.maxHp, target: BOT.target, noPath: BOT.noPath, objective: BOT.lastObj, line: G.talk && G.talk.cur, bot: BOT.fail }));
  class Nap extends Error {} class Stuck extends Error {}
  const T0 = Date.now(), log = [];
  const until = async (f, sec = 60) => { const t0 = Date.now(); while ((Date.now() - t0) / 1000 * SPEED < sec) { if (await ev(f)) return; await wait(40); } throw new Stuck('waited for ' + f); };
  const calm = async () => { for (;;) { await until(() => G.state === 'play' && !G.trans && !G.talk, 240); await wait(120); if (await ev(() => G.state === 'play' && !G.trans)) return; } };   // every conversation read, back in control
  async function task(t, sec = 90) {
    await ev(s => { BOT.noPath = 0; BOT.done = false; BOT.task = { ...s, until: s.until ? eval(s.until) : null, find: s.find ? eval(s.find) : null }; }, { ...t, until: t.until && '(' + t.until + ')', find: t.find && '(' + t.find + ')' });
    const t0 = Date.now(), n0 = await ev(() => BOT.naps);
    for (;;) {
      await wait(50);
      const r = await ev(() => ({ d: BOT.done, np: BOT.noPath, naps: BOT.naps, fail: BOT.fail }));
      if (r.naps > n0) { await until(() => G.state === 'play', 20); await calm(); throw new Nap(); }
      if (r.d) return;
      if (r.fail || r.np > 240 || (Date.now() - t0) / 1000 * SPEED > sec) throw new Stuck((r.fail || (r.np > 240 ? 'no way to walk there' : 'took too long')) + ': ' + JSON.stringify(t, (k, v) => typeof v === 'function' ? String(v) : v));
    }
  }
  const go = (x, y, until, sec) => task({ kind: 'goto', x, y, until }, sec);
  const use = async (find, o) => { await task({ kind: 'use', find, ...o }); await calm(); };
  const enter = async (x, y, rx, ry) => { await go(x, y, `() => G.scr.x === ${rx} && G.scr.y === ${ry} && !G.trans`, 150); await calm(); };
  const open = id => use(`() => G.ents.find(e => e.kind === 'chest' && e.def.id === '${id}')`, { until: `() => flag('chest:${id}')`, sides: [[0, 1], [-1, 0], [1, 0]] });
  const rune = () => use(() => G.ents.find(e => e.kind === 'runestone'), { until: () => G.t - (G.lastRuneT || -99) < 5 });
  const clearRoom = async (sec = 180) => { await task({ kind: 'fight', until: () => !G.ents.some(e => e.enemy && e.alive) }, sec); await calm(); if (!(await ev(() => flag(`clear:${G.mapId}:${G.scr.x},${G.scr.y}`)))) throw new Stuck('the room did not clear'); };
  const push = (dx, dy, until) => task({ kind: 'push', dx, dy, until }, 20);
  const dash = async (x, y, dx, dy, ok) => { for (let i = 0; i < 6; i++) { await task({ kind: 'dash', x, y, dx, dy }); await wait(60); await until(() => G.state !== 'play' || (!(G.player.dashing > 0) && !(G.player.falling > 0) && !G.trans), 20); await calm(); if (await ev(`(${ok})()`)) return; } throw new Stuck('six dashes did not do it: ' + [x, y, dx, dy]); };
  const has = f => `() => flag('${f}')`;

  // shut the page, open it again, press CONTINUE: nothing may be different but the clock
  async function reload(name) {
    const snap = () => ev(() => { const s = JSON.parse(JSON.stringify(G.save)); for (const k of ['clock', 'deeds', 'x', 'y', 'hp', 'mem', 'trophies', 'rune']) delete s[k]; for (const k of Object.keys(s.flags)) if (/^(heard|hint|jonarea):/.test(k)) delete s.flags[k]; return JSON.stringify(s); });
    const before = await snap(), map = await ev(() => G.mapId), keep = await ev(() => { BOT.pause = true; BOT.releaseAll(); return JSON.stringify(Object.fromEntries(['lines', 'words', 'hurt', 'hurtBy', 'naps', 'revives', 'objLog'].map(k => [k, BOT[k]]))); });
    await pg.reload(); await wait(700); await ev(installBot);
    const first = await ev(k => { Object.assign(BOT, JSON.parse(k)); BOT.pause = true; return titleOptions()[G.menuSel].id; }, keep);
    await press('KeyZ', 250); const after = await snap(); await ev(() => { BOT.pause = false; }); await calm();
    check(`shut the page ${name}, CONTINUE: every item, key, door and flag is still there`, first === 'continue' && before === after && map === await ev(() => G.mapId), before + '\n    ' + after);
  }

  // Each step says how to tell it is done, so after a nap the bot just carries on with the first one that is not.
  const steps = [
    ['Owen reads what Jon carved', has('read_plaque'), () => use(() => G.ents.find(e => e.kind === 'plaque'), { until: () => flag('read_plaque') })],
    ['Flight 364 lands in Norway', () => G.mapId !== 'home', async () => { await go(7, 13, () => G.talk && G.talk.back === 'cutscene'); await until(() => G.mapId === 'overworld' && G.state === 'play', 240); }],
    ['Elder Astrid', has('met_astrid'), () => use(() => G.ents.find(e => e.id === 'astrid') || { x: 5 * 16 + 8, y: 20 * 16 + 8 }, { until: () => flag('met_astrid') })],
    ['dollars into kroner', has('exchanged'), async () => { if (await ev(() => G.mapId !== 'subway')) await go(19, 38, () => G.mapId === 'subway'); await calm(); await use(() => G.ents.find(e => e.kind === 'exchange'), { until: () => flag('exchanged') }); }],
    ['the taxi to the Muck Forest', has('forest_arrival'), async () => { await task({ kind: 'use', find: () => G.ents.find(e => e.kind === 'taxi'), until: () => G.talk && G.talk.back === 'cutscene' }); await until(() => G.mapId === 'overworld' && G.state === 'play', 240); }],
    ['the log wakes up', has('giant_woke'), async () => { await go(29, 6, () => flag('log_scene')); await calm(); await use(() => G.ents.find(e => e.kind === 'log'), { until: () => flag('giant_woke'), sides: [[-1, 0]] }); }],
    ['past the Forest Giant', has('giant_done'), async () => { await ev(() => { BOT.choose = [/EAST/, /Jon.s idea/]; }); await go(27, 6); await task({ kind: 'giant' }, 300); }],
    ['the palace front, and the elf (pages 9 and 10)', has('page10'), async () => { await go(34, 6, () => flag('page9')); await until(() => flag('page10'), 240); }],
    ['into the lobby, and "dead Chilly"', has('dead_chilly'), async () => { await go(39, 3, () => G.mapId === 'cavern'); await until(() => flag('dead_chilly'), 240); await calm(); await rune(); }],
    ['housekeeping: the ice blocks', has('puzzle_palace'), async () => {
      await enter(15, 48, 0, 3);
      await go(11, 51); await push(0, -1, () => G.ents.filter(e => e.kind === 'iceblock')[1].y < 46 * 16);
      await go(8, 50); await push(-1, 0, () => G.ents.filter(e => e.kind === 'iceblock')[0].x < 5 * 16);
      await go(4, 51); await push(0, -1, () => flag('puzzle_palace'));
    }],
    ['the Ice Skates', has('chest:cv_skates'), async () => { if (await ev(() => G.scr.x !== 0 || G.scr.y !== 3)) await enter(15, 48, 0, 3); await open('cv_skates'); }],
    ['small key one, west wing', has('chest:cv_key1'), async () => { await enter(15, 34, 0, 2); await clearRoom(); await open('cv_key1'); }],
    ['small key two, across the pits', has('chest:cv_key2'), async () => { await enter(32, 34, 2, 2); await open('cv_key2'); await enter(23, 42, 1, 3); await rune(); await reload('in the palace with two keys'); }],
    ['the Penguin Knight', has('clear:cavern:2,1'), async () => { await enter(32, 23, 2, 1); await clearRoom(); }],
    ['Homing Jon', has('chest:cv_homing'), async () => { await enter(32, 23, 2, 1); await open('cv_homing'); }],
    ['the crystal switch across the pit', has('cavern:gates'), async () => { await enter(23, 27, 1, 1); await task({ kind: 'throw', x: 18, y: 22, dx: 0, dy: -1, until: () => flag('cavern:gates') }); }],
    ['the big key', has('chest:cv_bigkey'), async () => { await enter(15, 23, 0, 1); await clearRoom(); await open('cv_bigkey'); }],
    ['the Frost Rune', has('chest:cv_frost'), async () => { await enter(15, 23, 0, 1); await open('cv_frost'); }],
    ['the Penguin King', has('d1done'), async () => { await enter(23, 13, 1, 0); await clearRoom(300); }],
    ['the Thunder Rune', has('chest:cv_thunder'), async () => { if (await ev(() => G.mapId !== 'cavern')) { console.log('  the King\'s portal took Owen before he had the Thunder Rune; walking back in'); await go(39, 3, () => G.mapId === 'cavern'); await calm(); } await enter(23, 13, 1, 0); await open('cv_thunder'); await go(22, 7, () => flag('got:hc_cavern')); }],
    ['out by the portal, west to the Drowned Barrow', () => G.mapId === 'barrow', async () => { if (await ev(() => G.mapId === 'cavern')) await go(26, 7, () => G.mapId === 'overworld'); await calm(); await go(7, 2, () => G.mapId === 'barrow', 240); await calm(); await rune(); }],
    ['Fluffy', has('met_fluffy'), () => use(() => G.ents.find(e => e.id === 'fluffy'), { until: () => flag('met_fluffy') })],
    ['the small key, west', has('chest:br_key'), async () => { await enter(15, 34, 0, 2); await clearRoom(); await open('br_key'); }],
    ['the Draugr Captain', has('clear:barrow:0,1'), async () => { await enter(15, 20, 0, 1); await clearRoom(); }],
    ['the Voodoo Dash', has('chest:br_dash'), async () => { await enter(15, 20, 0, 1); await open('br_dash'); await reload('in the Barrow, nowhere near a runestone'); }],
    ['through the spirit wall and over the pits to the big key', has('chest:br_bigkey'), async () => { await enter(16, 20, 1, 1); await dash(29, 20, 1, 0, () => G.scr.x === 2); await dash(35, 20, 1, 0, () => G.player.x > 39 * 16); await open('br_bigkey'); }],
    ['the bell crypt: little, middle, big', has('puzzle_barrow'), async () => {
      if (await ev(() => G.scr.x < 2)) { await dash(29, 20, 1, 0, () => G.scr.x === 2); await dash(35, 20, 1, 0, () => G.player.x > 39 * 16); }
      await enter(39, 13, 2, 0);
      await dash(38, 11, -1, 0, () => BELL.seq.length === 1); await dash(35, 11, 1, 0, () => G.player.x > 37 * 16);
      await dash(41, 11, 1, 0, () => G.player.x > 43 * 16); await dash(44, 2, -1, 0, () => BELL.seq.length === 2 && G.player.x < 42 * 16);
      await dash(38, 2, -1, 0, () => flag('puzzle_barrow'));
    }],
    ['the Spirit Bell, and back to the great hall', () => flag('chest:br_bell') && G.scr.x === 1, async () => {
      await dash(35, 2, 1, 0, () => G.player.x > 37 * 16); await open('br_bell');
      await dash(41, 3, 1, 0, () => G.player.x > 43 * 16); await dash(44, 11, -1, 0, () => G.player.x < 42 * 16); await enter(39, 14, 2, 1);
      await dash(39, 20, -1, 0, () => G.player.x < 37 * 16); await dash(33, 20, -1, 0, () => G.scr.x === 1);
    }],
    ["over the channel, and Hank's ghost", has('d2done'), async () => { await dash(23, 20, 0, -1, () => G.player.y < 18 * 16); await enter(23, 13, 1, 0); await clearRoom(300); }],
    ['the credits roll', () => G.state === 'credits' || flag('credits_seen'), async () => { await go(22, 9, () => flag('got:hc_barrow')); await calm(); await go(26, 9, () => G.mapId === 'overworld'); await until(() => G.state === 'credits', 40); }],
  ];

  await pg.goto('file://' + GAME); await wait(600);
  await ev(installBot); await ev(() => { BOT.pause = true; });
  if (DIFF === 'easy') { await press('ArrowDown'); await press('ArrowDown'); await press('KeyZ'); await press('ArrowUp'); await press('ArrowUp'); }
  check('a fresh page offers NEW GAME and no CONTINUE', await ev(() => titleOptions()[0].id === 'new' && G.menuSel === 0));
  await shot('00_title'); await press('KeyZ', 250); await ev(() => { BOT.pause = false; });
  try {
    await calm();
    const tries = {}; let secs = 0;
    for (let i = 0; i < steps.length;) {
      const [name, done, run] = steps[i], src = `(${done})()`;
      // carry on from the first step that is not done (a nap can take you back a few)
      try {
        if (!(await ev(src))) await run();
        if (await ev(() => G.state !== 'credits')) await calm();
        if (!(await ev(src))) throw new Stuck('the step ended but it is not done');
      } catch (e) {
        if (!(e instanceof Nap) || (tries[i] = (tries[i] || 0) + 1) > 8) throw e;
        console.log(`  nap ${tries[i]} at: ${name}. Back to the last runestone.`); while (i > 0 && !(await ev(`(${steps[i - 1][1]})()`)) && !/Flight|out by the portal/.test(steps[i - 1][0])) i--;
        continue;
      }
      const s = await stat(), sec = await ev(() => Math.round(((G.save.deeds || {}).seconds || 0)));
      log.push({ name, wall: Math.round((Date.now() - T0) / 1000), playing: sec, took: sec - secs, ...s }); check(`${name}  (${sec - secs}s, hearts ${s.hp})`, true); secs = sec;
      await shot(String(i + 1).padStart(2, '0') + '_' + name.slice(0, 30)); i++;
    }
    check('the credits name the author and show this save\'s numbers', await ev(() => G.credits.lines.some(l => l.t === 'OWEN') && G.credits.lines.some(l => /Trophies: \d+ of/.test(l.t))));
    await until(() => G.state === 'play' && flag('credits_seen'), 240); await calm();
    const end = await ev(() => ({ st: G.state, map: G.mapId, saved: readSave().flags.credits_seen, target: (objectiveTarget() || {}).label, obj: objective() }));
    check('after the credits Owen is back in Norway, the save remembers, and the quest line has something to say', end.st === 'play' && end.map === 'overworld' && end.saved && end.obj.length > 20, JSON.stringify(end)); console.log('  quest line: ' + end.obj + (end.target ? '  (arrow: ' + end.target + ')' : '  (no arrow)'));
    const x0 = await ev(() => G.player.y); await go(7, 9); check('...and he can walk on', await ev(y => G.player.y !== y, x0)); await shot('99_after_the_credits');
  } catch (e) { check('the playthrough reached the credits', false, e.message + '\n    ' + JSON.stringify(await stat())); await shot('stuck'); }
  const r = await ev(() => ({ lines: BOT.lines, words: BOT.words, hurt: BOT.hurt, hurtBy: BOT.hurtBy, naps: BOT.naps, revives: BOT.revives, objLog: BOT.objLog, secs: Math.round((G.save.deeds || {}).seconds || 0), lvl: G.save.jon.lvl }));
  console.log(`${DIFF}, speed ${SPEED}: ${Math.round((Date.now() - T0) / 1000)}s on the clock, ${r.secs}s of it in control of Owen, ${r.lines} lines (${r.words} words) of dialogue, ${r.hurt / 2} hearts lost, ${r.revives} revives, ${r.naps} naps, Jon level ${r.lvl}`);
  if (process.env.LOG) fs.writeFileSync(process.env.LOG, JSON.stringify({ log, r, errs, save: await ev(() => G.save) }, null, 1));
  console.log('errors:', errs); console.log('FAILS:', fails);
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
