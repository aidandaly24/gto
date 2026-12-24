import {
  actSix,
  advanceSix,
  dealSix,
  initSix,
  options,
  policyMove,
  positions,
  rotate,
  startSix,
  total,
  viewSix,
} from "./six.js"
import { gradeSix, sixHint, sixPrompt } from "./six-coach.js"
import { sizingGuide } from "./sizing.js"
import { clockButton, delayFor, paceMenu } from "./pace.js"
import {
  actions,
  act,
  cost,
  deal,
  index,
  notation,
  initChart,
  label,
  made,
  perspective,
  pot,
  preflop,
  reveal,
  score,
  seats,
  streets,
  text,
} from "./holdem.js"
import { analyse, hint, pct, amount } from "./coach.js"
import { createSolver } from "./tree.js"

const key = "deadeye.play.2"
let store = {
  no: 0,
  mode: 7,
  recent: [],
  history: [],
  done: 0,
  right: 0,
  perStreet: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
}
let worker,
  local,
  wasm,
  symbols = {},
  selected,
  showSaved = false,
  working = false
export function setup(engine, mod) {
  initChart(engine)
  initSix(engine)
  wasm = mod
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (saved?.s?.holes && Array.isArray(saved.history)) store = saved
  } catch {}
  return store.s != null
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(store))
  } catch {}
}
async function solve(publicState) {
  if (!local)
    try {
      worker ??= new Worker("/solve-worker.js", { type: "module" })
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) =>
          data.failure ? reject(Error(data.failure)) : resolve(data.solution)
        worker.onerror = reject
        worker.postMessage(publicState)
      })
    } catch {
      worker?.terminate()
      const e = new WebAssembly.Instance(wasm).exports
      e.__wasm_call_ctors()
      local = createSolver(e)
    }
  return local(publicState)
}
async function opponent(s) {
  if (s.ended || s.closed || s.actor === s.hero) return s
  const moves = actions(s)
  if (!s.street)
    return act(
      s,
      moves.find((m) => m.kind === preflop(s.holes[s.actor], s.raises)),
    )
  const policy = await solve(perspective(s))
  let r = Math.random()
  for (let i = 0; i < moves.length; i++) if ((r -= policy.moves[i].mix) <= 0) return act(s, moves[i])
  return act(s, moves.at(-1))
}
let seatChoice = -1,
  flopChoice = 3,
  gameChoice = 11
