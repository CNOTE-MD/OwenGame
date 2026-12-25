// State machine and main loop.

function newGame() {
  G.mode = 'story'; resetJon();
  G.save = newSave(); applyJonPerks();
  G.player = makePlayer(); G.jon = makeJon();
  const st = MAPS.home.ents.find(e => e.t === 'start').at;
  G.state = 'play';
  loadMap('home', st[0] * T + 8, st[1] * T + 8);
  say(STORY.intro, () => showChapter(1));
}
function continueGame(fromCheckpoint) {
  G.mode = 'story'; resetJon();
  G.save = forestReached(palaceDone((fromCheckpoint && G.noStore && G.mode === 'story' && G.save) || readSave() || newSave())); if (!G.save.diff) G.save.diff = defaultDiff(); applyJonPerks();
  G.player = makePlayer(); G.jon = makeJon();
  G.player.hp = G.save.maxHp;
  G.state = 'play';
  if (!G.save.x) return newGame();
  // after a game over you wake at the last runestone with the voodoo bond recharged
  if (fromCheckpoint && G.save.cp) { G.save.voodoo = true; G.save.voodoo2 = jonHas('bff'); loadMap(G.save.cp.map, G.save.cp.x, G.save.cp.y); writeSave(); return; }
  loadMap(G.save.map, G.save.x, G.save.y);
}
// saves from before this was recorded: the king's room is clear, or his Thunder Rune is in the pack, so the palace is done.
function palaceDone(s) {
  const f = s && s.flags; if (!f) return s;
  if (!f.d1done && (f['clear:cavern:1,0'] || f['chest:cv_thunder'])) f.d1done = true;
  // a save from before Owen's giant (pages 6 to 8): if it never went past the log, the log comes back so those
  // pages can be played; if it did, the giant counts as met, so pages 9 and 10 still follow
  if (f.log_chopped && !f.giant_done) {
    const past = f.d1done || f['seen:2,0'] || f['seen:3,0'] || f['intro:cavern'] || (s.map || 'overworld') !== 'overworld' || s.x > 31 * T;
    if (past) f.giant_done = true;
    else { delete f.log_chopped; delete f['tile:overworld:31,5:s']; delete f['tile:overworld:31,6:s']; }
  }
  return s;
}

// saves that walked into the forest before the muck was there: count it as arrived, so the arrow and the quest line move on
function forestReached(s) { if (!s.flags.forest_arrival && reachedForest(s.flags)) s.flags.forest_arrival = true; return s; }

function startWarp(to, dest) {
  const M = MAPS[to] || {};
  G.state = 'warp'; G.warp = { to, dest, t: 0, done: false, kind: M.dungeon || M.interior || M.dark || M.redeye ? 'iris' : 'mosaic' };
  Sound.play('door');
}
function updateWarp(dt) {
  const w = G.warp; w.t += dt;
  if (w.t > 0.35 && !w.done) {
    w.done = true;
    loadMap(w.to, w.dest[0] * T + 8, w.dest[1] * T + 8);
  }
  if (w.t > 0.7) { G.state = 'play'; writeSave(); }
}

