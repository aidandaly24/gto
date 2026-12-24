// A six-max cash training hand. All seats buy in for 100 BB each deal.
// Equal stacks mean that every player covering a shove can call in full.
import { deck, draws, index, rank, score, shuffle } from "./holdem.js"

export const positions = ["UTG", "HJ", "CO", "BTN", "SB", "BB"]
export const order = [0, 1, 2, 3, 4, 5],
  post = [4, 5, 0, 1, 2, 3]
let chart
export function initSix(engine) {
  chart = order
    .slice(0, 4)
    .map((seat) => Array.from({ length: 169 }, (_, k) => Boolean(engine.seat_open(seat, k))))
}
export const total = (s) => s.base + s.put.reduce((a, b) => a + b, 0)
export const due = (s) => Math.max(...s.put) - s.put[s.actor]
export const available = (s) => s.live.filter((x) => x !== s.actor)
export const rotate = (previous) => (previous == null ? 0 : (previous + 5) % 6)
const around = (live, after) =>
  order.map((i) => (after + 1 + i) % 6).filter((x) => live.includes(x) && x !== after)
export function startSix(no, hero, holes, runout) {
  return {
    six: true,
    no,
    hero,
    holes,
    runout,
    board: [],
    street: 0,
    base: 0,
    stack: 100,
    put: [0, 0, 0, 0, 0.5, 1],
    invested: [0, 0, 0, 0, 0.5, 1],
    live: order,
    pending: order,
    atStart: order,
    actor: 0,
    log: [],
    raises: 0,
    aggressor: -1,
    closed: false,
  }
}
export function options(s) {
  if (s.ended || s.closed) return []
  const price = due(s),
    high = Math.max(...s.put)
  const list = price ? [{ kind: "Fold" }, { kind: "Call", amount: price }] : [{ kind: "Check" }]
  if (!s.street) {
    const callers = s.put.filter((x) => x === high).length - 1
    const open = (s.actor === 4 ? 3 : 2.5) + callers
    const target = [
      open,
      high * ((s.actor >= 4 ? 4 : 3) + callers),
      Math.max(2.5 * high, high + 10),
      100,
    ][s.raises]
    if (high < s.stack && target)
      list.push({ kind: "Raise", amount: Math.min(s.stack, Math.round(target * 2) / 2) })
  } else if (!price) {
    for (const part of [1 / 3, 0.75]) {
      const amount = Math.min(s.stack, Math.max(1, Math.round(2 * part * total(s)) / 2))
      if (amount !== list.at(-1).amount) list.push({ kind: "Bet", amount })
    }
  } else if (high < s.stack && s.raises < 2) {
    list.push({ kind: "Raise", amount: Math.min(s.stack, high * 3) })
  }
  return list
}
export function context(s) {
  const high = Math.max(...s.put)
  return {
    who: s.actor,
    street: s.street,
    pot: total(s),
    due: due(s),
    raises: s.raises,
    aggressor: s.aggressor,
    count: s.live.length,
    behind: s.pending.length - 1,
    high,
    callers: high > 0 ? s.live.filter((x) => s.put[x] === high).length - 1 : 0,
  }
}
// Compact public decision snapshot. No other pocket, muck or runout goes
// into either the opponent policy or the coach.
export function viewSix(s) {
  const { base, stack, put, pending, live, atStart, street, actor, board, raises, aggressor } = s
  return {
    six: true,
    base,
    stack,
    put,
    pending,
    live,
    atStart,
    street,
    actor,
    board,
    raises,
    aggressor,
    log: s.log.map(({ advice, ...entry }) => entry),
    hole: s.holes[actor],
  }
}
export function actSix(s, m, advice) {
  const a = s.actor,
    put = s.put.slice(),
    invested = s.invested.slice()
  const move = options(s).find((x) => x.kind === m.kind && x.amount === m.amount)
  if (!move) throw Error("Invalid six-max action")
  const attack = m.kind === "Raise" || m.kind === "Bet"
  const live = m.kind === "Fold" ? s.live.filter((x) => x !== a) : s.live
  if (attack) put[a] = m.amount
  if (m.kind === "Call") put[a] += m.amount
  invested[a] += put[a] - s.put[a]
  const pending = attack ? around(live, a) : s.pending.slice(1)
  const t = {
    ...s,
    live,
    pending,
    actor: pending[0] ?? -1,
    put,
    invested,
    raises: s.raises + Number(attack),
    aggressor: attack ? a : s.aggressor,
    closed: !pending.length,
    log: s.log.concat({ ...context(s), ...move, advice }),
  }
  if (live.length === 1) {
    t.ended = true
    t.winners = live
  } else if (t.closed && (t.street === 3 || Math.max(...put) === t.stack)) {
    t.board = t.runout.slice()
    t.ended = t.showdown = true
    const scores = live.map((i) => score(s.holes[i].concat(t.board)))
    t.winners = live.filter((_, i) => scores[i] === Math.max(...scores))
  }
  if (t.ended) {
    t.payouts = order.map((i) => (t.winners.includes(i) ? total(t) / t.winners.length : 0))
    t.pending = []
    t.actor = -1
    t.closed = true
  }
  return t
}
export function advanceSix(s) {
  if (!s.closed || s.ended) throw Error("Round not ready")
  const pending = post.filter((i) => s.live.includes(i))
  return {
    ...s,
    board: s.runout.slice(0, s.street + 3),
    street: s.street + 1,
    base: total(s),
    stack: 100 - s.invested[pending[0]],
    put: order.map(() => 0),
    actor: pending[0],
    pending,
    atStart: pending,
    aggressor: -1,
    closed: false,
    raises: 0,
  }
}

