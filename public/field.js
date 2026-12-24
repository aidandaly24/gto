// A public range model for the complete table. The caller supplies only
// the actor's hole cards. Every candidate action gets the same private deals,
// response random numbers and future boards to reduce comparison noise.
import { deck, score, text } from "./holdem.js"
import {
  available,
  context,
  options,
  order,
  postWeights,
  preWeights,
  selectMove,
  strength,
  total,
} from "./six.js"

function seeded(s) {
  let x = 12356723
  for (const c of text(s.board.concat(s.hole)) + JSON.stringify(s.log))
    x = Math.imul(x ^ c.charCodeAt(0), 16777619)
  x ||= 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return ((x >>> 0) + 0.5) / 4294967296
  }
}
export function rangeWeight(cards, board, events) {
  let w = 1
  for (const e of events) {
    const weights = e.street
      ? postWeights(e, strength(cards, board.slice(0, e.street + 2)))
      : preWeights(e, cards)
    const kind = e.kind === "Bet" ? (e.amount > e.pot * 0.52 ? "Large" : "Small") : e.kind
    w *= Math.max(0.002, weights[kind] || 0)
  }
  return w
}
function distribution(s, seat, unseen) {
  let sum = 0
  const items = [],
    events = s.log.filter((e) => e.who === seat)
  for (let a = 1; a < unseen.length; a++)
    for (let b = 0; b < a; b++) {
      const pair = [unseen[a], unseen[b]]
      sum += rangeWeight(pair, s.board, events)
      items.push({ pair, sum, features: strength(pair, s.board) })
    }
  return (r) => {
    let lo = 0,
      hi = items.length - 1
    const v = r * sum
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (items[mid].sum < v) lo = mid + 1
      else hi = mid
    }
    return items[lo]
  }
}
// Showdown share with ties split among all winners. Folded hands do not rank.
function share(hero, live, scores) {
  if (!live.includes(hero)) return 0
  let equal = 0
  for (const i of live) {
    if (scores[i] > scores[hero]) return 0
    if (scores[i] === scores[hero]) equal++
  }
  return 1 / equal
}
function project(s, first, traits, scores, rolls) {
  const hero = s.actor
  if (first.kind === "Fold") return [0, 0, 0, 0, 0]
  const put = s.put.slice()
  let live = s.live,
    pending = s.pending,
    raises = s.raises,
    move = first,
    pot = total(s),
    k = 0,
    raised = false
  while (pending.length) {
    const actor = pending[0]
    if (k) {
      const state = { street: s.street, actor, put, base: s.base, stack: s.stack, raises, live, pending }
      const weights = postWeights(context(state), traits[actor])
      move = selectMove(options(state), weights, rolls[actor + 6 * raises])
    }
    k++
    const old = put[actor]
    if (move.kind === "Fold") live = live.filter((i) => i !== actor)
    if (move.kind === "Call") put[actor] += move.amount
    if (move.kind === "Bet" || move.kind === "Raise") {
      if (k > 1) raised = true
      raises++
      put[actor] = move.amount
      pending = order.map((i) => (actor + i + 1) % 6).filter((i) => i !== actor && live.includes(i))
    } else pending = pending.slice(1)
    pot += put[actor] - old
    if (!live.includes(hero) || live.length === 1) break
  }
  const won = share(hero, live, scores)
  // For an aggressive first move, no raise and at least one other
  // survivor means the bet was called. Exclude hands that folded out.
  const called = !raised && live.length > 1 && (first.kind === "Bet" || first.kind === "Raise")
  return [
    won * pot - (put[hero] - s.put[hero]),
    Number(live.length === 1 && live[0] === hero),
    Number(raised),
    Number(called),
    called ? won : 0,
  ]
}
export function forecast(s, n = 1800) {
  const opponents = available(s),
    unseen = deck.filter((c) => !s.board.includes(c) && !s.hole.includes(c))
  const rng = seeded(s),
    dist = opponents.map((i) => distribution(s, i, unseen))
  const moves = options(s).map((m) => ({ ...m, ev: 0, fold: 0, pressure: 0, calls: 0, called: 0 }))
  const bySeat = opponents.map((seat) => ({ seat, equity: 0 })),
    scores = [],
    features = [],
    sampled = [],
    used = new Uint8Array(52)
  features[s.actor] = strength(s.hole, s.board)
  const rolls = new Float64Array(18)
  let equity = 0
  for (let iter = 0; iter < n; iter++) {
    // Reject the entire draw if two seats share a card.
    let legal = false
    while (!legal) {
      used.fill(0)
      legal = true
      for (let j = 0; j < opponents.length; j++) {
        const hold = dist[j](rng())
        const [a, b] = hold.pair
        if (used[a] || used[b]) {
          legal = false
          break
        }
        used[a] = used[b] = 1
        sampled[opponents[j]] = hold.pair
        features[opponents[j]] = hold.features
      }
    }
    const board = s.board.slice()
    while (board.length < 5) {
      const c = unseen[Math.floor(rng() * unseen.length)]
      if (!used[c]) {
        board.push(c)
        used[c] = 1
      }
    }
    scores[s.actor] = score(s.hole.concat(board))
    for (const item of bySeat) {
      const v = score(sampled[item.seat].concat(board))
      scores[item.seat] = v
      item.equity += scores[s.actor] > v ? 1 : scores[s.actor] === v ? 0.5 : 0
    }
    equity += share(s.actor, s.live, scores)
    for (let j = 0; j < 18; j++) rolls[j] = rng()
    for (const move of moves) {
      const [ev, fold, pressure, calls, called] = project(s, move, features, scores, rolls)
      move.ev += ev
      move.fold += fold
      move.pressure += pressure
      move.calls += calls
      move.called += called
    }
  }
  for (const m of moves) {
    m.ev /= n
    m.fold /= n
    m.pressure /= n
    m.called = m.calls ? m.called / m.calls : null
    m.calls /= n
  }
  for (const b of bySeat) b.equity /= n
  return { field: true, moves, bySeat, equity: equity / n, n }
}

// When two seats start a street, map their actual order to the two-player
// betting tree. Keep prior contributions and every prior public action.
export function headsUp(s) {
  const [first, second] = s.atStart
  return {
    actor: s.actor === first ? 0 : 1,
    base: s.base,
    stack: s.stack,
    street: s.street,
    board: s.board,
    put: [s.put[first], s.put[second]],
    hole: s.hole,
    raises: s.raises,
    checked: s.log.some((e) => e.street === s.street && e.kind === "Check"),
    tableRanges: [first, second].map((i) => s.log.filter((e) => e.street < s.street && e.who === i)),
    log: s.log.map((e) => ({ ...e, who: e.who === first ? 0 : e.who === second ? 1 : -1 })),
  }
}
