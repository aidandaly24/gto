import { createSolver } from "./tree.js"
const ready = WebAssembly.instantiateStreaming(fetch("/game.wasm"), {}).then(({ instance }) => {
  instance.exports.__wasm_call_ctors()
  return createSolver(instance.exports)
})
onmessage = async ({ data }) => {
  try {
    const solve = await ready
    postMessage({ solution: solve(data) })
  } catch (e) {
    postMessage({ failure: String(e) })
  }
}
