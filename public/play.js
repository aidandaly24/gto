import {
  actions,
  act,
  cost,
  deal,
  index,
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
async function fresh(mode) {
  const s = await opponent(deal(store.no + 1, mode, store.recent, Math.random, !store.unbiased))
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
  const stats = store.perStreet[s.street]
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
export function busy() {
  return working
}
export async function handle(cmd, r, first) {
  let [op, num, sub] = cmd.split("-")
  const live = r.mode >= 7
  let sound,
    send = cmd
  const s = current()
  if (first && !s) {
    await fresh(7)
    send = "full-0"
  } else if (op === "mode" && +num >= 7) {
    if (+num !== store.mode || s.ended) await fresh(+num)
    else send = "full-" + (+num - 7)
  } else if (op === "focus") {
    store.unbiased = !store.unbiased
    send = "idle"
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
    let t = {
      ...original,
      no: store.no + 1,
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
    for (const entry of original.log) {
      if (t.closed) t = reveal(t)
      if (entry === stop) break
      t = act(t, entry, entry.advice)
    }
    store.s = t
    store.no = t.no
    store.after = false
    send = "full-" + (store.mode - 7)
    sound = "deal"
  } else if (live && !r.page && !r.pop) {
    if (op === "pick" && !store.after && actions(s)[num - 1]) {
      const move = actions(s)[num - 1]
      const visible = perspective(s)
      const advice = analyse(visible, +num - 1, s.street ? await solve(visible) : null)
      const t = await opponent(act(s, move, advice))
      record(t, advice)
      send = "grade-" + Number(advice.ok)
      sound = move.amount ? "chips" : "deal"
    } else if (op === "next" || op === "skip") {
      if (s.ended || op === "skip") await fresh(store.mode)
      else if (store.after) {
        if (s.closed) store.s = await opponent(reveal(s))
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
const pos = (s, who) => (who === s.hero ? "You" : seats[who])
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
  const won = s.winner === s.hero
  if (!s.showdown && !won && s.stack === 100 && !s.put[s.hero]) return "You fold · 0 BB invested"
  if (s.winner === -1) return "Split pot · +0.25 BB"
  const opponent = 1 - s.hero
  const profit = won ? 100 - s.stack + s.put[opponent] + 0.5 : 100 - s.stack + s.put[s.hero]
  return (won ? "You win" : "You lose") + " · " + (won ? "+" : profit ? "−" : "") + amount(profit)
}
function outcome(s) {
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
function controls(s, r) {
  if (!store.after) {
    return (
      "<div class='decision'>" +
      (r.hint ? "<div class='clue'>" + hint(s) + "</div>" : "") +
      "<div class='prompt'><span>" +
      streets[s.street] +
      "</span><strong>" +
      prompt(s) +
      "</strong></div><div class='buttons'>" +
      link("hint", symbols.hint + "Hint", "minor" + (r.hint ? " active" : "")) +
      "<div class='options'>" +
      actions(s).map(button).join("") +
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
  const title = s.ended
    ? result(s)
    : s.log.at(-1).who !== s.hero
      ? describe(s, s.log.at(-1))
      : describe(s, e)
  const verdict = a.ok
    ? a.mixed
      ? "Mixed play"
      : a.pick === a.best
        ? "Good play"
        : "Close decision"
    : "Prefer " + label(a.moves[a.best])
  const end =
    (s.ended && s.log.at(-1).who !== s.hero) || s.showdown ? "<small>" + outcome(s) + "</small>" : ""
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
    link("detail", symbols.Solver + (a.chart ? "Why this play?" : "See EV & mix")) +
    "</div></div>"
  )
}
function drawTable(main, s, r) {
  const vs = 1 - s.hero,
    player = s.hero ? 3 : 5,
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
  const tag = (who) => amount(s.stack - s.put[who])
  const badge = "<i class='dealer'>D</i>"
  desk.querySelectorAll(".dealer,.backs,.put").forEach((el) => el.remove())
  if (s.board.length) find(".brand").remove()
  find(".pot strong").textContent = "Pot " + pot(s) + " BB"
  find(".board").innerHTML = faces(s.board)
  find(".pocket").dataset.cards = text(s.holes[s.hero])
  find(".pocket").innerHTML = faces(s.holes[s.hero])
  find(".you").textContent = "You · " + seats[s.hero] + "   " + tag(s.hero)
  if (s.hero) find(".hero").insertAdjacentHTML("beforeend", badge)
  for (let i = 1; i <= 5; i++) {
    const op = find(".o" + i),
      seat = (player + i) % 6,
      rival = seat === other
    const live = rival && !(hide && s.winner === s.hero)
    const name = ["UTG", "HJ", "CO", "BTN", "SB", "BB"][seat]
    const status = live ? tag(vs) : "Folded"
    op.className = "op o" + i + (live ? " raiser" : " out")
    op.querySelector("b").textContent = name
    op.querySelector(".plate span").textContent = status
    op.setAttribute("aria-label", name + " · " + status)
    if (seat === 3) op.insertAdjacentHTML("beforeend", badge)
    if (live)
      op.insertAdjacentHTML(
        "afterbegin",
        s.showdown
          ? "<span class='shown'>" + mini(s.holes[vs]) + "</span>"
          : "<span class='backs'><i></i><i></i></span>",
      )
    const bet = rival ? s.put[vs] : seat === 4 && s.street === 0 ? 0.5 : 0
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
  }
  find("section").innerHTML = controls(s, r)
  main.dataset.hand = s.no
  main.dataset.street = s.board.length
}
const heading = (s, e) =>
  "<div class='eyebrow'>Hand " +
  s.no +
  " · " +
  streets[e.street] +
  " · " +
  seats[s.hero] +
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
  const chart = a.chart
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
  const explainer = a.chart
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
    chart +
    "<p>" +
    esc(a.more) +
    "</p>" +
    targets +
    "<div class='detailtools'>" +
    link("archive-" + s.no, "Hand history") +
    (s.ended
      ? link("replay-" + s.no + "-" + i, "Replay from here", "goldbtn")
      : link("resume", "Back to table", "goldbtn")) +
    "</div><details><summary>How this was graded</summary><p>" +
    explainer +
    "</p></details>"
  )
}
function trace(s) {
  let html =
    "<div class='eyebrow'>Hand " +
    s.no +
    " · " +
    seats[s.hero] +
    "</div><h2>" +
    (s.ended ? result(s) : "Hand in progress") +
    "</h2><div class='minirow'>" +
    mini(s.holes[s.hero]) +
    (s.showdown ? "vs " + mini(s.holes[1 - s.hero]) : "") +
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
  if (s.ended) html += "<p>" + outcome(s) + "</p>"
  return (
    html +
    "<p class='muted'>Select a decision for coaching. " +
    (s.ended
      ? "Replay keeps the same deck so you can compare lines."
      : "The other player’s cards stay hidden until showdown.") +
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
          seats[s.hero] +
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
export function decorate(doc, r) {
  const s = current(),
    find = (sel) => doc.querySelector(sel)
  if (r.pop === "settings") {
    const focus = !store.unbiased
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
  if (find("#detail")) find("#detail").innerHTML = details(handAt(selected) || s, store.spot)
  if (find("#handtrace")) find("#handtrace").innerHTML = trace(handAt(selected) || s)
  if (find("#fullhistory")) find("#fullhistory").innerHTML = lastHands()
  if (find("#solvernav")) {
    const latest = coached(s).length ? s : store.history.find((h) => coached(h).length)
    find("#solvernav").innerHTML =
      "<div><b>Full hand solver</b><small>Fresh deals · Flop, turn &amp; river · EV by action</small></div>" +
      (latest ? link("archive-" + latest.no, "Analyze hand " + latest.no + " ›") : "") +
      link("resume", "Play full hands", "goldbtn")
  }
}
