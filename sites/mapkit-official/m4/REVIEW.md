### sites/mapkit-official/m4/src/index.html:193
<!-- devin-review-comment {"id": "BUG_pr-review-job-8a72fcf4d9d24f92813d757053f6c783_0001", "file_path": "sites/mapkit-official/m4/src/index.html", "start_line": 187, "end_line": 193, "side": "RIGHT", "based_on_repo_rules": false, "kind": "bug"} -->

🔴 **Missing map spec in quick start**

After the advertised install, `handdrawn-map render` fails on the Italy example. The package omits `examples/`, and the CLI resolves the spec path from the visitor’s current directory.

<details>
<summary>Learn more</summary>

The quick start installs the kit as a dependency of the current project. The upstream package’s `files` allowlist excludes `examples/`, and the CLI resolves spec filenames relative to the current working directory. The [committed Italy spec](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/specs/italy.yaml "sites/mapkit-official/m4/specs/italy.yaml") is also outside the standalone `site/` output. The commands therefore work when tested inside the kit checkout but not as a sequence in a fresh consuming project.

**Example:** In an empty project, the visitor runs the install and lists the elements successfully. The render then fails with `ENOENT` for `examples/specs/italy.yaml`, so no Italy map is written.

**Recommended fix:** Either use the clone-and-install workflow for this CLI example, or give visitors an explicit way to save the Italy spec into their project and render that path. Validate the whole block from a fresh directory and regenerate the published page.

</details>

<!-- devin-review-badge-begin -->
<a href="https://app.devin.ai/review/wangreng/prompt-recipes/pull/1" target="_blank"><picture><source media="(prefers-color-scheme: dark)" srcset="https://static.devin.ai/assets/gh-devin-review-dark.svg?v=4"><img src="https://static.devin.ai/assets/gh-devin-review-light.svg?v=4" alt="Devin Review"></picture></a>
<!-- devin-review-badge-end -->

---
*Was this helpful? React with 👍 or 👎 to provide feedback.*
### sites/mapkit-official/m4/tools/build.mjs:30
<!-- devin-review-comment {"id": "BUG_pr-review-job-8a72fcf4d9d24f92813d757053f6c783_0002", "file_path": "sites/mapkit-official/m4/tools/build.mjs", "start_line": 28, "end_line": 30, "side": "RIGHT", "based_on_repo_rules": false, "kind": "bug"} -->

🟡 **Site rebuild fails with hoisted dependencies**

With `KIT` pointing at an npm install with hoisted dependencies, `build.mjs` cannot find the canvas package. The CLI renders successfully, but the builder writes a PNG and then checks for a WebP. The previous site is already gone.

<details>
<summary>Learn more</summary>

