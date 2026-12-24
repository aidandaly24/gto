<div align="center">
  <img src="public/spade.svg" width="58" alt="">
  <h1>Deadeye</h1>
  <strong>Play a hand. See the math. Try a different line.</strong>
  <p><a href="https://gto.aidan-daly.com"><b>Play Deadeye</b></a> · <a href="#the-solver">Solver model</a> · <a href="#run-locally">Local setup</a></p>
</div>

[![Deadeye poker trainer showing a full hand on the button, with Fold and Raise controls](docs/deadeye.png)](https://gto.aidan-daly.com)

Deadeye is a browser-based Hold’em trainer with a Blood solver compiled to WebAssembly. Training, computation and history stay in the browser. No accounts, payments, tracking or real-money play.

## At the table

| Mode | How it works |
| --- | --- |
| **Full hands** | Alternate the button and big blind. Play from preflop until a fold, all-in or showdown. Next hand keeps dealing indefinitely. |
| **Play the button / Defend the blind** | Stay in one seat to compare lines with position held constant. |
| **Start on the flop** | Jump into a new single-raised pot with fresh cards. |
| **Review** | Inspect the pot and decisions on each street. Replay from any completed decision on the same deck. The opponent can take a different line. |
| **Drills and River lab** | Study individual spots from a finite library. There is no round limit. |

Choose an action or press 1–3. Space continues play, H toggles hints, B bookmarks and M toggles sound. Review records up to 100 finished hands plus 100 bookmarks. Progress belongs to the current browser.

## The solver

**Full hands** uses a six-max setting with two active seats and 0.5 BB dead from the small blind. Each hand resets to 100 BB. It models a 2.5 BB open, an 11 BB three-bet, a 24 BB four-bet and a shove. Preflop strategy follows simplified charts. Deals are weighted toward playable spots by default. Switch off **Favor playable starts** to remove that weighting. Seat constraints and an 18-start cooldown on hand classes still apply.

The postflop solver uses a deliberately smaller game to run locally on phones.

1. Sample private hands consistent with preflop and estimated action likelihoods on previous streets. Only the acting seat’s cards, exposed board and public line enter a solve. Future cards and the other player’s actual hand are excluded.
2. For each legal pair, count every remaining ordered runout, including split pots. Group similar next cards into five buckets on the flop or eight on the turn. Respect blockers in each group.
3. Build a tree with checks, bets near one third and three quarters of the pot, folds, calls and one raise to three times the bet. Sizes round to half a blind and stop at the stack. Include one further betting street with a single two-thirds-pot size and no raises, then evaluate showdown equity. Solve again on the actual next card.
4. Run alternating CFR+ in a worker with linear strategy averaging. Use up to 22, 24 and 48 private hands per seat on the flop, turn and river. Increase iterations on lines where average play and estimated value disagree. EV is measured in BB from the decision, with sunk chips excluded. The coach accepts small gaps and explains how to interpret mixed actions.

This is an approximate study model. Private range sampling, action likelihoods, grouped boards and limited bet sizes can all change the answer. No multiway play, rake or arbitrary live hand input.

## Standalone study library

- Ranges trains 676 first-in decisions from UTG through the button. The charts are hand-authored, simplified open-or-fold baselines for 100 BB and a 2.5 BB open. They are intentionally pure and do not model rake or specific opponents.
- Twenty guided examples discuss three-bets, blind defense, postflop value and semi-bluffs. Their recommendations are teaching judgments. The 30 river all-in exercises use exact pot odds under the stated assumptions.
- River lab has three fixed, heads-up river games, six bet sizes and eleven private hands per game, for 198 playable decisions. The player in position can bet once or check. The defender can call or fold. The public board, equally weighted legal private-card matchups, and showdown ordering are defined in solver.blood. Impossible shared-card pairs get zero weight.
- The River lab runs 6,000 alternating regret matching+ iterations with linear averaging. It reports both players’ combined unilateral improvement in units of 1/10,000 of the pot. An action within 0.05 BB of the other earns credit for a 20 BB starting pot. Multiple equilibrium mixes can exist.

## Run locally

The committed public directory is ready for any static web server. Serve it at the root with a WebAssembly MIME type. For example, run `python3 -m http.server 8080 --directory public`.

## Rebuild

Use Blood 0.0.21 with Clang and wasm-ld on PATH. Set BLOOD_WASM_LD if the linker is elsewhere. Run `blood test --release`, `blood check`, then `./build.sh` to rebuild public/game.wasm. Run `npm test` on Node 22+ to check the compiled engine, all five-card categories, 10,000 randomized deals, 50 consecutive hands, hidden-card isolation, replays, cash flow, river EV and the entire drill library. Rebuild the optional WebGL layer with `npm install && npm run cards`. Commit both changed source and corresponding compiled assets. Vercel serves the checked-in output without a separate build.

The native renderer entry point in bake.blood is separate from the deployed WASM library. To reproduce the table assets, see render/bake.mjs. Blood owns the numerical solvers, drills, lesson content and shared interface. The full-hand controller, hand evaluation, range sampling, coaching text and browser integration are ES modules in public. cards.mjs uses Three.js for the optional on-demand 3D hand. Without WebGL the same cards are available in HTML.

## Artwork and reading

Original scenery, portrait sheet and button art were made with OpenAI image generation. The card and chip effects were made with Sound. The renderer uses CC0 [Brown Leather](https://polyhaven.com/a/brown_leather) and [Dark Wood](https://polyhaven.com/a/dark_wood) from Poly Haven. Local font and Three.js licenses are included under public.

For background, see [PokerStars rules](https://www.pokerstars.com/poker/games/rules/), [Principles of river play](https://blog.gtowizard.com/principles-of-river-play/) and [How to solve toy games](https://blog.gtowizard.com/how-to-solve-toy-games/). No commercial solution tables are included.
