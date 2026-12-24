// Staging: the words never cover what a scene is about, Jon's fight comments never cover the fight, nothing you need sits
// under the HUD, and the two dungeons look like two places.
// Run: NODE_PATH=$(npm root -g) node tests/stage_test.js
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const errs = []; let fails = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 900)); } };
  const open = async (opts = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, ...opts });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('pageerror ' + e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/fonts|net::|ERR_|manifest/i.test(m.text())) errs.push(m.text()); });
    await pg.goto('file://' + path.resolve(__dirname, '../web/index.html') + '?yule=0'); await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title');
    await pg.evaluate(() => {
      runFrame = () => {};   // the test steps the game itself
      window.go = (map, x, y, flags = []) => { TOASTS.length = 0; G.mode = 'story'; G.save = newSave(); G.save.clock = 12; G.save.trophies = Object.fromEntries(TROPHIES.map(t => [t.id, true])); applyJonPerks(); G.player = makePlayer(); resetJon(); G.jon = makeJon(); for (const f of ['met_astrid', 'exchanged', 'forest_arrival', 'log_scene', 'intro:cavern', 'intro:barrow', 'intro:puzzle', 'intro:bells', ...HINTS.map(h => 'hint:' + h.id), ...flags]) setFlag(f); G.talk = null; G.state = 'play'; loadMap(map, x * 16 + 8, y * 16 + 8); G.talk = null; G.state = 'play'; G.bossCard = null; G.bannerT = 0; };
      window.stepN = n => { for (let i = 0; i < n; i++) update(1 / 60); };
      // the talk box as drawn, name plate included
      window.box = () => { const real = drawPanel; let r = null; drawPanel = function (x, y, w, h) { if (w === 244) r = [y - 9, y + h]; return real.apply(this, arguments); }; try { render(); } finally { drawPanel = real; } return r; };
      window.span = e => { const [u, d] = roomOf(e), y = e.y - G.cam.y; return [y - u, y + d]; };
      window.over = (a, c) => Math.max(0, Math.min(a[1], c[1]) - Math.max(a[0], c[0]));
      window.open4 = (x, y) => !solidTile(x, y, 'player') && !'~v'.includes(tile(x, y));
    });
    return { ctx, pg, ev: (f, a) => pg.evaluate(f, a) };
  };
  const { ctx, pg, ev } = await open();
  const PAST = ['giant_woke', 'giant_done', 'log_chopped', 'page9', 'page10'];

  // ---------------- scenes ----------------
  check('"dead Chilly" is in full view during his reveal, wherever Owen stands in the lobby', await ev(F => {
    const bad = []; let n = 0;
    for (let ty = 43; ty <= 55; ty++) { go('cavern', 23, ty, F); if (!open4(23, ty)) continue; const c = G.ents.find(e => e.kind === 'deadchilly'), elf = G.ents.find(e => e.kind === 'elf'); elf.showing = true; elf.path = [[elf.x, elf.y]]; updateElfWorld(1); if (G.state !== 'talk') { bad.push(['no scene', ty]); continue; } const r = box(), y = c.y - G.cam.y; n++; if (over(r, [y - 26, y + 26])) bad.push([ty, r, y]); }
    return { n, bad };
  }, PAST).then(r => (r.n >= 10 && !r.bad.length) || (console.log('   ', JSON.stringify(r)), false)));
  check('...from the door he sees himself too', await ev(F => { go('cavern', 23, 54, F); say(STORY.dead_chilly, null, 'deadchilly'); return over(box(), span(G.player)) === 0; }, PAST));
  check('the giant: Owen is drawn in front of him while they talk, from either row, and the box covers neither', await ev(() => [5, 6].every(row => {
    go('overworld', 30, row); const e = G.ents.find(o => o.kind === 'log'); G.ents = G.ents.filter(o => o !== e); const g = wakeGiant(e.x - 28, e.y + 10); G.bossCard = null; say(giantIntroLines());
    const order = [], o1 = drawOwen, o2 = drawGiant; drawOwen = function () { order.push('owen'); return o1.apply(this, arguments); }; drawGiant = function () { order.push('giant'); return o2.apply(this, arguments); }; const r = box(); drawOwen = o1; drawGiant = o2;
    return order.join() === 'giant,owen' && !over(r, span(g)) && !over(r, span(G.player));
  })));
  check('the elf\'s first scene shows Owen and the elf; the palace view shows the palace', await ev(F => {
    const bad = [];
    for (let ty = 4; ty <= 11; ty++) { go('overworld', 39, ty, F.filter(f => f !== 'page10')); if (!open4(39, ty)) continue; elfArrives(false); const r = box(), e = G.ents.find(o => o.kind === 'elf'); if (over(r, span(e)) || over(r, span(G.player))) bad.push(['elf', ty]); G.talk = null; G.state = 'play'; say(STORY.palace_view, null, 'palace'); if (box()[0] < 60) bad.push(['palace', ty]); }
    return bad;
  }, PAST).then(r => !r.length || (console.log('   ', JSON.stringify(r)), false)));
  check('Hank, the King, the Captain and the lion are not covered by their own scenes', await ev(F => {
    const bad = [];
    for (const [map, x, y, type] of [['barrow', 23, 12, 'hank'], ['cavern', 23, 12, 'king'], ['barrow', 13, 20, 'captain'], ['overworld', 40, 31, 'pblion'], ['overworld', 40, 36, 'pblion']]) { go(map, x, y, F); const e = G.ents.find(o => o.type === type); e.st = 'intro'; say([['Owen', 'Hm.'], ['Jon', 'Hm!']]); if (over(box(), span(e))) bad.push([type, y]); }
    return bad;
  }, PAST).then(r => !r.length || (console.log('   ', JSON.stringify(r)), false)));
  check('an ordinary talk keeps its usual place', await ev(() => { const at = y => { go('overworld', 20, y); G.ents = []; say([['Jon', 'Hello Señor!']]); return box()[1]; }; return at(31) === 218 && at(39) === 92; }));
  check('a boss card has the screen to itself, then the talk starts; a press moves on', await ev(() => {
    go('cavern', 23, 12); say(STORY.king); showBossCard('king'); const during = box(); stepN(30); const waited = G.talk.shown === 0; edge.a = true; stepN(1); edge.a = false; stepN(30); const after = !G.bossCard && !!box() && G.talk.cur[1] === STORY.king[0][1];
    say(STORY.king); showBossCard('king'); stepN(140); return during === null && waited && after && !G.bossCard && G.talk.shown > 0;
  }));
  check('floating words finish during a talk instead of freezing', await ev(() => { go('overworld', 20, 36); floatText(G.player.x, G.player.y, '+10 XP'); say([['Jon', 'Hello Señor!']]); stepN(70); return G.state === 'talk' && !G.fx.some(f => f.kind === 'text'); }));

  // ---------------- Jon in a fight ----------------
  const FIGHTS = [['overworld', 'giant', ['giant_woke', 'intro:giant', 'giant_blur']], ['cavern', 'king', []], ['barrow', 'hank', []], ['barrow', 'captain', []], ['overworld', 'pblion', []]];
  const strips = await ev(([FIGHTS]) => {
    const out = { n: 0, bad: [], low: 0 }, hit = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3], lines = ['He\'s stuck! This is the big boss fight scene!', 'Chop!', JON.kill[3], JON.rage[1]];
    for (const [map, type, flags] of FIGHTS) {
      const d = MAPS[map].ents.find(e => e.t === (type === 'giant' ? 'log' : type)), sx = Math.floor(d.at[0] / 16) * 16, sy = Math.floor(d.at[1] / 14) * 14; go(map, sx + 7, sy + 7, flags);
      const e = G.ents.find(o => o.type === type); e.st = 'x'; G.ents = [e];
      for (const [bx, by] of [[4, 6], [8, 6], [12, 6], [8, 9]]) for (let py = 1; py < 13; py += 2) for (let px = 1; px < 15; px += 2) for (const line of lines) {
        e.x = (sx + bx) * 16 + 8; e.y = (sy + by) * 16 + 8; G.player.x = (sx + px) * 16 + 8; G.player.y = (sy + py) * 16 + 8; G.state = 'play';
        JT.line = line; JT.t = 3; JT.strip = JT.spotOf = null; drawJonBubble(100, 100); drawJonStrip();
        const q = JT.box, r = [q.x - 1, q.y - 1, q.x + q.w + 1, q.y + q.h + 1], P = [G.player.x - G.cam.x - 8, G.player.y - G.cam.y - 14, G.player.x - G.cam.x + 8, G.player.y - G.cam.y + 8], [u, w] = roomOf(e), B = [e.x - G.cam.x - 33, e.y - G.cam.y - u + 1, e.x - G.cam.x + 33, e.y - G.cam.y + w];
        out.n++; if (q.y > 150) out.low++;
        if (JT.strip !== line || q.rows.join(' ') !== line || r[0] < 0 || r[2] > 256 || r[3] > 224 || r[1] < 24) out.bad.push(['cut', type, line, r]);
        else if (hit(r, P)) out.bad.push(['owen', type, bx, by, px, py, r]); else if (hit(r, B)) out.bad.push(['boss', type, bx, by, px, py, r]);
      }
    }
    return out;
  }, [FIGHTS]);
  check(`in a boss fight Jon's line is whole and covers neither Owen, the boss nor its bar (${strips.n} spots)`, strips.n > 3000 && !strips.bad.length, { n: strips.bad.length, bad: strips.bad.slice(0, 8) });
  check('...and it nearly always sits at the bottom edge', strips.low / strips.n > 0.8, strips.low / strips.n);
  check('an enemy close by moves it to the strip as well; in the quiet it is the bubble again', await ev(() => {
    go('overworld', 20, 36); G.ents = []; JT.line = 'Hello Señor!'; JT.t = 3; drawJonBubble(100, 100); const quiet = JT.strip !== JT.line; const e = makeEnemy('wombat', G.player.x + 40, G.player.y); G.ents = [e]; drawJonBubble(100, 100); const strip = JT.strip === JT.line; G.ents = []; drawJonBubble(100, 100); const stays = JT.strip === JT.line; JT.line = 'I can FLY!'; drawJonBubble(100, 100); return quiet && strip && stays && JT.strip !== JT.line;
  }));
  check('no idle chat, singing, area lines or naps while a boss is up; his fight comments stay', await ev(() => {
    go('barrow', 6, 22); const e = G.ents.find(o => o.type === 'captain'); G.ents = [e]; e.st = 'x'; JT.lastArea = ''; const said = new Set(), real = jonSay; jonSay = function (c, o) { said.add(c); return real(c, o); };
    for (let i = 0; i < 60 * 40; i++) { G.t += 1 / 60; updateJonTalk(1 / 60); } const slept = JT.asleep, quiet = !['idle', 'sing', 'sleepy', 'memory', 'area'].some(c => said.has(c)), kept = !flag('jonarea:barrow');
    jonOnHurt(e); const hurt = JON.hurt.includes(JT.line); e.alive = false; JT.t = 0; updateJonTalk(1 / 60); jonSay = real; return !slept && quiet && kept && hurt && said.has('area');
  }));

  // ---------------- the HUD ----------------
  check('nothing you can use sits under the HUD', await ev(() => {
    const bad = [];
    for (const [m, M] of Object.entries(MAPS)) for (const e of M.ents) { const x = e.at[0] % 16 * 16, y = e.at[1] % 14 * 16; if (!['sign', 'tablet', 'switch', 'chest', 'npc', 'runestone', 'trophy', 'exchange'].includes(e.t)) continue; const left = x < 40 && y < 24 || M.dungeon && x < 64 && y < 24 || x < 72 && y < 12, life = x > 130 && x < 236 && y < 14; if (left || life) bad.push([m, e.t, e.id || e.text, x, y]); }
    return bad;
  }).then(r => !r.length || (console.log('   ', JSON.stringify(r)), false)));
  check('LIFE is centered over the hearts, however many', await ev(() => [6, 10, 14, 20, 24].every(hp => { go('overworld', 20, 36); G.save.maxHp = hp; G.player.hp = hp; const rt = text, rh = drawHeart; let c = null; const xs = []; text = function (s, x) { if (s === '- LIFE -') c = x; return rt.apply(this, arguments); }; drawHeart = function (x, y) { if (y === 12) xs.push(x); return rh.apply(this, arguments); }; drawHud(); text = rt; drawHeart = rh; return Math.abs(c - (Math.min(...xs) + Math.max(...xs) + 7) / 2) <= 1.5; })));
  check('the Captain has a health bar', await ev(() => { go('barrow', 6, 25); const e = G.ents.find(o => o.type === 'captain'), real = bossBar; let bar = null; bossBar = function (x, y, f) { bar = [y, f]; return real.apply(this, arguments); }; e.hp = e.max / 2; render(); bossBar = real; return !!bar && bar[1] === 0.5 && bar[0] < e.y - G.cam.y - 20; }));
  check('every credits line stays on the screen', await ev(() => { go('home', 5, 5); startCredits(); const rt = text, bad = []; text = function (s, x, y, c, a, sh, k = 1) { const w = textWidth(s, k), l = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x; if (l < 4 || l + w > 252) bad.push(s); return rt.apply(this, arguments); }; while (G.credits) { render(); update(0.4); } text = rt; return bad; }).then(r => !r.length || (console.log('   ', r), false)));

  // ---------------- two dungeons, two places ----------------
  const art = await ev(() => {
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, Y = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const avg = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s += Y(d[i], d[i + 1], d[i + 2]); n++; } return s / n; };
    const look = (map, x, y) => { go(map, x, y); G.ents = []; render(); const px = (X, Y0, w, h) => { const d = ctx.getImageData(X, Y0, w, h).data, m = [0, 0, 0]; let l = 0; for (let i = 0; i < d.length; i += 4) { l += Y(d[i], d[i + 1], d[i + 2]); for (let k = 0; k < 3; k++) m[k] += d[i + k] / (d.length / 4); } return { rgb: m.map(Math.round), l: l / (d.length / 4) }; }; return { floor: px(60, 60, 60, 60), wall: px(2, 40, 12, 40) }; };
    const con = (a, c) => (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05), p = look('cavern', 8, 40), w = look('barrow', 9, 38), out = { p, w, con: {} };
    for (const k of ['owen_down_w0', 'peng_down_0', 'draugr_down_0', 'guard_down_0', 'palebat_0', 'fluffy']) out.con[k] = [con(avg(SPR[k]), p.floor.l), con(avg(SPR[k]), w.floor.l)].map(v => +v.toFixed(2));
    go('cavern', 23, 52); out.carpet = [carpetAt(23, 50), carpetAt(24, 50), carpetAt(22, 50), carpetAt(23, 5), carpetAt(23, 38)];
    go('overworld', 24, 8); out.muck = [inMuck(18, 8), inMuck(26, 8), inMuck(20, 9), inMuck(16, 2)]; return out;
  });
  check('the palace has pale ice walls and a blue floor; the Barrow is dark green stone', art.p.wall.l > 0.2 && art.w.wall.l < 0.05 && art.p.floor.rgb[2] > art.p.floor.rgb[1] + 25 && art.w.floor.rgb[1] > art.w.floor.rgb[2], art);
  check('Owen, enemies, bats and Fluffy stand out from both floors', Object.values(art.con).flat().every(v => v >= 2.4), art.con);
  check('a ruby carpet runs through the lobby and the throne room only', art.carpet.join() === 'l,r,,l,', art.carpet);
  check('bushes and trees standing in the muck stand on muck', art.muck.slice(0, 3).every(Boolean) && !art.muck[3], art.muck);
  await ctx.close();

  // ---------------- a phone held upright keeps its caption ----------------
  { const q = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    check('upright on a phone, his line still goes above the game, fight or not', await q.ev(() => { go('barrow', 6, 22); JT.line = 'Chop!'; JT.t = 3; JT.box = null; render(); return jonCaptionMode() && JT.strip !== JT.line && !JT.box && document.getElementById('jonline').classList.contains('on'); }));
    await q.ctx.close(); }

  console.log('errors:', JSON.stringify(errs));
  console.log('FAILS:', fails + errs.length);
  await b.close();
  process.exit(fails + errs.length ? 1 : 0);
})();
