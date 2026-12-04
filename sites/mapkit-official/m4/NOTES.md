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

Kit-rendered (13 renders from 6 YAML specs in `specs/`):

- `specs/page-desktop.yaml` → `map-desktop.webp`: the whole desktop page, 300 × 1312 mm, 65 items.
  Border, cartouche, compass, all islands and their coast waterlines, the route that loops step 5 back
  to step 1, waves, 10 illustrations, the headline, 3 section titles, 5 step titles, 3 sea labels, and the
  frame of Plate I.
- `specs/page-mobile.yaml` → `map-mobile.webp`: the portrait page, 100 × 2367 mm, 79 items.
- `specs/japan.yaml` → `japan.webp` (Plate I; 94 lines, 29 items, 0 overlaps, 0 out of bounds).
- `specs/elements-sheet.yaml` → `elements.webp` (all 65 illustrations with their names).
- `specs/italy.yaml` (the kit's own example) in six style presets → the six style thumbnails.
- The three showcase cards: `specs/japan.yaml` in `anno-scroll`, `specs/italy.yaml` in `blueprint` and
  `specs/sichuan.yaml` in `ink-wash` → `card-japan.webp`, `card-italy.webp`, `card-sichuan.webp`.

Hand-coded:

- `src/index.html` (217 lines): body copy, code blocks, buttons, the figures that hold the renders.
- `src/site.css` (191 lines): font faces, positioning of the blocks in map millimetres, code blocks,
  buttons. Nothing else; there is no CSS background anywhere on the page.
- `src/site.js` (101 lines): one-click copy for the prompt and the chips.

Rough share of the visible page that is kit-drawn: **about 75 % on desktop and 72 % on mobile** (measured
by hiding the map image and counting the pixels that are not plain ocean, i.e. HTML text, code blocks,
buttons and inline images; the inline images are kit renders too).

## Build

```
./build.sh
```

runs `node tools/build.mjs`. It needs only Node.js and the kit (`./kit`, or `KIT=/path/to/kit`, with the
kit's `node_modules` installed). It renders the 13 images through the kit CLI, converts PNG to WebP with
the kit's own `@napi-rs/canvas`, fills the numbers on the page from the specs and their diagnostics, and
writes `site/` (2.6 MB, 19 entries: the page, its css and js, the four bundled fonts, the 13 renders and
the two published specs `japan.yaml` and `italy.yaml`). It takes about a minute and recreates `site/` and
`build/` from scratch.

**Rebuild check (done on the final state):** `./build.sh` was run again from the final specs and exited 0;
`site/index.html` came back byte-identical, and the desktop screenshots at 1440 × 900 (first screen and
full page) pixel-identical to the pass before. The phone screenshots differ only where the phone chart was
redrawn (issue 7 of the fix round). The hoisted-`KIT`, wrong-`KIT` and failed-render checks are in the fix
round.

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
- The copy buttons: the prompt (598 characters) and the three chips land on the clipboard unchanged;
  no console errors; no horizontal overflow. The blocked-clipboard case is in the fix round.
- Skill paths: Claude Code `~/.claude/skills/`, Codex `~/.agents/skills/` (OpenAI's documented personal
  skills directory) and Cursor `~/.cursor/skills/` (Cursor's documented personal skills directory).

Screenshots: three passes at 1440 × 900 and 390 × 844 (first screen and full page) in the first round and
three more in the fix round (`shots/*-p1.png`, `shots/*-p2.png` and the final untagged four; mobile at
device scale factor 2). I cannot view images: they were read through OCR, land masks and pixel counts.

## Known issues

- The cartouche's scale bar ("0 100 200 300 km") is decorative. The kit always draws one; this chart has
  no projection, so the bar means nothing here.
- The islands are grown outlines with headlands, bays and capes (`tools/dev/island.mjs`), not real
  coastlines; on the phone chart their west and east coasts stay nearly straight, because the text
  blocks fill the 100 mm width.
- Body copy and code are HTML, because the kit has no monospace face. On a 390 px screen the repository
  URL and the three skill paths in the prompt wrap at their hyphens.
- The illustration names on the specimen plate are too small to read at 390 px; they are legible on desktop.
- The page is long: 6,298 px at 1440 and 9,231 px at 390.
- The breakpoint is 1079 px. Below it the portrait map is used (at 768 px the text is capped at 21 px);
  above it the desktop map scales with the window, so body text is 12.8 px at 1100 px wide.
- Six of the ten style presets are shown as renders; the other four are only named.
- `tools/dev/make-page-specs.mjs` (with `pagegeo.mjs` and `island.mjs`) and `tools/dev/make-elements-sheet.js`
  regenerate the page and specimen specs from one table; `layout.cjs` measures the page and `shots.cjs`
  takes the screenshots (both need `playwright-core`; neither is part of the build). They are editing
  helpers: `./build.sh` reads the committed YAML. The page specs are regenerated in three steps, in this
  order: `node tools/dev/make-page-specs.mjs --declared`, `node tools/dev/layout.cjs`,
  `node tools/dev/make-page-specs.mjs`.
- All 13 renders report 0 overlaps, 0 out-of-bounds items and 0 warnings, but the two page maps have layout checking
  switched off (`avoidOverlap: false`) because their text sits in HTML on top.

## Fix round

The seven issues of `FIX.md`: what changed and how each was checked. Everything was done inside this
folder and `./kit` was not touched. The figures in the sections above are the current ones.

### 1. The quick start failed after `npm install github:wangreng/handdrawn-map-kit`

The npm package ships no `examples/`, so `examples/specs/italy.yaml` was not there.

- Changed: the quick start installs the package and renders `italy.yaml`, which the page publishes
  (`site/italy.yaml`, byte-identical to the kit's example) and links beside the command with "Save
  italy.yaml into the folder you run this in". The hero prompt still clones the repository, where
  `examples/specs/italy.yaml` does exist.
- Checked: in a fresh empty directory, `npm install github:wangreng/handdrawn-map-kit` (the canvas
  package is hoisted to the top-level `node_modules`, with no nested copy), then
  `npx handdrawn-map inspect elements --json` (65 elements) and
  `npx handdrawn-map render italy.yaml -o out/italy.png --fast --auto-layout --diagnostics -`
  (exit 0). The `node -e` library line prints `function`.

### 2. The Japan walkthrough pointed at a `japan.yaml` that was not there

- Changed: the page publishes its own spec as `site/japan.yaml` (the 94-line file Plate I is rendered
  from) and links it where the walkthrough needs it, with "Save japan.yaml into the folder you run
  this in". Step 2 shows a complete minimal spec (`schemaVersion: 1`, `fit: { target: Japan }`)
  instead of a fragment.
- Checked: in the fresh clone the step-2 block was saved verbatim as `mini.yaml` and rendered
  (2 items, exit 0); the published `japan.yaml` was copied into the clone, and
  `npx handdrawn-map inspect spec japan.yaml --json`, the fast render with diagnostics (29 items,
  0 overlaps, 0 out of bounds) and the `--hd` render all ran. The page's own numbers (94 lines,
  29 items, 0 overlaps, 0 out of bounds) are filled from that file and its diagnostics at build time.

### 3. The copy buttons said "Copied" when the browser blocked both clipboard methods

- Changed: `copy()` in `src/site.js` reports success only after a confirmed write — the clipboard
  promise resolved, or `document.execCommand('copy')` returned true. Otherwise the button says
  "Copy failed", gets the `is-fail` class, a fixed toast says the browser blocked the clipboard and
  that the text is selected, and the text is selected so Ctrl+C (Cmd+C on a Mac) still works. The
  chips copy from a visible span through `data-target`.
- Checked on the built site in headless Chromium, three cases: clipboard allowed → all four buttons
  show "Copied" and the clipboard reads back 598, 42, 42 and 43 characters, the same as the text;
  `writeText` rejecting with `execCommand` returning false → "Copy failed", the toast, and 598, 42,
  42 and 43 characters selected; no clipboard API at all with `execCommand` false → the same.

### 4. `tools/build.mjs` could not find the kit, wrote PNG and then looked for WebP, and deleted the old site first

- Changed: the kit CLI is resolved by package name from the build script's own location with
  `createRequire`, so a hoisted install (`KIT=…/node_modules/handdrawn-map-kit`) works. WebP support
  is probed in the preflight and there is no PNG fallback: without it the build stops before touching
  `site/`. Everything is checked before anything is deleted — dependencies, WebP, every spec parsing,
  fonts and sources, the published specs — then the renders go to `build/`, are assembled in
  `build/site` and swapped into `site/`, with the old `site/` restored if a step fails.
- Checked: `KIT=tmp/verify/npm/node_modules/handdrawn-map-kit ./build.sh` → exit 0;
  `KIT=tmp/verify/nope ./build.sh` → exit 1 with `build failed: handdrawn-map-kit CLI not found: …`
  and `site/index.html` untouched; a spec that parses but cannot be rendered (a negative canvas in
  `specs/elements-sheet.yaml`, restored afterwards and compared with `cmp`) → exit 1, `site/` untouched.
  The normal `./build.sh` exits 0 and writes `site/` (13 renders, 6 specs, 40.1 MP) with 0 PNG files
  and 0 unfilled `{{…}}` tokens.

### 5. The "Copy for your agent" block was below the fold

- Changed: the first screen was restructured on both viewports. Desktop: the intro column takes 30 %
  and the prompt is set at `.66em` in two columns. Phone: the hero and the agent block are stacked
  (intro, then the prompt at `.6em` in one column) and the Japan plate sits below the agent block.
- Checked on the built site: at 1440 × 900 the hero is at y 441–547, the plate at y 225–633 and the
  agent block at y 737–889 with its copy button at y 860–889 — the whole block is on the first screen.
  At 390 × 844 the hero is at y 250–367 and the agent block at y 410–826 with its copy button at
  y 503–532. No console errors, all 13 images load, and the three bundled faces are in use.

### 6. The showcase showed Italy twice and had no Japan card

- Changed: three cards — Japan (`japan.yaml --style anno-scroll`), Italy
  (`examples/specs/italy.yaml --style blueprint`) and Sichuan (`examples/specs/sichuan.yaml --style
  ink-wash`) — and six style thumbnails rendered from the kit's Italy spec. The build now makes 13
  renders from 6 specs.
- Checked: the three card commands ran in the fresh clone (exit 0) and their renders are in `site/`
  as `card-japan.webp`, `card-italy.webp` and `card-sichuan.webp`.

### 7. Every island was the same rounded rectangle

- Changed: `tools/dev/island.mjs` grows each island outwards from its rectangle instead of rounding
  it. Every side gets its own shoulder and profile (bumps, ramp, arch, waist, swell), every corner its
  own radius, a cape or a sharp cut, and headlands, capes and bays are placed along the coast; a noise
  private to the island makes the same coast bulge and retreat. `tools/dev/make-page-specs.mjs` (with
  `pagegeo.mjs`) gives each island the water it may take — a channel of `hard + vary × noise` mm to
  every other island, to the cartouche, the compass, the route lanes and the reserved sea boxes, and
  the frame's clearance — and the row gaps were widened (40–48 mm on the desktop chart, 24–32 mm on
  the phone chart). Every sea item gets a reserved box, waves sit on a shuffled jittered lattice, and
  the route is pulled through the channels.
- Result: desktop 300 × 1312 mm with 23 islands, 6 islets, 10 elements, 3 sea labels and 38 waves,
  45.8 % water; phone 100 × 2367 mm with 23 islands, 3 islets, 4 elements, 1 sea label and 60 waves,
  35.4 % water. Outline area over bounding-box area: desktop min 0.63, median 0.80, max 0.88 (11 of 23
  below 0.8); phone min 0.66, median 0.87, max 0.94 (5 below 0.8). The long coasts move 4–13 mm on the
  desktop chart and mostly 4–8 mm on the phone chart, where the two first-screen islands move less
  because the cartouche sits on one and the other is 7 mm below it. The phone islands stay straighter
  on their west and east sides, because the text blocks fill the 100 mm width.
- Checked: the generator's own checks pass (block, frame and label corners at least 1 mm inside the
  coast; channel, prop and frame clearances; sea items clear of land and of each other; the route at
  least 0.5 mm from land; first-screen blocks inside the first screen). The kit renders both charts
  with 0 overlaps, 0 out-of-bounds items and 0 warnings (65 and 79 items), and the land masks of the
  screenshots show separate headlands on the long coasts.

### How the round was verified

- Commands and prompts: a worker ran every copyable command on the page in fresh directories, one at
  a time — a fresh `git clone` + `npm ci` at commit `72cdcd63` and a fresh
  `npm install github:wangreng/handdrawn-map-kit` — and recorded 24 of 24 checks passed, 0 failed
  (15 of them are the page's own shell commands). The hero prompt's steps 1, 3 and 4 were then run
  verbatim, `git clone …` and `cd handdrawn-map-kit && npm ci`, in another fresh directory: exit 0,
  65 elements, Italy 16 items with 0 overlaps and 0 out of bounds.
- Build: `./build.sh` exits 0 and writes 13 renders, 6 specs and 40.1 MP; all 13 renders report
  0 overlaps, 0 out-of-bounds items and 0 warnings.
- Screenshots: three passes at 1440 × 900 and 390 × 844 (first screen and full page), in `shots/` as
  `*-p1.png`, `*-p2.png` and the final untagged four. Pass 2 rounded the corners further; pass 3 gave
  the phone islands separated headlands and left the desktop chart pixel-identical to pass 2. I cannot
  view images, so each pass was read through OCR of the first screens (brand, headline, lede, chips,
  plate caption, "Copy for your agent", the copy button and, on the phone, the prompt), land masks,
  the sea share of every block (only image-bearing blocks exceed 4 % sea; every text block is at or
  below 3.5 %) and the measured block positions above.
- Not done: the skill paths of the hero prompt were not written to the real home directory, because
  the work stays inside this folder; the same paths were checked under a fake home and against the
  vendors' documentation.