function onEnterScreen() {
  const has = type => G.ents.some(e => e.type === type && e.alive);
  markSeen();
  if (G.mapId === 'cavern' && !flag('intro:cavern')) { setFlag('intro:cavern'); say(STORY.cavern_enter); }
  if (has('knight') && !flag('intro:knight')) { setFlag('intro:knight'); Sound.play('boss'); showBossCard('knight'); say(STORY.knight); }
  if (G.map.redeye) redeyeEnter();
  HK.axes = [];
  if (G.mapId === 'barrow' && !flag('intro:barrow')) { setFlag('intro:barrow'); say(STORY.barrow_enter, () => showChapter(3)); }
  if (has('captain') && !flag('intro:captain')) { setFlag('intro:captain'); Sound.play('boss'); showBossCard('captain'); say(STORY.captain); }
  if (has('hank')) { Sound.play('boss'); showBossCard('hank'); say(flag('intro:hank') ? [['Hank', 'TURN... BACK...']] : STORY.hank); setFlag('intro:hank'); }
  if (has('attendant') && !flag('intro:attendant')) { setFlag('intro:attendant'); showBossCard('attendant'); say(STORY.attendant); }
  if (has('giant') && G.ents.find(e => e.type === 'giant').st === 'intro') { Sound.play('boss'); showBossCard('giant'); say(flag('intro:giant') ? [['Forest Giant', 'BACK FOR MORE, TREE-CHOPPER?']] : giantIntroLines()); setFlag('intro:giant'); }
  if (has('king')) { Sound.play('boss'); showBossCard('king'); say(flag('intro:king') ? [['Penguin King', 'AK! Back for more?']] : STORY.king); setFlag('intro:king'); }
  jonBossMemory();
  // an old save can already be in the forest without the taxi ride: Owen's muck line still plays
  if (G.mapId === 'overworld' && G.scr.x === 1 && G.scr.y === 0 && G.state === 'play' && !flag('forest_arrival') && !flag('log_chopped')) { setFlag('forest_arrival'); say(STORY.forest_arrival.slice(1)); }
  if (G.mapId === 'overworld' && flag('d2done') && !flag('chapter2_banner') && G.scr.x === 0 && G.scr.y === 0) {
    setFlag('chapter2_banner'); G.banner = 'CHAPTER 3 COMPLETE'; G.bannerT = 4; Sound.play('secret'); writeSave();
    G.creditsDue = true;   // the end of what is built so far: credits roll once the banner clears
  }
  if (G.mapId === 'overworld' && flag('d1done') && !flag('chapter1_banner') && G.scr.x === 2 && G.scr.y === 0) {
    setFlag('chapter1_banner'); G.banner = STORY.chapter_done; G.bannerT = 4; Sound.play('secret'); writeSave();
  }
}

