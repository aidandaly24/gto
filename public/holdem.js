// Two live seats from a six-max table. Chips are in BB, in half-blind increments.
export const seats = ["BB", "BTN"],
  streets = ["Preflop", "Flop", "Turn", "River"]
export const deck = Array.from({ length: 52 }, (_, i) => i)
const ranks = "23456789TJQKA",
  suits = "shdc"
export const rank = (c) => (c >> 2) + 2
export const text = (cards) => cards.map((c) => ranks[c >> 2] + suits[c % 4]).join("")
export function index([a, b]) {
  const x = 14 - rank(a),
    y = 14 - rank(b)
  return a % 4 === b % 4 ? Math.min(x, y) * 13 + Math.max(x, y) : Math.max(x, y) * 13 + Math.min(x, y)
}
export function notation([a, b]) {
  const hi = Math.max(a, b) >> 2,
    lo = Math.min(a, b) >> 2
  return ranks[hi] + ranks[lo] + (hi === lo ? "" : a % 4 === b % 4 ? "s" : "o")
}
let opens
export function initChart(engine) {
  opens = Array.from({ length: 169 }, (_, k) => Boolean(engine.button_open(k)))
}
export const preflop = (hole, raises) => {
  const [hi, lo] = hole.map(rank).sort((a, b) => b - a)
  const pair = hi === lo,
    suited = hole[0] % 4 === hole[1] % 4,
    gap = hi - lo
  const premium = (pair && hi >= 12) || (hi === 14 && lo === 13)
  if (!raises) return opens[index(hole)] ? "Raise" : "Fold"
  if (raises === 1) {
    if (premium || (pair && hi >= 10) || (hi === 14 && lo >= 11) || (suited && hi === 13 && lo === 12))
      return "Raise"
    if (
      pair ||
      hi === 14 ||
      (suited && (hi >= 11 || gap <= 4 || lo >= 5)) ||
      (hi === 13 && lo >= 6) ||
      (hi === 12 && lo >= 8) ||
      (hi >= 8 && lo >= 7 && gap <= 2) ||
      (hi === 11 && lo === 8)
    )
      return "Call"
  } else if (raises === 2) {
    if (premium) return "Raise"
    if (
      (pair && hi >= 5) ||
      (hi === 14 && lo >= 11) ||
      (hi === 13 && lo === 12) ||
      (suited && ((hi === 14 && lo >= 4) || (lo >= 8 && gap <= 3)))
    )
      return "Call"
  } else if (raises === 3) {
    if (pair && hi >= 13) return "Raise"
    if (premium || (pair && hi >= 10) || (suited && hi === 14 && lo === 12)) return "Call"
  } else if (premium) return "Call"
  return "Fold"
}

// A rank fits in six nibbles. The category dominates all five tie breakers.
// The same evaluation works for the flop, turn, river and a board that plays.
const names = [
  "high card",
  "pair",
  "two pair",
  "three of a kind",
  "straight",
  "flush",
  "full house",
  "four of a kind",
  "straight flush",
]
const top = (bits) => 31 - Math.clz32(bits)
function straight(mask) {
  if (mask & (1 << 14)) mask |= 2
  return top(mask & (mask << 1) & (mask << 2) & (mask << 3) & (mask << 4))
}
function best(mask, n) {
  let v = 0
  for (let i = 0; i < n; i++) {
    const k = top(mask)
    v = (v << 4) + k
    mask ^= 1 << k
  }
  return v
}
const suitMasks = new Int32Array(4)
export function score(cards) {
  let bits = 0,
    pairs = 0,
    trips = 0,
    quads = 0,
    flush = 0
  suitMasks.fill(0)
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i],
      b = 1 << rank(c)
    quads |= trips & b
    trips |= pairs & b
    pairs |= bits & b
    bits |= b
    suitMasks[c % 4] |= b
  }
  for (const m of suitMasks) {
    let x = m
    for (let j = 0; j < 4 && x; j++) x &= x - 1
    if (x) flush = m
  }
  const sf = straight(flush),
    st = straight(bits)
  if (sf > 0) return 0x800000 + (sf << 16)
  if (quads) return 0x700000 + (top(quads) << 16) + (top(bits ^ quads) << 12)
  if (trips && pairs ^ (1 << top(trips)))
    return 0x600000 + (top(trips) << 16) + (top(pairs ^ (1 << top(trips))) << 12)
  if (flush) return 0x500000 + best(flush, 5)
  if (st > 0) return 0x400000 + (st << 16)
  if (trips) return 0x300000 + (top(trips) << 16) + (best(bits ^ trips, 2) << 8)
  if (pairs & (pairs - 1)) {
    const a = top(pairs),
      b = top(pairs ^ (1 << a))
    return 0x200000 + (a << 16) + (b << 12) + (top(bits ^ (1 << a) ^ (1 << b)) << 8)
  }
  if (pairs) return 0x100000 + (top(pairs) << 16) + (best(bits ^ pairs, 3) << 4)
  return best(bits, 5)
}
const faces = [
  "",
  "",
  "twos",
  "threes",
  "fours",
  "fives",
  "sixes",
  "sevens",
  "eights",
  "nines",
  "tens",
  "jacks",
  "queens",
  "kings",
  "aces",
]
const single = [
  "",
  "",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "jack",
  "queen",
  "king",
  "ace",
]
export function made(v) {
  const c = v >> 20,
    h = (v >> 16) & 15,
    l = (v >> 12) & 15
  if (c === 0) return single[h] + " high"
  if (c === 1) return "a pair of " + faces[h]
  if (c === 2) return "two pair, " + faces[h] + " and " + faces[l]
  if (c === 3) return "three " + faces[h]
  if (c === 6) return faces[h] + " full of " + faces[l]
  if (c === 7) return "four " + faces[h]
  return (/^[aeiou]/.test(single[h]) ? "an " : "a ") + single[h] + "-high " + names[c]
}
export function draws(hole, board) {
  const all = hole.concat(board),
    kind = score(all) >> 20,
    draws = []
  if (board.length === 5 || kind >= 5) return ""
  if (hole.some((c) => all.filter((x) => x % 4 === c % 4).length === 4)) draws.push("flush")
  if (kind < 4) {
    const mask = all.reduce((a, c) => a | (1 << rank(c)), 0),
      shared = board.reduce((a, c) => a | (1 << rank(c)), 0)
    let outs = 0
    for (let r = 2; r <= 14; r++) if (straight(mask | (1 << r)) > straight(shared | (1 << r))) outs++
    if (outs) draws.push(outs > 1 ? "straight" : "gutshot")
  }
  return draws.length ? " with a " + draws.join(" and ") + " draw" : ""
}
export function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}
export const pot = (s) => s.base + s.put[0] + s.put[1]
export const cost = (s) => s.put[1 - s.actor] - s.put[s.actor]
export const label = (a) =>
  a.kind + (a.kind === "Raise" ? " to" : "") + (a.amount ? " " + a.amount + " BB" : "")