The build accepts an alternate kit location through `KIT` and checks that it has [the CLI entry point](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/tools/build.mjs#L12-L18 "sites/mapkit-official/m4/tools/build.mjs:12-18"). npm can install the kit next to its dependencies rather than above them. The CLI uses normal Node package resolution, so it finds the hoisted packages, but the builder uses an absolute path into the kit’s own `node_modules`. The [PNG fallback](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/tools/build.mjs#L65-L78 "sites/mapkit-official/m4/tools/build.mjs:65-78") writes a different filename from the one the next `statSync` and the page expect. The [YAML import](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/tools/build.mjs#L81-L85 "sites/mapkit-official/m4/tools/build.mjs:81-85") imposes the same nested-path requirement. The build [removes the previous site](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/tools/build.mjs#L20-L26 "sites/mapkit-official/m4/tools/build.mjs:20-26") before any of these operations.

**Example:** Set `KIT` to `/project/node_modules/handdrawn-map-kit` after npm places canvas in `/project/node_modules/@napi-rs/canvas`. The first render succeeds, but the build stops while looking for `map-desktop.webp` after writing `map-desktop.png`.

**Recommended fix:** Use `createRequire(cli)` and resolve both dependencies by package name before clearing the output. Require the WebP encoder rather than taking the incompatible PNG fallback.

</details>

<!-- devin-review-badge-begin -->
<a href="https://app.devin.ai/review/wangreng/prompt-recipes/pull/1" target="_blank"><picture><source media="(prefers-color-scheme: dark)" srcset="https://static.devin.ai/assets/gh-devin-review-dark.svg?v=4"><img src="https://static.devin.ai/assets/gh-devin-review-light.svg?v=4" alt="Devin Review"></picture></a>
<!-- devin-review-badge-end -->

---
*Was this helpful? React with 👍 or 👎 to provide feedback.*
### sites/mapkit-official/m4/src/site.js:39
<!-- devin-review-comment {"id": "BUG_pr-review-job-8a72fcf4d9d24f92813d757053f6c783_0003", "file_path": "sites/mapkit-official/m4/src/site.js", "start_line": 36, "end_line": 39, "side": "RIGHT", "based_on_repo_rules": false, "kind": "bug"} -->

🟡 **False confirmation after failed prompt copy**

When the browser blocks both clipboard methods, `copy` still resolves and the button displays “Copied.” The clipboard still holds its previous contents.

<details>
<summary>Learn more</summary>

Every prompt button goes through the [click listener](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/site.js#L29-L35 "sites/mapkit-official/m4/src/site.js:29-35"). [fallbackCopy](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/site.js#L8-L19 "sites/mapkit-official/m4/src/site.js:8-19") returns false when `execCommand('copy')` fails. [copy](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/site.js#L22-L27 "sites/mapkit-official/m4/src/site.js:22-27") discards that result after a Clipboard API rejection and resolves to false when it uses the fallback directly. In both cases the click listener treats promise fulfillment as proof of success.

**Example:** A visitor clicks Copy prompt in a browser that denies clipboard writes. The button displays “Copied,” but pasting into the agent inserts whatever the visitor last copied.

**Recommended fix:** Have `copy` return true only after a successful write and preserve the fallback result. Use that result to select between confirmation and a visible failure message that offers manual selection.

</details>

<!-- devin-review-badge-begin -->
<a href="https://app.devin.ai/review/wangreng/prompt-recipes/pull/1" target="_blank"><picture><source media="(prefers-color-scheme: dark)" srcset="https://static.devin.ai/assets/gh-devin-review-dark.svg?v=4"><img src="https://static.devin.ai/assets/gh-devin-review-light.svg?v=4" alt="Devin Review"></picture></a>
<!-- devin-review-badge-end -->

---
*Was this helpful? React with 👍 or 👎 to provide feedback.*
### sites/mapkit-official/m4/src/index.html:83
<!-- devin-review-comment {"id": "BUG_pr-review-job-8a72fcf4d9d24f92813d757053f6c783_0004", "file_path": "sites/mapkit-official/m4/src/index.html", "start_line": 82, "end_line": 83, "side": "RIGHT", "based_on_repo_rules": false, "kind": "bug"} -->

🟡 **Missing Japan spec in walkthrough**

Following the Japan walkthrough from the kit checkout, `inspect spec japan.yaml` fails because that file is absent. Both render steps use the same missing path, and the page offers only a fragment without `schemaVersion`.

<details>
<summary>Learn more</summary>

The [agent setup](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/index.html#L45-L58 "sites/mapkit-official/m4/src/index.html:45-58") leaves visitors in the kit checkout. That checkout includes Italy and Sichuan YAML examples but no `japan.yaml`. The [YAML fragment](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/index.html#L71-L78 "sites/mapkit-official/m4/src/index.html:71-78") omits the required `schemaVersion`, so saving it as `japan.yaml` does not make it valid. The complete [Japan spec](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/specs/japan.yaml "sites/mapkit-official/m4/specs/japan.yaml") is available in this repository, but [the site build](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/tools/build.mjs#L103-L108 "sites/mapkit-official/m4/tools/build.mjs:103-108") does not publish it. The [preview command](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/index.html#L87-L91 "sites/mapkit-official/m4/src/index.html:87-91") and the [final command](https://github.com/wangreng/prompt-recipes/blob/cf7475df54d76a86f18491da21574ee005028406/sites/mapkit-official/m4/src/index.html#L100-L104 "sites/mapkit-official/m4/src/index.html:100-104") both expect the same file as the inspect command.

**Example:** After following the setup prompt, a visitor runs the plan command in the kit checkout. Inspect fails because `japan.yaml` is missing. Saving the displayed YAML under that name instead leads to a schema validation error.

**Recommended fix:** Include the complete Japan spec in the generated site and link to it before the plan step. State where to save it so the plan and both render commands use the correct path.

</details>

<!-- devin-review-badge-begin -->
<a href="https://app.devin.ai/review/wangreng/prompt-recipes/pull/1" target="_blank"><picture><source media="(prefers-color-scheme: dark)" srcset="https://static.devin.ai/assets/gh-devin-review-dark.svg?v=4"><img src="https://static.devin.ai/assets/gh-devin-review-light.svg?v=4" alt="Devin Review"></picture></a>
<!-- devin-review-badge-end -->

---
*Was this helpful? React with 👍 or 👎 to provide feedback.*
