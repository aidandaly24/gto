import {
  actions,
  cost,
  draws,
  label,
  made,
  notation,
  pot,
  preflop,
  price,
  rank,
  score,
  seats,
} from "./holdem.js"
export const pct = (x) => Math.round(100 * x) + "%"
export const amount = (x) => Number(x.toFixed(2)) + " BB"
function chart(s, pick) {
  const { hole, raises } = s,
    name = notation(hole),
    key = preflop(hole, raises)
  const moves = actions(s),
    best = moves.findIndex((m) => m.kind === key)
  const suited = name.endsWith("s"),
    pair = name.length === 2
  const primary = rank(hole[0]) > rank(hole[1]) ? hole[0] : hole[1]
  const feature = pair
    ? "A pair already beats unpaired high cards and can flop a set."
    : suited
      ? "Sharing a suit adds flush potential when you miss a pair."
      : rank(primary) >= 13
        ? "Your high card can make top pair and removes some strong hands from the blinds."
        : "Both ranks can help make a pair, but you give up flush potential."
  let why, more
  if (raises === 0) {
    why =
      key === "Raise"
        ? name +
          " is strong enough to open on the button. " +
          feature +
          " You’ll act last on every later street."
        : name +
          " falls outside the button opening chart. " +
          (suited
            ? "Even with a shared suit, these low ranks make too many weak pairs."
            : "Weak offsuit cards rarely make strong draws and often lose to a better kicker.")
    more =
      "There’s 1.5 BB in the blinds. A 2.5 BB open would need 62.5% folds if it never won after a call. Position and the chance to make a hand let you open wider."
  } else {
    const paid = cost(s),
      total = pot(s) + paid
    const math =
      "Calling costs " +
      paid +
      " BB to play for " +
      total +
      " BB. That’s " +
      pct(price(s)) +
      " required equity"
    const weak = pair
      ? "You often face a higher pair and rarely hit a set."
      : suited
        ? "A shared suit helps, but a weak pair can still lose a large pot."
        : "An offsuit hand with a weak kicker struggles to make strong pairs or draws."
    if (raises === 1) {
      why =
        key === "Raise"
          ? name +
            " is near the top of your defense. A three-bet builds a pot against weaker hands and charges the button for playing in position."
          : key === "Call"
            ? name +
              " can defend for just 1.5 BB more. " +
              feature +
              " A re-raise risks pushing out weaker hands."
            : name + " misses the blind defense chart. " + weak + " You’ll also have to act first."
    } else if (raises === 2) {
      why =
        key === "Raise"
          ? name +
            " is strong enough to four-bet for value. The big blind can continue with worse pairs or high cards."
          : key === "Call"
            ? name +
              " can continue in position against the three-bet. Calling keeps weaker hands in and avoids facing a shove."
            : "The big blind re-raised, so many weak hands are gone. " + weak + " Let " + name + " go."
    } else if (raises === 3) {
      why =
        key === "Raise"
          ? name +
            " wants the whole stack in against the button’s strong four-bet range. A shove gets value before a scare card arrives."
          : key === "Call"
            ? name +
              " stays in for the extra " +
              paid +
              " BB. Shoving narrows the button’s range further, so take the flop instead."
            : name +
              " struggles against a fourth bet. " +
              weak +
              " The chips you already put in are sunk."
    } else {
      why =
        key === "Call"
          ? name +
            " is in the top group that continues against a shove. " +
            math +
            " with no betting left."
          : "Only the strongest hands can pay off this shove. " +
            math +
            ". " +
            name +
            " falls short against this tight range."
    }
    more =
      math +
      (raises === 4
        ? " with no future decisions."
        : " if all remaining cards were free. Future bets and position change how much equity you can realize.")
  }
  return { moves, best, pick, ok: pick === best, why, more, chart: true }
}

