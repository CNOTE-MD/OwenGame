// Yule: Dec 20 to Jan 6 on the player's own clock. A hat for Jon, a straw goat in Fjordvik with one small
// present under it, and "GOD JUL!" on the title. Decoration only: nothing in the story looks at any of it.
// To see it any day (or never), add ?yule=1 (or ?yule=0) to the address.
function yuleOn(d) { const m = d.getMonth(), n = d.getDate(); return (m === 11 && n >= 20) || (m === 0 && n <= 6); }
const YULE = (() => { const f = /[?&]yule=([01])/.exec(location.search); return f ? f[1] === '1' : yuleOn(new Date()); })();
if (YULE) {
  STORY.yule_goat = [
    ['', 'A Yule goat, woven out of straw and tied up with red ribbon. Somebody tucked a present underneath.'],
    ['Jon', 'It has OUR names on it! Well. My name. And "plus Owen."'],
  ];
  STORY.yule_goat_after = [['', 'The Yule goat looks pleased with itself.'], ['Jon', 'God Jul, Señor. Do NOT let me near it. I chop things. It is straw. We would both regret it.']];
  // Jon's red nisse hat, on his head at any angle. It stops one pixel above his worried eyebrows
  const _drawJonSpriteY = drawJonSprite;
  drawJonSprite = function (x, y, spin, blink, face) {
    _drawJonSpriteY(x, y, spin, blink, face);
    ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(spin);
    R(-5, -7, 10, 1, '#0a0812'); R(-4, -7, 8, 1, '#ffffff'); R(-3, -9, 7, 2, '#c0392b'); R(-1, -11, 5, 2, '#e85a48'); R(3, -12, 3, 2, '#c0392b'); R(6, -11, 2, 2, '#ffffff');
    ctx.restore();
  };
  // the goat stands by the path below Astrid's house
  MAPS.overworld.ents.push({ t: 'yulegoat', at: [10, 23] });
  const GOAT = ['.hh........', 'h..h.......', '...hyy.....', '..yyyyy....', '..yeyyy....', '..yy.rryyyy', '...y.rryyyy', '.....yyryyy', '.....yyryyy', '.....y...y.', '.....y...y.', '.....r...r.'];
  let goat = null;
  const _makeEntY = makeEnt;
  makeEnt = function (d, x, y) { return d.t === 'yulegoat' ? { x, y, def: d, kind: 'yulegoat', solid: true, talk: true } : _makeEntY(d, x, y); };
  const _interactY = interact;
  interact = function (e) {
    if (e.kind !== 'yulegoat') return _interactY(e);
    G.player.cd = 0.2;
    if (flag('yule_gift')) return say(STORY.yule_goat_after);
    say(STORY.yule_goat, () => { setFlag('yule_gift'); G.save.kr += 24; addToBag('salmon'); writeSave(); Sound.play('item'); say([['', '24 kroner and a smoked salmon! God Jul!']], writeSave); });
  };
  const _drawThingY = drawThing;
  drawThing = function (e) {
    if (e.kind !== 'yulegoat') return _drawThingY(e);
    goat = goat || buildSprite(GOAT, { h: '#b8862a', y: '#e8c060', r: '#c0392b', e: '#20141c' });
    const x = Math.round(e.x - G.cam.x), y = Math.round(e.y - G.cam.y);
    shadowAt(x, y + 6, 1.1); spr(goat, x, y + 8);
    if (!flag('yule_gift')) { R(x + 7, y + 1, 8, 7, '#0a0812'); R(x + 8, y + 2, 6, 5, '#2f8a4a'); R(x + 10, y + 2, 2, 5, '#ffd84a'); R(x + 9, y, 4, 2, '#ffd84a'); }
  };
  const _drawTitleY = drawTitle;
  drawTitle = function () { _drawTitleY(); if (!G.confirmErase) text('GOD JUL!', VW / 2, 137, '#ff8a7a', 'center', 'outline'); };
}