const seatName = (s, who) => (s.six ? positions[who] : seats[who])
const nextMoves = (s) => (s.six ? options(s) : actions(s))
async function opponents(s) {
  if (!s.six) return opponent(s)
  // All public betting decisions precede the next board reveal. After a fold
  // finish the table privately, keeping the table view at the folding decision.
  while (!s.ended) {
    if (s.closed) {
      if (s.live.includes(s.hero)) break
      s = advanceSix(s)
    }
    if (s.actor === s.hero) break
    const v = viewSix(s)
    let move
    if (s.street && s.atStart.length === 2 && s.live.includes(s.hero)) {
      const policy = await solve(v)
      let x = Math.random()
      const idx = policy.moves.findIndex((m) => (x -= m.mix) <= 0)
      move = options(s).at(idx)
    } else move = policyMove(v)
    s = actSix(s, move)
  }
  return s
}
async function fresh(mode) {
  let s
  if (mode >= 11) {
    const hero = store.fixedSeat >= 0 ? store.fixedSeat : rotate(store.lastSeat)
    s = dealSix(
      store.no + 1,
      hero,
      mode === 12 ? store.flopCount || 3 : 0,
      store.recent,
      Math.random,
      !store.unbiased,
    )
    s = await opponents(s)
    store.lastSeat = hero
  } else {
    s = await opponent(deal(store.no + 1, mode, store.recent, Math.random, !store.unbiased))
  }
  store.mode = mode
  store.no = s.no
  store.recent = [index(s.holes[s.hero]), ...store.recent].slice(0, 18)
  store.after = false
  store.s = s
}
const coached = (s) => s.log.filter((e) => e.advice)
const current = () => store.s
function archive(s) {
  store.history = store.history.filter((h) => h.no !== s.no)
  if (s.ended || s.saved) store.history.unshift(s)
  let saved = 0,
    other = 0
  store.history = store.history.filter((h) => (h.saved ? ++saved <= 100 : ++other <= 100))
}
function record(s, grade) {
  const stats = store.perStreet[coached(s).at(-1).street]
  if (s.six) {
    store.byPosition ??= positions.map(() => [0, 0])
    store.byPosition[s.hero][0] += Number(grade.ok)
    store.byPosition[s.hero][1]++
  }
  stats[0] += Number(grade.ok)
  stats[1]++
  store.done++
  store.right += Number(grade.ok)
  store.after = true
  store.s = s
  archive(s)
}
function handAt(no) {
  return no === current()?.no ? current() : store.history.find((h) => h.no === no)
}
// Recreate the bets and stack as they stood before the chosen action.
function atDecision(original, stop) {
  let t = {
    ...original,
    no: original.no,
    saved: false,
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
    ended: false,
    showdown: false,
    winner: undefined,
    replay: true,
  }
  if (original.six) {
    t = { ...startSix(original.no, original.hero, original.holes, original.runout), replay: true }
  }
  for (const entry of original.log) {
    if (t.closed) t = t.six ? advanceSix(t) : reveal(t)
    if (entry === stop) break
    t = t.six ? actSix(t, entry, entry.advice) : act(t, entry, entry.advice)
  }
  return t
}
export function busy() {
  return working
}
export async function handle(cmd, r, first) {
  let [op, num, sub] = cmd.split("-")
  const live = r.mode >= 7
  let sound,
    send = cmd
  const s = current()
  if (op === "init" && !store.sixReady) {
    store.sixReady = true
    if (s && !s.ended) store.paused = { s, after: store.after, mode: store.mode }
    await fresh(first && r.mode === 7 ? 7 : 11)
    send = "full-" + (store.mode - 7)
  } else if (op === "init" && !s) {
    await fresh(11)
    send = "full-4"
  } else if (op === "modes" || op === "multiway") {
    seatChoice = store.fixedSeat ?? -1
    flopChoice = store.flopCount || 3
    gameChoice = store.mode === 12 ? 12 : 11
    if (op === "multiway") {
      gameChoice = 12
      flopChoice = 3
      send = "modes"
    }
  } else if (op === "choosegame" || op === "chooseseat" || op === "chooseflop") {
    if (op === "choosegame") gameChoice = Number(num)
    if (op === "chooseseat") seatChoice = Number(num) - 1
    if (op === "chooseflop") flopChoice = Number(num)
    send = "idle"
  } else if (op === "dealgame") {
    store.flopCount = flopChoice
    store.fixedSeat = seatChoice
    await fresh(gameChoice)
    send = "full-" + (store.mode - 7)
    sound = "deal"
  } else if (op === "paused" && store.paused) {
    Object.assign(store, store.paused)
    delete store.paused
    send = "full-" + (store.mode - 7)
  } else if (op === "mode" && +num >= 7) {
    if (+num !== store.mode || s.ended) await fresh(+num)
    else send = "full-" + (+num - 7)
  } else if (op === "focus") {
    store.unbiased = !store.unbiased
    send = "idle"
  } else if (op === "pace" && r.pop === "settings") {
    store.pace = num
    send = "idle"
  } else if (op === "next" && r.mode === 5 && !r.review.length) {
    // Finishing the mistake queue should return to the selected table.
    send = "full-" + (store.mode - 7)
  } else if (op === "resume") {
    send = "full-" + (store.mode - 7)
  } else if (op === "archive") {
    selected = +num
    send = "trace"
  } else if (op === "savedhands") {
    showSaved = !showSaved
    send = "filter-3"
  } else if (op === "inspectlive") {
    selected = +num
    store.spot = +sub
    send = "detail"
  } else if (op === "trace") {
    selected = s.no
  } else if (op === "detail") {
    selected = s.no
    store.spot = coached(s).length - 1
  } else if (op === "replay") {
    const original = handAt(+num)
    const stop = coached(original)[+sub]
    const t = atDecision(original, stop)
    t.no = store.no + 1
    if (original.six && store.mode < 11) store.mode = 11
    if (!original.six && store.mode >= 11) store.mode = 7
    store.s = t
    store.no = t.no
    store.after = false
    send = "full-" + (store.mode - 7)
    sound = "deal"
  } else if (live && !r.page && !r.pop) {
    if (op === "pick" && !store.after && nextMoves(s)[num - 1]) {
      const move = nextMoves(s)[num - 1]
      const visible = s.six ? viewSix(s) : perspective(s)
      const policy = s.street ? await solve(visible) : null
      const advice = s.six
        ? gradeSix(visible, Number(num) - 1, policy)
        : analyse(visible, Number(num) - 1, policy)
      const played = s.six ? actSix(s, move, advice) : act(s, move, advice)
      const t = await opponents(played)
      if (s.six && move.kind === "Fold" && !played.ended) {
        const { board, street, stack, live, put, base, aggressor } = played
        t.foldView = { board, street, stack, live, put, base, aggressor, showdown: false }
      }
      record(t, advice)
      send = "grade-" + Number(advice.ok)
      sound = move.amount ? "chips" : "deal"
    } else if (op === "next" || op === "skip") {
      if (s.ended || op === "skip") await fresh(store.mode)
      else if (store.after) {
        if (s.closed) store.s = await opponents(s.six ? advanceSix(s) : reveal(s))
        store.after = false
      }
      sound = s.closed || s.ended || op === "skip" ? "deal" : null
      send = "close"
    } else if (op === "save") {
      store.s = { ...s, saved: !s.saved }
      archive(store.s)
      send = "idle"
    }
  }
  save()
  return { send, sound }
}
export async function transaction(cmd, state, first) {
  if (working) return
  working = true
  try {
    return await handle(cmd, state, first)
  } finally {
    working = false
  }
}
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";")
const mark = (c) => ({ s: "♠", h: "♥", d: "♦", c: "♣" })[c]
function faces(list) {
  const str = text(list)
  let html = ""
  for (let i = 0; i < str.length; i += 2) {
    const c = str[i + 1]
    html +=
      "<b class='card " +
      c +
      "'><i>" +
      esc(str[i] === "T" ? "10" : str[i]) +
      "</i><em>" +
      mark(c) +
      "</em></b>"
  }
  return html
}
const mini = (list) => "<span class='mini'>" + faces(list) + "</span>"
const link = (cmd, title, style = "link") =>
  "<button class='" + style + "' data-do='" + cmd + "'>" + title + "</button>"