export function analyse(s, pick, solution) {
  if (!s.street) return chart(s, pick)
  const { moves, equity, thin } = solution
  const best = moves.reduce((k, m, i) => (m.ev > moves[k].ev ? i : k), 0)
  const top = moves[best],
    chosen = moves[pick]
  const loss = Math.max(0, top.ev - chosen.ev)
  const mixed = chosen.mix >= 0.1 && chosen.mix < 0.9
  const tolerance = Math.max(0.08, (mixed ? 0.05 : 0.025) * pot(s))
  const ok = loss <= tolerance
  const choice = ok ? chosen : top
  const board = s.board,
    v = score(s.hole.concat(board)),
    draw = draws(s.hole, board)
  const overcards = new Set(board.map(rank).filter((x) => x > rank(s.hole[0]))).size
  const pair = v >> 20 === 1,
    pocket = rank(s.hole[0]) === rank(s.hole[1])
  const high = Math.max(...board.map(rank))
  const base =
    pair && pocket && !overcards
      ? "an overpair"
      : pair && !pocket && s.hole.some((c) => rank(c) === high)
        ? "top pair"
        : made(v)
  const hand = base + draw
  const river = s.street === 3,
    facing = cost(s) > 0,
    req = price(s)
  const share = "With " + hand + ", your estimated equity is " + pct(equity) + "."
  const finished = river || s.put[1 - s.actor] === s.stack
  const potOdds =
    "Call " +
    cost(s) +
    " to play for " +
    (pot(s) + cost(s)) +
    " BB. You need " +
    pct(req) +
    (river || s.put[1 - s.actor] === s.stack ? " equity." : " equity if there’s no more betting.")
  let why, more
  if (choice.kind === "Fold" || choice.kind === "Call") {
    const fold = choice.kind === "Fold"
    why = share + " " + potOdds
    const issue =
      equity < req
        ? "The price is high relative to your share of the pot."
        : "Your share covers the immediate price."
    more =
      issue +
      " " +
      (river || s.put[1 - s.actor] === s.stack
        ? "A call ends the betting. Its expected return is your equity times the final pot, minus the cost to call."
        : fold
          ? "If another bet forces you out later, you may never see the card that improves your hand."
          : "Calling keeps bluffs in the pot. Raising can drive those hands out while a stronger range continues.")
    if (!finished && equity >= req && fold)
      why = share + " The immediate price looks good, but future bets make it hard to reach showdown."
    if (!finished && equity < req && !fold)
      why =
        share +
        " You’re short of the immediate price, but the model expects more chips on favorable cards."
  } else if (choice.kind === "Check") {
    const ip = s.actor === 1
    const detail = ip
      ? river
        ? "Check back to reach showdown without paying a raise."
        : "Check back to see another card for free."
      : "Checking lets the button bluff and keeps your options open if they bet."
    const reason =
      pocket && pair && overcards
        ? "There " +
          (overcards === 1 ? "is one overcard" : "are " + overcards + " overcards") +
          " to your pair. Weaker hands may fold to a bet."
        : equity < 0.3 && !draw
          ? "Your best bluff here doesn’t win enough folds to beat checking."
          : equity > 0.8 && !ip
            ? "You can still raise if the button bets."
            : "A larger pot gives stronger hands more room to profit."
    why = share + " " + detail
    const better = moves[1].ev > moves[2]?.ev ? moves[1] : moves.at(-1)
    more =
      reason +
      " " +
      label(better) +
      " gets about " +
      pct(better.fold) +
      " folds" +
      (better.called !== null
        ? " and leaves you with " + pct(better.called) + " equity when called."
        : ".")
  } else {
    const risk = choice.amount - s.put[s.actor]
    const value = choice.called !== null && choice.called >= 0.5
    const win =
      choice.called !== null ? " You have about " + pct(choice.called) + " equity when called." : ""
    const bet = choice.kind === "Raise" ? "Raising" : "Betting"
    why = value
      ? "You have " + hand + ". " + bet + " for value can get paid by worse hands." + win
      : "You have " +
        hand +
        ". " +
        bet +
        " gets about " +
        pct(choice.fold) +
        " folds." +
        (draw
          ? " Your draw gives you a second way to win."
          : equity < 0.4
            ? " The main gain is winning the pot right now."
            : " It can also push out hands with a chance to beat you.")
    more =
      "Risking " +
      risk +
      " BB to win " +
      pot(s) +
      " BB would require " +
      pct(risk / (risk + pot(s))) +
      " folds for a pure bluff. The model expects " +
      pct(choice.fold) +
      " folds and " +
      pct(choice.call) +
      " calls." +
      (value ? "" : win)
    if (facing) more += " " + potOdds
  }
  if (ok && mixed) {
    more = "The strategy mixes this play about " + pct(chosen.mix) + " of the time. " + more
    if (loss > 0) why = share + " " + label(chosen) + " and " + label(top) + " are both close here."
  }
  if (!ok)
    more =
      "The estimate favors " +
      label(top) +
      " over " +
      label(chosen) +
      " by " +
      amount(loss) +
      ". " +
      more
  if (thin) more += " This line rarely occurs in the model, so the estimate is less reliable."
  return { ...solution, best, pick, ok, loss, tolerance, mixed, why, more }
}
export function hint(s) {
  const due = cost(s)
  if (!s.street && !s.raises)
    return "Only the blinds are left. How often can these two ranks make a strong pair or draw in position?"
  if (due && s.raises)
    return (
      "You’re risking " +
      due +
      " more to play for " +
      (pot(s) + due) +
      " BB. Which hands would " +
      seats[1 - s.actor] +
      " bet that you still beat?"
    )
  const hand = made(score(s.holes[s.hero].concat(s.board))) + draws(s.holes[s.hero], s.board)
  return "You have " + hand + ". Which worse hands would call? Which better hands would fold?"
}
