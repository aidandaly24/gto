import assert from "node:assert/strict"
import test from "node:test"
import fs from "node:fs"
import {
  actions,
  act,
  deal,
  deck,
  index,
  perspective,
  pot,
  cost,
  score,
  reveal,
  shuffle,
  preflop,
} from "../public/holdem.js"
import { createSolver, matrices } from "../public/tree.js"
import { analyse } from "../public/coach.js"
import { setup, transaction } from "../public/play.js"
const wasm = new WebAssembly.Module(fs.readFileSync(new URL("../public/game.wasm", import.meta.url)))
const engine = new WebAssembly.Instance(wasm).exports
engine.__wasm_call_ctors()
const solve = createSolver(engine)
let seed = 37481
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function click(s, kind, amount) {
  const move = actions(s).find((m) => m.kind === kind && (!amount || m.amount === amount))
  assert.ok(move)
  const t = act(s, move)
  assert.equal(pot(t) + t.stack * 2 - t.put[0] - t.put[1], 200.5)
  assert(t.put.every((x) => x >= 0 && x <= t.stack))
  return t
}

test("all five-card category counts and independent best five of seven", () => {
  const counts = Array(9).fill(0),
    hand = []
  for (let a = 0; a < 52; a++)
    for (let b = 0; b < a; b++)
      for (let c = 0; c < b; c++)
        for (let d = 0; d < c; d++)
          for (let e = 0; e < d; e++) {
            hand[0] = a
            hand[1] = b
            hand[2] = c
            hand[3] = d
            hand[4] = e
            counts[score(hand) >> 20]++
          }
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
  for (let k = 0; k < 9000; k++) {
    const cards = shuffle(deck.slice(), rng).slice(0, 7)
    let best = 0
    for (let a = 0; a < 7; a++)
      for (let b = 0; b < a; b++)
        best = Math.max(best, score(cards.filter((_, i) => i !== a && i !== b)))
    assert.equal(score(cards), best)
  }
  assert(score([48, 1, 6, 11, 12]) < score([0, 5, 10, 15, 16]))
})
test("10,000 different shuffled deals, no short loop of starting hands", () => {
  const seen = new Set(),
    ranks = new Set(),
    recent = []
  for (let i = 1; i <= 10000; i++) {
    const s = deal(i, 7, recent, rng),
      cards = s.holes.flat().concat(s.runout)
    assert.equal(new Set(cards).size, 9)
    assert.equal(s.hero, i % 2)
    assert.equal(s.actor, s.hero)
    const k = index(s.holes[s.hero])
    assert(!recent.includes(k))
    recent.unshift(k)
    recent.length = Math.min(recent.length, 18)
    seen.add(cards.join("."))
    ranks.add(k)
    if (!s.hero) assert.equal(preflop(s.holes[1], 0), "Raise")
  }
  assert.equal(seen.size, 10000)
  assert.equal(ranks.size, 169)
})
test("preflop all-in, check-raise, folds, all streets and a board split", () => {
  let s = deal(1, 7, [], rng)
  assert.deepEqual(
    actions(s).map((m) => m.kind),
    ["Fold", "Raise"],
  )
  for (const v of [2.5, 11, 24, 100]) s = click(s, "Raise", v)
  assert.deepEqual(
    actions(s).map((m) => m.kind),
    ["Fold", "Call"],
  )
  const fold = click(s, "Fold")
  assert(fold.ended && !fold.showdown && fold.winner === 0)
  const t = click(s, "Call")
  assert(t.showdown && t.board.length === 5 && pot(t) === 200.5)
  s = deal(2, 10, [], rng)
  s.holes = [
    [0, 1],
    [4, 5],
  ]
  s.runout = [32, 36, 40, 44, 48]
  s.board = s.runout.slice(0, 3)
  s = click(s, "Check")
  s = click(s, "Bet", 2)
  s = click(s, "Raise", 6)
  assert.equal(cost(s), 4)
  s = reveal(click(s, "Call"))
  assert.equal(pot(s), 17.5)
  s = reveal(click(click(s, "Check"), "Check"))
  s = click(click(s, "Check"), "Check")
  assert.equal(s.winner, -1)
})
test("no hidden information crosses the solver boundary", () => {
  const s = deal(1, 10, [], rng),
    before = perspective(s),
    expected = solve(before)
  s.holes[1 - s.actor] = [0, 1]
  s.runout = [3, 4, 5, 6, 7]
  assert.deepEqual(perspective(s), before)
  assert.deepEqual(solve(perspective(s)), expected)
})
test("public chance mass, blockers and runout equity for a made royal flush", () => {
  const m = matrices(
    [32, 36, 40],
    [
      [
        [44, 48],
        [0, 1],
      ],
      [
        [4, 5],
        [1, 2],
      ],
    ],
    2,
    5,
  )
  assert.equal(m[0], 1)
  assert.equal(m[1], 1)
  assert.equal(m[6], 0)
  let sum = 0
  for (let k = 1; k <= 5; k++) sum += m[k * 16]
  assert(Math.abs(sum - 1) < 1e-10)
})
test("legal actions, zero fold EV, exact river call EV, stable estimates", () => {
  for (let i = 1; i <= 12; i++) {
    let s = deal(i, 10, [], rng)
    for (let street = 1; street <= 3; street++) {
      if (i % 2) s = click(s, "Check")
      s = click(s, "Bet")
      if (i % 3 === 0 && actions(s).length === 3) s = click(s, "Raise")
      const v = perspective(s),
        a = solve(v)
      assert.deepEqual(
        a.moves.map((m) => m.kind),
        actions(s).map((m) => m.kind),
      )
      assert(Math.abs(a.moves.reduce((v, m) => v + m.mix, 0) - 1) < 1e-6)
      for (const [j, m] of a.moves.entries()) {
        assert(Number.isFinite(m.ev) && m.mix >= 0 && m.mix <= 1)
        assert(!/NaN|undefined/.test(analyse(v, j, a).why))
      }
      assert(Math.abs(a.moves[0].ev) < 1e-6)
      if (street === 3)
        assert(Math.abs(a.moves[1].ev - ((pot(s) + cost(s)) * a.equity - cost(s))) < 1e-6)
      s = click(s, "Call")
      if (s.ended) break
      s = reveal(s)
    }
    assert(s.ended && s.showdown)
  }
})
test("50 consecutive hands through actual UI controller, replays and persistence", async () => {
  const old = Math.random
  Math.random = rng
  let state = ""
  globalThis.localStorage = {
    getItem: () => state,
    setItem: (_, v) => {
      state = v
    },
  }
  try {
    setup(engine, wasm)
    const r = { mode: 7, page: 0, pop: "" }
    await transaction("init", r, true)
    for (let i = 1; i <= 50; i++) {
      let s = JSON.parse(state).s
      assert.equal(s.no, i)
      let count = 0
      while (!s.ended) {
        assert(++count < 20)
        const moves = actions(s)
        const k = moves.findIndex(
          (m) => m.kind === (s.street ? (cost(s) ? "Call" : "Check") : s.raises ? "Call" : "Raise"),
        )
        assert(k >= 0)
        const grade = await transaction("pick-" + (k + 1), r, false)
        assert.match(grade.send, /^grade-[01]$/)
        s = JSON.parse(state).s
        if (!s.ended) {
          await transaction("next", r, false)
          s = JSON.parse(state).s
          assert.equal(s.hero, s.actor)
        }
      }
      if (i === 1) assert(s.showdown && s.log.some((e) => e.street === 3))
      await transaction("next", r, false)
    }
    assert.equal(JSON.parse(state).history.length, 50)
    const h = JSON.parse(state).history.at(-1)
    await transaction("replay-1-1", r, false)
    const replay = JSON.parse(state).s
    assert.equal(replay.street, 1)
    assert.deepEqual(replay.board, h.runout.slice(0, 3))
    assert.deepEqual(replay.holes, h.holes)
    assert.equal(pot(replay), h.log.filter((e) => e.advice)[1].pot)
    assert(setup(engine, wasm))
  } finally {
    Math.random = old
    delete globalThis.localStorage
  }
})