function update(dt) {
  G.t += dt;
  updateBossCard(dt);
  if (G.hitstop > 0) { G.hitstop -= dt; return; }
  G.shake = Math.max(0, G.shake - dt); G.flash = Math.max(0, G.flash - dt); G.bannerT = Math.max(0, G.bannerT - dt);
  if (G.state !== 'play') { JT.t = Math.max(0, JT.t - dt); JT.faceT = Math.max(0, JT.faceT - dt); if (G.player) G.player.swingBuf = 0; }
  if (just('mute')) Sound.muted = !Sound.muted;
  techKeys();
  if (just('music')) Music.on = !Music.on;
  switch (G.state) {
    case 'title': {
      if (!G.titleOpts) { G.titleOpts = titleOptions(); G.titleBest = arenaBest(); }
      const opts = G.titleOpts;
      if (just('up')) { G.menuSel = (G.menuSel + opts.length - 1) % opts.length; G.confirmErase = false; Sound.play('menu'); }
      if (just('down')) { G.menuSel = (G.menuSel + 1) % opts.length; G.confirmErase = false; Sound.play('menu'); }
      G.menuSel = clamp(G.menuSel, 0, opts.length - 1);
      const tapped = tappedRow(222 - (14 + opts.length * 13) - 12 + 5, 13, opts.length);
      if (tapped >= 0 ? tapped !== G.menuSel : just('tap')) { if (tapped >= 0) G.menuSel = tapped; G.confirmErase = false; }
      if (just('a') || just('menu') || tapped >= 0) {
        G.titleOpts = null;
        const o = opts[G.menuSel];
        if (o.disabled) { Sound.play('clank'); return; }
        if (o.id === 'arena') { startArena(); return; }
        if (o.id === 'mode') { setDifficulty(defaultDiff() === 'easy' ? 'normal' : 'easy'); G.titleOpts = null; return; }   // return, not break: nothing below may run on the title screen
        if (o.id === 'continue') continueGame();
        else if (o.id === 'new') {
          // a double tap is not a yes, and the old save stays until the new game first saves (after the flight)
          if (readSave() && !G.confirmErase) { G.confirmErase = true; G.confirmAt = performance.now(); Sound.play('clank'); return; }
          if (G.confirmErase && performance.now() - G.confirmAt < 900) return;
          newGame();
        }
      }
      return;
    }
    case 'talk': { const world = !G.talk || G.talk.back !== 'cutscene'; updateTalk(dt); if (world) updateFx(dt); return; }   // floating words and sparks finish instead of freezing
    case 'rhythm': updateRhythm(dt); return;
    case 'choice': updateChoice(dt); return;
    case 'credits': updateCredits(dt); return;
    case 'cutscene': return;
    case 'hold':
      G.player.hold.t -= dt;
      if (G.player.hold.t <= 0) { G.player.hold = null; G.state = 'play'; G.afterHold(); }
      return;
    case 'warp': updateWarp(dt); return;
    case 'menu':
      if (G.opt) { updateOptions(); return; }
      if (just('tap') && tapMenu()) return;
      if (just('right')) { G.menuPage = ((G.menuPage || 0) + 1) % 7; Sound.play('menu'); }
      if (just('left')) { G.menuPage = ((G.menuPage || 0) + 6) % 7; Sound.play('menu'); }
      if (G.menuPage >= 3) { if (G.menuPage === 3) updateJukebox(); else if (G.menuPage === 4) updateSpellsPage(); else if (G.menuPage === 5) updateBagPage(); else updateWall(); if (just('menu') || just('tap')) { G.state = 'play'; G.jukebox = null; Sound.play('menu'); } return; }
      if (!G.menuPage && just('b')) { toggleDifficulty(); return; }
      if (!G.menuPage && just('c')) { openOptions(); return; }
      if (just('menu') || just('a') || just('tap')) { G.state = 'play'; G.jukebox = null; Sound.play('menu'); }
      return;
    case 'over':
      if (just('a') || just('menu') || just('tap')) { continueGame(true); }
      return;
    case 'jonlevel': updateJonLevel(); return;
    case 'levelup': case 'shop': case 'arenapause': case 'arenaover': updateArenaMenus(); return;
    case 'thunder': updateThunder(dt); updateFx(dt); return;
    case 'dying': updateDying(dt); updateFx(dt); return;
  }
  // play
  if (G.trans) { updateTransition(dt); return; }
  if (just('menu')) { G.state = G.mode === 'arena' ? 'arenapause' : 'menu'; Sound.play('menu'); return; }
  const s = G.save;
  if (anySpell()) { G.runeT = (G.runeT || 0) + dt; if (G.runeT > 5) { G.runeT = 0; s.rune = Math.min(RUNE_MAX, s.rune + 1); } }
  updateClock(dt);
  if (G.player.fuel > 0) G.player.fuel -= dt;
  updatePlayer(dt);
  if (G.state !== 'play') return;
  updateGround(dt); updateShots(dt); updateFire(dt); updateIcicles(dt); deed('seconds', dt);
  updateJon(dt);
  if (G.mode === 'arena') { updateArena(dt); if (G.state !== 'play') return; }
  if (G.map.redeye) updateRedeye(dt);
  updateJonTalk(dt); jonCompliment(dt); updateTrophies(dt); updateElfWorld(dt); updateBells(dt);
  maybeJonLevelUp();
  if (G.state !== 'play') return;
  if (HK.axes.length) updateHankAxes(dt);
  for (const e of G.ents.slice()) {
    if (e.kind === 'enemy' && e.alive && e.freeze > 0) { e.freeze -= dt; e.flash = Math.max(0, e.flash - dt); }
    else if (e.kind === 'enemy' && e.alive && e.root > 0) { e.root -= dt; e.flash = Math.max(0, e.flash - dt); }
    else if (e.kind === 'enemy' && e.alive) { const nd = nightBold(e) ? dt * 1.2 : dt; if (e.slow > 0) { e.slow -= dt; updateEnemy(e, nd * 0.5); } else updateEnemy(e, nd); }
    else if (e.kind === 'pickup') updatePickup(e, dt);
    else if (e.kind === 'hazard') updateCart(e, dt);
    else if (e.kind === 'switch' || e.kind === 'log' || e.kind === 'faketree') e.cd = Math.max(0, e.cd - dt);
    if (G.state !== 'play') break;
  }
  updateFx(dt);
  if (G.state === 'play' && G.mapId === 'overworld') checkLogScene();
  if (G.state === 'play') checkScreenEdge();
}

