// The Yule touch: Jon's hat, the straw goat with a present, GOD JUL! on the title. Dec 20 to Jan 6 only.
// Run: NODE_PATH=$(npm root -g) node tests/yule_test.js
const { chromium } = require('playwright');
const path = require('path');
const PAGE = 'file://' + path.resolve(__dirname, '../web/index.html');
(async () => {
  const b = await chromium.launch();
  const errs = []; let fails = 0;
  const check = (name, ok, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 600)); } };
  const open = async (query, clock) => {
    const pg = await b.newPage();
    pg.on('pageerror', e => errs.push('pageerror ' + e.message));
    pg.on('console', m => { if (m.type() === 'error' && !/fonts|net::|ERR_|manifest/i.test(m.text())) errs.push(m.text()); });
    if (clock) await pg.clock.setFixedTime(new Date(clock));
    await pg.goto(PAGE + query); await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title');
    await pg.evaluate(() => {
      runFrame = () => {};   // the test steps the game itself
      window.start = () => { G.mode = 'story'; G.save = newSave(); applyJonPerks(); G.player = makePlayer(); G.jon = makeJon(); G.talk = null; G.state = 'play'; for (const f of ['met_astrid', 'jonarea:village']) setFlag(f); loadMap('overworld', 10 * 16 + 8, 24 * 16 + 8); };
      window.boxes = () => { const out = []; let n = 0; while (G.state === 'talk' && n++ < 50) { out.push(G.talk.cur[1]); nextLine(); } return out; };
      // the title's words and boxes, with where they land
      window.title = () => { const rt = text, rp = drawPanel, t = [], p = []; text = function (s, x, y, c, a, sh, k = 1) { const w = textWidth(s, k), l = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x; t.push({ s: String(s), l: l - 1, r: l + w + 1, top: y - 7 * k - 1, bottom: y + 2 * k }); return rt.apply(this, arguments); }; drawPanel = function (x, y, w, h) { p.push({ l: x, r: x + w, top: y, bottom: y + h }); return rp.apply(this, arguments); }; try { G.state = 'title'; G.titleOpts = null; render(); } finally { text = rt; drawPanel = rp; } return { t, p }; };
    });
    return { pg, ev: (f, a) => pg.evaluate(f, a) };
  };

  // the dates, on the player's own clock
  for (const [day, want] of [['2026-12-19T23:00', false], ['2026-12-20T09:00', true], ['2026-12-25T09:00', true], ['2027-01-06T21:00', true], ['2027-01-07T00:10', false], ['2027-07-01T12:00', false]]) {
    const { pg, ev } = await open('', day);
    check(`${day.slice(0, 10)}: ${want ? 'Yule' : 'an ordinary day'}`, await ev(() => { start(); return [YULE, G.ents.some(e => e.kind === 'yulegoat'), title().t.some(q => q.s === 'GOD JUL!')]; }).then(r => r.every(v => v === want)));
    await pg.close();
  }
  let { pg, ev } = await open('?yule=0');
  check('?yule=0 turns it off on any day', await ev(() => { start(); return !YULE && !G.ents.some(e => e.kind === 'yulegoat') && !STORY.yule_goat; }));
  await pg.close();

  ({ pg, ev } = await open('?yule=1', '2027-07-01T12:00'));
  check('?yule=1 turns it on on any day', await ev(() => YULE));
  // the title, with and without a save, with Owen's photo up and an arena best
  const over = (a, q) => a.l < q.r && q.l < a.r && a.top < q.bottom && q.top < a.bottom;
  for (const state of ['no save', 'a save to continue', 'a save, a photo and an arena best']) {
    const r = await ev(async st => {
      if (st === 'no save') localStorage.clear(); else { start(); writeSave(); }
      if (/photo/.test(st)) { const c = document.createElement('canvas'); c.width = 80; c.height = 100; const img = new Image(); img.src = c.toDataURL(); await img.decode(); NOTEBOOK.slots.title = { assetId: 'x', img }; }
      G.titleBest = /best/.test(st) ? 12 : 0; const q = title(); q.photo = !!slotImage('title'); NOTEBOOK.slots = {}; return q;
    }, state);
    const jul = r.t.find(q => q.s === 'GOD JUL!');
    const photo = { l: 30 - 26, r: 30 + 28, top: 190 - 34, bottom: 224 };
    check(`title, ${state}: GOD JUL! touches nothing`, !!jul && r.p.length === 1 && !over(jul, r.p[0]) && !r.t.some(q => q !== jul && over(jul, q)) && !over(jul, photo) && r.t.some(q => q.s === 'CONTINUE') === (state !== 'no save') && r.photo === /photo/.test(state), r);
  }
  // the hat: every pixel where Jon's faces differ is his face; the hat may cover none of them, upright, in the small or the big picture
  const hat = await ev(() => {
    start(); const names = ['jon', 'jon_blink', 'jon_excited', 'jon_worried', 'jon_sleepy'].filter(k => SPR[k]);
    const shot = f => { ctx.setTransform(1, 0, 0, 1, 0, 0); R(0, 0, VW, VH, '#123456'); f(); return ctx.getImageData(0, 0, VW, VH).data; }, diff = (a, b, i) => a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2];
    const n = { face: 0, hat: 0, covered: 0, names: names.length };
    const plain = k => () => { const im = SPR[k]; ctx.save(); ctx.translate(100, 100); ctx.scale(2, 2); ctx.drawImage(im, -im.width / 2 + 1, -im.height / 2); ctx.restore(); };
    const bare = names.map(k => shot(plain(k))), worn = shot(() => { ctx.save(); ctx.translate(100, 100); ctx.scale(2, 2); drawJonSprite(0, 0, 0, false, null); ctx.restore(); });
    for (let i = 0; i < worn.length; i += 4) { const face = bare.some(d => diff(d, bare[0], i)), h = diff(worn, bare[0], i); if (face) n.face++; if (h) n.hat++; if (face && h) n.covered++; }
    return n;
  });
  check('Jon wears the hat, and it never covers his face', hat.names >= 4 && hat.face > 20 && hat.hat > 60 && hat.covered === 0, hat);
  // the goat and its present
  const gift = await ev(() => {
    localStorage.clear(); start(); const g = G.ents.find(e => e.kind === 'yulegoat'), kr = G.save.kr, r = { spot: tile(10, 23), solid: SOLID.has(tile(10, 23)) };
    interact(g); r.first = boxes(); r.kr = G.save.kr - kr; r.fish = G.save.bag.salmon; r.saved = !!readSave().flags.yule_gift && readSave().kr === G.save.kr;
    interact(g); r.again = boxes(); r.kr2 = G.save.kr - kr; r.fish2 = G.save.bag.salmon;
    continueGame(); G.talk = null; G.state = 'play'; loadMap('overworld', 10 * 16 + 8, 24 * 16 + 8); interact(G.ents.find(e => e.kind === 'yulegoat')); boxes(); r.kr3 = G.save.kr - kr; return r;
  });
  check('the goat stands on open ground in Fjordvik and gives 24 kroner and a salmon', !gift.solid && gift.first.length === 3 && gift.kr === 24 && gift.fish === 1, gift);
  check('...once: saved at once, not again on a second talk or after a reload', gift.saved && gift.kr2 === 24 && gift.fish2 === 1 && gift.kr3 === 24 && /pleased with itself/.test(gift.again[0]), gift);
  check('nothing but the goat reads it: the quest and trophies are unchanged', await ev(() => !SCENE_ORDER.some(k => /yule/.test(k)) && !TROPHIES.some(t => /yule/i.test(t.ok.toString() + t.id)) && !/yule/i.test(objective.toString())));
  await pg.close();

  console.log('errors:', JSON.stringify(errs));
  console.log('FAILS:', fails + errs.length);
  await b.close();
  process.exit(fails + errs.length ? 1 : 0);
})();
