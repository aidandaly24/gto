import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs"
import { actions, deck, shuffle, index, pot } from "../public/holdem.js"
import {
  actSix,
  advanceSix,
  context,
  dealSix,
  due,
  options,
  order,
  policyMove,
  post,
  rotate,
  startSix,
  total,
  viewSix,
} from "../public/six.js"
import { forecast, headsUp } from "../public/field.js"
import { gradeSix } from "../public/six-coach.js"
import { createSolver } from "../public/tree.js"
import { setup, transaction } from "../public/play.js"

const wasm = new WebAssembly.Module(fs.readFileSync(new URL("../public/game.wasm", import.meta.url)))
const engine = new WebAssembly.Instance(wasm).exports
engine.__wasm_call_ctors()
const solve = createSolver(engine)
let seed = 4567
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const start = () =>
  startSix(
    1,
    0,
    order.map((i) => [i * 2, i * 2 + 1]),
    [32, 36, 40, 44, 48],
  )
function play(s, kind) {
  const move = options(s).find((m) => m.kind === kind)
  assert(move, kind)
  return actSix(s, move)
}
const run = (s, ...kinds) => kinds.reduce(play, s)

test("Limpers, big blind option, postflop order and reopening a checked pot", () => {
  let s = run(start(), "Call", "Call", "Fold", "Call", "Call")
  assert.equal(s.actor, 5)
  assert.equal(due(s), 0)
  assert.deepEqual(
    options(s).map((m) => m.kind),
    ["Check", "Raise"],
  )
  let raised = play(s, "Raise")
  assert.deepEqual(raised.pending, [0, 1, 3, 4])
  assert.equal(context(raised).behind, 3)
  s = advanceSix(play(s, "Check"))
  assert.equal(total(s), 5)
  assert.deepEqual(s.pending, [4, 5, 0, 1, 3])
  s = run(s, "Check", "Check", "Bet", "Fold", "Call", "Raise")
  assert.deepEqual(s.pending, [5, 0, 3])
  assert.equal(s.raises, 2)
  assert.deepEqual(
    options(s).map((m) => m.kind),
    ["Fold", "Call"],
  )
  s = advanceSix(run(s, "Fold", "Call", "Call"))
  assert.deepEqual(s.pending, [4, 0, 3])
  assert.equal(s.board.length, 4)
})

test("A squeeze returns to the opener and a six-way all-in splits every chip", () => {
  const s = run(start(), "Raise", "Call", "Raise", "Fold", "Fold", "Fold")
  assert.equal(s.actor, 0)
  assert.equal(due(s), 7.5)
  assert.deepEqual(s.pending, [0, 1])
  let t = run(start(), "Raise", "Raise", "Raise", "Raise")
  assert.equal(t.put[3], 100)
  t = run(t, "Call", "Call", "Call", "Call", "Call")
  assert(t.showdown)
  assert.deepEqual(t.winners, order)
  assert.deepEqual(
    t.payouts,
    order.map(() => 100),
  )
  assert.equal(total(t), 600)
  assert.deepEqual(t.board, t.runout)
  const f = run(start(), "Fold", "Fold", "Fold", "Fold", "Fold")
  assert.equal(f.showdown, undefined)
  assert.deepEqual(f.winners, [5])
  assert.equal(f.payouts[5], 1.5)
  assert.deepEqual(f.board, [])
})

test("3,000 randomized hands preserve action order, legal recommendations, chips and eligible winners", () => {
  for (let i = 0; i < 3000; i++) {
    const d = shuffle(deck.slice(), rng)
    let s = startSix(
      i,
      i % 6,
      order.map((j) => d.slice(2 * j, 2 * j + 2)),
      d.slice(12, 17),
    )
    while (!s.ended) {
      if (s.closed) {
        assert(s.live.every((j) => s.invested[j] === s.invested[s.live[0]]))
        s = advanceSix(s)
        assert.deepEqual(
          s.pending,
          post.filter((x) => s.live.includes(x)),
        )
      }
      assert.equal(s.actor, s.pending[0])
      assert(s.pending.every((j) => s.live.includes(j)))
      const moves = options(s)
      if (!s.street) {
        const g = gradeSix(viewSix(s), 0, null)
        assert(moves[g.best])
        assert.doesNotMatch(g.why + g.more, /undefined|NaN/)
      }
      const action = i % 2 ? policyMove(viewSix(s), rng) : moves[Math.floor(rng() * moves.length)]
      s = actSix(s, action)
      assert(s.log.length <= 90)
      assert.equal(
        total(s),
        s.invested.reduce((a, b) => a + b, 0),
      )
      assert(s.invested.every((a) => a >= 0 && a <= 100))
    }
    assert.deepEqual(options(s), [])
    assert(s.winners.every((j) => s.live.includes(j)))
    assert(Math.abs(s.payouts.reduce((a, b) => a + b, 0) - total(s)) < 1e-8)
  }
})

test("Every position gets fresh deals and can start a 3-, 4-, 5- or 6-way flop", () => {
  for (const hero of order) {
    let recent = []
    for (let i = 0; i < 90; i++) {
      const s = dealSix(i, hero, 0, recent, rng)
      assert.equal(s.actor, hero)
      assert(!s.ended && !s.closed)
      const k = index(s.holes[hero])
      assert(!recent.includes(k))
      recent = [k, ...recent].slice(0, 18)
    }
    for (let count = 3; count <= 6; count++) {
      let s = dealSix(1, hero, count, recent, rng)
      assert.equal(s.street, 1)
      assert.equal(new Set(s.holes.flat().concat(s.runout)).size, 17)
      assert.equal(s.live.length, count)
      assert.equal(s.log.filter((e) => e.kind === "Raise").length, 1)
      assert.equal(s.log.filter((e) => e.kind === "Call").length, count - 1)
      assert.equal(s.board.length, 3)
      while (s.actor !== hero) s = play(s, "Check")
      assert(s.live.includes(hero))
    }
  }
})

