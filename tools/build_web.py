"""Assemble web/index.html from web/shell.html + web/src/*.js. Run: python3 tools/maps.py && python3 tools/build_web.py"""
import pathlib, sys
ORDER = ["maps.js", "story.js", "engine.js", "pixelfont.js", "music.js", "world.js", "actors.js", "art.js", "art2.js", "bigart.js", "redeye.js", "ch2.js", "jon.js", "snes.js", "awesome.js", "magic.js", "better.js", "giant.js", "owen.js", "sprites.js", "arena.js", "ui.js", "tech.js", "owenscript.js", "editor.js", "art3.js", "rock.js", "critters.js", "palace.js", "finish.js", "elf.js", "barrow.js", "yule.js", "mymusic.js", "classics.js", "main.js"]
root = pathlib.Path(__file__).resolve().parent.parent / "web"
score = (root.parent / "music" / "score.json").read_text()
classics = (root.parent / "music" / "classics.json").read_text()
js = "// ===== music/score.json =====\nconst SCORE = " + score + ";\n// ===== music/classics.json (tools/arrange_classics.js) =====\nconst CLASSICS = " + classics + ";\n" + "\n".join(f"// ===== {n} =====\n" + (root / "src" / n).read_text() for n in ORDER)
page = (root / "shell.html").read_text().replace("/*SCRIPT*/", "'use strict';\n" + js)
# web/index.html is a whole document (doctype, viewport, home-screen icon): it is what Owen's link serves.
html = (root / "head.html").read_text() + page
(root / "index.html").write_text(html)
print("web/index.html", len(html), "bytes")
# The claude.ai artifact wraps the page in its own document, so it gets the page without head.html:
#   python3 tools/build_web.py --artifact /path/to/jontuka.html
if "--artifact" in sys.argv:
    out = pathlib.Path(sys.argv[sys.argv.index("--artifact") + 1])
    head = ('<!DOCTYPE html>\n<html lang="en">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
            '<title>Jöntuka</title>\n<meta name="claude:search" content="A 16-bit style action-adventure game that plays in the browser: a boy who is a voodoo zombie and Jon, his flying, talking Viking axe, explore Norway, solve dungeon puzzles and fight possessed penguins. '
            'It has a story mode, Valhalla Arena (a wave survival mode), a jukebox, touch, keyboard and controller controls, and a script panel for rewriting the scenes.">\n'
            '<style>:root { padding-top: env(safe-area-inset-top, 0px); }</style>\n')
    page = head + page.replace("<title>Jöntuka</title>\n", "", 1)
    out.write_text(page)
    print(out, len(page), "bytes (artifact page, with its own small head)")
