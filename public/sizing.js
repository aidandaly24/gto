// Explain the choices actually offered at this decision. The action menu
// sets the amounts before the solver compares them.
export function sizingGuide(s, moves) {
  const high = Math.max(...s.put)
  const paid = s.put[s.actor]
  const bets = moves.filter((m) => m.kind === "Bet")
  if (bets.length) {
    const pot = s.base + s.put.reduce((a, b) => a + b, 0)
    const [small, large] = bets.map((m) => m.amount)
    if (!large)
      return {
        title: `Bet size · ${small} BB all-in`,
        rule: `The pot is ${pot} BB. Both preset sizes would use your entire stack.`,
        why: "Checking keeps your chips. A shove leaves no chips for another bet.",
      }
    return {
      title: `Bet sizes · ${small} or ${large} BB`,
      rule:
        `With ${pot} BB in the pot, Deadeye rounds ⅓ and ¾ pot to the nearest half blind.` +
        (large === s.stack ? ` Your stack caps the larger bet at ${large} BB.` : ""),
      why: "A small bet can get more calls from weaker hands. A big bet risks more, so consider which worse hands will still call and which better hands might fold.",
    }
  }
  const raise = moves.find((m) => m.kind === "Raise")
  if (!raise) {
    if (high === s.stack)
      return {
        title: "Why no raise?",
        rule: `Calling costs your last ${high - paid} BB.`,
        why: "The bet already puts you all-in, so you can only call or fold.",
      }
    return {
      title: "Why no re-raise?",
      rule: "Deadeye allows one raise after a bet on each postflop street.",
      why: "This limit keeps the simulation small. A real no-limit game can allow further raises.",
    }
  }
  const target = raise.amount
  const title = `Raise size · ${target} BB total` + (paid ? ` (${target - paid} more)` : "")
  if (s.street) {
    const cap = target === s.stack ? ` You have only ${target} BB, so raising puts you all-in.` : ""
    return {
      title,
      rule: `The preset is 3 × ${high} BB = ${high * 3} BB.` + cap,
      why:
        s.live?.length > 2
          ? "Everyone still in must respond. A bluff has to get through the whole field."
          : "Before raising, name a worse hand that might call or a better one that might fold.",
    }
  }
  const callers = s.put.filter((x) => x === high).length - 1
  if (!s.raises) {
    if (callers)
      return {
        title,
        rule: `Start at ${target - callers} BB and add 1 BB for each player who just called the blind (${callers}).`,
        why: "The pot has grown. A bigger raise makes it harder for everyone to see a cheap flop.",
      }
    const sb = s.six && s.actor === 4
    return {
      title,
      rule: sb
        ? "Deadeye opens to 3 BB from the small blind. Your posted 0.5 BB counts."
        : "Deadeye opens to 2.5 big blinds when nobody has entered the pot.",
      why: sb
        ? "You’ll act first after the flop. The larger size charges the big blind more to play with position."
        : "Use the same size for strong and weaker opens so the amount doesn’t give away your cards.",
    }
  }
  if (target === s.stack)
    return {
      title,
      rule: `You already have ${paid} BB in. Deadeye only offers an all-in raise here.`,
      why: "With so much committed, compare the cost of a shove with what you can win against hands that call.",
    }
  if (!s.six)
    return {
      title,
      rule: `Heads-up training uses a fixed sequence of 2.5, 11 and 24 BB before a shove. Your ${paid} BB counts.`,
      why:
        s.raises === 1
          ? "The big blind sizes up because the button gets to act last after the flop."
          : "The pot is already large. Even a smaller multiplier puts pressure on the big blind.",
    }
  if (s.raises === 1) {
    const blind = s.actor >= 4
    const factor = blind ? 4 : 3
    const extra = callers ? ` plus one more open per caller (${callers})` : ""
    return {
      title,
      rule: `Deadeye uses ${factor}× the ${high} BB open${extra}. That’s ${factor + callers} × ${high} = ${target} BB.`,
      why: callers
        ? "The callers added chips to the pot. The bigger size makes it harder for them all to stay in."
        : blind
          ? "Deadeye uses a larger size from the blinds to make a cheap flop less attractive."
          : "You’ll act after the opener on the flop, so you can risk less than a player raising from the blinds.",
    }
  }
  return {
    title,
    rule: `Deadeye takes the larger of 2.5 × ${high} BB and ${high} BB plus 10 BB, rounded to half a blind.`,
    why: "The pot is already large. A smaller multiplier still puts a lot of chips at risk.",
  }
}
