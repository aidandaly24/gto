# Deadeye

A browser-based six-max no-limit Hold’em trainer at [gto.aidan-daly.com](https://gto.aidan-daly.com). Choose an action or press 1–3, then read why. H toggles hints, B bookmarks and M toggles sound. All progress is stored locally. No accounts, payments, tracking or real-money play.

## What is solved

- Ranges trains 676 first-in decisions from UTG through the button. The charts are hand-authored, simplified open-or-fold baselines for 100 BB and a 2.5 BB open. They are intentionally pure and do not model rake or specific opponents.
- Twenty guided examples discuss three-bets, blind defense, postflop value and semi-bluffs. Their recommendations are teaching judgments. The 30 river all-in exercises use exact pot odds under the stated assumptions.
- Solver has three fixed, heads-up river games, six bet sizes and eleven private hands per game, for 198 playable decisions. The player in position can bet once or check. The defender can call or fold. The public board, equally weighted legal private-card matchups, and showdown ordering are defined in solver.blood. Impossible shared-card pairs get zero weight.
- The solver runs 6,000 alternating regret matching+ iterations with linear averaging. It reports both players’ combined unilateral improvement in units of 1/10,000 of the pot. An action within 0.05 BB of the other earns credit for a 20 BB starting pot. Multiple equilibrium mixes can exist. There is no arbitrary board editor, full-tree search, or live hand assistance.

## Run locally

The committed public directory is ready for any static web server. Serve it at the root with a WebAssembly MIME type. For example, run `python3 -m http.server 8080 --directory public`.

## Rebuild

Use Blood 0.0.21 with Clang and wasm-ld on PATH. Set BLOOD_WASM_LD if the linker is elsewhere. Run `blood test --release`, `blood check`, then `./build.sh` to rebuild public/game.wasm. Rebuild the optional WebGL layer with `npm install && npm run cards`. Commit both changed source and corresponding compiled assets. Vercel serves the checked-in output without a separate build.

The native renderer entry point in bake.blood is separate from the deployed WASM library. To reproduce the table assets, see render/bake.mjs. All training state, scoring, lesson content, equilibrium calculations and view markup are in Blood. public/host.js handles browser events, local storage and sound. cards.mjs uses Three.js for the optional on-demand 3D hand. Without WebGL the same cards are available in HTML.

## Artwork and reading

Original scenery, portrait sheet and button art were made with OpenAI image generation. The card and chip effects were made with Sound. The renderer uses CC0 [Brown Leather](https://polyhaven.com/a/brown_leather) and [Dark Wood](https://polyhaven.com/a/dark_wood) from Poly Haven. Local font and Three.js licenses are included under public.

For background, see [PokerStars rules](https://www.pokerstars.com/poker/games/rules/), [Principles of river play](https://blog.gtowizard.com/principles-of-river-play/) and [How to solve toy games](https://blog.gtowizard.com/how-to-solve-toy-games/). No commercial solution tables are included.

