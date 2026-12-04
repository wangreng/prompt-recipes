# Fix round (owner)

The site in this folder is your previous work. Fix the issues below. Decide yourself how to fix each one; keep everything else in BRIEF.md and DECISION.md true.

## Code review findings (Devin Review on the PR; full text in REVIEW.md)
1. Quick start fails: after `npm install github:wangreng/handdrawn-map-kit`, `handdrawn-map render examples/specs/italy.yaml` fails because `examples/` is not in the npm package and the spec path resolves from the visitor's cwd.
2. Japan walkthrough references `japan.yaml`, which does not exist where the visitor runs it (`inspect spec japan.yaml` and both renders fail); the page shows only a fragment without `schemaVersion`.
3. Copy buttons show "Copied" even when the browser blocks both clipboard methods.
4. `tools/build.mjs` cannot find the canvas package when KIT points at an install with hoisted dependencies; it writes PNG then checks for WebP, and the previous site is already deleted by then.

## Owner's visual findings
5. The "Copy for your agent" block is below the fold at 1440x900 and not on the first screen at all at 390x844.
6. The showcase shows Italy twice and has no Japan card.
7. All islands are the same rounded rectangle, so the page reads like cards on parchment instead of a map.

## Verify before you say done
- Run every copyable command and prompt on the page, exactly as shown, in a fresh empty directory (fresh clone / fresh npm install where the page says so). All must succeed.
- Rebuild with ./build.sh, screenshots at 1440x900 and 390x844 (first screen + full page) into shots/, look at them, at least 2 passes.
- Append a "Fix round" section to NOTES.md: per issue, what you changed and how you verified it.
