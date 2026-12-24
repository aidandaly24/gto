// The optional WebGL layer replaces only the illustration of the two hole cards.
// Both faces inhabit the same rounded solid. Draw on demand, never idle.
import * as T from "three"
let renderer,scene,camera,meshes,animation,holder,over=-1,tx=0,ty=0
const suit={s:"♠",c:"♣",d:"♦",h:"♥"}
function paper(rank,s,four){
  const surface=document.createElement("canvas")
  surface.width=480; surface.height=672
  const c=surface.getContext("2d")
  const g=c.createLinearGradient(0,0,360,672)
  g.addColorStop(0,"#fffff8");g.addColorStop(.8,"#fff2d7");g.addColorStop(1,"#e3ceb0")
  c.fillStyle=g;c.fillRect(0,0,480,672)
  const ink=four&&s==="c"?"#127750":four&&s==="d"?"#235cb4":s==="d"||s==="h"?"#b72425":"#171828"
  c.fillStyle=ink;c.textAlign="center";c.textBaseline="middle"
  for(let i=0;i<2;i++){
    c.save()
    if(i){c.translate(480,672);c.rotate(Math.PI)}
    c.font="bold "+(rank==="T"?"124":"155")+"px Georgia,serif"
    c.fillText(rank==="T"?"10":rank,90,110)
    c.font="104px Georgia,serif";c.fillText(suit[s],89,225)
    c.restore()
  }
  c.strokeStyle=ink+"30";c.lineWidth=4
  c.beginPath();c.moveTo(173,48);c.lineTo(406,48);c.quadraticCurveTo(406,74,432,74);c.lineTo(432,360);c.stroke()
  c.beginPath();c.moveTo(307,624);c.lineTo(74,624);c.quadraticCurveTo(74,598,48,598);c.lineTo(48,312);c.stroke()
  c.font="296px Georgia,serif";c.fillText(suit[s],243,360)
  if(rank==="A"&&s==="s"){
    c.fillStyle="#faf0dc";c.font="80px Georgia";c.fillText("✦",243,348)
  }
  const map=new T.CanvasTexture(surface);map.colorSpace=T.SRGBColorSpace
  return map
}
function init(){
  const canvas=document.createElement("canvas")
  const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,powerPreference:"low-power"})
  if(!gl)return
  renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true})
  renderer.setSize(780,500,false)
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(24,1.56,.1,50)
  camera.position.z=11
  const sun=new T.DirectionalLight(0xfff8eb,1.22);sun.position.set(-3,4,6)
  scene.add(sun,new T.AmbientLight(0xffffff,2.37))
  const x=1.24,y=1.736,r=.17
  const shape=new T.Shape()
  shape.moveTo(-x+r,-y);shape.lineTo(x-r,-y);shape.quadraticCurveTo(x,-y,x,-y+r)
  shape.lineTo(x,y-r);shape.quadraticCurveTo(x,y,x-r,y);shape.lineTo(-x+r,y)
  shape.quadraticCurveTo(-x,y,-x,y-r);shape.lineTo(-x,-y+r);shape.quadraticCurveTo(-x,-y,-x+r,-y)
  const geo=new T.ExtrudeGeometry(shape,{depth:.027,bevelThickness:.012,bevelSize:.012,bevelSegments:3,curveSegments:6})
  const {position,uv,normal}=geo.attributes
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/(2*x),.5+position.getY(i)/(2*y))
  const faces=geo.groups[0].count
  geo.groups[0].materialIndex=2
  for(let i=0;i<faces;i+=3)if(normal.getZ(i)>.9)geo.addGroup(i,3,0)
  const edge = new T.MeshStandardMaterial({color:0xc39766,roughness:.68})
  meshes=[0,1].map(()=>{
    const mesh=new T.Mesh(geo,[new T.MeshStandardMaterial({roughness:.64}),edge,new T.MeshStandardMaterial({color:0x812d29,side:T.BackSide})])
    scene.add(mesh);return mesh
  })
  canvas.addEventListener("webglcontextlost",()=>holder?.classList.remove("webgl"))
}
function start(time,reduce){
  cancelAnimationFrame(animation)
  const draw=now=>{
    if(!holder?.isConnected)return
    let more=false
    meshes.forEach((mesh,i)=>{
      const sign=i?1:-1
      const u=reduce?1:Math.min(1,Math.max(0,(now-time-65*i)/380))
      const t=(1-u)**3
      const goal=over===i&&!reduce?1:0
      mesh.userData.lift=mesh.userData.lift*.73+goal*.27
      const lift=mesh.userData.lift
      const rx=lift*ty*.13,ry=lift*tx*.18
      mesh.rotation.x+=(rx-mesh.rotation.x)*.28
      mesh.rotation.y+=(ry-mesh.rotation.y)*.28
      mesh.rotation.z=-sign*(.158+t*.32-lift*.056)
      mesh.position.set(sign*(1.12+lift*.27)-t*6,t*3.2-.06+lift*.27,i*.105+lift*.24)
      if(u<1||Math.abs(lift-goal)>.001||Math.abs(rx-mesh.rotation.x)>.001||Math.abs(ry-mesh.rotation.y)>.001)more=true
    })
    renderer.render(scene,camera)
    holder.classList.add("webgl")
    if(more)animation=requestAnimationFrame(draw)
  }
  animation=requestAnimationFrame(draw)
}
export function mount(el){
  holder=el;cancelAnimationFrame(animation)
  if(!el)return
  if(!renderer)init()
  if(!renderer)return
  const text=el.dataset.cards
  over=-1
  meshes.forEach((mesh,i)=>{
    mesh.userData.lift=0
    const material=mesh.material[0]
    material.map?.dispose()
    material.map=paper(text[2*i],text[2*i+1],el.dataset.four==="true")
    material.needsUpdate=true
  })
  el.append(renderer.domElement)
  const still=()=>!!el.closest(".still")||matchMedia("(prefers-reduced-motion:reduce)").matches
  const time=performance.now()
  const tilt=e=>{
    if(still())return
    const r=el.getBoundingClientRect()
    tx=(e.clientX-r.x)/r.width*2-1;ty=(e.clientY-r.y)/r.height*2-1
    over=tx>0?1:0
    start(time,false)
  }
  const reset=()=>{over=-1;start(time,still())}
  el.onpointermove=tilt;el.onpointerdown=tilt;el.onpointerleave=reset;el.onpointercancel=reset
  el.onpointerup=e=>{if(e.pointerType!=="mouse")reset()}
  start(time,still())
}
