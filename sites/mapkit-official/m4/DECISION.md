# DECISION.md — hierarchy of the two commands

1. **Primary (hero): "Copy for your agent".** The visitor is someone who wants maps; the
   kit's whole point is that an *agent* drives it. So the first thing the page offers is a
   paste-ready prompt that installs the skill and renders a first map with `--diagnostics`.
   It sits directly under the hero headline and is the only call to action on the first screen.
2. **The self-build command (`./build.sh`) is not in the hero.** It is proof of craft, not a
   thing a visitor needs. In the hero, "this page was drawn by the kit" would compete with
   "here is how you get it" — two equal commands is exactly the flatness the owner disliked.
3. **It lives at the very bottom, in a small "How this page was made" colophon**, clearly
   subordinate: one line of text, the command, and the render stats. It still appears on the
   page verbatim, and it is verified by deleting `site/` renders and rebuilding.
4. **A showcase ("Ask for a map") sits between them.** It holds one-click copy prompts that
   are ordinary agent requests — "draw me a map of Japan", "…of Italy in blueprint style" —
   each paired with the real command and the real rendered plate. These are the *second*
   thing to do after installing, so they get their own section, not the hero.
5. **The Japan map is a demo plate only.** Headline, labels and copy sell the engine; the plate
   is captioned as one spec's output (real item/overlap counts from its diagnostics).
6. Resulting order: hero → Copy for your agent → the agent loop → what is in the kit →
   showcase (prompts + plates) → quick start → how this page was made.