function traits(hole) {
  const hi = Math.max(...hole.map(rank)),
    lo = Math.min(...hole.map(rank)),
    suited = hole[0] % 4 === hole[1] % 4
  return { hi, lo, pair: hi === lo, suited, linked: suited && hi - lo <= 2 && lo >= 4 }
}
// Position-specific opening chart and simplified responses to limps, opens,
// squeezes and re-raises. The BB gets its option even after several limpers.
export function preKey(c, hole) {
  const { hi, lo, pair, suited, linked } = traits(hole)
  const blind = c.who >= 4,
    bb = c.who === 5
  const early = c.aggressor < 2,
    many = c.callers > 0
  const big = (pair && hi >= 12) || (hi === 14 && lo === 13)
  const value = big || (pair && hi >= 10) || (hi === 14 && lo >= 12)
  if (!c.raises) {
    if (bb) return value || (suited && hi >= 13 && lo >= 11) ? "Raise" : "Check"
    const open = chart[Math.min(3, c.who)][index(hole)]
    if (!many) return open ? "Raise" : c.who === 4 && suited ? "Call" : "Fold"
    if (open && (value || (hi >= 12 && lo >= 10) || (pair && hi >= 8))) return "Raise"
    return pair || linked || (suited && hi === 14) || (open && blind) ? "Call" : "Fold"
  }
  if (c.raises === 1) {
    const defend = bb && c.high <= 3.5
    if (big || (!early && value) || (suited && hi === 14 && lo === 12)) return "Raise"
    if (c.high >= 5 && !value && !(pair && hi >= 7) && !(suited && hi >= 13 && lo >= 11)) return "Fold"
    if (value || (pair && (!early || hi >= 5 || many || bb))) return "Call"
    if (
      suited &&
      (hi === 14 ||
        (hi === 13 && lo >= 9) ||
        (hi >= 10 && lo >= 9) ||
        (linked && (!early || many || bb)))
    )
      return "Call"
    if (
      defend &&
      ((suited && (hi >= 10 || hi - lo <= 4)) ||
        (hi === 14 && (!early || lo >= 8)) ||
        (hi >= 11 && lo >= 9) ||
        (!many && !early && ((hi === 13 && lo >= 5) || (lo >= 7 && hi - lo <= 2))))
    )
      return "Call"
    if (!many && !early && ((hi === 14 && lo >= 11) || (hi === 13 && lo === 12))) return "Call"
    return "Fold"
  }
  if (c.raises === 2) {
    if (big) return "Raise"
    if (value || (pair && hi >= 8 && c.due <= 10) || (suited && hi >= 13 && lo >= 11 && c.due <= 9))
      return "Call"
    return "Fold"
  }
  if (c.raises === 3 && c.high < 100 && pair && hi >= 13) return "Raise"
  return big || (c.raises === 3 && c.high < 30 && pair && hi === 11) ? "Call" : "Fold"
}
// Probability mass for the type of action taken. Also used to construct the
// opponent ranges, so a raise from UTG and a late steal imply different hands.
export function preWeights(c, hole) {
  const key = preKey(c, hole)
  const { pair, suited, hi, lo } = traits(hole)
  if (!c.raises && c.who === 5)
    return key === "Raise" ? { Raise: 0.85, Check: 0.15 } : { Check: 0.965, Raise: 0.035 }
  if (key === "Raise") {
    if (c.high >= 100 || c.raises >= 4) return { Call: 1 }
    if (!c.raises) return { Raise: 0.96, Call: 0.04 }
    return { Raise: 0.79, Call: 0.21 }
  }
  if (key === "Call") return c.high >= 100 ? { Call: 1 } : { Call: 0.86, Fold: 0.09, Raise: 0.05 }
  if (c.raises >= 2) return { Fold: 0.996, Call: 0.004 }
  const speculative = pair || suited || (hi >= 12 && lo >= 9)
  if (!c.raises)
    return speculative ? { Fold: 0.885, Call: 0.08, Raise: 0.035 } : { Fold: 0.992, Call: 0.008 }
  return speculative ? { Fold: 0.88, Call: 0.11, Raise: 0.01 } : { Fold: 0.99, Call: 0.01 }
}

