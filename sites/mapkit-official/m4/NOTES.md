# NOTES.md — handdrawn-map-kit landing page

## Concept

The page is one chart. A single kit render is the background from top border to bottom border, and every
section is an island on it: the hero, the "Copy for your agent" block, the five steps of the agent loop,
the kit's contents, the showcase cards, the quick start and the colophon. The headline, the section
titles, the step titles and the sea labels are lettering drawn by the kit; the body copy and code blocks
are HTML laid over the map in the same millimetre grid. The selling point is the kit, so the first thing
a visitor can do is copy a paste-ready prompt for their agent; Japan is only the demo plate. Phones get a
second, portrait kit map (100 mm wide) whose first screen already shows the cartouche, compass and border.

## What is kit-rendered and what is hand-coded

Kit-rendered (10 renders from 6 YAML specs in `specs/`):

- `specs/page-desktop.yaml` → `map-desktop.webp`: the whole desktop page, 300 × 999 mm, 35 items.
  Border, cartouche, compass, all islands and their coast waterlines, the route that loops step 5 back
  to step 1, waves, 10 illustrations, the headline, 3 section titles, 5 step titles, 3 sea labels, and the
  frame of Plate I.
- `specs/page-mobile.yaml` → `map-mobile.webp`: the portrait page, 100 × 2096 mm, 34 items.
- `specs/japan.yaml` → `japan.webp` (Plate I; 94 lines, 29 items, 0 overlaps, 0 out of bounds).
- `specs/elements-sheet.yaml` → `elements.webp` (all 65 illustrations with their names).
- `specs/italy.yaml`, `specs/sichuan.yaml` (the kit's own examples) in six style presets → the six
  style thumbnails, three of which are reused in the showcase cards.

Hand-coded:

- `src/index.html` (215 lines): body copy, code blocks, buttons, the figures that hold the renders.
- `src/site.css` (154 lines): font faces, positioning of the blocks in map millimetres, code blocks,
  buttons. Nothing else; there is no CSS background anywhere on the page.
- `src/site.js` (46 lines): one-click copy for the prompt and the chips.

Rough share of the visible page that is kit-drawn: **about 78 % on desktop and 74 % on mobile** (measured
by hiding the map image and counting the pixels that are not plain ocean, i.e. HTML text, code blocks,
buttons and inline images; the inline images are kit renders too).

## Build

```
./build.sh
```

runs `node tools/build.mjs`. It needs only Node.js and the kit (`./kit`, or `KIT=/path/to/kit`, with the
kit's `node_modules` installed). It renders the 10 images through the kit CLI, converts PNG to WebP with
the kit's own `@napi-rs/canvas`, fills the numbers on the page from the specs and their diagnostics, and
writes `site/` (1.9 MB, 17 files). It takes about a minute and recreates `site/` and `build/` from scratch.

**Rebuild check (done on the final state):** the 10 generated renders were deleted from `site/`, `./build.sh`
was run again, and all 17 files in `site/` came back with identical SHA-256 checksums. Fresh screenshots at
1440 × 900 and 390 × 844 (first screen and full page) were pixel-identical to the ones before: 0 differing
pixels in all four.

## What was verified by running it

Every command and prompt on the page was run, in a fresh `git clone` + `npm ci` of
`https://github.com/wangreng/handdrawn-map-kit` (commit `72cdcd6`) unless noted:

- `npx handdrawn-map inspect elements --json` (65 elements), `inspect countries japan --json`,
  `inspect spec japan.yaml --json`.
- `npx handdrawn-map render japan.yaml -o out/japan.png --fast --auto-layout --diagnostics -`
  (29 items, 0 overlaps, 0 out of bounds) and the same with `--hd`.
- `npx handdrawn-map render examples/specs/italy.yaml -o out/italy.png --fast --auto-layout --diagnostics -`.
- The three showcase commands with `--style blueprint`, `--style ink-wash`, `--style anno-scroll`.
- `npm install github:wangreng/handdrawn-map-kit`, then `npx handdrawn-map inspect elements --json` and
  `const { createMap } = require('handdrawn-map-kit')`.
- `./build.sh`, including the delete-and-rebuild check above.
- The copy buttons: the prompt (666 characters) and the three chips land on the clipboard unchanged at
  both viewports; no console errors; no horizontal overflow.
- Skill paths: Claude Code `~/.claude/skills/`, Codex `~/.agents/skills/` (OpenAI's documented personal
  skills directory) and Cursor `~/.cursor/skills/` (Cursor's documented personal skills directory).

Screenshots: three passes at 1440 × 900 and 390 × 844 (first screen and full page), with the full pages
sliced and read. The final four are in `shots/` (mobile at device scale factor 2).

## Known issues

- The cartouche's scale bar ("0 100 200 300 km") is decorative. The kit always draws one; this chart has
  no projection, so the bar means nothing here.
- The islands are rounded rectangles with a seeded wobble (`tools/dev/island.mjs`), not real coastlines.
- Body copy and code are HTML, because the kit has no monospace face. On a 390 px screen the repository
  URL and the three skill paths in the prompt wrap at their hyphens.
- The illustration names on the specimen plate are too small to read at 390 px; they are legible on desktop.
- The page is long: 4,795 px at 1440 and 8,174 px at 390.
- The breakpoint is 1079 px. Below it the portrait map is used (at 768 px the text is capped at 21 px);
  above it the desktop map scales with the window, so body text is 12.8 px at 1100 px wide.
- Six of the ten style presets are shown as renders; the other four are only named.
- `tools/dev/make-page-specs.py` (Python) and `tools/dev/make-elements-sheet.js` regenerate the page and
  specimen specs from one table. They are editing helpers, not part of the build: `./build.sh` reads the
  committed YAML.
- All 10 renders report 0 overlaps and 0 out-of-bounds items, but the two page maps have layout checking
  switched off (`avoidOverlap: false`) because their text sits in HTML on top.