const chips = (color, n) => "<span class='stack " + color + "'>" + "<i></i>".repeat(n) + "</span>"
const pos = (s, who) => (who === s.hero ? "You" : seatName(s, who))
function describe(s, e) {
  if (!e) return ""
  let move = { Fold: "fold", Bet: "bet", Check: "check", Call: "call", Raise: "raise" }[e.kind]
  if (e.who !== s.hero) move += "s"
  return (
    pos(s, e.who) +
    " " +
    move +
    (e.kind === "Raise" ? " to" : "") +
    (e.amount ? " " + Number(e.amount) + " BB" : "")
  )
}
function result(s) {
  if (s.six) {
    const net = s.payouts[s.hero] - s.invested[s.hero]
    const title = !s.live.includes(s.hero)
      ? "You fold"
      : s.winners.includes(s.hero)
        ? s.winners.length > 1
          ? "Split pot"
          : "You win"
        : "You lose"
    return title + " · " + (net > 0 ? "+" : net < 0 ? "−" : "") + amount(Math.abs(net))
  }
  const won = s.winner === s.hero
  if (!s.showdown && !won && s.stack === 100 && !s.put[s.hero]) return "You fold · 0 BB invested"
  if (s.winner === -1) return "Split pot · +0.25 BB"
  const opponent = 1 - s.hero
  const profit = won ? 100 - s.stack + s.put[opponent] + 0.5 : 100 - s.stack + s.put[s.hero]
  return (won ? "You win" : "You lose") + " · " + (won ? "+" : profit ? "−" : "") + amount(profit)
}
function outcome(s) {
  if (s.six) {
    const winners = s.winners.map((i) => pos(s, i)).join(" & ")
    if (!s.showdown)
      return winners + (s.winners.includes(s.hero) ? " take" : " takes") + " the pot uncontested."
    return (
      (s.winners.length > 1
        ? winners + " split with "
        : winners + (s.winners[0] === s.hero ? " win with " : " wins with ")) +
      made(score(s.holes[s.winners[0]].concat(s.board))) +
      "."
    )
  }
  if (!s.showdown) return describe(s, s.log.at(-1)) + "."
  const [a, b] = [s.hero, 1 - s.hero].map((w) => score(s.holes[w].concat(s.board)))
  if (a === b) return "Both play " + made(a) + "."
  const tieBreak = made(a) === made(b)
  const winner = a > b ? "You win" : seats[1 - s.hero] + " wins"
  return tieBreak
    ? winner + " on kickers with " + made(a) + "."
    : "You have " + made(a) + ". " + seats[1 - s.hero] + " shows " + made(b) + "."
}
function prompt(s) {
  if (s.six) return sixPrompt(s)
  const last = s.log.at(-1)
  if (!last) return "You’re on the button. Open or fold?"
  if (last.street !== s.street) return "You act first against the button."
  return describe(s, last) + "."
}
function button(m, i) {
  const style = m.kind === "Fold" ? "fold" : m.kind === "Call" || m.kind === "Check" ? "call" : "raise"
  return link(
    "pick-" + (i + 1),
    "<b>" +
      m.kind +
      "</b>" +
      (m.amount ? "<span>" + (m.kind === "Raise" ? "to " : "") + m.amount + " BB</span>" : ""),
    "action " + style,
  )
}
function sizeNote(s, moves) {
  const { title, rule, why } = sizingGuide(s, moves)
  return `<div class="size-note"><strong>${esc(title)}</strong>${esc(rule)} ${esc(why)}</div>`
}
function controls(s, r) {
  if (!store.after) {
    const moves = nextMoves(s)
    const clue = r.hint
      ? `<div class="clue table-tip">
           <button data-do="hint" aria-label="Close hint">×</button>
           ${esc(s.six ? sixHint(s) : hint(s))}
           ${sizeNote(s, moves)}
         </div>`
      : ""
    return (
      "<div class='decision'>" +
      clue +
      "<div class='prompt'><span>" +
      streets[s.street] +
      "</span><strong>" +
      prompt(s) +
      "</strong></div><div class='buttons'>" +
      link("hint", symbols.hint + "Hint", "minor" + (r.hint ? " active" : "")) +
      "<div class='options'>" +
      moves.map(button).join("") +
      "</div>" +
      link("skip", symbols.skip + "Skip", "minor") +
      "</div></div>"
    )
  }
  const e = coached(s).at(-1),
    a = e.advice
  const next = s.ended
    ? "Next hand"
    : s.closed
      ? "See " + streets[s.street + 1].toLowerCase()
      : "Your move"
  let title = s.ended
    ? result(s)
    : s.log.at(-1).who !== s.hero
      ? describe(s, s.log.at(-1))
      : describe(s, e)
  if (s.six && !s.ended) {
    const recent = s.log.slice(s.log.indexOf(e) + 1).filter((x) => x.kind !== "Fold")
    const last = recent.at(-1)
    if (!s.closed) title = sixPrompt(s)
    else if (!last) title = describe(s, e)
    else if (recent.every((x) => x.kind === "Check")) title = "Checked through"
    else if (recent.every((x) => x.kind === "Call"))
      title = recent.map((x) => positions[x.who]).join(", ") + (recent.length === 1 ? " calls" : " call")
    else title = describe(s, last)
  }
  const verdict = a.ok
    ? a.mixed
      ? "Mixed play"
      : a.pick === a.best
        ? "Good play"
        : "Close decision"
    : "Prefer " + label(a.moves[a.best])
  const end =
    s.six && !s.live.includes(s.hero)
      ? link("trace", "See how it ended ›", "endlink")
      : (s.ended && s.log.at(-1).who !== s.hero) || s.showdown
        ? "<small>" + outcome(s) + "</small>"
        : ""
  return (
    "<div class='answer'><div><div class='verdict " +
    (a.ok ? "good" : "bad") +
    "'><b>" +
    esc(verdict) +
    "</b><span>" +
    streets[e.street] +
    " · " +
    esc(label(e)) +
    "</span></div><h2>" +
    esc(title) +
    "</h2>" +
    end +
    "<p>" +
    esc(a.why) +
    "</p></div><div class='after'>" +
    link("next", next + symbols.right, "goldbtn") +
    link(
      "detail",
      symbols.Solver + (a.chart ? "Why this play?" : a.field ? "Compare equity" : "See EV & mix"),
    ) +
    "</div></div>"
  )
}
function drawTable(main, original, r) {
  const s = original.foldView ? { ...original, ...original.foldView } : original
  const vs = 1 - s.hero,
    player = s.six ? s.hero : s.hero ? 3 : 5,
    other = vs ? 3 : 5
  const find = (selector) => main.querySelector(selector)
  for (const i of find("#symbols").content.querySelectorAll("svg")) symbols[i.classList[1]] = i.outerHTML
  const hand = find(".handno")
  hand.innerHTML =
    (s.replay ? "Replay " : "Hand ") + String(s.no).padStart(2, "0") + " " + symbols.Review
  hand.title = "Hand history"
  const star = find("[data-do=save]")
  star.classList.toggle("active", !!s.saved)
  star.title = s.saved ? "Remove bookmark" : "Bookmark hand"
  star.setAttribute("aria-label", star.title)
  const desk = find(".desk")
  desk.className = "desk street" + s.board.length
  const hide = store.after && s.ended && !s.showdown
  const tag = (who) => (s.stack === s.put[who] ? "All in" : amount(s.stack - s.put[who]))
  const badge = "<i class='dealer'>D</i>"
  desk.querySelectorAll(".dealer,.backs,.put").forEach((el) => el.remove())
  if (s.board.length) find(".brand").remove()
  if (s.six) {
    main.classList.add("sixmax")
    if (s.showdown) main.classList.add("revealall")
    if (s.board.length && !s.ended)
      find(".pot").insertAdjacentHTML(
        "beforeend",
        "<span class='playercount'>" + s.live.length + "-way</span>",
      )
  }
  find(".pot strong").textContent = "Pot " + (s.six ? total(s) : pot(s)) + " BB"
  find(".board").innerHTML = faces(s.board)
  find(".pocket").dataset.cards = text(s.holes[s.hero])
  find(".pocket").innerHTML = faces(s.holes[s.hero])
  find(".you").textContent = "You · " + seatName(s, s.hero) + "   " + tag(s.hero)
  if (player === 3) find(".hero").insertAdjacentHTML("beforeend", badge)
  for (let i = 1; i <= 5; i++) {
    const op = find(".o" + i),
      seat = (player + i) % 6,
      rival = seat === other
    const live = s.six ? s.live.includes(seat) : rival && !(hide && s.winner === s.hero)
    const name = positions[seat]
    const status = live ? tag(s.six ? seat : vs) : "Folded"
    op.className = "op o" + i + (live ? (s.six && s.aggressor !== seat ? " live" : " raiser") : " out")
    op.querySelector("b").textContent = name
    op.querySelector(".plate span").textContent = status
    op.setAttribute("aria-label", name + " · " + status)
    if (seat === 3) op.insertAdjacentHTML("beforeend", badge)
    if (live)
      op.insertAdjacentHTML(
        "afterbegin",
        s.showdown
          ? "<span class='shown'>" + mini(s.holes[s.six ? seat : vs]) + "</span>"
          : "<span class='backs'><i></i><i></i></span>",
      )
    if (s.six && s.showdown && s.winners.includes(seat)) op.classList.add("won")
    if (s.six && live && !s.showdown && !s.ended) {
      const action = s.log.findLast((e) => e.who === seat && e.street === s.street)
      if (action) {
        op.querySelector(".plate").insertAdjacentHTML(
          "beforeend",
          "<small>" + esc(action.kind) + "</small>",
        )
        op.setAttribute("aria-label", name + " · " + label(action) + " · " + status + " left")
      }
    }
    const bet = s.six ? s.put[seat] : rival ? s.put[vs] : seat === 4 && s.street === 0 ? 0.5 : 0
    if (bet && !s.ended && !s.closed) {
      const stack = bet === 0.5 ? chips("white", 1) : bet === 1 ? chips("blue", 2) : chips("red", 3)
      desk.insertAdjacentHTML(
        "beforeend",
        "<div class='put p" + i + "'>" + stack + "<span>" + bet + " BB</span></div>",
      )
    }
  }
  if (store.after) {
    const last = coached(s).at(-1)
    main.classList.add(
      "answered",
      last.kind === "Fold" ? "muck" : last.kind === "Check" ? "tap" : "paid",
    )
  } else {
    // Keep the previous explanation one tap away even after a fresh deal.
    const source = coached(s).length ? s : store.history.find((h) => h.ended && coached(h).length)
    if (source) {
      const events = coached(source)
      const { advice } = events.at(-1)
      const title = advice.ok ? "Good play" : "Review"
      const shortcut = link(
        "inspectlive-" + source.no + "-" + (events.length - 1),
        "<span>" + (advice.ok ? "✓" : "!") + "</span>Last play " + symbols.right,
        "last-play " + (advice.ok ? "good" : "bad"),
      )
      find(".hud").insertAdjacentHTML("beforeend", shortcut)
      find(".last-play").setAttribute("aria-label", "Last play · " + title + " · Hand " + source.no)
    }
  }
  find("section").innerHTML = controls(original, r)
  main.dataset.hand = s.no
  main.dataset.street = s.board.length
}
const heading = (s, e) =>
  "<div class='eyebrow'>Hand " +
  s.no +
  " · " +
  streets[e.street] +
  " · " +
  seatName(s, s.hero) +
  "</div><div class='minirow'>" +
  mini(s.holes[s.hero]) +
  mini(s.board.slice(0, e.street ? e.street + 2 : 0)) +
  "</div>"
