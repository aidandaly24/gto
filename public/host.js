import { setup, transaction, decorate, busy } from "./play.js"
import { createClock } from "./pace.js"
const root = document.getElementById("root")
const key = "deadeye.run.1"
const encoder = new TextEncoder(),
  decoder = new TextDecoder()
const sounds = Object.fromEntries(
  ["chips", "deal"].map((name) => [name, new Audio("/sound/" + name + ".wav")]),
)
let snapshot = "",
  previous,
  cards,
  lastFocus
try {
  snapshot = localStorage.getItem(key) || ""
} catch {}
const mod = await WebAssembly.instantiateStreaming(fetch("/game.wasm"), {}).catch(() => {
  root.innerHTML = '<div class="loading"><a href="/">Refresh to load Deadeye</a></div>'
})
const engine = mod.instance.exports
engine.__wasm_call_ctors()
const base = engine.blood_alloc(1048576, 16)
const output = base + 65536

const resumed = setup(engine, mod.module)
let held = false,
  ring
const clock = createClock(() => {
  if (!held && !document.hidden && !previous.pop && root.querySelector(".answered .pace-clock")) {
    show("next", true)
  }
})
function stopClock() {
  clock.cancel()
  ring?.cancel()
  ring = undefined
}
function syncClock() {
  stopClock()
  const after = root.querySelector(".game.answered .after[data-delay]")
  if (!after) {
    held = false
    return
  }
  const control = after.querySelector(".pace-clock")
  const label = held ? "Resume auto-advance" : "Pause auto-advance"
  control.classList.toggle("paused", held)
  control.setAttribute("aria-label", label)
  control.title = label + " (P)"
  if (held || document.hidden || previous.pop || busy()) return
  const duration = Number(after.dataset.delay)
  clock.start(duration)
  if (!previous.reduced && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ring = control
      .querySelector(".remaining")
      .animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], { duration, fill: "forwards" })
  }
}
document.addEventListener("visibilitychange", syncClock)
window.addEventListener("pagehide", stopClock)
window.addEventListener("pageshow", syncClock)
async function show(cmd, automatic = false) {
  if (busy()) return
  if (cmd === "hold") {
    held = !held
    syncClock()
    return
  }
  stopClock()
  if (cmd.startsWith("pace-")) held = false
  let initial = previous
  if (!initial)
    try {
      initial = JSON.parse(snapshot)
    } catch {
      initial = {}
    }
  const timer = setTimeout(() => root.classList.add("thinking"), 130)
  let result
  try {
    result = await transaction(cmd, initial, !previous && !resumed)
  } catch (err) {
    console.error(err)
    root
      .querySelector("main>section")
      ?.insertAdjacentHTML(
        "beforeend",
        "<div class='clue'>Couldn’t evaluate that hand. Please try again.</div>",
      )
    return
  } finally {
    clearTimeout(timer)
    root.classList.remove("thinking")
  }
  cmd = result.send
  if (cmd === "next" || cmd.startsWith("mode-")) {
    cmd += (cmd === "next" ? "-0-" : "-") + crypto.getRandomValues(new Uint32Array(1))[0]
  }
  if (snapshot.length > 50000) snapshot = ""
  const data = encoder.encode(snapshot + "\n" + cmd)
  new Uint8Array(engine.memory.buffer, base, data.length).set(data)
  const length = engine.render(base, data.length, output, 983040)
  if (!length) throw Error("Invalid view")
  const value = decoder.decode(new Uint8Array(engine.memory.buffer, output, length))
  const sep = value.indexOf("\n"),
    end = value.indexOf("\n", sep + 1)
  snapshot = value.slice(0, sep)
  const state = JSON.parse(snapshot),
    fx = !state.quiet && sounds[result.sound || value.slice(sep + 1, end)]
  try {
    localStorage.setItem(key, snapshot)
  } catch {}
  if (fx) {
    fx.volume = 0.38
    fx.currentTime = 0
    fx.play().catch(() => {})
  }
  const focus = document.activeElement?.dataset?.do
  const scroll = window.scrollY
  const pageChange =
    state.page !== previous?.page || state.book !== previous?.book || state.study !== previous?.study
  const same =
    state.mode === previous?.mode &&
    !pageChange &&
    state.id === previous?.id &&
    state.colors === previous?.colors &&
    state.seq === previous?.seq
  const old = same && root.querySelector(".stage")
  const template = document.createElement("template")
  template.innerHTML = value.slice(end + 1)
  decorate(template.content, state)
  const live = template.content.querySelector(".livegame")
  const prior = root.querySelector(".livegame")
  const keepCards =
    live && prior && prior.dataset.hand === live.dataset.hand && previous.colors === state.colors
  if (keepCards) {
    live.querySelector(".pocket").replaceWith(prior.querySelector(".pocket"))
    const count = Number(prior.dataset.street)
    live.querySelectorAll(".board .card").forEach((el, i) => {
      if (i >= count) el.classList.add("flipped")
    })
  } else if (old && !live) template.content.querySelector(".stage")?.replaceWith(old)
  if (!previous?.pop && state.pop) lastFocus = focus
  root.replaceChildren(template.content)
  const dialog = root.querySelector("[role=dialog]")
  if (dialog) {
    root.querySelector("main").inert = true
    root.querySelector("header").inert = true
    const next = [...dialog.querySelectorAll("button")].find((el) => el.dataset.do === focus)
    ;(next || dialog.querySelector("button"))?.focus({ preventScroll: true })
  } else {
    const seek = previous?.pop
      ? lastFocus
      : cmd.startsWith("pick-") || cmd.startsWith("grade-")
        ? "next"
        : focus
    if (seek && !pageChange && !automatic)
      [...root.querySelectorAll("button")]
        .find((el) => el.dataset.do === seek)
        ?.focus({ preventScroll: true })
  }
  if (pageChange || !same || (live && !state.pop && !previous?.pop)) window.scrollTo(0, 0)
  else window.scrollTo(0, scroll)
  previous = state
  if (live ? !keepCards : !old) mountCards()
  syncClock()
}
function mountCards() {
  const el = root.querySelector(".pocket")
  if (el)
    el.setAttribute(
      "aria-label",
      "Your cards " + Array.from(el.querySelectorAll(".card"), (b) => b.textContent).join(" and "),
    )
  cards?.mount(el)
}
root.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-do]")
  if (button) show(button.dataset.do)
  else if (event.target.classList.contains("shade")) show("close")
})
document.addEventListener("keydown", (e) => {
  if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
  if (e.key === "Escape") {
    show("close")
    return
  }
  if (previous?.pop) return
  let cmd = {
    1: "pick-1",
    2: "pick-2",
    3: "pick-3",
    " ": "next",
    h: "hint",
    b: "save",
    m: "sound",
    p: "hold",
  }[e.key]
  if (e.key === " " && document.activeElement?.matches("button:focus-visible")) return
  if (cmd && root.querySelector('[data-do="' + cmd + '"]')) {
    e.preventDefault()
    show(cmd)
  }
})
await show("init")
import("./cards.js")
  .then((module) => {
    cards = module
    mountCards()
  })
  .catch(() => {})
