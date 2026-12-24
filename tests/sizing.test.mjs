import test from "node:test"
import assert from "node:assert/strict"
import { sizingGuide } from "../public/sizing.js"
import { actions, step } from "../public/holdem.js"
import { actSix, advanceSix, options, startSix } from "../public/six.js"

const guide = (s) => sizingGuide(s, s.six ? options(s) : actions(s))
function line(...kinds) {
  let s = startSix(1, 0, [], [4, 7, 14, 31, 51])
  for (const kind of kinds) {
    if (s.closed) s = advanceSix(s)
    s = actSix(
      s,
      options(s).find((m) => m.kind === kind),
    )
  }
  return s
}
test("open, blind credit, multiple limpers and squeeze sizes track the actual menu", () => {
  assert.match(guide(line()).title, /2.5 BB total/)
  assert.match(guide(line("Fold", "Fold", "Fold", "Fold")).title, /3 BB total \(2.5 more\)/)
  assert.match(guide(line("Call", "Call")).rule, /2.5 BB and add 1 BB/)
  assert.match(guide(line("Raise")).rule, /3 × 2.5 = 7.5 BB/)
  const bb = guide(line("Raise", "Fold", "Fold", "Fold", "Fold"))
  assert.match(bb.title, /10 BB total \(9 more\)/)
  assert.match(bb.rule, /4 × 2.5 = 10 BB/)
  assert.match(guide(line("Raise", "Call", "Fold", "Fold")).rule, /5 × 2.5 = 12.5 BB/)
  assert.match(
    guide(line("Raise", "Raise", "Raise", "Fold", "Fold", "Fold")).title,
    /100 BB total \(97.5 more\)/,
  )
})
test("postflop hints use current pot, distinguish capped bets, raises and all-ins", () => {
  const flop = advanceSix(line("Raise", "Call", "Call", "Call", "Call", "Call"))
  assert.match(guide(flop).title, /5 or 11.5 BB/)
  assert.match(guide(flop).rule, /15 BB in the pot/)
  const bet = actSix(flop, options(flop)[2])
  assert.match(guide(bet).rule, /3 × 11.5 BB = 34.5 BB/)
  const raise = actSix(bet, options(bet)[2])
  assert.match(guide(raise).title, /no re-raise/)
  assert.match(guide({ ...bet, stack: 21 }).rule, /21 BB.*all-in/)
  assert.match(guide({ ...bet, stack: 11.5 }).rule, /last 11.5 BB/)
  assert.match(guide({ ...flop, stack: 3 }).title, /3 BB all-in/)
})
test("heads-up sizes reflect already committed chips and the separate reraise menu", () => {
  const s = { actor: 1, stack: 100, base: 0.5, street: 0, raises: 0, put: [1, 0] }
  const open = step(s, actions(s)[1])
  assert.match(guide(open).title, /11 BB total \(10 more\)/)
  const threeBet = step(open, actions(open)[2])
  assert.match(guide(threeBet).title, /24 BB total \(21.5 more\)/)
})
