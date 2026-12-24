<div align="center">
  <img src="public/spade.svg" width="58" alt="">
  <h1>Deadeye</h1>
  <strong>Play a hand. See the math. Try a different line.</strong>
  <p><a href="https://gto.aidan-daly.com"><b>Play Deadeye</b></a> · <a href="#the-solver">Solver model</a> · <a href="#run-locally">Local setup</a></p>
</div>

[![Deadeye poker trainer showing ace-queen on the button facing a bet on a six-way flop](docs/deadeye.png)](https://gto.aidan-daly.com)

Deadeye is a browser-based Hold’em trainer with a Blood solver compiled to WebAssembly. Training, computation and history stay in the browser. No accounts, payments, tracking or real-money play.

## At the table

| Mode | How it works |
| --- | --- |
| **6-max hands** | Play from preflop through the river against five simulated opponents. Rotate through UTG, HJ, CO, BTN, SB and BB or lock a seat. Next hand keeps dealing indefinitely. |
| **Multiway flops** | Pick your position and start a raised pot with three to six players. Compare your equity against each opponent and the whole field. |
| **Heads-up training → Full hands** | Alternate the button and big blind in a two-player pot. |
| **Play the button / Defend the blind** | Stay in one seat to compare lines with position held constant. |
| **Start on the flop** | Jump into a new single-raised pot with fresh cards. |
| **Review** | Check results by seat and street. See how a hand ended after you folded. Replay a decision from a completed hand on the same deck. Opponents can take a different line. |
| **Drills and River lab** | Study individual spots from a finite library. There is no round limit. |

In a full hand, open **Hint** to see how the bet or raise is sized. **Raise to** is your total for this street. If you posted 1 BB and raise to 10 BB, you add 9 BB. The trainer compares the available actions at preset sizes. **Last play** reopens the previous decision with the original pot, stack and sizing explanation.

After feedback, the trainer moves to the next decision or hand. Mistakes and showdowns stay up longer. Tap the countdown or press **P** to pause or resume. Choose **Fast**, **Normal** (default), **Slow** or **Off** under **Settings → Auto-advance**. Reading an explanation or hiding the tab suspends the timer.

Choose an action or press 1–3. Space continues play, H toggles hints, B bookmarks and M toggles sound. Review records up to 100 finished hands plus 100 bookmarks. Progress belongs to the current browser.

## The solver

### Six seats

Every hand starts with equal 100 BB stacks. Blinds post 0.5 and 1 BB. Preflop starts under the gun. After the flop the first remaining player left of the button acts first. Raising reopens action, folds leave chips in the pot, and all players still in at showdown compete for the same pot. Ties split it equally. There are no unequal starting stacks, side pots or rake.

Preflop feedback uses the opening charts plus simplified rules for limps, defense, calls and re-raises. The game offers a small menu of bet sizes, including one raise per postflop street. Switch off **Favor playable starts** in Settings to remove the default bias toward playable cards. Full deals skip big blind walks and avoid the last 18 starting hand classes. Multiway flops use a separate generator that deals a single raise and callers.

### Multiway coaching

For a street that begins with at least three players, the worker samples 1,800 deals from ranges weighted by seat and prior actions. The coach sees only your cards, the public board and the action. It uses the same deals and random draws for every candidate play. Opponents and any later hero responses follow simplified policies for this betting round. The estimate assumes no bets on future streets. Actual play continues on the next card with fresh analysis.

**Compare equity** shows your average share against each opponent alone and against all live hands, counting ties. **All fold** is the chance an aggressive action wins immediately. The coach also explains the price, players behind you, possible raises and how your cards fit the board. Lesson 11 in **Learn** walks through a three-way example. These values are simulation estimates against training opponents. They do not establish a multiway Nash equilibrium.

### Heads-up solver

When a street begins with two survivors, the Blood solver uses their actual position order, contributions and prior lines. Standalone heads-up training uses the button and big blind, with 0.5 BB dead from the small blind. It models a 2.5 BB open, an 11 BB three-bet, a 24 BB four-bet and a shove.

The postflop solver uses a deliberately smaller game to run locally on phones.

1. Sample private hands consistent with preflop and estimated action likelihoods on previous streets. Only the acting seat’s cards, exposed board and public line enter a solve. Future cards and the other player’s actual hand are excluded.
2. For each legal pair, count every remaining ordered runout, including split pots. Group similar next cards into five buckets on the flop or eight on the turn. Respect blockers in each group.
3. Build a tree with checks, bets near one third and three quarters of the pot, folds, calls and one raise to three times the bet. Sizes round to half a blind and stop at the stack. Include one further betting street with a single two-thirds-pot size and no raises, then evaluate showdown equity. Solve again on the actual next card.
4. Run alternating CFR+ in a worker with linear strategy averaging. Use up to 22, 24 and 48 private hands per seat on the flop, turn and river. Increase iterations on lines where average play and estimated value disagree. EV is measured in BB from the decision, with sunk chips excluded. The coach accepts small gaps and explains how to interpret mixed actions.

This is an approximate study model. Private range sampling, action likelihoods, grouped boards and limited bet sizes can all change the answer. The trainer has no live hand input.

## Standalone study library

- Ranges trains 676 first-in decisions from UTG through the button. The charts are hand-authored, simplified open-or-fold baselines for 100 BB and a 2.5 BB open. They are intentionally pure and do not model rake or specific opponents.
- Twenty guided examples discuss three-bets, blind defense, postflop value and semi-bluffs. Their recommendations are teaching judgments. The 30 river all-in exercises use exact pot odds under the stated assumptions.
- River lab has three fixed, heads-up river games, six bet sizes and eleven private hands per game, for 198 playable decisions. The player in position can bet once or check. The defender can call or fold. The public board, equally weighted legal private-card matchups, and showdown ordering are defined in solver.blood. Impossible shared-card pairs get zero weight.
- The River lab runs 6,000 alternating regret matching+ iterations with linear averaging. It reports both players’ combined unilateral improvement in units of 1/10,000 of the pot. An action within 0.05 BB of the other earns credit for a 20 BB starting pot. Multiple equilibrium mixes can exist.

## Run locally

The committed public directory is ready for any static web server. Serve it at the root with a WebAssembly MIME type. For example, run `python3 -m http.server 8080 --directory public`.

## Rebuild

Use Blood 0.0.21 with Clang and wasm-ld on PATH. Set BLOOD_WASM_LD if the linker is elsewhere. Run `blood test --release`, `blood check`, then `./build.sh` to rebuild public/game.wasm. Run `npm test` on Node 22+ to check the compiled engine, all five-card categories, 10,000 randomized deals, 3,000 six-seat hands, all 24 position and flop-size combinations, 50 consecutive heads-up hands, hidden-card isolation, replays, cash flow, river EV and the entire drill library. Rebuild the optional WebGL layer with `npm install && npm run cards`. Commit both changed source and corresponding compiled assets. Vercel serves the checked-in output without a separate build.

The native renderer entry point in bake.blood is separate from the deployed WASM library. To reproduce the table assets, see render/bake.mjs. Blood owns the numerical solvers, drills, lesson content and shared interface. The full-hand controller, hand evaluation, range sampling, coaching text and browser integration are ES modules in public. cards.mjs uses Three.js for the optional on-demand 3D hand. Without WebGL the same cards are available in HTML.

## Artwork and reading

Original scenery, portrait sheet and button art were made with OpenAI image generation. The card and chip effects were made with Sound. The renderer uses CC0 [Brown Leather](https://polyhaven.com/a/brown_leather) and [Dark Wood](https://polyhaven.com/a/dark_wood) from Poly Haven. Local font and Three.js licenses are included under public.

For background, see [PokerStars rules](https://www.pokerstars.com/poker/games/rules/), [Principles of river play](https://blog.gtowizard.com/principles-of-river-play/) and [How to solve toy games](https://blog.gtowizard.com/how-to-solve-toy-games/). No commercial solution tables are included.