export function strength(cards, board) {
  const v = score(cards.concat(board)),
    kind = v >> 20
  const h = (v >> 16) & 15,
    second = (v >> 12) & 15
  const hits = (r) => cards.some((c) => rank(c) === r)
  const top = Math.max(...board.map(rank))
  const draw = !!draws(cards, board)
  const locked = kind === 8 && h === 14
  let tier = 0
  if (kind >= 4) tier = 5
  else if (kind === 3) tier = hits(h) ? 5 : 2
  else if (kind === 2) tier = hits(h) && hits(second) ? 4 : hits(h) || hits(second) ? 3 : 1
  else if (kind === 1 && hits(h)) tier = h >= top ? 3 : 2
  else if (cards.some((c) => rank(c) === 14)) tier = 1
  // When the board plays, the public made hand confers no private advantage.
  if (board.length === 5 && score(board) === v) tier = 1
  return { tier, draw, locked }
}
export function postWeights(c, features) {
  const { tier: t, draw } = features
  const multi = c.count - 2
  if (features.locked && c.due) return { Call: 1 }
  if (c.due === 0) {
    const p = Math.min(
      0.96,
      ([0.14, 0.12, 0.18, 0.52, 0.72, 0.85][t] + (draw ? 0.26 : 0)) /
        (1 + multi * (t >= 4 ? 0.04 : 0.26)),
    )
    const large = t >= 4 ? 0.66 : t === 3 ? 0.32 : draw ? 0.48 : 0.28
    return { Check: 1 - p, Small: p * (1 - large), Large: p * large }
  }
  const price = c.due / (c.pot + c.due)
  const strong = t >= 4
  const defend = Math.max(
    0.015,
    Math.min(
      0.995,
      (([0.045, 0.12, 0.59, 0.91, 0.99, 0.999][t] + (draw ? 0.48 : 0)) *
        (1 + Math.max(-0.5, 0.23 - price) * (strong ? 0.45 : 2.35))) /
        (1 + multi * (strong ? 0.014 : 0.19) + Math.max(0, c.raises - 1) * (strong ? 0.02 : 0.57)),
    ),
  )
  const raise =
    c.raises === 1 ? defend * ([0.06, 0.025, 0.035, 0.13, 0.39, 0.62][t] + (draw ? 0.085 : 0)) : 0
  return { Fold: 1 - defend, Call: defend - raise, Raise: raise }
}
export function selectMove(moves, weights, r) {
  const mass = moves.map(
    (m, i) => weights[m.kind === "Bet" ? (i === 1 ? "Small" : "Large") : m.kind] || 0,
  )
  const sum = mass.reduce((a, b) => a + b, 0)
  if (!sum) return moves.find((m) => m.kind === "Call" || m.kind === "Check") || moves[0]
  r *= sum
  for (let i = 0; i < moves.length; i++) if ((r -= mass[i]) < 0) return moves[i]
  return moves.at(-1)
}
export function policyMove(visible, rng = Math.random) {
  const c = context(visible)
  const weights = visible.street
    ? postWeights(c, strength(visible.hole, visible.board))
    : preWeights(c, visible.hole)
  return selectMove(options(visible), weights, rng())
}
function pickCards(remaining, who, opener, callers, random) {
  const candidates = []
  for (let i = 1; i < remaining.length; i++)
    for (let j = 0; j < i; j++) {
      const h = [remaining[i], remaining[j]]
      const key = preKey(
        {
          who,
          raises: who === opener ? 0 : 1,
          high: who === opener ? 1 : 2.5,
          aggressor: opener,
          callers,
          due: 2.5,
        },
        h,
      )
      if (key === (who === opener ? "Raise" : "Call")) candidates.push(h)
    }
  const picked = candidates[Math.floor(random() * candidates.length)]
  if (!picked) throw Error("No playable combination")
  return picked
}
// Generate a legal single-raised pot, including the preflop actions in history.
function multiFlop(no, hero, count, recent, random) {
  const seats = [
    hero,
    ...shuffle(
      order.filter((x) => x !== hero),
      random,
    ).slice(0, count - 1),
  ].sort((a, b) => a - b)
  const opener = seats[0],
    holes = []
  let remaining = deck.slice()
  for (const i of [hero, ...seats.filter((x) => x !== hero)]) {
    let h
    for (let tries = 0; tries < 45; tries++) {
      h = pickCards(remaining, i, opener, Math.max(0, seats.indexOf(i) - 1), random)
      if (i !== hero || !recent.includes(index(h))) break
    }
    holes[i] = h
    remaining = remaining.filter((c) => !h.includes(c))
  }
  shuffle(remaining, random)
  for (const i of order) if (!holes[i]) holes[i] = remaining.splice(0, 2)
  let s = startSix(no, hero, holes, remaining.slice(0, 5))
  for (const i of order) {
    const action = i === opener ? "Raise" : seats.includes(i) ? "Call" : "Fold"
    s = actSix(
      s,
      options(s).find((m) => m.kind === action),
    )
  }
  return advanceSix(s)
}
export function dealSix(no, hero, count = 0, recent = [], random = Math.random, focus = true) {
  if (count) return multiFlop(no, hero, count, recent, random)
  const favor = focus && random() < 0.73
  for (let tries = 0; tries < 1500; tries++) {
    const d = shuffle(deck.slice(), random)
    const holes = order.map((i) => d.slice(2 * i, 2 * i + 2))
    if (recent.includes(index(holes[hero]))) continue
    let s = startSix(no, hero, holes, d.slice(12, 17))
    while (!s.ended && s.actor !== hero) s = actSix(s, policyMove(viewSix(s), random))
    if (s.ended) continue // A walk leaves the big blind no decision.
    if (favor && tries < 400 && preKey(context(s), holes[hero]) === "Fold") continue
    return s
  }
  throw Error("No playable deal")
}
