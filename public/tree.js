import { initSix } from "./six.js"
import { forecast, headsUp, rangeWeight } from "./field.js"
import {
  actions,
  deck,
  draws,
  initChart,
  preflop,
  rank,
  score,
  step,
  streetStart,
  text,
} from "./holdem.js"

// Reproducible public sampling, independent of the deck RNG. Both players
// see the same range priors. Add only the acting hand to its own sample.
function seedFor(s) {
  let x = 2166136261
  for (const ch of text(s.board) + JSON.stringify(s.log.filter((a) => a.street < s.street)))
    x = Math.imul(x ^ ch.charCodeAt(0), 16777619)
  x ||= 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return ((x >>> 0) + 0.5) / 4294967296
  }
}
function likelihood(cards, s, who) {
  if (s.tableRanges) return rangeWeight(cards, s.board, s.tableRanges[who])
  let weight = 1,
    count = 0
  for (const a of s.log) {
    if (a.street === s.street) break
    if (a.street === 0) {
      if (a.who === who && preflop(cards, count) !== a.kind) return 0
      if (a.kind === "Raise") count++
      continue
    }
    if (a.who !== who) continue
    const board = s.board.slice(0, 2 + a.street),
      v = score(cards.concat(board)),
      cat = v >> 20
    const paired = cat === 1 && cards.some((c) => rank(c) === ((v >> 16) & 15))
    const highPair = paired && ((v >> 16) & 15) >= Math.max(...board.map(rank))
    const draw = draws(cards, board) !== ""
    // Soft likelihoods keep traps and missed draws in reach on later streets.
    const tier = cat >= 3 ? 4 : cat === 2 || highPair ? 3 : paired ? 2 : draw ? 1 : 0
    weight *= {
      Check: [0.82, 0.49, 0.67, 0.36, 0.24],
      Bet: [0.18, 0.51, 0.33, 0.64, 0.76],
      Raise: [0.025, 0.16, 0.055, 0.23, 0.57],
      Call: [0.08, 0.54, 0.62, 0.68, 0.46],
    }[a.kind][tier]
  }
  return weight
}
function sample(s, who, n, random) {
  const pool = []
  for (const a of deck)
    for (let b = 0; b < a; b++) {
      if (s.board.includes(a) || s.board.includes(b)) continue
      const hand = [a, b],
        w = likelihood(hand, s, who)
      if (w > 0) pool.push({ hand, key: -Math.log(random()) / w })
    }
  pool.sort((a, b) => a.key - b.key)
  const list = who === s.actor ? [s.hole] : []
  for (const { hand } of pool) {
    if (list.length === n) break
    if (list.length && list[0].every((c) => hand.includes(c))) continue
    list.push(hand)
  }
  return list
}

