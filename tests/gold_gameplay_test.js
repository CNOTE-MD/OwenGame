// Going gold, the gameplay half: page 5 can't be skipped and nobody gets boxed in, the arrow never points
// at a dead end, the Arena is fair, Homing Jon comes home, and the Muck Forest and Hank are tuned.
// Run: NODE_PATH=$(npm root -g) node tests/gold_gameplay_test.js
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage();
  const errs = []; let fails = 0;
  pg.on('pageerror', e => errs.push('pageerror ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/fonts|net::|ERR_/.test(m.text())) errs.push(m.text()); });
  const ev = (f, a) => pg.evaluate(f, a);
  const check = async (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; console.log('   ', JSON.stringify(await ev(() => ({ st: G.state, map: G.mapId, scr: G.scr, wave: A.wave, guard: A.guard, kr: G.save && G.save.kr, jon: G.jon && G.jon.mode })))); } };

  // the game is stepped by hand, so nothing here depends on how fast the machine is
  await pg.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await pg.goto('file://' + path.resolve(__dirname, '../web/index.html'));
  await ev(() => {
    window.H = {
      step(sec, each) { for (let i = 0; i < Math.round(sec * 60); i++) { if (each) each(i); update(1 / 60); if (!(G.hitstop > 0)) for (const k in edge) edge[k] = false; } },
      press(k) { edge[k] = true; H.step(1 / 60); },
      calm() { G.talk = null; G.trans = null; G.bossCard = null; G.chapterCard = null; G.state = 'play'; },
      fresh(flags = []) { G.mode = 'story'; G.save = newSave(); applyJonPerks(); G.player = makePlayer(); G.jon = makeJon(); for (const f of flags) setFlag(f); G.save.trophies = Object.fromEntries(TROPHIES.map(t => [t.id, true])); },
      go(map, tx, ty) { loadMap(map, tx * 16 + 8, ty * 16 + 8); H.calm(); },
      clear() { G.ents = G.ents.filter(e => !e.enemy); },
      // every overworld screen Owen can walk to, by flooding the real collision code from where he stands
      screens(tx, ty) {
        const out = new Set(), seen = new Set(), q = [[tx, ty]];
        const todo = new Map([[`${Math.floor(tx / 16)},${Math.floor(ty / 14)}`, q]]);
        while (todo.size) {
          const [scr, list] = [...todo][0]; todo.delete(scr); out.add(scr);
          const [sx, sy] = scr.split(',').map(Number);
          H.go('overworld', list[0][0], list[0][1]); H.clear();
          while (list.length) {
            const [x, y] = list.pop(), k = x + ',' + y; if (seen.has(k)) continue; seen.add(k);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = x + dx, ny = y + dy, n = `${Math.floor(nx / 16)},${Math.floor(ny / 14)}`;
              if (seen.has(nx + ',' + ny)) continue;
              const cx = nx * 16 + 8, cy = ny * 16 + 8, c = tile(nx, ny);
              if (c === 'b') { if (n === scr) list.push([nx, ny]); else { if (!todo.has(n)) todo.set(n, []); todo.get(n).push([nx, ny]); } continue; }   // Jon cuts bushes
              if ('~wv'.includes(c) || solidTile(nx, ny, 'player') || G.ents.some(e => e.solid && e.x === cx && e.y === cy)) continue;
              if (n === scr) list.push([nx, ny]); else { if (!todo.has(n)) todo.set(n, []); todo.get(n).push([nx, ny]); }
            }
          }
        }
        return [...out].sort();
      },
    };
    try { localStorage.clear(); } catch (e) {}
  });

  // ---- page 5: the taxi comes first ----
  const north = await ev(() => { H.fresh(['met_astrid']); H.go('overworld', 24, 20); H.clear(); return [22, 23, 24, 25].map(tx => { const p = G.player; p.x = tx * 16 + 8; p.y = 16 * 16; for (let i = 0; i < 120; i++) tryMove(p, 0, -1.2, 5, 'player'); return p.y > 14 * 16 + 8; }); });
  await check('before the taxi, muck blocks all four columns of the road north from the Market', north.every(Boolean));
  const dry = await ev(() => { H.fresh(['met_astrid']); H.go('overworld', 24, 20); H.clear(); const real = markSeen; markSeen = () => {}; try { return H.screens(24, 35); } finally { markSeen = real; } });
  await check('walk into it and Jon explains, once per visit', await ev(() => { H.fresh(['met_astrid']); H.go('overworld', 23, 15); H.clear(); const p = G.player; keys.ArrowUp = true; H.step(0.6); const said = G.state === 'talk' && /Muck/.test(G.talk.cur[1]); H.calm(); H.step(0.6); const again = G.state === 'talk'; keys.ArrowUp = false; return said && !again && p.y > 14 * 16 + 8; }));
  const slip = await ev(() => { H.fresh(['met_astrid']); H.go('overworld', 10, 7); H.clear(); const out = []; for (let y = 72; y < 160; y++) { const p = G.player; p.x = 14 * 16 + 8; p.y = y; if (blocked(p.x, p.y, 5, 'player', p)) continue; for (let i = 0; i < 60; i++) tryMove(p, 1.2, 0, 5, 'player'); if (p.x > 252) out.push(y); } return out; });
  await check('...and the Foothills road too, with no gap behind the treetop beside it', slip.length === 0);
  await check('no way round it on foot on foot, and every other place is still open', !dry.some(s => /^[123],0$/.test(s)) && ['0,0', '0,1', '1,1', '2,1', '3,1', '0,2', '1,2', '2,2', '3,2'].every(s => dry.includes(s)));
  await ev(() => { H.fresh(['met_astrid', 'exchanged']); G.save.kr = 20; H.go('subway', 8, 3); useTaxi(G.ents.find(e => e.kind === 'taxi')); });
  await ev(() => { for (let i = 0; i < 2400 && !(flag('forest_arrival') && G.state === 'play'); i++) { if (i % 4 === 0) edge.a = true; H.step(1 / 60); } });
  await check('the taxi takes your last 20 kroner to the forest, and the save remembers the ride', await ev(() => G.save.flags.forest_arrival && G.save.kr === 0 && readSave().flags.forest_arrival === true && G.scr.x === 1 && G.scr.y === 0));
  const back = await ev(() => { G.save.kr = 0; return H.screens(23, 13); });
  await check('after the ride you can walk home without a kroner: both roads are open', back.includes('1,1') && back.includes('0,0') && back.includes('1,2'));
  const olds = await ev(() => { const r = {}; for (const f of ['seen:1,0', 'log_scene', 'giant_woke', 'giant_done', 'log_chopped', 'd1done']) { H.fresh(['met_astrid', f]); H.go('overworld', 24, 20); r[f] = !G.ents.some(e => e.kind === 'roadblock'); } return r; });
  await check('an old save that shows any sign of the forest never meets the muck', Object.values(olds).every(Boolean));
  await ev(() => { H.fresh(['met_astrid']); H.go('overworld', 24, 6); H.clear(); writeSave(); const s = readSave(); delete s.flags['seen:1,0']; localStorage.setItem(SAVE_KEY, JSON.stringify(s)); continueGame(); H.calm(); H.clear(); });
  await check('an old save standing IN the forest, with nothing recorded, can walk out', await ev(() => { const s = H.screens(24, 6); return s.includes('1,1') && s.includes('1,2'); }));
  await ev(() => { H.fresh(['met_astrid', 'log_scene', 'seen:1,0']); H.go('overworld', 24, 20); writeSave(); continueGame(); H.calm(); });
  await check('...and counts as arrived, so the arrow moves on to the log', await ev(() => flag('forest_arrival') && objectiveTarget().label === 'The log'));
  await check('a save that never saw the forest is not changed', await ev(() => { H.fresh(['met_astrid', 'exchanged']); H.go('overworld', 24, 20); writeSave(); continueGame(); H.calm(); return !flag('forest_arrival'); }));
  const fare = (flags, kr) => ev(([flags, kr]) => { H.fresh(flags); G.save.kr = kr; H.go('subway', 8, 3); useTaxi(G.ents.find(e => e.kind === 'taxi')); for (let i = 0; i < 2400 && G.state !== 'play'; i++) { if (i % 4 === 0) edge.a = true; H.step(1 / 60); } return [G.mapId, G.save.kr]; }, [flags, kr]);
  await check('spent it all at Lars\'s stall? The first ride still goes, and takes what you have left', (await fare(['met_astrid', 'exchanged'], 0)).join() === 'overworld,0' && (await fare(['met_astrid', 'exchanged'], 7)).join() === 'overworld,0');
  await check('...but not before the exchange machine, and later rides cost the full 20', (await fare(['met_astrid'], 7)).join() === 'subway,7' && (await fare(['met_astrid', 'exchanged', 'forest_arrival'], 7)).join() === 'subway,7' && (await fare(['met_astrid', 'exchanged', 'forest_arrival'], 50)).join() === 'overworld,30');
  await check('Sven: the longship is in the forest, and the taxi road leads to it', await ev(() => { H.fresh(['met_astrid', 'quest_sven', 'forest_arrival']); H.go('overworld', 24, 20); if (G.ents.some(e => e.kind === 'roadblock')) return false; H.go('overworld', 23, 13); return G.ents.some(e => e.what === 'qitem' && e.id === 'ship'); }));

  // ---- the arrow ----
  const arrow = flags => ev(f => { H.fresh(f); H.go('overworld', 20, 36); const t = objectiveTarget(); return t && t.label; }, flags);
  const three = ['met_astrid', 'exchanged', 'forest_arrival', 'giant_done', 'log_chopped', 'd1done', 'd2done'];
  await check('the arrow stays on the subway until the taxi ride, then moves to the log', (await arrow(['met_astrid'])) === 'Subway' && (await arrow(['met_astrid', 'exchanged'])) === 'Subway' && (await arrow(['met_astrid', 'exchanged', 'forest_arrival'])) === 'The log');
  await check('Owen can skip Astrid for the subway without being sent back until the palace has fallen', (await arrow([])) === 'Astrid' && (await arrow(['exchanged'])) === 'Subway' && (await arrow(['exchanged', 'forest_arrival', 'log_chopped'])) === 'Jjorvic Palace' && (await arrow(['exchanged', 'd1done'])) === 'Astrid');
  await check('after the credits, with no Chapter 4 pages, the arrow rests', (await arrow(three)) === "Walter's Forge" && (await arrow([...three, 'credits_seen'])) === null);
  await ev(() => { SCRIPT.ch4 = [{ id: 'p1', title: '', lines: [{ who: 'Jon', text: 'Page one.' }] }]; });
  await check('...until Owen writes one, and again once it is read', (await arrow([...three, 'credits_seen'])) === "Walter's Forge" && (await arrow([...three, 'credits_seen', 'ch4_read'])) === null);
  await ev(() => { SCRIPT.ch4 = []; });

  // ---- the Arena ----
  const arena = () => ev(() => { startArena(); G.talk = null; G.state = 'play'; if (!A.wave) nextWave(); });
  await arena();
  await ev(() => { for (const id of ['helheim', 'infinity', 'runeshield', 'frost', 'orbit']) { ARENA_CARDS.find(c => c.id === id).apply(); A.owned[id] = 1; } H.step(0.5); });
  await arena();
  await check('a new Arena run starts with nothing from the last one', await ev(() => { G.player.inv = 0; const hp = G.player.hp; H.clear(); updateOwenCards(1 / 60); hurtPlayer(1, null); return !A.infinity && !(A.infT > 0) && !A.helheim && !A.rshield && !A.frost && !A.orbit && G.player.hp < hp; }));
  const mash = (open, sec) => ev(([open, sec]) => { startArena(); G.talk = null; nextWave(); G.save.kr = 500; A.pendingLv = 1; if (open === 'over') arenaOver(false); else endWave(); const st = G.state; H.step(sec, i => { if (i % 10 === 0) edge.a = true; }); return G.state === st; }, [open, sec]);
  await check('mashing SWING (6 a second) as a wave ends picks no level-up', await mash('wave', 1.2));
  await check('...nor closes the results screen', await mash('over', 1.2));
  await check('...nor buys a card or starts the wave', await ev(() => { openShop(); H.step(1.2, i => { if (i % 10 === 0) edge.a = true; if (i % 14 === 0) edge.menu = true; if (i % 12 === 0) edge.b = true; }); return G.state === 'shop' && G.save.kr === 500 && A.rerolls === 0; }));
  await check('once the thumb stops, one press works', await ev(() => { openLevelUp(); H.step(0.8); H.press('a'); return G.state === 'shop' && A.pendingLv === 0; }));
  await check('...and the wait never lasts longer than about 2 seconds', await ev(() => { openLevelUp(); let t = 0; while (G.state === 'levelup' && t < 5) { H.step(1 / 6, i => { if (i === 0) edge.a = true; }); t += 1 / 6; } return t < 2.4; }));
  await check('leaving the results puts the cursor on VALHALLA ARENA, not on a new story', await ev(() => { arenaOver(false); H.step(0.8); H.press('a'); return G.state === 'title' && titleOptions()[G.menuSel].id === 'arena'; }));
  await arena();
  await check('hearts refill between waves', await ev(() => { G.player.hp = 1; endWave(); return G.player.hp === G.save.maxHp; }));
  await check('Penguin Knights wait until wave 8', await ev(() => [1, 5, 6, 7].every(w => waveSpec(w).knightChance === 0) && waveSpec(8).knightChance > 0 && waveSpec(15).knightChance < 0.06));
  await check('the King\'s waves are a step up, not a wall: fewer minions, and his health climbs 12, 16, 20', await ev(() => { const hp = [5, 10, 15].map(w => { A.wave = w; G.ents = []; arenaSpawn('king', 200, 200, true); return G.ents[0].hp; }); G.ents = []; return hp.join() === '12,16,20' && waveSpec(5).every > waveSpec(4).every && waveSpec(9).touchAdd === 0 && waveSpec(10).touchAdd === 1; }));
  await check('PAUSE: a tap on the screen goes on, and quitting takes a second press and keeps the best wave', await ev(() => {
    localStorage.removeItem(ARENA_BEST_KEY); startArena(); G.talk = null; A.wave = 6; nextWave(); H.press('menu'); const paused = G.state === 'arenapause';
    H.press('tap'); const tapped = G.state === 'play'; H.press('menu'); H.press('b'); const asked = G.state === 'arenapause'; H.press('b'); const twice = G.state === 'arenapause';
    H.press('a'); const on = G.state === 'play'; H.press('menu'); H.press('b'); H.step(0.5); H.press('b');
    return paused && tapped && asked && twice && on && G.state === 'title' && arenaBest() === 7; }));
  const hit = d => ev(d => { setDifficulty(d, true); startArena(); G.talk = null; nextWave(); G.player.inv = 0; const hp = G.player.hp; hurtPlayer(2, null); const r = [hp - G.player.hp, isEasy()]; setDifficulty('normal', true); return r; }, d);
  await check('MODE: EASY counts in the Arena: hits cost half', (await hit('easy')).join() === '1,true' && (await hit('normal')).join() === '2,false');
  await check('the Magnet Rune earns its price: more hearts drop', await ev(() => { startArena(); G.talk = null; nextWave(); const n = m => { A.owned.magnet = m; let h = 0; for (let i = 0; i < 4000; i++) { G.ents = []; arenaKill({ type: 'penguin', x: 0, y: 0 }); h += G.ents.filter(e => e.what === 'heart').length; } G.ents = []; return h; }; const none = n(0), three = n(3); return three > none * 2 && !LEVEL_UPS.some(l => /Pickup/.test(l.name)); }));

  // ---- Homing Jon ----
  const toss = homing => ev(homing => { H.fresh(); H.go('overworld', 8, 34); H.clear(); const p = G.player; G.save.items.homing = homing; p.fx = 1; p.fy = 0; const e = makeEnemy('penguin', p.x + 45, p.y); e.hp = 6; e.speed = 0; e.st = 'idle'; G.ents.push(e); edge.b = true; H.step(1 / 60); let t = 1 / 60; while (G.jon.mode !== 'follow' && t < 5) { H.step(1 / 60); H.calm(); t += 1 / 60; } return { t, dmg: 6 - e.hp }; }, homing);
  const plain = await toss(false), homed = await toss(true);
  await check(`Homing Jon hits and comes straight home (${homed.t.toFixed(2)} s, a plain throw ${plain.t.toFixed(2)} s)`, homed.dmg > 0 && homed.t < 0.5 && homed.t < plain.t);
  await check('...still reaches the palace crystal across the pit, which a plain throw cannot', await ev(() => { const r = [false, true].map(h => { H.fresh(['intro:cavern']); G.save.items.homing = h; H.go('cavern', 20, 22); H.clear(); G.player.fx = 0; G.player.fy = -1; edge.b = true; H.step(1.5); return flag('cavern:gates'); }); return !r[0] && r[1]; }));
  await check('...and at level 7 still ricochets to a second foe, then comes home', await ev(() => { H.fresh(); G.save.items.homing = true; G.save.jon.lvl = 7; H.go('overworld', 20, 22); H.clear(); const p = G.player; p.fx = 1; p.fy = 0; const a = makeEnemy('penguin', p.x + 40, p.y), c = makeEnemy('penguin', p.x + 40, p.y + 60); for (const e of [a, c]) { e.hp = 6; e.speed = 0; G.ents.push(e); } edge.b = true; H.step(1.2); return a.hp < 6 && c.hp < 6 && G.jon.mode === 'follow'; }));

  // ---- SWING always answers ----
  const field = `H.fresh(); H.go('overworld', 20, 22); H.clear(); let n = 0; const p = G.player, s0 = G.jon.swing; G.jon.swing = a => { n++; s0(a); };`;
  const run = body => pg.evaluate(`(() => { ${field} ${body} })()`);
  await check('mashing SWING at 4 and 6 a second keeps Jon swinging with no dead presses', await run(`H.step(3, i => { if (i % 15 === 0) edge.a = true; }); const four = n; n = 0; H.step(5, i => { if (i % 10 === 0) edge.a = true; }); return four === 12 && n >= 24;`));
  await check('one press is one swing', await run(`H.press('a'); H.step(1); return n === 1;`));
  await check('SWING calls a thrown Jon back, and he swings when he lands', await run(`p.fx = 1; p.fy = 0; H.press('b'); H.step(0.3); const out = G.jon.mode === 'out'; H.press('a'); const back = G.jon.mode === 'back' && G.jon.called; let t = 0; while (!n && t < 1) { H.step(1 / 60); t += 1 / 60; } H.step(0.8); return out && back && t < 0.3 && n === 1;`));
  await check('...but a mash right after the throw does not spoil it', await run(`p.fx = 1; p.fy = 0; H.press('b'); H.press('a'); H.step(0.05); return G.jon.mode === 'out' && !G.jon.called;`));
  await check('...and never calls Homing Jon off the palace crystal', await ev(() => { H.fresh(['intro:cavern']); G.save.items.homing = true; H.go('cavern', 20, 22); H.clear(); G.player.fx = 0; G.player.fy = -1; H.press('b'); H.step(1.5, i => { if (i % 10 === 0) edge.a = true; }); return flag('cavern:gates'); }));
  await check('no stray swing after a conversation: neither the press that opened it nor the one that closed it', await run(`H.press('a'); H.step(0.1); H.press('a'); n = 0; say([['Jon', 'Hi.']]); H.step(0.5); H.press('a'); if (G.state === 'talk') H.press('a'); const closed = G.state === 'play'; H.step(1); return closed && n === 0;`));
  await check('...nor after talking to someone, or after the gear menu', await run(`const e = { x: p.x, y: p.y + 14, kind: 'sign', solid: true, talk: true, def: { text: 'nothing' } }; G.ents.push(e); p.fx = 0; p.fy = 1; H.press('a'); H.step(0.6); for (let i = 0; i < 9 && G.state === 'talk'; i++) { H.press('a'); H.step(0.1); } const talked = G.state === 'play'; G.ents = G.ents.filter(o => o !== e); H.step(0.5); const a = n; H.press('a'); H.step(0.05); H.press('a'); n = 0; H.press('menu'); H.step(0.3); H.press('menu'); H.step(0.5); return talked && a === 0 && n === 0;`));
  await check('the spin charge fires once, with no extra swing', await run(`G.save.jon.lvl = 3; let spins = 0, was = ''; keys.KeyZ = true; H.press('a'); H.step(0.9); keys.KeyZ = false; H.step(1, () => { if (G.jon.mode === 'spin' && was !== 'spin') spins++; was = G.jon.mode; }); return n === 1 && spins === 1;`));

  // ---- the mix ----
  const mix = await ev(async () => {
    const render = async (sec, f) => { const oc = new OfflineAudioContext(1, 48000 * sec, 48000), ac = Sound.ac, m = Sound.muted; Sound.ac = oc; Sound.muted = false; f(oc); const d = (await oc.startRendering()).getChannelData(0); Sound.ac = ac; Sound.muted = m; let pk = 0, loud = 0, sum = 0; for (const v of d) { pk = Math.max(pk, Math.abs(v)); sum += v * v; } for (let i = 0; i + 2400 < d.length; i += 480) { let s = 0; for (let j = i; j < i + 2400; j++) s += d[j] * d[j]; loud = Math.max(loud, s / 2400); } return { pk, loud: 10 * Math.log10(loud), avg: 10 * Math.log10(sum / d.length) }; };
    const song = await render(8, oc => { const c = Music.compile('palace'), keep = [Music.bus, Music.name, Music.noise]; Music.name = 'palace'; Music.noise = null; Music.bus = oc.createGain(); Music.bus.gain.value = MUSIC_LEVEL * c.gain; Music.bus.connect(Sound.out()); for (const e of c.ev) if (e.t < 7.5) Music.note(e, e.t); [Music.bus, Music.name, Music.noise] = keep; });
    const hit = await render(1, () => Sound.play('hit')), pile = await render(2, () => { for (let i = 0; i < 25; i++) for (const n of ['hit', 'kill', 'clank', 'thunder']) Sound.play(n); });
    return { song, hit, pile };
  });
  await check(`a hit (${mix.hit.loud.toFixed(1)} dB) is heard over the loudest song (${mix.song.avg.toFixed(1)} dB)`, mix.hit.loud > mix.song.avg && mix.song.pk < 1);
  await check('a hundred sounds at once never clip', mix.pile.pk > 0.8 && mix.pile.pk <= 1);

  // ---- the story's numbers ----
  await check('kills fill the rune meter with any rune, not only Thunder', await ev(() => { const r = [null, 'fire', 'thunder'].map(id => { H.fresh(); if (id) G.save.items[id] = true; H.go('overworld', 8, 34); H.clear(); G.save.rune = 0; for (let i = 0; i < 4; i++) { const e = makeEnemy('penguin', G.player.x + 60, G.player.y); G.ents.push(e); killEnemy(e); } return G.save.rune; }); return r[0] === 0 && r[1] >= 4 && r[2] >= 4; }));
  await check('a squirrel stands still for a moment after each acorn', await ev(() => { H.fresh(); H.go('overworld', 24, 6); H.clear(); CR.shots = []; const e = makeEnemy('squirrel', G.player.x + 60, G.player.y); e.st = 'aim'; e.t = 0.5; const p = G.player, go = () => updateSquirrel(e, 1 / 60, p.x - e.x, p.y - e.y, dist(e, p), 2); go(); const x = e.x, y = e.y, shot = CR.shots.length === 1; for (let i = 0; i < 50; i++) go(); const still = e.x === x && e.y === y; for (let i = 0; i < 30; i++) go(); return shot && still && (e.x !== x || e.y !== y); }));
  await check('Hank, the last boss so far, has 18 health', await ev(() => makeEnemy('hank', 0, 0).max === 18));

  console.log('errors:', JSON.stringify(errs));
  console.log('FAILS:', fails + errs.length);
  await b.close();
  process.exit(fails + errs.length ? 1 : 0);
})();
