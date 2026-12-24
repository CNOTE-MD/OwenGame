// Gold: at every step of the story, the compass arrow and the quest line on the GEAR page send Owen to the same place.
// Run: NODE_PATH=$(npm root -g) node tests/gold_spine_test.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(), pg = await b.newPage(); let fails = 0; const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file://' + path.resolve(__dirname, '../web/index.html')); await pg.waitForFunction(() => typeof objectiveTarget === 'function');
  const rows = await pg.evaluate(() => {
    const out = [], step = (name, f) => { f && f(); const t = objectiveTarget(); out.push({ name, arrow: t && t.label, at: t && [t.x, t.y], quest: objective() }); };
    const fresh = () => { G.mode = 'story'; G.save = newSave(); G.save.trophies = {}; G.player = makePlayer(); G.jon = makeJon(); G.state = 'play'; loadMap('overworld', 20 * 16 + 8, 36 * 16 + 8); G.talk = null; G.state = 'play'; };
    fresh(); step('landed');
    step('met Astrid', () => setFlag('met_astrid')); step('exchanged money', () => setFlag('exchanged')); step('took the taxi', () => setFlag('forest_arrival'));
    step('giant awake', () => setFlag('giant_woke')); step('past the giant', () => { setFlag('log_chopped'); setFlag('giant_done'); });
    step('at the palace', () => { setFlag('page9'); setFlag('page10'); });
    step('palace beaten', () => setFlag('d1done')); step('told about the Barrow', () => { setFlag('astrid_barrow'); setFlag('astrid_3'); });
    step('Hank freed', () => setFlag('d2done')); step('credits seen', () => setFlag('credits_seen'));
    fresh(); step('skipped Astrid, took the taxi', () => { setFlag('exchanged'); setFlag('forest_arrival'); });
    step('...and beat the palace without ever meeting them', () => { setFlag('log_chopped'); setFlag('giant_done'); setFlag('d1done'); });
    return out;
  });
  const WORDS = { Astrid: /Astrid/, Subway: /subway/i, 'The log': /log|east/i, 'Jjorvic Palace': /palace/i, Palace: /palace/i, 'Drowned Barrow': /barrow/i, "Walter's Forge": /forge/i, 'Forest Giant': /giant|club/i };
  for (const r of rows) {
    const key = r.arrow && Object.keys(WORDS).find(k => r.arrow.includes(k)), ok = r.arrow ? !!key && WORDS[key].test(r.quest) : !/Find |Go to|take the taxi/i.test(r.quest);
    console.log((ok ? 'PASS ' : 'FAIL ') + `${r.name}: arrow "${r.arrow}" · quest "${r.quest}"`); if (!ok) fails++;
  }
  console.log('errors:', errs); console.log('FAILS:', fails); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