function details(s, i) {
  const all = coached(s),
    event = all[i]
  if (!event) return trace(s)
  const a = event.advice,
    recommended = a.moves[a.best]
  const headline =
    a.ok && a.mixed
      ? "Mixed play"
      : a.pick === a.best
        ? "Good play"
        : a.ok
          ? "Close decision"
          : "Prefer " + label(recommended)
  const intro =
    heading(s, event) +
    "<h2>" +
    esc(headline) +
    "</h2><p>You chose <b>" +
    esc(label(event)) +
    "</b> with " +
    event.pot +
    " BB in the pot.</p><p>" +
    esc(a.why) +
    "</p>"
  const chart = a.field
    ? fieldDetails(a)
    : a.chart
      ? "<h3>Preflop chart · " + notation(s.holes[s.hero]) + "</h3>"
      : "<div class='evtable'><div><b>Action</b><b>Mix</b><b>Est. EV</b></div>" +
        a.moves
          .map(
            (m, j) =>
              "<div class='" +
              (j === a.best ? "good" : "") +
              "'><span>" +
              (j === a.pick ? "✓ " : "") +
              esc(label(m)) +
              "</span><span>" +
              pct(m.mix) +
              "</span><span>" +
              amount(m.ev) +
              "</span></div>",
          )
          .join("") +
        "</div>" +
        "<p class='muted'>" +
        (a.loss < 0.005 ? "Top estimated EV." : amount(a.loss) + " below the best estimate.") +
        " Mix is how often to take each action. EV estimates the average chips returned from here, after new bets.</p>"
  const targets = a.targets?.length
    ? "<h3>What could they hold?</h3>" +
      a.targets
        .map(
          (t) =>
            "<div class='examplehand'>" +
            mini(t.cards) +
            "<span>" +
            esc(made(score(t.cards.concat(s.board.slice(0, event.street + 2))))) +
            "</span><b>" +
            pct(t.share) +
            "</b></div>",
        )
        .join("") +
      "<p class='muted'>Your equity against example hands in the model. These are possible holdings, even when the actual cards are hidden.</p>"
    : ""
  const explainer = a.field
    ? "We sample " +
      a.n.toLocaleString() +
      " legal deals from position and action ranges. Every action sees the same runouts. Opponents may call, fold or raise this street, then the model checks down. Later bets can change the result. These are estimates against the training opponents, not an exact multiway equilibrium."
    : a.six
      ? "We use the 100 BB opening charts plus simplified rules for blind defense, calls and raises. Adjust for the opener’s position, number of callers and players left to act."
      : a.chart
        ? "These are simplified 100 BB opening and defense charts for a button versus big blind pot. Preflop feedback comes from these charts."
        : "This Blood solve sampled " +
          a.n +
          " hands per seat using the preflop line and estimated action likelihoods. It ran " +
          a.steps +
          " regret matching+ iterations. " +
          (a.groups
            ? "It counts every legal runout within that sample and groups the next card into " +
              a.groups +
              " buckets with one future bet size. "
            : "The river uses exact showdowns in the sample. ") +
          "The current street permits one raise. Treat small gaps as close. We accept plays within " +
          amount(a.tolerance) +
          " of the top estimate."
  return (
    intro +
    sizeNote(atDecision(s, event), a.moves) +
    chart +
    "<p>" +
    esc(a.more) +
    "</p>" +
    (a.boardNote ? "<h3>Reading this board</h3><p>" + esc(a.boardNote) + "</p>" : "") +
    targets +
    "<div class='detailtools'>" +
    link("archive-" + s.no, "Hand history") +
    (s.ended
      ? link("replay-" + s.no + "-" + i, "Replay from here", "goldbtn")
      : link("resume", "Back to table", "goldbtn")) +
    "</div>" +
    (a.field ? link("lesson-10", "Learn about multiway pots ›") : "") +
    "<details><summary>How this was graded</summary><p>" +
    explainer +
    "</p></details>"
  )
}
function trace(s) {
  let html =
    "<div class='eyebrow'>Hand " +
    s.no +
    " · " +
    seatName(s, s.hero) +
    "</div><h2>" +
    (s.ended ? result(s) : "Hand in progress") +
    "</h2><div class='minirow'>" +
    mini(s.holes[s.hero]) +
    (s.showdown && !s.six ? "vs " + mini(s.holes[1 - s.hero]) : "") +
    "</div>"
  let item = 0
  for (let street = 0; street <= Math.max(s.street, s.showdown ? 3 : 0); street++) {
    html +=
      "<div class='tracehead'><b>" +
      streets[street] +
      "</b>" +
      (street ? mini(s.board.slice(0, street + 2)) : "<small>SB 0.5 · BB 1</small>") +
      "</div>"
    for (const e of s.log.filter((e) => e.street === street)) {
      const a = e.advice
      html += a
        ? link(
            "inspectlive-" + s.no + "-" + item++,
            "<span>" +
              esc(describe(s, e)) +
              "</span><b class='" +
              (a.ok ? "good" : "bad") +
              "'>" +
              (a.ok ? "Good" : "Review") +
              " ›</b>",
            "line",
          )
        : "<div class='otherline'>" + esc(describe(s, e)) + "</div>"
    }
  }
  if (s.six && s.showdown) {
    html += "<h3>Showdown</h3>"
    for (const i of s.live)
      html +=
        "<div class='examplehand'><b>" +
        positions[i] +
        "</b>" +
        mini(s.holes[i]) +
        "<span>" +
        made(score(s.holes[i].concat(s.board))) +
        "</span>" +
        (s.winners.includes(i) ? "<strong class='good'>✓</strong>" : "") +
        "</div>"
  }
  if (s.ended) html += "<p>" + outcome(s) + "</p>"
  return (
    html +
    "<p class='muted'>Select a decision for coaching. " +
    (s.ended
      ? "Replay keeps the same deck so you can compare lines."
      : "Opponent cards stay hidden until showdown.") +
    "</p>"
  )
}
function lastHands() {
  const list = store.history.filter((h) => (showSaved ? h.saved : h.ended))
  const stats =
    "<div class='stats'><span><strong>" +
    store.done +
    "</strong>Decisions</span><span><strong>" +
    (store.done ? pct(store.right / store.done) : "—") +
    "</strong>On target</span><span><strong>" +
    store.no +
    "</strong>Deals</span></div>"
  const breakdown =
    "<div class='breakdown'>" +
    store.perStreet
      .map(
        ([hits, attempts], i) => "<span>" + streets[i] + "<b>" + hits + " / " + attempts + "</b></span>",
      )
      .join("") +
    "</div>"
  const rows = list
    .map((s) =>
      link(
        "archive-" + s.no,
        mini(s.holes[s.hero]) +
          "<span><b>Hand " +
          s.no +
          " · " +
          seatName(s, s.hero) +
          "</b><small>" +
          (s.ended ? result(s) : "In progress") +
          "</small></span><b>" +
          coached(s).filter((e) => e.advice.ok).length +
          " / " +
          coached(s).length +
          " ›</b>",
        "line",
      ),
    )
    .join("")
  return (
    stats +
    breakdown +
    (store.byPosition
      ? "<details class='seatstats'><summary>Results by position</summary><div class='breakdown'>" +
        store.byPosition
          .map(
            ([hits, trials], i) => "<span>" + positions[i] + "<b>" + hits + "/" + trials + "</b></span>",
          )
          .join("") +
        "</div></details>"
      : "") +
    "<div class='filters'>" +
    link("savedhands", showSaved ? "All hands" : "Bookmarked hands") +
    link("filter-0", "Drill results ›") +
    "</div>" +
    (rows ||
      "<p>" +
        (showSaved
          ? "Use the bookmark at the table to save a hand."
          : "Finish your first hand to review each decision here.") +
        "</p>" +
        link("resume", "Back to table", "goldbtn")) +
    "<p class='muted'>Scores count decisions, including replays. The last 100 finished hands and up to 100 bookmarks stay in this browser.</p>"
  )
}
function fieldDetails(a) {
  const bars = [
    ...a.bySeat.map(({ seat, equity }) => [positions[seat] + " alone", equity]),
    ["Whole pot", a.equity],
  ]
  const table =
    "<h3>Your showdown equity</h3>" +
    bars
      .map(
        ([name, value]) =>
          "<div class='equityrow'><span>" +
          name +
          "</span><progress class='track' max='1' value='" +
          value +
          "' aria-label='" +
          name +
          "'></progress><b>" +
          pct(value) +
          "</b></div>",
      )
      .join("")
  const moves = a.moves
    .map(
      (m, i) =>
        "<div class='" +
        (i === a.best ? "good" : "") +
        "'><span>" +
        (i === a.pick ? "✓ " : "") +
        esc(label(m)) +
        "</span><span>" +
        (m.kind === "Bet" || m.kind === "Raise" ? pct(m.fold) : "—") +
        "</span><span>" +
        amount(m.ev) +
        "</span></div>",
    )
    .join("")
  return (
    table +
    "<p class='muted'>Equity is your average share if everyone reaches showdown. Each comparison uses the same sample of hands and future cards.</p><h3>This betting round</h3><div class='evtable'><div><b>Action</b><b>All fold</b><b>Est. EV</b></div>" +
    moves +
    "</div><p class='muted'>" +
    esc(a.waiting) +
    " The model plays out this round and deals any cards left for free. Plays within " +
    amount(a.tolerance) +
    " of the best estimate get credit.</p>"
  )
}
function sixMenu() {
  const group = (key, items, active) =>
    "<div class='sixchoices'>" +
    items
      .map(
        ([id, label]) =>
          "<button data-do='" +
          key +
          "-" +
          id +
          "' aria-pressed='" +
          (active === id) +
          "'>" +
          label +
          "</button>",
      )
      .join("") +
    "</div>"
  return (
    "<div class='sixmenu'>" +
    group(
      "choosegame",
      [
        [11, "6-max hands"],
        [12, "Multiway flops"],
      ],
      gameChoice,
    ) +
    "<p>" +
    (gameChoice === 11
      ? "Play all four streets with five opponents. Everyone starts with 100 BB."
      : "Go straight to a raised pot with multiple callers. Choose how many players see the flop.") +
    "</p>" +
    "<h3>Your position</h3>" +
    group(
      "chooseseat",
      ["Rotate", ...positions].map((name, i) => [i, name]),
      seatChoice + 1,
    ) +
    (gameChoice === 12
      ? "<h3>Players on the flop</h3>" +
        group(
          "chooseflop",
          [3, 4, 5, 6].map((n) => [n, n + "-way"]),
          flopChoice,
        )
      : "") +
    link(
      "dealgame",
      gameChoice === 11 ? "Deal 6-max hand" : "Deal " + flopChoice + "-way flop",
      "goldbtn",
    ) +
    (store.paused ? link("paused", "Resume earlier heads-up hand") : "") +
    "</div>"
  )
}
export function decorate(doc, r) {
  const s = current(),
    find = (sel) => doc.querySelector(sel)
  if (find("#sixselect")) find("#sixselect").innerHTML = sixMenu()
  if (r.pop === "settings") {
    const focus = !store.unbiased
    find(".modal h2").insertAdjacentHTML("afterend", paceMenu(store.pace))
    find(".modal h3").insertAdjacentHTML(
      "beforebegin",
      "<button class='line' role='switch' aria-checked='" +
        focus +
        "' data-do='focus'><span>Favor playable starts<small>More action in full hands. Turn off for unfiltered starting cards on the next deal.</small></span><b class='switch" +
        (focus ? " active" : "") +
        "'></b></button>",
    )
  }
  if (find(".livegame")) drawTable(find(".livegame"), s, r)
  const feedback = find(".game.answered .after")
  if (feedback) {
    const showdown = r.mode >= 7 && s.showdown && !s.foldView
    const delay = delayFor(store.pace, !!find(".answer .verdict.bad"), showdown)
    if (delay) {
      const next = feedback.querySelector("[data-do=next]")
      next.insertAdjacentHTML("beforebegin", "<div class='proceed'>" + clockButton() + "</div>")
      feedback.querySelector(".proceed").append(next)
      feedback.dataset.delay = delay
    }
  }
  if (find("#detail")) find("#detail").innerHTML = details(handAt(selected) || s, store.spot)
  if (find("#handtrace")) find("#handtrace").innerHTML = trace(handAt(selected) || s)
  if (find("#fullhistory")) find("#fullhistory").innerHTML = lastHands()
  if (find("#solvernav")) {
    const latest = coached(s).length ? s : store.history.find((h) => coached(h).length)
    find("#solvernav").innerHTML =
      "<div><b>Full hands</b><small>6-max coaching · Multiway equity · Heads-up solver</small></div>" +
      (latest ? link("archive-" + latest.no, "Analyze hand " + latest.no + " ›") : "") +
      link("resume", "Play full hands", "goldbtn")
  }
}
