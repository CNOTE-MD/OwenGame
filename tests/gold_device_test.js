// Gold: the things that would hurt on Owen's iPad. Sound on the first tap, leaving the app, erasing by
// accident, weak Wi-Fi, damaged saves, words typed in OWEN'S SCRIPT, and the way back to the title.
// Run: NODE_PATH=$(npm root -g) node tests/gold_device_test.js
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), http = require('http');
const WEB = path.resolve(__dirname, '../web'), FILE = 'file://' + path.join(WEB, 'index.html');
(async () => {
  let fails = 0; const errs = [];
  const check = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) { fails++; if (x !== undefined) console.log('   ', JSON.stringify(x)); } };
  const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  const open = async (o = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, ...o });
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
    if (!o.keepFonts) await pg.route(/fonts\.g/, r => r.abort());
    await pg.goto(FILE); await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title');
    const scr = await pg.evaluate(() => { const r = document.querySelector('.screen').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    return { ctx, pg, ev: (f, a) => pg.evaluate(f, a), wait: ms => pg.waitForTimeout(ms), tap: (x, y) => pg.touchscreen.tap(scr.x + scr.w * x / 256, scr.y + scr.h * y / 224) };
  };
  const START = () => { G.mode = 'story'; G.save = newSave(); applyJonPerks(); G.save.trophies = Object.fromEntries(TROPHIES.map(t => [t.id, true])); G.player = makePlayer(); G.jon = makeJon(); for (const f of ['met_astrid', 'hint:move', 'hint:look', 'hint:chop', 'hint:gear', 'chapter_card:1', 'jonarea:overworld']) setFlag(f); G.state = 'play'; loadMap('overworld', 20 * 16 + 8, 36 * 16 + 8); G.ents = G.ents.filter(e => !e.enemy); G.talk = null; G.state = 'play'; writeSave(); };

  await Promise.all([
    (async () => { // ---- sound and leaving ----
      const { ctx, pg, ev, wait, tap } = await open();
      await tap(128, 60); await wait(150);
      check('sound is running after the very first tap', await ev(() => Sound.ac && Sound.ac.state === 'running'), await ev(() => Sound.ac && Sound.ac.state));
      await ev(START);
      await ev(() => { G.player.x += 40; G.save.kr = 77; setFlag('gold_probe'); window.dispatchEvent(new Event('pagehide')); });
      const s = await ev(() => JSON.parse(localStorage.getItem(SAVE_KEY)));
      check('leaving the app keeps money and progress since the last save, at the last save\'s spot', s.kr === 77 && s.flags.gold_probe && s.x === 20 * 16 + 8, { kr: s.kr, x: s.x });
      await ev(() => { G.mode = 'arena'; G.save.kr = 1; quickSave(); G.mode = 'story'; });
      check('an Arena run never touches the story save', (await ev(() => JSON.parse(localStorage.getItem(SAVE_KEY)).kr)) === 77);
      await ev(() => { stick.active = true; stick.x = 1; window.dispatchEvent(new Event('blur')); });
      check('losing the window lets go of the stick', await ev(() => !stick.active && stick.x === 0));
      check('the iPad never asks for the browser\'s own full screen (a downward drag would close it)', await ev(() => { let asked = false; document.documentElement.requestFullscreen = () => { asked = true; return Promise.resolve(); }; enterTheater(); return !asked && document.body.classList.contains('theater'); }));
      await ev(() => { G.save.x = 0; G.save.kr = 0; G.state = 'play'; quickSave(); });
      check('a new game that has not saved yet cannot overwrite the old save', (await ev(() => JSON.parse(localStorage.getItem(SAVE_KEY)).kr)) === 77);
      await ev(() => { G.save.x = 328; G.opt = null; G.state = 'menu'; G.menuPage = 0; openOptions(); });
      await wait(80); await ev(() => render()); await pg.screenshot({ path: (process.env.SHOTS || '/tmp') + '/gold_options.png' });
      await tap(120, 57 + 8 * 14 - 4); await wait(120);
      check('OPTIONS has "Save and quit", which returns to the title with CONTINUE on it', await ev(() => G.state === 'title' && !G.opt && titleOptions()[0].id === 'continue'));
      await ctx.close();
    })(),
    (async () => { // ---- erasing ----
      const { ctx, pg, ev, wait, tap } = await open();
      await ev(START); await ev(() => { G.save.kr = 55; writeSave(); G.state = 'title'; G.titleOpts = null; G.menuSel = 0; }); await wait(80);
      const NEW = 222 - (14 + 4 * 13) - 12 + 5 + 13 + 6;
      await tap(128, NEW); await wait(60); await tap(128, NEW); await wait(150);
      check('a double tap on NEW GAME does not erase anything', await ev(() => G.state === 'title' && G.confirmErase && readSave().kr === 55), await ev(() => G.state));
      await ev(() => render()); await pg.screenshot({ path: (process.env.SHOTS || '/tmp') + '/gold_erase.png' });
      await tap(128, 40); await wait(100);
      check('a tap anywhere else calls it off', await ev(() => !G.confirmErase));
      await tap(128, NEW); await wait(1000); await tap(128, NEW); await wait(150);
      check('asking, waiting, then choosing it again starts a new game, and the old save is still there until the new one saves', await ev(() => G.state !== 'title' && readSave().kr === 55));
      // ---- the title screen owns nobody's progress ----
      const mode = await ev(async START => { eval('(' + START + ')()'); const step = () => new Promise(r => setTimeout(r, 40)); const kr = () => [readSave().kr, readSave().map, readSave().diff]; const out = {};
        G.save.kr = 321; writeSave(); G.state = 'title'; startArena(); await step(); leaveArena(); await step(); setDifficulty('easy'); await step(); out.arena = kr();
        startArena(); await step(); out.again = G.mode === 'arena' && !!G.player && G.player.hp > 0; leaveArena(); await step();
        continueGame(); await step(); out.cont = G.save.kr; openOptions(); quitToTitle(); await step(); setDifficulty('normal'); await step(); out.quit = kr();
        newGame(); await step(); G.talk = null; G.state = 'play'; quitToTitle(); setDifficulty('easy'); await step(); out.bedroom = kr(); return out; }, START.toString());
      check('MODE on the title never replaces the story save: after the Arena, after quitting, after a new game left in the bedroom', ['arena', 'quit', 'bedroom'].every(k => mode[k][0] === 321 && mode[k][1] === 'overworld') && mode.again && mode.cont === 321, mode);
      check('...and it does change the mode of the game CONTINUE opens', mode.arena[2] === 'easy' && mode.quit[2] === 'normal', mode);
      check('saving while falling into a pit keeps the last safe spot', await ev(() => { continueGame(); G.talk = null; const x = G.save.x; writeSave(); const safe = readSave().x; G.player.x += 50; G.player.falling = 0.4; writeSave(); const r = readSave().x === safe; G.player.falling = 0; return r; }));
      // ---- damaged saves ----
      const bad = await ev(() => { const good = { map: 'overworld', x: 328, y: 584, maxHp: 6, hp: 6, kr: 9, flags: { met_astrid: true } }; const out = [];
        for (const [n, m] of [['flags', { flags: null }], ['map', { map: 'nowhere' }], ['spot', { x: 99999 }], ['perks', { jon: { lvl: 2, xp: 0 } }], ['number', { kr: 'lots' }], ['items', { items: null }]]) { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...good, ...m })); let r; try { continueGame(); r = !!G.map && G.state !== 'title' && !blocked(G.player.x, G.player.y, 5, 'player', G.player); } catch (e) { r = e.message; } if (r !== true) out.push([n, r]); }
        localStorage.setItem(SAVE_KEY, '{oops'); if (readSave() !== null) out.push(['broken text', 'read']); return out; });
      check('a damaged save still opens, on solid ground', bad.length === 0, bad);
      check('storage that refuses to save says so once', await ev(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('full'); }; G.noStore = false; G.banner = ''; writeSave(); Storage.prototype.setItem = real; return /NOT SAVING/.test(G.banner); }));
      // ---- jukebox by finger ----
      const juke = await ev(() => { G.state = 'menu'; G.menuPage = 3; G.jukeTop = 0; G.jukeSel = 0; const n = jukeList().length, hit = new Set(), at = (x, y) => { G.tapX = x / 256; G.tapY = y / 224; tapMenu(); }; let wrong = 0;
        for (let p = 0; p < 4; p++) { const top = jukeTop(n); for (let r = 0; r < Math.min(JUKE_ROWS, n); r++) { at(80, 53 + r * 10); if (G.jukeSel !== top + r || jukeTop(n) !== top) wrong++; hit.add(G.jukeSel); } at(220, 196); } G.state = 'play'; G.jukebox = null; return { n, hit: hit.size, wrong }; });
      check('every Jukebox song can be tapped, and the row tapped is the one picked', juke.hit === juke.n && juke.wrong === 0, juke);
      await ctx.close();
    })(),
    (async () => { // ---- OWEN'S SCRIPT ----
      const { ctx, pg, ev, wait } = await open();
      await ev(START); await ev(() => openScript('ch4')); await pg.tap('#ch4-new'); await pg.fill('.pt', 'The forge door opened and it was HOT.');
      await pg.tap('#ch4-new'); await wait(50);
      check('words on a Chapter 4 page survive "+ New page"', await ev(() => [...document.querySelectorAll('.pt')].some(t => /it was HOT/.test(t.value)) && document.querySelectorAll('.page').length === 2));
      await pg.tap('#tab-scenes'); await pg.tap('#tab-ch4'); await wait(50);
      check('...and changing tabs, which also clears away the empty page', await ev(() => document.querySelectorAll('.page').length === 1 && /it was HOT/.test(document.querySelector('.pt').value)));
      await pg.fill('.pt', 'Lava. Everywhere.'); await pg.tap('#st-close'); await pg.reload(); await pg.waitForFunction(() => typeof SCRIPT !== 'undefined');
      check('...and Close, and reopening the game, without ever pressing Save', await ev(() => SCRIPT.ch4.length === 1 && SCRIPT.ch4[0].lines[0].text === 'Lava. Everywhere.'));
      await ev(START); await ev(() => { openScript('scenes'); [...document.querySelectorAll('.scene')].find(x => x.dataset.id === 'lars').click(); });
      await pg.fill('#txt-0', 'Fish! Fresh fish!'); await pg.tap('#st-back'); await wait(80);
      check('a scene edit survives going back to the list', await ev(() => STORY.lars[0][1] === 'Fish! Fresh fish!' && SCRIPT.sel === null));
      await ev(() => [...document.querySelectorAll('.scene')].find(x => x.dataset.id === 'sven_quest').click()); await pg.tap('#st-back'); await wait(50);
      check('only looking at a scene does not mark it as edited', await ev(() => !SCRIPT.edits.sven_quest));
      await ev(() => [...document.querySelectorAll('.scene')].find(x => x.dataset.id === 'ingrid').click()); await pg.fill('#txt-0', 'Shh. The fish hear you.'); await pg.tap('#st-add'); await pg.tap('#st-back'); await wait(80);
      check('a scene edit followed by "+ Add a line" is kept too', await ev(() => STORY.ingrid[0][1] === 'Shh. The fish hear you.'));
      await ev(() => openScript('ch4')); await pg.tap('#ch4-new'); await ev(() => leavingApp()); await pg.fill('.page:last-of-type .pt', 'Back from a nap.'); await pg.tap('#st-close'); await wait(50);
      check('a new page survives the iPad sleeping before the first word', await ev(() => SCRIPT.ch4.some(p => p.lines[0].text === 'Back from a nap.')));
      const type = await ev(() => { openScript('ch4'); const t = document.querySelector('.pt'); t.focus(); t.value = 'half a wor'; t.dispatchEvent(new Event('input', { bubbles: true })); renderScript(); return document.activeElement === t && t.isConnected; });
      check('a redraw from elsewhere never interrupts typing', type);
      await ctx.close();
    })(),
    (async () => { // ---- weak Wi-Fi ----
      const ctx = await b.newContext({ viewport: { width: 800, height: 700 } }), pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message));
      await pg.route(/fonts\.g/, () => {});                       // connects, never answers
      const t = Date.now(); await pg.goto(FILE, { waitUntil: 'commit' });
      const ok = await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title' && G.t > 0.1, null, { timeout: 8000 }).then(() => true).catch(() => false);
      check('the game starts even when the font server never answers', ok, Date.now() - t);
      await ctx.close();
      let hang = false; const srv = http.createServer((q, s) => { if (hang) return; const f = path.join(WEB, q.url.split('?')[0].replace(/^\/+/, '') || 'index.html'); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] }); fs.createReadStream(f).pipe(s); });
      await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://localhost:${srv.address().port}/index.html`;
      const c2 = await b.newContext(), p2 = await c2.newPage(); await p2.route(/fonts\.g/, r => r.abort());
      await p2.goto(url); await p2.evaluate(() => navigator.serviceWorker.ready); await p2.reload(); await p2.waitForFunction(() => !!navigator.serviceWorker.controller); await p2.waitForTimeout(400);
      hang = true; await p2.goto(url, { waitUntil: 'commit', timeout: 12000 }).catch(() => {});
      check('Wi-Fi that connects but never answers falls back to the kept copy', await p2.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title', null, { timeout: 9000 }).then(() => true).catch(() => false));
      await c2.close(); srv.close(); srv.closeAllConnections && srv.closeAllConnections();
    })(),
  ]);
  console.log('errors:', errs); console.log('FAILS:', fails);
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
