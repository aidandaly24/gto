const root = document.getElementById("root")
const key = "deadeye.run.1"
const encoder = new TextEncoder(), decoder = new TextDecoder()
const sounds = Object.fromEntries(["chips","deal"].map(name => [name,new Audio("/sound/"+name+".wav")]))
let snapshot = "", previous, cards, lastFocus
try { snapshot = localStorage.getItem(key) || "" } catch {}
const mod = await WebAssembly.instantiateStreaming(fetch("/game.wasm"),{}).catch(() => {
  root.innerHTML = '<div class="loading"><a href="/">Refresh to load Deadeye</a></div>'
})
const engine = mod.instance.exports
engine.__wasm_call_ctors()
const base = engine.blood_alloc(1048576,16)
const output = base+65536

function show(cmd) {
  if(snapshot.length>50000) snapshot=""
  const data = encoder.encode(snapshot+"\n"+cmd)
  new Uint8Array(engine.memory.buffer,base,data.length).set(data)
  const length = engine.render(base,data.length,output,983040)
  if(!length) throw Error("Invalid view")
  const value = decoder.decode(new Uint8Array(engine.memory.buffer,output,length))
  const sep = value.indexOf("\n"), end = value.indexOf("\n",sep+1)
  snapshot = value.slice(0,sep)
  const state = JSON.parse(snapshot), fx = sounds[value.slice(sep+1,end)]
  try { localStorage.setItem(key,snapshot) } catch {}
  if(fx) { fx.volume=0.38; fx.currentTime=0; fx.play().catch(()=>{}) }
  const focus = document.activeElement?.dataset?.do
  const scroll = window.scrollY
  const pageChange = state.page!==previous?.page || state.book!==previous?.book || state.study!==previous?.study
  const same = !pageChange && state.id===previous?.id && state.colors===previous?.colors && state.seq===previous?.seq
  const old = same && root.querySelector(".stage")
  const template = document.createElement("template")
  template.innerHTML = value.slice(end+1)
  if (old) template.content.querySelector(".stage")?.replaceWith(old)
  if(!previous?.pop && state.pop) lastFocus=focus
  root.replaceChildren(template.content)
  const dialog = root.querySelector('[role=dialog]')
  if(dialog) {
    root.querySelector('main').inert=true
    root.querySelector('header').inert=true
    const next = [...dialog.querySelectorAll("button")].find(el=>el.dataset.do===focus)
    ;(next||dialog.querySelector("button"))?.focus({preventScroll:true})
  } else {
    const seek = previous?.pop ? lastFocus : cmd.startsWith("pick-") ? "next" : focus
    if(seek && !pageChange) [...root.querySelectorAll("button")].find(el=>el.dataset.do===seek)?.focus({preventScroll:true})
  }
  if(pageChange || !same) window.scrollTo(0,0)
  else window.scrollTo(0,scroll)
  previous=state
  if(!old) mountCards()
}
function mountCards(){
  const el = root.querySelector(".pocket")
  if (el) el.setAttribute("aria-label", "Your cards " + Array.from(el.querySelectorAll(".card"), b=>b.textContent).join(" and "))
  cards?.mount(el)
}
root.addEventListener("click",event=>{
  const button=event.target.closest("button[data-do]")
  if(button) show(button.dataset.do)
  else if(event.target.classList.contains("shade"))show("close")
})
document.addEventListener("keydown",e=>{
  if(e.repeat||e.altKey||e.metaKey||e.ctrlKey)return
  if(e.key==="Escape"){show("close");return}
  if(previous?.pop)return
  let cmd = ({"1":"pick-1","2":"pick-2","3":"pick-3"," ": "next","h":"hint","b":"save","m":"sound"})[e.key]
  if(e.key===" " && document.activeElement?.matches("button:focus-visible")) return
  if(cmd && root.querySelector('[data-do="'+cmd+'"]')) { e.preventDefault();show(cmd) }
})
show("init")
import("./cards.js").then(module=>{cards=module;mountCards()}).catch(()=>{})

