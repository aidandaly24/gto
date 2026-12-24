import { draws, made, notation, rank, score } from "./holdem.js"
import { analyse, amount, pct } from "./coach.js"
import { headsUp } from "./field.js"
import { context, due, options, positions, post, preKey, total } from "./six.js"

const names = (ids) => ids.map((i) => positions[i]).join(", ")
const seatPhrase = [
  "under the gun",
  "in the hijack",
  "in the cutoff",
  "on the button",
  "in the small blind",
  "in the big blind",
]
const players = (n) => n + " player" + (n === 1 ? "" : "s")
function behind(s) {
  const waiting = s.pending.slice(1)
  if (!waiting.length)
    return due(s) ? "Calling closes the action." : "You act last. A check ends this round."
  const next = names(waiting)
  if (Math.max(...s.put) === s.stack) return next + " can still call behind you."
  if (s.street && s.raises >= 2) return next + " can still call, but the raise cap has been reached."
  return (
    next +
    (waiting.length === 1 ? " is" : " are") +
    " still to act and can " +
    (due(s) || !s.street ? "raise." : "bet.")
  )
}
function preAdvice(s, pick) {
  const c = context(s),
    moves = options(s),
    what = preKey(c, s.hole)
  const best = moves.findIndex((m) => m.kind === what)
  const name = notation(s.hole),
    seat = positions[s.actor],
    open = positions[c.aggressor]
  const pair = name.length === 2,
    suited = name.endsWith("s")
  const shape = pair
    ? "A pocket pair can flop a set and win a big pot."
    : suited
      ? "Suited cards can make flushes and strong draws against several hands."
      : "Offsuit hands have fewer ways to improve when a better kicker has you beat."
  const price = c.due
    ? "It costs " +
      amount(c.due) +
      " to play for " +
      amount(c.pot + c.due) +
      ". That’s " +
      pct(c.due / (c.pot + c.due)) +
      " if nobody else puts money in. "
    : ""
  const ip = post.filter((i) => s.live.includes(i)).at(-1) === s.actor
  const late = ip
    ? "You’ll have the last word after the flop."
    : s.actor >= 4
      ? "You’ll often act first after the flop."
      : "Later seats can still take position on you."
  let why, more
  if (!c.raises && !c.callers && s.actor !== 5) {
    const left =
      c.behind === 1
        ? "Only the big blind remains."
        : players(c.behind) + " still have cards behind you."
    why =
      what === "Raise"
        ? "Open " +
          name +
          " " +
          seatPhrase[s.actor] +
          ". " +
          left +
          " Raising can take down both blinds or thin the field."
        : what === "Call"
          ? "Complete for half a blind with " +
            name +
            ". You get a discount, but the big blind can still raise."
          : name +
            " misses the " +
            seat +
            " opening range. " +
            left +
            " Limping lets the table enter cheaply."
    if (s.actor === 4 && what === "Raise")
      why =
        "Only the big blind remains. Raise " +
        name +
        " to pressure that wide range before you have to play out of position."
    more =
      shape +
      " " +
      late +
      " " +
      (s.actor === 0
        ? "Compare this hand on the button, where only the blinds remain."
        : "Earlier seats have folded, so you can open more hands than you could from UTG.")
  } else if (!c.raises) {
    why =
      what === "Check"
        ? "You already posted the full blind. Check to see a free flop against " +
          players(c.count - 1) +
          "."
        : what === "Raise"
          ? "Raise over the limpers with " +
            name +
            ". Charge speculative hands and try to play against fewer opponents."
          : what === "Fold"
            ? "The limpers offer a better price, but " + name + " makes too many vulnerable pairs."
            : "Behind limpers, " + name + " can enter cheaply and make a strong hand in a crowded pot."
    more = price + shape + " " + late
  } else {
    const caller = c.callers ? " and " + (c.callers === 1 ? "one caller" : c.callers + " callers") : ""
    const villain = open + (c.raises === 1 ? " opened" : " re-raised") + " to " + amount(c.high) + "."
    const strong =
      c.raises >= 2
        ? "A re-raise narrows the likely hands toward big pairs and strong aces."
        : c.aggressor <= 1
          ? open + " opened into several players, so give that range more credit."
          : open + " can start wider than an early opener."
    if (what === "Raise") {
      why = c.callers
        ? "Squeeze with " +
          name +
          " against " +
          open +
          caller +
          ". A re-raise charges the callers and can isolate the opener."
        : name +
          " is strong enough to raise for value against " +
          open +
          ". Build the pot while weaker hands can still call."
    } else if (what === "Call") {
      why = c.callers
        ? "The extra calls improve your price with " +
          name +
          ", but you need to beat more hands. " +
          shape
        : "Call " +
          amount(c.due) +
          " with " +
          name +
          ". " +
          (s.actor === 5 ? "Your blind counts toward the price. " : "") +
          behind(s)
    } else {
      why =
        villain +
        " " +
        (c.callers
          ? "The extra chips look tempting, but " + name + " has to beat several ranges."
          : strong + " " + name + " falls short here.")
    }
    more =
      price +
      behind(s) +
      " " +
      (c.callers
        ? "A caller can hold pairs or suited hands. On connected boards, watch for two pair, sets and straights."
        : shape + " " + late)
  }
  return {
    six: true,
    chart: true,
    best,
    pick,
    moves,
    why,
    more,
    ok: best === pick,
    table: positions[s.actor] + " · " + players(c.count) + " live",
  }
}
// Pair and draw quality matter more when multiple ranges can improve.
// Use the public board and hero's cards, never the runout or actual callers.
function readBoard(s) {
  const { board, hole } = s
  const cards = hole.concat(board)
  const v = score(cards),
    kind = v >> 20,
    high = (v >> 16) & 15
  const ranks = board.map(rank),
    top = Math.max(...ranks),
    pocket = rank(hole[0]) === rank(hole[1])
  const paired = new Set(ranks).size < board.length
  const suited = hole.find((c) => cards.filter((d) => d % 4 === c % 4).length === 4)
  if (s.street === 3 && v === score(board))
    return "Your best five cards are on the board. You can only tie with another player using the board, and any better hand beats you."
  if (kind >= 6)
    return "Think about the strongest hand an opponent can make here. How many weaker hands could still call a big bet?"
  if (suited !== undefined && s.street < 3 && kind < 5) {
    const nut = hole.some((c) => c % 4 === suited % 4 && rank(c) === 14)
    return (
      (nut
        ? "You can make the ace-high flush. That matters when a second player could be drawing to a smaller flush."
        : "A flush card can help someone else too. Check which higher cards of that suit are still missing.") +
      (paired ? " The paired board also makes a full house possible." : "")
    )
  }
  if (kind === 3 && pocket)
    return "You have a set. Only one more card of that rank is unaccounted for. Look for calls from strong pairs on this board."
  if (kind === 1 && ranks.filter((r) => r === high).length === 2)
    return "The pair belongs to everyone. Compare your kickers. An opponent holding that rank has at least three of a kind."
  if (kind === 1 && high === top)
    return "You have top pair. Count which worse kickers can call the bet, then consider sets and two pair across all the remaining hands."
  if (kind === 1 && high > top)
    return "You hold an overpair. Extra callers give you more chances to get paid, but also more chances to run into a set or two pair."
  if (kind === 1)
    return "You have a pair below the highest board card. A bet into several players can come from a stronger pair, even if you beat a few draws."
  if (kind === 0)
    return s.street === 3
      ? "With high card, ask how many hands must fold for a bluff to work. A single caller can spoil it."
      : "An overcard can pair your hand and still give another player two pair. Count the cards that make you a likely winner."
  if (paired)
    return "A paired board puts full houses in play. Look at which players could have called earlier with that rank."
  return "Compare your holding with the hands that would call a bet. As more players continue, the strongest of those hands matters most."
}
export function gradeSix(s, pick, model) {
  if (!s.street) return preAdvice(s, pick)
  if (!model.field) {
    const grade = analyse(headsUp(s), pick, model)
    const last = positions[s.atStart[1]]
    for (const key of ["why", "more"]) grade[key] = grade[key].replaceAll("the button", last)
    grade.more +=
      " " +
      positions[s.atStart[0]] +
      " acts first. " +
      last +
      " has position. Chips from folded players stay in the pot."
    return grade
  }
  const { moves, equity, bySeat } = model
  const best = moves.reduce((i, m, j) => (m.ev > moves[i].ev ? j : i), 0)
  const tolerance = Math.max(0.12, 0.025 * total(s)),
    loss = moves[best].ev - moves[pick].ev,
    ok = loss <= tolerance
  const play = ok ? moves[pick] : moves[best],
    count = bySeat.length,
    price = due(s) / (total(s) + due(s))
  const hero = made(score(s.hole.concat(s.board))) + draws(s.hole, s.board)
  const opponent =
    bySeat.find((x) => x.seat === s.aggressor) || bySeat.reduce((a, b) => (a.equity < b.equity ? a : b))
  const comparison =
    count > 1
      ? "Your equity is " +
        pct(opponent.equity) +
        " against " +
        positions[opponent.seat] +
        " alone and " +
        pct(equity) +
        " against all " +
        count +
        "."
      : "You have about " + pct(equity) + " equity against " + positions[opponent.seat] + "."
  const note =
    count > 1 ? "One call keeps a bluff from winning immediately." : "Only one opponent remains."
  let why, more
  if (play.kind === "Fold" || play.kind === "Call") {
    why =
      comparison +
      " Calling " +
      amount(due(s)) +
      " needs " +
      pct(price) +
      " equity if the betting ends here."
    const call = moves.find((m) => m.kind === "Call")
    const pressure =
      call.pressure > 0
        ? " After you call, expect a raise behind you about " + pct(call.pressure) + " of the time. "
        : " "
    more =
      "You have " +
      hero +
      "." +
      pressure +
      (s.pending.length > 1
        ? "Another call increases the pot, but usually leaves you against a stronger set of hands."
        : "Chips you’ve already put in are part of the pot. Only the extra call counts as a cost.")
    if (play.kind === "Fold" && price <= equity)
      why =
        "With " +
        hero +
        ", your " +
        pct(equity) +
        " raw equity covers the immediate price. " +
        (s.pending.length > 1
          ? "A player behind can still continue and cut into that return."
          : "The estimated call is close to break-even.")
  } else if (play.kind === "Check") {
    const small = moves[1]
    why =
      "You have " +
      hero +
      ". " +
      (s.pending.length === 1
        ? s.street === 3
          ? "Checking takes this hand to showdown."
          : "Check back and see the next card for free."
        : "Check first. " + names(s.pending.slice(1)) + " can still bet.") +
      (count > 1
        ? " A " +
          small.amount +
          " BB bet gets everyone to fold about " +
          pct(small.fold) +
          " of the time."
        : "")
    more =
      comparison +
      " " +
      (count > 1
        ? "More opponents means more chances that someone connected with the board. Be selective about betting one pair."
        : "Consider what weaker hands could pay you.")
  } else {
    const risk = play.amount - s.put[s.actor],
      needed = risk / (total(s) + risk)
    const attack = play.kind === "Raise" ? "Raising" : "Betting"
    const value = play.called !== null && play.called >= 0.5
    why = value
      ? "With " +
        hero +
        ", " +
        attack.toLowerCase() +
        " can get paid by worse hands. When called without a raise, your expected share is " +
        pct(play.called) +
        "."
      : "You have " +
        hero +
        ". " +
        attack +
        " wins immediately about " +
        pct(play.fold) +
        " of the time. " +
        (draws(s.hole, s.board)
          ? "Your draw can win even if someone calls."
          : "Your equity before anyone responds is " + pct(equity) + ".")
    more =
      comparison +
      " " +
      (value
        ? "For " +
          amount(risk) +
          " more, you get at least one call without a raise about " +
          pct(play.calls) +
          " of the time. " +
          (play.pressure ? "A raise comes back about " + pct(play.pressure) + " of the time." : "")
        : "A pure bluff risks " +
          amount(risk) +
          " to win " +
          amount(total(s)) +
          " and needs " +
          pct(needed) +
          " folds from the whole table. " +
          note)
  }
  if (s.street === 3 && score(s.board) === ((8 << 20) | (14 << 16))) {
    why =
      "The royal flush on the board plays for everyone. You own an equal share of the pot as long as you don’t fold."
    more =
      "Nobody can make a better hand. Any extra chips matched by every remaining player come back in the split."
  }
  const boardNote = count > 1 && score(s.board) !== ((8 << 20) | (14 << 16)) ? readBoard(s) : ""
  return {
    ...model,
    best,
    pick,
    loss,
    tolerance,
    ok,
    why,
    more,
    waiting: behind(s),
    hand: hero,
    boardNote,
  }
}
export function sixHint(s) {
  if (!s.street)
    return (
      (s.raises
        ? positions[s.aggressor] +
          " raised. " +
          (context(s).callers
            ? "How does another caller affect your price and the strength you need? "
            : "Which worse hands could continue against a re-raise? ")
        : "Where will you act after the flop? ") + behind(s)
    )
  return (
    "You have " +
    made(score(s.holes[s.hero].concat(s.board))) +
    draws(s.holes[s.hero], s.board) +
    ". " +
    behind(s) +
    " " +
    (due(s) ? "Count your call once in the final pot." : "Which worse hands would pay you?")
  )
}
export function sixPrompt(s) {
  const last = s.log.findLastIndex((e) => e.who === s.hero && e.street === s.street)
  const recent = s.log.slice(last + 1).filter((e) => e.street === s.street && e.kind !== "Fold")
  const lead = recent.findLast((e) => e.kind === "Bet" || e.kind === "Raise")
  const calls = recent.filter(
    (e) => e.kind === "Call" && (!lead || recent.indexOf(e) > recent.indexOf(lead)),
  )
  if (lead)
    return (
      positions[lead.who] +
      (lead.kind === "Raise" ? " raises to " : " bets ") +
      amount(lead.amount) +
      (calls.length
        ? " · " + names(calls.map((e) => e.who)) + (calls.length === 1 ? " calls" : " call")
        : "")
    )
  if (!s.street)
    return calls.length
      ? players(calls.length) + (calls.length === 1 ? " limps." : " limp.")
      : s.actor === 0
        ? "You act first. Five players behind."
        : "It folds to you " + seatPhrase[s.hero] + "."
  if (recent.length)
    return recent.length === 1
      ? positions[recent[0].who] + " checks."
      : "Checked to you · " + s.live.length + " players"
  return "You act first · " + s.live.length + " players"
}