export const price = (s) => cost(s) / (pot(s) + cost(s))
export function actions(s, future = false) {
  const due = cost(s),
    high = s.put[1 - s.actor],
    moves = []
  if (due > 0) {
    moves.push({ kind: "Fold" })
    if (s.street || s.raises) moves.push({ kind: "Call", amount: due })
    if (high < s.stack && !future && (s.street ? s.raises < 2 : s.raises < 4)) {
      const amount = s.street ? Math.min(s.stack, 3 * high) : [2.5, 11, 24, 100][s.raises]
      moves.push({ kind: "Raise", amount })
    }
  } else {
    moves.push({ kind: "Check" })
    for (const f of future ? [0.66] : [1 / 3, 0.75]) {
      const amount = Math.min(s.stack, Math.max(1, Math.round(2 * f * pot(s)) / 2))
      if (amount !== moves.at(-1).amount) moves.push({ kind: "Bet", amount })
    }
  }
  return moves
}
// Pure transition shared by live play and the solver's abstract game.
export function step(s, m) {
  const actor = 1 - s.actor,
    put = s.put.slice()
  if (m.kind === "Fold") return { ...s, winner: actor, ended: true }
  if (m.kind === "Check") return { ...s, actor, checked: true, closed: s.checked }
  if (m.kind === "Call") {
    put[s.actor] = put[actor]
    return { ...s, actor, put, closed: true }
  }
  put[s.actor] = m.amount
  return { ...s, actor, put, raises: s.raises + 1 }
}
export function streetStart(s) {
  return {
    ...s,
    base: pot(s),
    stack: s.stack - s.put[0],
    put: [0, 0],
    actor: 0,
    street: s.street + 1,
    raises: 0,
    checked: false,
    closed: false,
  }
}
export function act(s, move, advice) {
  const event = { ...move, who: s.actor, street: s.street, pot: pot(s), advice }
  const t = step(s, move)
  t.log = s.log.concat(event)
  if (t.closed && (t.street === 3 || t.put[0] === t.stack)) {
    t.board = t.runout.slice()
    const [x, y] = t.holes.map((h) => score(h.concat(t.board)))
    t.ended = t.showdown = true
    t.winner = x === y ? -1 : x > y ? 0 : 1
  }
  return t
}
export function reveal(s) {
  return { ...streetStart(s), board: s.runout.slice(0, s.street + 3) }
}
export function deal(no, mode, recent = [], random = Math.random, focus = true) {
  const flop = mode === 10
  const hero = mode === 8 ? 1 : mode === 9 ? 0 : no % 2
  const playable = flop || (focus && (no === 1 || random() < 0.62))
  let holes, runout
  for (let i = 0; i < 5000; i++) {
    const cards = shuffle(deck.slice(), random)
    holes = [cards.slice(0, 2), cards.slice(2, 4)]
    if (i < 4500 && recent.includes(index(holes[hero]))) continue
    if ((!hero || playable) && preflop(holes[1], 0) !== "Raise") continue
    if ((flop || (focus && no === 1)) && preflop(holes[0], 1) !== "Call") continue
    if (hero && playable && !flop && no > 1 && preflop(holes[0], 1) === "Fold" && random() < 0.6)
      continue
    if (!hero && playable && preflop(holes[0], 1) === "Fold") continue
    runout = cards.slice(4, 9)
    break
  }
  if (!runout) throw Error("Could not draw a legal deal")
  let s = {
    no,
    hero,
    holes,
    runout,
    board: [],
    log: [],
    base: 0.5,
    put: [1, 0],
    actor: 1,
    street: 0,
    stack: 100,
    raises: 0,
    checked: false,
    closed: false,
  }
  if (!hero || flop) s = act(s, actions(s)[1])
  if (flop) s = reveal(act(s, actions(s)[1]))
  return s
}
// Only this public state plus the acting player's own two cards can enter a solve.
export function perspective(s) {
  const { street, board, actor, stack, base, put, raises, checked } = s
  return {
    street,
    board,
    actor,
    stack,
    base,
    put,
    raises,
    checked,
    hole: s.holes[actor],
    log: s.log.map(({ street, who, kind, amount }) => ({ street, who, kind, amount })),
  }
}
