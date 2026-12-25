// Day-one patch: what the first full playthrough turned up. The boss's portal waits for his prize, a beaten
// King stays beaten, Jon's levels add up, a game over without storage, and two quest lines.
// Run: NODE_PATH=$(npm root -g) node tests/gold_patch_test.js
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(), pg = await b.newPage(); let fails = 0; const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const check = (n, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) { fails++; console.log('   ', JSON.stringify(x)); } };
  await pg.goto('file://' + path.resolve(__dirname, '../web/index.html')); await pg.waitForFunction(() => typeof G !== 'undefined' && G.state === 'title');
  await ev(() => { window.fresh = (map, tx, ty, flags = []) => { G.mode = 'story'; G.save = newSave(); applyJonPerks(); G.save.trophies = Object.fromEntries(TROPHIES.map(t => [t.id, true])); G.player = makePlayer(); G.jon = makeJon(); for (const f of ['met_astrid', 'exchanged', 'forest_arrival', 'giant_done', 'log_chopped', 'page9', 'page10', 'dead_chilly', 'intro:cavern', 'intro:king', 'intro:barrow', 'tip:pit', 'jonarea:cavern', 'jonarea:barrow', 'jonarea:overworld', 'chapter_card:2', 'chapter_card:3', ...flags]) setFlag(f); G.state = 'play'; loadMap(map, tx * 16 + 8, ty * 16 + 8); G.talk = null; G.bossCard = null; G.state = 'play'; }; });

  // ---- the way out waits for the prize ----
  for (const [map, tx, ty, clear, name] of [['cavern', 24, 10, 'clear:cavern:1,0', 'the King'], ['barrow', 24, 11, 'clear:barrow:1,0', 'Hank']]) {
    await ev(([m, x, y, c]) => fresh(m, x, y, [c, 'd1done']), [map, tx, ty, clear]);
    const s = await ev(() => { const p = G.ents.find(e => e.portal); G.player.x = p.x; G.player.y = p.y; return { prize: prizeLeft() }; }); await wait(250);
    check(`standing on ${name}'s portal does nothing while the prize is still there`, s.prize && await ev(m => G.state === 'play' && G.mapId === m, map), s);
    await ev(() => { for (const e of G.ents) if (e.kind === 'chest') e.open = true; G.ents = G.ents.filter(e => e.what !== 'container'); }); await wait(250);
    check('...and takes him out once it is picked up', await ev(() => G.state === 'warp' || G.mapId === 'overworld'));
    await pg.waitForFunction(() => G.state === 'play' || G.state === 'talk', null, { timeout: 5000 }).catch(() => {});
  }
  // ---- a beaten King stays beaten ----
  await ev(() => { fresh('cavern', 24, 9); const k = G.ents.find(e => e.type === 'king'); G.ents.push(makeEnemy('penguin', k.x + 30, k.y), makeEnemy('penguin', k.x - 30, k.y)); killEnemy(k); });
  for (let i = 0; i < 60 && await ev(() => G.state !== 'play'); i++) { await pg.keyboard.press('KeyZ'); await wait(35); }
  check('the King falls and his penguins go with him', await ev(() => flag('d1done') && !G.ents.some(e => e.enemy && e.alive)), await ev(() => G.ents.filter(e => e.alive).map(e => e.type)));
  check('...so after CONTINUE his room is still clear', await ev(() => { G.talk = null; continueGame(); return flag('clear:cavern:1,0') && !G.ents.some(e => e.type === 'king'); }));
  // ---- Jon's levels add up ----
  const lv = await ev(async () => { fresh('overworld', 20, 36); G.ents = G.ents.filter(e => !e.enemy); const d = jonData(); d.lvl = 5; d.xp = jonNeed(5) - 1; for (let i = 0; i < 3; i++) jonXP(8); const n = [d.pending]; maybeJonLevelUp(); return { n, lvl: d.lvl, xp: d.xp, pending: d.pending || 0 }; });
  check('three kills at once give one level, not three, and never a debt', lv.n[0] === 1 && lv.lvl === 6 && lv.xp >= 0 && lv.pending === 0, lv);
  check('a really big haul still gives every level it paid for', await ev(() => { G.state = 'play'; const d = jonData(); d.lvl = 1; d.pending = 0; d.xp = 0; jonXP(jonNeed(1) + jonNeed(2) + 3); let n = 0; while (d.pending && n < 9) { G.state = 'play'; maybeJonLevelUp(); n++; } return d.lvl === 3 && d.xp === 3; }));
  // ---- game over where nothing can be stored ----
  check('a game over on a device that cannot save keeps this visit\'s progress', await ev(() => { fresh('overworld', 20, 36); G.save.kr = 88; G.save.cp = { map: 'overworld', x: 328, y: 584 }; const g = Storage.prototype.getItem, s = Storage.prototype.setItem; Storage.prototype.getItem = () => { throw 0; }; Storage.prototype.setItem = () => { throw 0; }; writeSave(); G.state = 'over'; continueGame(true); const r = G.save.kr === 88 && G.mapId === 'overworld'; Storage.prototype.getItem = g; Storage.prototype.setItem = s; G.noStore = false; return r; }));
  // ---- two quest lines ----
  check('took the taxi without using the machine: the quest talks about the forest, like the arrow', await ev(() => { fresh('overworld', 20, 36); for (const f of ['exchanged', 'giant_done', 'log_chopped']) delete G.save.flags[f]; return /Muck Forest/.test(objective()) && objectiveTarget().label === 'The log'; }));
  check('already inside the Barrow: the quest is about the Barrow', await ev(() => { fresh('barrow', 24, 36, ['d1done']); return /Draugr Captain/.test(objective()); }));
  console.log('errors:', errs); console.log('FAILS:', fails); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
