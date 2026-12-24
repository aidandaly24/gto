import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

test("all 924 standalone decisions and the 18 river configurations", () => {
  const engine = new WebAssembly.Instance(
    new WebAssembly.Module(readFileSync(new URL("../public/game.wasm", import.meta.url))),
  ).exports
  engine.__wasm_call_ctors()
  const p = engine.blood_alloc(1048576, 16)
  let state = ""
  function act(s) {
    const input = new TextEncoder().encode(state + "\n" + s)
    new Uint8Array(engine.memory.buffer, p, input.length).set(input)
    const n = engine.render(p, input.length, p + 65536, 983040)
    assert(n)
    const [save, , ...parts] = new TextDecoder()
      .decode(new Uint8Array(engine.memory.buffer, p + 65536, n))
      .split("\n")
    state = save
    return parts.join("\n")
  }
  act("init")
  for (let b = 0; b < 3; b++) {
    act("page-2")
    act("board-" + b)
    for (let k = 0; k < 6; k++) {
      const html = act("size-" + k)
      assert(Number(html.match(/about (\d+) \//)[1]) < 20)
    }
  }
  let count = 0
  for (const [lo, hi] of [
    [0, 20],
    [100, 776],
    [800, 830],
    [1000, 1198],
  ]) {
    for (let i = lo; i < hi; i++) {
      assert(act("practice-" + i).includes("pick-2"))
      assert.equal(JSON.parse(state).id, i)
      assert(act("pick-1").includes("verdict"))
      count++
    }
  }
  assert.equal(count, 924)
  act("page-4")
  for (let i = 0; i < 200; i += 20) {
    assert(act("inspect-" + i).includes("verdict"))
    act("close")
  }
  for (let mode = 0; mode < 7; mode++) {
    act("mode-" + mode)
    for (let i = 0; i < 23; i++) {
      act("pick-1")
      const html = act("next-0-" + i * 7321)
      assert.equal(JSON.parse(state).pop, "")
      assert(!html.includes("/ 10"))
    }
  }
})