// Group similar public next cards so the future betting round fits a phone.
// Enumerate every legal ordered runout inside each group, splitting ties.
export function matrices(board, ranges, n, groups) {
  const matrix = new Float64Array(4 * n * n * (groups + 1))
  const pairs = [],
    scores = new Int32Array(n * 2),
    available = deck.filter((c) => !board.includes(c))
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (!ranges[0][i].some((c) => ranges[1][j].includes(c))) pairs.push(i, j)
    }
  const hands = ranges.flat().map((h) => h.concat(board))
  const key = (c) =>
    board.some((x) => rank(x) === rank(c)) * 256 +
    board.filter((x) => x % 4 === c % 4).length * 32 +
    rank(c)
  available.sort((a, b) => key(a) - key(b))
  const missing = 5 - board.length
  const total = missing === 2 ? 45 * 44 : missing === 1 ? 44 : 1
  for (let k = 0; k < (missing ? available.length : 1); k++) {
    const turn = missing ? available[k] : -1,
      group = missing ? 1 + Math.floor((k * groups) / available.length) : 0
    const start = 4 * n * n * group
    for (let m = 0; m < (missing === 2 ? available.length : 1); m++) {
      const river = missing === 2 ? available[m] : -2
      if (turn === river) continue
      for (let i = 0; i < hands.length; i++) {
        const h = hands[i]
        if (h[0] === turn || h[1] === turn || h[0] === river || h[1] === river) {
          scores[i] = -1
          continue
        }
        if (missing) h[board.length + 2] = turn
        if (missing === 2) h[6] = river
        scores[i] = score(h)
      }
      for (let p = 0; p < pairs.length; p += 2) {
        const i = pairs[p],
          j = pairs[p + 1],
          x = scores[i],
          y = scores[n + j]
        if (x < 0 || y < 0) continue
        const idx = start + 2 * (i * n + j)
        matrix[idx]++
        matrix[idx + 1] += x > y ? 1 : x === y ? 0.5 : 0
      }
    }
  }
  for (let g = groups; g >= 0; g--)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const f = 4 * n * n * g,
          a = f + 2 * (i * n + j),
          b = f + 2 * n * n + 2 * (j * n + i)
        if (g > 0) {
          matrix[a - f] += matrix[a]
          matrix[a - f + 1] += matrix[a + 1]
        }
        matrix[b] = matrix[a] /= total
        matrix[b + 1] = matrix[a + 1] /= total
      }
  return matrix
}
export function tree(s, groups) {
  const nodes = [{ state: { ...s, put: [0, 0], actor: 0, checked: false, raises: 0 }, group: 0 }]
  for (const nd of nodes) {
    const t = nd.state,
      g = nd.group
    nd.lo = nodes.length
    nd.a = nd.b = 0
    if (t.ended) {
      nd.type = 3
      nd.a = t.winner === 0 ? s.base + (s.stack - t.stack) + t.put[1] : -(s.stack - t.stack + t.put[0])
    } else if (t.closed) {
      if (!g && groups && t.put[0] < t.stack) {
        nd.type = 2
        const next = streetStart(t)
        for (let k = 1; k <= groups; k++) nodes.push({ state: next, group: k })
      } else {
        nd.type = 4
        nd.a = -(s.stack - t.stack + t.put[0])
        nd.b = s.base - 2 * nd.a
      }
    } else {
      nd.type = t.actor
      for (const m of actions(t, Boolean(g))) nodes.push({ state: step(t, m), group: g, move: m })
    }
    nd.hi = nodes.length
  }
  return nodes
}
export function createSolver(engine) {
  initChart(engine)
  initSix(engine)
  const input = engine.blood_alloc(1024 * 1024, 16),
    output = engine.blood_alloc(1024 * 1024, 16)
  return function solve(s, settings = {}) {
    if (s.six) return s.atStart.length === 2 ? solve(headsUp(s), settings) : forecast(s)
    const rng = seedFor(s)
    const groups = [0, 5, 8, 0][s.street]
    const steps = settings.steps ?? [0, 92, 110, 360][s.street]
    let n = settings.n ?? [0, 22, 24, 48][s.street]
    const ranges = [0, 1].map((who) => sample(s, who, n, rng))
    n = Math.min(...ranges.map((r) => r.length))
    if (n < 1) throw Error("Empty range")
    for (const r of ranges) r.length = n
    const matrix = matrices(s.board, ranges, n, groups),
      nodes = tree(s, groups)
    const length = 4 + 6 * nodes.length + matrix.length
    if (length > 131072 || nodes.length * n * 3 > 131072) throw Error("Oversize tree")
    const data = new Float64Array(engine.memory.buffer, input, length)
    data.set([n, nodes.length, steps, s.base])
    nodes.forEach((node, i) =>
      data.set([node.type, node.lo, node.hi, node.group, node.a, node.b], 4 + 6 * i),
    )
    data.set(matrix, 4 + 6 * nodes.length)
    const size = engine.street_solve(input, length, output, 131072)
    if (!size) throw Error("Invalid tree")
    const out = new Float64Array(engine.memory.buffer, output, 3 * size)
    let node = nodes[0]
    for (const item of s.log.filter((a) => a.street === s.street)) {
      node = nodes
        .slice(node.lo, node.hi)
        .find((x) => x.move.kind === item.kind && x.move.amount === item.amount)
    }
    if (node.type !== s.actor) throw Error("Inconsistent action path")
    const choices = nodes.slice(node.lo, node.hi),
      offset = node.lo * n,
      who = s.actor
    const opponent = ranges[1 - who],
      examples = []
    let mass = 0,
      equity = 0
    const folds = choices.map(() => 0),
      called = choices.map(() => 0),
      win = choices.map(() => 0)
    for (let j = 0; j < n; j++) {
      const idx = who * 2 * n * n + 2 * j
      if (!matrix[idx]) continue
      const reach = out[2 * size + offset + j],
        share = who ? 1 - matrix[idx + 1] : matrix[idx + 1]
      mass += reach
      equity += reach * share
      const cards = opponent[j]
      const behind = score(cards.concat(s.board)) < score(s.hole.concat(s.board))
      examples.push({ cards, reach, behind, share })
      choices.forEach((c, i) => {
        if (!["Bet", "Raise"].includes(c.move.kind)) return
        folds[i] += reach * out[c.lo * n + j]
        const calls = reach * out[(c.lo + 1) * n + j]
        called[i] += calls
        win[i] += calls * share
      })
    }
    if (!mass || !opponent.length) throw Error("Unreachable decision")
    const moves = choices.map((c, i) => ({
      ...c.move,
      mix: out[offset + i * n],
      ev: out[size + offset + i * n] / mass + s.put[who],
      fold: folds[i] / mass,
      call: called[i] / mass,
      called: called[i] > 0.001 ? win[i] / called[i] : null,
    }))
    // A low-reach line can converge more slowly. Spend extra iterations when
    // the average policy and best action values still noticeably disagree.
    const best = Math.max(...moves.map((m) => m.ev))
    if (!settings.steps && moves.some((m) => m.mix >= 0.12 && best - m.ev > 0.025 * s.base))
      return solve(s, { steps: steps * 3, n })
    examples.sort((a, b) => b.reach - a.reach)
    const targets = [true, false]
      .map((behind) => examples.find((e) => e.reach / mass > 0.005 && e.behind === behind))
      .filter(Boolean)
    return { moves, equity: equity / mass, n, steps, groups, thin: mass < 0.7, targets }
  }
}