test("The multiway coach cannot see private hands, hidden cards or prior advice", () => {
  let s = dealSix(1, 0, 6, [], rng)
  s = run(s, "Bet", "Call")
  const v = viewSix(s)
  assert(!("holes" in v || "runout" in v || "invested" in v))
  s.log[0].advice = { private: true }
  s.holes[1].reverse()
  s.holes[5] = [18, 32]
  s.runout = []
  assert.deepEqual(viewSix(s), v)
  const model = forecast(v, 500)
  assert.deepEqual(forecast(viewSix(s), 500), model)
  assert.equal(model.bySeat.length, 5)
  assert(model.bySeat.every((b) => b.equity >= model.equity && b.equity <= 1))
  assert.equal(model.moves[0].ev, 0)
  for (const [i, m] of model.moves.entries()) {
    const grade = gradeSix(v, i, model)
    assert.doesNotMatch(grade.why + grade.more, /undefined|NaN/)
    assert(Number.isFinite(m.ev) && m.fold >= 0 && m.fold <= 1)
  }
})

test("Two survivors from non-button seats use the heads-up solver with dead money", () => {
  let s = advanceSix(run(start(), "Raise", "Fold", "Call", "Fold", "Fold", "Fold"))
  assert.deepEqual(s.atStart, [0, 2])
  assert.equal(total(s), 6.5)
  for (const kind of ["Check", "Bet", "Raise", "Call"]) {
    const visible = viewSix(s),
      v = headsUp(visible)
    assert.deepEqual(actions(v), options(s))
    assert.equal(pot(v), total(s))
    assert.equal(v.actor, s.actor === 0 ? 0 : 1)
    const model = solve(visible, { n: 10, steps: 40 })
    assert(model.moves.every((m) => Number.isFinite(m.ev)))
    assert.doesNotMatch(gradeSix(visible, 0, model).why, /button|undefined/)
    s = play(s, kind)
  }
  assert(s.closed)
})

test("Rotation, fixed seat, six-way coaching on every street, bookmarks and replay in the controller", async () => {
  const old = Math.random
  let value = ""
  globalThis.localStorage = {
    getItem: () => value,
    setItem: (_, s) => {
      value = s
    },
  }
  const state = () => JSON.parse(value)
  const r = { mode: 0, page: 0, pop: "" }
  const send = async (cmd) => transaction(cmd, r, false)
  try {
    Math.random = rng
    setup(engine, wasm)
    assert.equal((await transaction("init", r, true)).send, "full-4")
    r.mode = 11
    let i = 0
    for (const seat of [0, 5, 4, 3, 2, 1, 0]) {
      assert.equal(state().s.hero, seat)
      assert.equal(rotate(seat), [5, 4, 3, 2, 1, 0, 5][i++])
      await send("skip")
    }
    await send("pick-1")
    assert(state().s.ended)
    assert.equal(state().s.log.filter((e) => e.advice).length, 1)
    for (const cmd of ["modes", "choosegame-12", "chooseseat-5", "chooseflop-6", "dealgame", "save"])
      await send(cmd)
    r.mode = 12
    const initial = state().s
    assert.equal(initial.hero, 4)
    assert.equal(initial.live.length, 6)
    for (let t = 0; t < 15; t++) {
      const s = state().s
      assert.equal(s.actor, s.hero)
      const choice = options(s).findIndex((m) => m.kind === "Call" || m.kind === "Check")
      assert.match((await send("pick-" + (choice + 1))).send, /^grade-/)
      if (state().s.ended) break
      await send("next")
    }
    const end = state().s
    assert(end.showdown)
    assert(end.log.some((e) => e.advice?.field && e.advice.bySeat.length === 5))
    assert(end.log.some((e) => e.street === 3 && e.advice))
    assert.equal(state().history[0].no, end.no)
    assert(state().history[0].saved)
    assert(state().byPosition[4][1] >= 3)
    await send("next")
    assert.equal(state().s.hero, 4)
    assert.equal(state().s.live.length, 6)
    await send("replay-" + end.no + "-0")
    assert.deepEqual(state().s.holes, initial.holes)
    assert.deepEqual(state().s.board, initial.board)
    assert.deepEqual(state().s.pending, initial.pending)
    assert.equal(total(state().s), total(initial))
    assert(setup(engine, wasm))
  } finally {
    Math.random = old
    delete globalThis.localStorage
  }
})

test("Royal flush on the board gives one sixth of the pot and nobody folds to a bet", () => {
  let s = advanceSix(run(start(), "Raise", "Call", "Call", "Call", "Call", "Call"))
  for (let round = 0; round < 2; round++) s = advanceSix(run(s, ...order.map(() => "Check")))
  const v = viewSix(play(s, "Bet")),
    a = forecast(v, 180)
  assert(Math.abs(a.equity - 1 / 6) < 1e-9)
  assert(a.bySeat.every((b) => b.equity === 0.5))
  assert.equal(a.moves[1].pressure, 0)
  assert(Math.abs(a.moves[1].ev - 2.5) < 1e-9)
  assert.match(gradeSix(v, 1, a).why, /royal flush/)
  assert(a.moves.filter((m) => m.kind === "Raise").every((m) => m.fold === 0))
})