function render() {
  syncJonCaption();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, VW, VH);
  if (G.state === 'title') return drawTitle();
  if (G.state === 'rhythm' && G.rh) return drawRhythm();
  if (G.state === 'credits' && G.credits) return drawCredits();
  if (G.state === 'cutscene' || (G.state === 'talk' && G.talk && G.talk.back === 'cutscene')) { drawCutscene(); drawTalk(); return; }
  if (G.shake > 0 && OPT.shake) ctx.setTransform(1, 0, 0, 1, Math.round(rnd(-2, 2)), Math.round(rnd(-2, 2)));
  drawMap(); drawDecorGround();
  drawIceGlints();
  const p = G.player;
  const list = G.ents.filter(e => e.kind !== 'warp' || (e.portal && !prizeLeft())).map(e => ({ y: e.y, f: () => drawThing(e) }));
  const inScene = G.state === 'talk' && !!bossUp();   // while they talk, Owen is never hidden behind the giant
  list.push({ y: inScene ? 1e6 : p.y, f: () => drawOwen(p.x - G.cam.x, p.y - G.cam.y) });
  list.push(...bigDrawList(), ...decorSorted());
  list.sort((a, b) => a.y - b.y).forEach(o => o.f());
  if (G.mode === 'arena') drawArenaWorld();
  drawHankAxes();
  if (!p.hold) drawJon();
  drawShots(); drawFire(); drawIcicles();
  drawFx();
  drawLightning();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (G.map.dungeon || G.map.dark) drawDungeonLight();
  drawAtmosphere();
  drawRedeyeOverlay();
  if (G.flash > 0) { ctx.globalAlpha = Math.min(1, G.flash * 3) * flashAlpha(); R(0, 0, VW, VH, G.flashColor || '#fff'); ctx.globalAlpha = 1; }
  if (G.mode === 'arena') drawArenaHud(); else { drawInteractPrompt(); drawHud(); drawCompass(); drawHints(); drawJonStrip(); }
  if (G.state === 'warp' && G.warp.kind !== 'iris') { ctx.globalAlpha = 0.55 * clamp(1 - Math.abs(G.warp.t - 0.35) / 0.35, 0, 1); R(0, 0, VW, VH, '#000'); ctx.globalAlpha = 1; }
  if (G.bannerT > 0) { R(0, 92, VW, 34, 'rgba(0,0,0,.8)'); text(G.banner, VW / 2, 113, '#ffd84a', 'center'); }
  if (G.photoCard && G.state === 'talk') drawPhoto(G.photoCard, 128, 82, 104, 118, -0.04);
  if (G.state === 'talk') drawTalk();
  if (G.state === 'menu') { if (G.menuPage === 6) drawWall(); else if (G.menuPage === 5) drawBagPage(); else if (G.menuPage === 4) drawSpellsPage(); else if (G.menuPage === 3) drawJukebox(); else if (G.menuPage === 2) drawMapPage(); else if (G.menuPage) drawJonPage(); else drawMenu(); drawMenuTabs(G.menuPage || 0); drawOptions(); }
  drawBossCard(); drawCombo();
  drawJonLevel(); drawLevelBurst();
  drawChapterCard(); drawToasts(); drawSkipHint();
  if (G.state === 'choice') drawChoice();
  drawArenaMenus();
  if (G.state === 'over') {
    R(0, 0, VW, VH, 'rgba(24,0,6,.86)');
    drawPanel(28, 62, 200, 108);
    text('GAME OVER', VW / 2, 92, '#ff6b6b', 'center', 'outline', 2);
    text('Even zombies need a nap.', VW / 2, 112, '#f6f0dc', 'center', true);
    drawJonSprite(VW / 2, 128, Math.sin(G.t * 2) * 0.15, false, 'worried');
    text(forTouch('Tap or press Z to continue'), VW / 2, 150, '#ffd84a', 'center', true);
    text('from your last runestone', VW / 2, 162, '#ffd84a', 'center', true);
  }
}

let last = performance.now();
G.menuSel = 0;
buildAll(); buildSnesArt(); buildAwesomeArt(); buildMagicArt(); buildGiantArt(); buildOwenArt(); buildCritterArt(); buildElfArt(); buildBarrowArt();
function frame(now) {
  try { runFrame(now); } catch (err) { console.error(err); }   // fixed 60 Hz steps; see tech.js
  requestAnimationFrame(frame);
}
requestAnimationFrame(t => { last = t; frame(t); });
// the page's own lettering (the game draws its own font): fetched after the game is running, so weak Wi-Fi never holds the game up
{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;700;800&family=Press+Start+2P&display=swap'; document.head.appendChild(l); }
window.__game = G;
