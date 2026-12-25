// The words, checked for gold: real text on everything readable, button names that match the device, nothing cut off,
// Owen's page 3 word for word, and an October save that still gets pages 9 and 10.
// Run: NODE_PATH=$(npm root -g) node tests/gold_text_test.js
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const PAGE = 'file://' + path.resolve(__dirname, '../web/index.html') + '?yule=0';
const TRANSCRIPT = fs.readFileSync(path.resolve(__dirname, '../story/OWEN_STORY_TRANSCRIPT.md'), 'utf8');
(async () => {
  const b = await chromium.launch();
  const errs = []; let fails = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 900)); } };
  const open = async touch => {
    const ctx = await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push('pageerror ' + e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/fonts|net::|ERR_|manifest/i.test(m.text())) errs.push(m.text()); });
    await pg.goto(PAGE); await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title');
    await pg.evaluate(() => {
      runFrame = () => {};   // the test steps the game itself
      window.fresh = () => { try { localStorage.clear(); } catch (e) {} TOASTS.length = 0; G.mode = 'story'; G.save = newSave(); G.save.trophies = Object.fromEntries(TROPHIES.map(t => [t.id, true])); applyJonPerks(); G.player = makePlayer(); G.jon = makeJon(); G.talk = null; G.choice = null; G.opt = null; G.menuPage = 0; G.state = 'play'; };
      window.at = (map, x, y) => { G.state = 'play'; G.talk = null; loadMap(map, x * 16 + 8, y * 16 + 8); };
      // what a talk says, box by box, from the real queue
      window.boxes = () => { const out = []; let n = 0; while (G.state === 'talk' && n++ < 200) { out.push(G.talk.cur.slice()); nextLine(); } return out; };
      // every string drawn by one render(), with where it lands
      window.drawn = () => { const real = text, out = []; text = function (s, x, y, c, align, shadow, scale = 1) { const w = textWidth(s, scale), l = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; out.push({ s: String(s), l: Math.round(l), r: Math.round(l + w), y }); return real.apply(this, arguments); }; try { render(); } finally { text = real; } return out; };
      window.fullPack = () => { const s = G.save; for (const id of SPELL_ORDER) s.items[id] = true; s.items.horn = s.items.dash = s.items.homing = true; s.potions = 3; s.bag = { salmon: 5, lutefisk: 3, fuel: 3 }; s.charms = Object.fromEntries(Object.keys(CHARMS).map(k => [k, true])); s.charm = 'mango'; };
    });
    return { ctx, pg, ev: (f, a) => pg.evaluate(f, a) };
  };
  // every line of dialogue the game holds, run through say() so it is what the player reads
  const allTalk = () => {
    fresh(); const out = [], run = (id, lines, paper) => { const l = lines.map(q => [q[0], q[1]]); if (paper) l.paper = true; G.state = 'play'; say(l); for (const q of boxes()) out.push([id, q[0], q[1]]); G.talk = null; G.state = 'play'; };
    for (const k in STORY) { const v = STORY[k]; if (k === 'signs') for (const s in v) run('signs.' + s, v[s], true); else if (Array.isArray(v) && Array.isArray(v[0])) run(k, v); else if (Array.isArray(v) && v[0].lines) v.forEach((p, i) => run(k + '.' + i, p.lines)); }
    for (const k in ITEMS) run('item ' + k, ITEMS[k].lines);
    for (const k in TABLETS) run(k, [['', TABLETS[k]]], true);
    for (const k in SONG_LINES) run('song ' + k, [['Jon', SONG_LINES[k]]], true);
    G.save.flags.d2done = true; forgeDoor(); for (const q of boxes()) out.push(['forge door', q[0], q[1]]);
    startArena(); for (const q of [G.talk.cur, ...G.talk.queue]) out.push(['arena start', q[0], q[1]]);
    G.talk = null; G.mode = 'story'; return out;
  };
  // every menu page and screen that names a control, drawn for real
  const allMenus = () => {
    const out = [], snap = id => { for (const t of drawn()) out.push({ id, ...t }); };
    fresh(); at('home', 5, 5); fullPack(); G.save.jon = { lvl: 3, xp: 0, perks: {} };
    G.state = 'menu'; for (let i = 0; i < 7; i++) { G.menuPage = i; snap('page ' + i); }
    G.menuPage = 0; G.opt = { sel: 0 }; for (let i = 0; i < OPTION_ROWS.length; i++) { G.opt.sel = i; snap('options ' + i); } G.opt = null;
    for (const m of JON_MILESTONES) { G.state = 'jonlevel'; G.jonLvT = 9; G.jonMilestone = m; G.jonChoices = JON_PERKS.slice(0, 3); snap('level ' + m.lvl); }
    G.state = 'over'; snap('game over'); startDuel(); snap('duel'); G.rh = null;
    startCredits(); snap('credits'); G.credits = null; G.state = 'play';
    startArena(); G.talk = null; A.wave = 19; G.save.kr = 9999;
    for (let i = 0; i < ARENA_CARDS.length; i += 4) { A.cards = ARENA_CARDS.slice(i, i + 4).map(c => ({ ...c })); G.state = 'shop'; snap('shop'); }
    A.choices = LEVEL_UPS.slice(0, 4); G.state = 'levelup'; snap('arena level'); for (const s of ['arenapause', 'arenaover']) { G.state = s; snap(s); }
    G.mode = 'story'; G.state = 'title'; return out;
  };
  const KEY = /(?<![\w'])[ZXCVQMNY](?![\w'])|\bShift\b|\bEnter\b|WASD|Arrow|shoulder button|under the screen/;

  // ---------------- on a tablet ----------------
  let { ctx, pg, ev } = await open(true);
  check('the four things you can read say real words', await ev(() => { fresh(); return ['tapestry', 'bookshelf', 'rush_poster', 'cave_carving'].every(t => { if (!Object.values(MAPS).some(m => m.ents.some(e => e.text === t))) return false; G.state = 'play'; interact({ kind: 'sign', def: { text: t } }); const q = boxes(); return q.length && q.every(l => l[1].length > 20); }); }));
  check('no sign anywhere falls back to "..."', await ev(() => { fresh(); setFlag('beach_story'); return Object.values(MAPS).flatMap(m => m.ents).filter(e => e.t === 'sign').filter(e => { G.state = 'play'; interact({ kind: 'sign', def: e }); return boxes().some(l => l[1] === '...'); }).map(e => e.text); }).then(r => r.length === 0));
  const talk = await ev(allTalk), menus = await ev(allMenus);
  const badTalk = talk.filter(l => KEY.test(l[2])), badMenu = menus.filter(t => KEY.test(t.s));
  check(`a touch device never sees a keyboard key in dialogue (${talk.length} boxes)`, talk.length > 300 && !badTalk.length, badTalk);
  check(`...or in a menu, card, option or arena screen (${menus.length} strings)`, menus.length > 300 && !badMenu.length, badMenu.map(t => t.id + ': ' + t.s));
  check('...it sees its own buttons instead', ['press SWING to buy', 'press RUNE,', 'Press DASH', 'with HORN', 'SWING swings me, THROW throws me. GEAR pauses.', 'Tap the ✕ up top'].every(w => talk.some(l => l[2].includes(w))) && ['OPTIONS', 'Tap to choose', 'DASH: dash through foes', 'Tap to continue'].every(w => menus.some(t => t.s === w)));
  check('with a controller on the tablet it names the controller\'s buttons', await ev(() => { PAD.on = true; const r = [forTouch('Walk up to a table and press Z to buy.'), forTouch('Blow it with V.'), BTN.a, forTouch('OPTIONS (C)')]; PAD.on = false; return r; }).then(r => /press A to buy/.test(r[0]) && r[1] === 'Blow it with Y.' && r[2] === 'A' && r[3] === 'OPTIONS'));
  check('every character has a letter in the font (the ✕ too)', await ev(() => { const s = JSON.stringify([STORY, JON, ITEMS, TABLETS, TOUCH_WORDS]); return [...new Set(s)].filter(c => !PF.map.get(c) && !'\\{}'.includes(c)); }).then(r => !r.length || (console.log('    no glyph:', r), false)));

  // the Bag, with everything in it
  const bag = await ev(() => {
    fresh(); at('home', 5, 5); fullPack(); G.state = 'menu'; G.menuPage = 5; G.bagSel = 0; G.bagTop = 0;
    const list = bagEntries(), name = e => (CONSUMABLES[e.id] || CHARMS[e.id]).name, seen = () => { const d = drawn(); return { names: list.map(name).filter(n => d.some(t => t.s.includes(n))), low: Math.max(...d.filter(t => list.some(e => t.s.includes(name(e)))).map(t => t.y)) }; };
    const tap = (x, y) => { G.tapX = x / 256; G.tapY = y / 224; return tapMenu(); };
    const r = { n: list.length, first: seen() };
    for (let i = 0; i < list.length - 1; i++) { edge.down = true; updateBagPage(); edge.down = false; }
    r.sel = G.bagSel; r.last = seen(); r.lastName = name(list[list.length - 1]); r.top = G.bagTop;
    G.save.charm = null; tap(100, 66); r.tapped = G.save.charm; r.wanted = list[r.top].id; r.topAfter = bagTop(list.length);
    tap(220, 46); r.up = G.bagTop; tap(128, 183); r.down = G.bagTop; tap(128, 183); r.menuStays = G.state === 'menu';
    return r;
  });
  check('the Bag scrolls: ten things, five at a time, down to the last one', bag.n === 10 && bag.first.names.length === 5 && bag.sel === 9 && bag.last.names.length === 5 && bag.last.names.includes(bag.lastName) && bag.last.low < 180, bag);
  check('...a tap picks the row under the finger, and the list stays put', bag.tapped === bag.wanted && bag.topAfter === bag.top, bag);
  check('...and "more" pages up and down by touch', bag.up === 0 && bag.down === 5 && bag.menuStays, bag);

  // ---------------- nothing is cut off ----------------
  check('no pop-up line of Jon\'s is longer than his bubble', await ev(() => {
    fresh(); G.save.deeds = { deaths: 123, combo: 99, kills: 12340, lake: 456, seconds: 9e5 }; G.save.rushBest = 100;
    const all = [...Object.entries(JON).flatMap(([k, v]) => (Array.isArray(v) ? v : Object.values(v)).map(s => [k, s])), ...JON_COMPLIMENTS.map(s => ['compliment', s]), ...MEMORIES.map(m => [m.id, m.line()])];
    return all.filter(([, s]) => wrap(s, 150).length > 3);
  }).then(r => !r.length || (console.log('   ', r), false)));
  const wide = menus.filter(t => !/^(credits|duel|game over)/.test(t.id) && (t.l < 9 || t.r > 247 || t.y > 216));
  check('no menu string runs out of its panel', !wide.length, wide);
  check('bag messages and charm notes fit', await ev(() => [...Object.values(CONSUMABLES).map(c => c.text)].every(s => textWidth(s) <= 224) && Object.values(CHARMS).every(c => textWidth(c.desc) <= 190)));
  check('the quest always fits its three lines, at every step of the story', await ev(() => {
    fresh(); G.mapId = 'overworld'; const bad = [], look = () => { const q = forTouch(objective()); if (wrap(q, 216).length > 3 || !q) bad.push(q); return q; }, seen = new Set();
    for (const f of ['', 'exchanged', 'forest_arrival', 'giant_woke', 'log_chopped', 'met_astrid', 'd1done', 'd2done', 'credits_seen', 'sven_done', 'bjarne_done', 'lion_done', 'riddle_done', 'baron_met']) { if (f) setFlag(f); seen.add(look()); if (f === 'log_chopped') { G.save.items.homing = true; seen.add(look()); } if (f === 'd1done') { G.save.items.mend = true; seen.add(look()); G.save.items.dash = true; seen.add(look()); } if (f === 'credits_seen') { setFlag('got:ship'); look(); } if (f === 'sven_done') { setFlag('got:sheet'); look(); } }
    for (const t in TABLETS) setFlag('got:' + t); seen.add(look());
    return { bad, n: seen.size, last: look() };
  }).then(r => (!r.bad.length && r.n >= 14 && /every page and every quest/.test(r.last)) || (console.log('   ', r), false)));
  check('the Trophy Wall fits above its line, and the last trophy can be tapped', await ev(() => { fresh(); at('home', 5, 5); G.state = 'menu'; G.menuPage = 6; const d = drawn(), rows = Math.ceil(TROPHIES.length / 2), last = TROPHIES[rows - 1], t = d.find(q => q.s === (last.short || last.name)); G.tapX = 60 / 256; G.tapY = (t.y - 3) / 224; tapMenu(); return t.y < 186 && G.wallSel === rows - 1; }));
  check('the arena shows a whole late-run build', await ev(() => { fresh(); startArena(); G.talk = null; A.owned = Object.fromEntries(ARENA_CARDS.map(c => [c.id, c.max])); return ['arenapause', 'arenaover'].every(s => { G.state = s; const d = drawn(), all = d.map(t => t.s).join(' '); return ARENA_CARDS.every(c => all.includes(c.name)) && d.every(t => t.y <= 210) && Math.max(...d.filter(t => t.s.includes('Infinity') || t.s.includes('Rune Shield')).map(t => t.y)) < 197; }); }));
  check('a big deeds line stays on the map page', await ev(() => { fresh(); at('overworld', 5, 24); G.save.deeds = { kills: 9999, combo: 99, deaths: 99, seconds: 59940 }; G.state = 'menu'; G.menuPage = 2; const d = drawn().filter(t => /^Chops/.test(t.s)); return d.length === 1 && d[0].r <= 244; }));
  check('Jon never says the same line twice running, and long lines stay up longer', await ev(() => { fresh(); let prev = '', ok = true; for (let i = 0; i < 60; i++) { jonSay('trophy', { force: true }); if (JT.line === prev) ok = false; prev = JT.line; } jonSay('x', { force: true, line: 'a'.repeat(80) }); return ok && JT.t > 6; }));

  // ---------------- Owen's words ----------------
  const page = n => TRANSCRIPT.split(/^## Page /m).find(s => s.startsWith(n + ' ')).split('\n').slice(1).join('\n').split('\nNotes:')[0].trim();
  const beach = await ev(() => STORY_ORIG.beach_story);
  check('beach_story is Owen\'s page 3, word for word', beach.slice(0, 7).map(l => l[1]).join(' ') === page(3) && beach.every(l => l[0] === 'Owen'), beach);
  check('...ending with a line from his page 1', page(1).includes(beach[7][1]) && beach.length === 8);
  const g = await ev(() => giantIntroLines().filter(l => l[0] === '').map(l => l[1]));
  check('page 6: the giant is described in his words', page(6).includes(g.slice(0, 3).join(' ')), g);
  check('page 2: "Get going to where exactly?" ... "Norway!"', await ev(() => { const s = STORY.plaque.map(l => l.join(': ')); return s[0] === 'Jon: TA DA!' && s.includes('Owen: Get going to where exactly?') && s.includes('Jon: TO... (dramatic pause...) Norway!'); }));
  check('the beach sign tells it once, on notebook paper', await ev(() => {
    fresh(); at('overworld', 40, 36); const sign = { kind: 'sign', def: { text: 'sign_beach' } };
    interact(sign); const paper = [G.talk.paper]; nextLine(); paper.push(G.talk && G.talk.paper); const first = boxes().length, told = flag('beach_story'), kept = !!readSave().flags.beach_story;
    interact(sign); const again = boxes().length; return paper.every(Boolean) && first === 8 && told && kept && again === 1;
  }));
  check('OWEN\'S SCRIPT lists it, the giant\'s page and the poster, and editing the poster changes it', await ev(() => { SCRIPT.edits.poster = [{ who: '', text: 'My poster now, with real words.' }]; applyEdits(); fresh(); interact({ kind: 'sign', def: MAPS.home.ents.find(e => e.t === 'sign') }); const said = G.talk.cur[1], paper = G.talk.paper; delete SCRIPT.edits.poster; applyEdits(); return ['beach_story', 'giant_intro', 'poster'].every(k => SCENE_ORDER.includes(k)) && said === 'My poster now, with real words.' && paper; }));

  // ---------------- an October save, and doing things in Owen's order ----------------
  const oct = await ev(() => {
    fresh(); const s = newSave(); Object.assign(s, { map: 'overworld', x: 28 * 16 + 8, y: 6 * 16 + 8, hp: 6 }); Object.assign(s.flags, { met_astrid: true, exchanged: true, forest_arrival: true, 'seen:2,0': true, log_chopped: true, 'tile:overworld:31,5:s': true, 'tile:overworld:31,6:s': true });
    localStorage.setItem(SAVE_KEY, JSON.stringify(s)); continueGame(); G.talk = null; at('overworld', 40, 9);
    const said = boxes().map(l => l[1]).concat(boxes().map(l => l[1])); G.state = 'play'; const elf = G.ents.some(e => e.kind === 'elf'); at('cavern', 23, 50);
    return { said, elf, page9: flag('page9'), page10: flag('page10'), lead: G.ents.some(e => e.kind === 'elf' && e.showing), chilly: G.ents.some(e => e.kind === 'deadchilly') };
  });
  const back = await ev(() => {
    fresh(); const s = newSave(); Object.assign(s, { map: 'overworld', x: 28 * 16 + 8, y: 6 * 16 + 8, hp: 6 }); Object.assign(s.flags, { met_astrid: true, exchanged: true, forest_arrival: true, log_chopped: true, 'tile:overworld:31,5:s': true, 'tile:overworld:31,6:s': true });
    localStorage.setItem(SAVE_KEY, JSON.stringify(s)); continueGame(); G.talk = null; G.state = 'play'; at('overworld', 28, 6);
    return { log: tile(31, 5), chopped: flag('log_chopped'), ent: G.ents.some(e => e.kind === 'log') };
  });
  check("an October save that never went past the log gets the log back, so Owen's giant pages can be played", back.log === 'o' && !back.chopped && back.ent, back);
  check('an October save (log chopped, no giant) gets page 9', oct.page9 && oct.said.some(s => /five star hotel and a cathedral/.test(s)), oct);
  check('...then page 10, the elf, and "dead Chilly" in the lobby', oct.page10 && oct.elf && oct.said.some(s => /lawn chair/.test(s)) && oct.lead && oct.chilly, oct);
  check('subway first, as on his page 5: the quest follows him, and Astrid still greets him after the palace', await ev(() => {
    fresh(); G.mapId = 'overworld'; const start = objective(); setFlag('exchanged'); const taxi = objective(); setFlag('forest_arrival'); const log = objective(); setFlag('log_chopped'); setFlag('d1done'); const back = objective();
    const said = npcLines('astrid').map(l => l[1]).join(' '); G.afterTalk = null;
    return /Astrid/.test(start) && /taxi/.test(taxi) && /20 kroner/.test(taxi) && /trudge east/i.test(log) && !/walk/.test(log) && /Astrid/.test(back) && /already wrecked/.test(said) && !/PALACE of ice|throne at the top/.test(said) && !flag('chapter_card:2');
  }));
  check('after the palace Astrid mentions the healing rune, until he has it', await ev(() => { fresh(); setFlag('met_astrid'); setFlag('d1done'); const all = () => npcLines('astrid').map(l => l[1]).join(' '); const a = all(); G.save.items.thunder = true; const c = all(); G.save.items.mend = true; const d = all(); return /healing rune/.test(a) && /heard the thunder/.test(a) && /healing rune/.test(c) && /^The Thunder Rune!/.test(c) && !/healing rune/.test(d); }));
  check('the bench is only there once the palace has fallen', await ev(() => { fresh(); at('overworld', 24, 36); const before = G.ents.some(e => e.kind === 'cargo'); setFlag('d1done'); at('overworld', 24, 36); const e = G.ents.find(o => o.kind === 'cargo'); if (before || !e) return false; interact(e); return G.talk.cur[1] === STORY.cargo_open[0][1]; }));
  check('resting at a runestone waits for a slow reader', await ev(() => { fresh(); at('overworld', 20, 34); setFlag('forest_arrival'); const e = { kind: 'runestone', x: G.player.x, y: G.player.y }; interact(e); G.t += 40; boxes(); G.t += 3; interact(e); return /rest against the runestone/.test(G.talk.cur[1]); }));
  await ctx.close();

  // ---------------- with a keyboard, nothing changed ----------------
  ({ ctx, pg, ev } = await open(false));
  const kt = await ev(allTalk), km = await ev(allMenus);
  check('with a keyboard the words still name the keys', ['press Z to buy', 'press C,', 'Press Shift (or F)', 'with V.', 'Z swings me, X throws me. Enter pauses.', 'under the screen'].every(w => kt.some(l => l[2].includes(w))) && ['OPTIONS (C)', 'Z: choose', 'Shift/F: dash through foes'].every(w => km.some(t => t.s === w)));
  const kw = km.filter(t => !/^(credits|duel|game over)/.test(t.id) && (t.l < 9 || t.r > 247 || t.y > 216));
  check('...and fit their panels too', !kw.length, kw);
  await ctx.close();

  console.log('errors:', JSON.stringify(errs));
  console.log('FAILS:', fails + errs.length);
  await b.close();
  process.exit(fails + errs.length ? 1 : 0);
})();
