import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { createClock, delayFor, paceMenu } from "../public/pace.js"
import { setup, transaction } from "../public/play.js"

test("normal feedback allows extra time for mistakes and showdowns and Off never starts", () => {
  for (const speed of ["fast", "normal", "slow"]) {
    assert(delayFor(speed, true) > delayFor(speed, false))
    assert(delayFor(speed, true, true) >= delayFor(speed, true))
  }
  assert.equal(delayFor(undefined), delayFor("normal"))
  assert(delayFor("fast") < delayFor("normal"))
  assert(delayFor("normal") < delayFor("slow"))
  assert.equal(delayFor("off"), 0)
  assert.equal(delayFor("off", true, true), 0)
})

function fakeTime() {
  const calls = []
  return {
    calls,
    setTimeout(run, ms) {
      calls.push({ run, ms })
      return calls.length - 1
    },
    clearTimeout(id) {
      calls[id].cleared = true
    },
  }
}

test("pausing, opening a dialog, or advancing manually invalidates pending callbacks", () => {
  const timers = fakeTime()
  let count = 0
  const clock = createClock(() => count++, timers)
  clock.start(2100)
  clock.cancel()
  assert(timers.calls[0].cleared)
  timers.calls[0].run()
  clock.start(1700)
  clock.start(4000)
  assert(timers.calls[1].cleared)
  timers.calls[1].run()
  assert.equal(count, 0)
  assert.equal(timers.calls[2].ms, 4000)
  timers.calls[2].run()
  timers.calls[2].run()
  assert.equal(count, 1)
  clock.start(1100)
  clock.start(0)
  assert(timers.calls[3].cleared)
  assert.equal(timers.calls.length, 4)
})

test("auto-advancing after a fold deals one hand and waits, preserving the grade and speed", async () => {
  const wasm = new WebAssembly.Module(readFileSync(new URL("../public/game.wasm", import.meta.url)))
  const engine = new WebAssembly.Instance(wasm).exports
  engine.__wasm_call_ctors()
  let storage
  const state = () => JSON.parse(storage)
  globalThis.localStorage = { getItem: () => storage, setItem: (_, saved) => (storage = saved) }
  try {
    setup(engine, wasm)
    const r = { mode: 0, page: 0, pop: "" }
    await transaction("init", r, true)
    r.mode = 11
    const cmd = (name) => transaction(name, r, false)
    r.pop = "settings"
    await cmd("pace-fast")
    assert(setup(engine, wasm))
    assert.match(paceMenu(state().pace), /pace-fast" aria-pressed="true"/)
    r.pop = ""
    await cmd("pick-1")
    assert(state().after && state().s.ended)
    const timers = fakeTime()
    let next
    const clock = createClock(() => {
      next = cmd("next")
    }, timers)
    clock.start(delayFor(state().pace))
    timers.calls[0].run()
    await next
    timers.calls[0].run()
    assert.equal(state().s.no, 2)
    assert.equal(state().s.hero, state().s.actor)
    assert.equal(state().after, false)
    assert.equal(state().done, 1)
    assert.equal(state().history[0].no, 1)
    assert.equal((await cmd("inspectlive-1-0")).send, "detail")
    assert.equal(state().s.no, 2)
    assert.equal(state().pace, "fast")
  } finally {
    delete globalThis.localStorage
  }
})
