import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import * as T from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { newId, P, placePoint, bounds, isFurniture, level, type Floor, type FloorRoom, type Layout, type Rect } from "./core"
import { fixture, disposeModel } from "./lighting"
import { FlooringTools, LightTools } from "./SceneTools"
import { edit, transact } from "./store"
import { buildModel } from "./model"

const limit = 10
type Room = FloorRoom & { label: boolean }
type Props = { layout: Layout; floor: Floor; walk: boolean; hide: boolean; toggle: () => void }
const directions: Record<string, number> = { w:0, arrowup:0, d:1, arrowright:1, s:2, arrowdown:2, a:3, arrowleft:3 }

export default function Preview({layout, floor, walk, hide, toggle}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const webgl = useRef<T.WebGLRenderer | null>(null)
  const pose = useRef<{ aspect:number; room: string; reset: number; walk: boolean; position: T.Vector3; rotation: T.Euler; target?: T.Vector3 } | null>(null)
  const held = useRef(new Set<string>())
  const error = useRef<HTMLParagraphElement>(null)
  const [uppers,setUppers] = useState(true)
  const [evening, setEvening] = useState(false)
  const [neutral,setNeutral]=useState(true)
  const [roomIndex, setRoom] = useState(0)
  const [reset, setReset] = useState(0)
  const L = useMemo(() => level(floor,layout.walls),[floor,layout.walls])
  const rooms = (L.rooms as Room[]).filter(r => r.label !== false)
  const room = rooms[roomIndex] ?? rooms[0]
  const [panel,setPanel]=useState<"Lights"|"Flooring"|null>(null)
  const [selection,setArea]=useState(room.finishKeys[0])
  const area=selection==="" || L.rooms.some((r:Room)=>r.finishKeys[0]===selection) ? selection : room.finishKeys[0]
  const [selected,setSelected]=useState("")
  const [proposed,setProposed]=useState(true)
  const [solo,setSolo]=useState(false)
  const [placing,setPlacing]=useState(false)
  const lights=useMemo(()=>layout.elec.filter(p=>p.floor===floor && P.ceilingType(p) &&
    (proposed || p.k==="have" || p.k==="replace")),[layout.elec,floor,proposed])
  const point=lights.find(p=>p.id===selected) ?? lights[0]
  const editing=panel==="Lights"
  const flooring=panel==="Flooring"
  const colorCheck=flooring && neutral
  const highlighted= flooring && !walk ? area : null
  function openPanel(next:typeof panel) {
    setPanel(next)
    setPlacing(false)
    setSolo(false)
    if(next==="Lights") setEvening(true)
    if(next==="Flooring") setNeutral(!evening)
    if(walk && next==="Flooring") setArea(room.finishKeys[0])
    if(walk && next==="Lights" && !selected) setSelected(lights.find(p=>P.roomAt(L,p.x,p.y)===room)?.id ?? "")
  }
  const pick = useEffectEvent((id:string|undefined,position:T.Vector3|null)=>{
    if(flooring) {
      const target=position && P.roomAt(L,position.x,position.z)
      if(target) setArea(target.finishKeys[0])
      return
    }
    if(placing && !walk && editing) {
      if(!position || !P.roomAt(L,position.x,position.z)) return
      const p=placePoint(L,P.newPoint(["Recessed","light","recessed"],floor,0,0,newId()),position.x,position.z)
      transact(()=>edit.setPoint(layout.id,p))
      setProposed(true)
      setSelected(p.id)
      setPlacing(false)
    } else if(id) {
      if(!editing) openPanel("Lights")
      setSelected(id)
    }
  })
  useEffect(() => {
    const el = canvas.current!
    const message = error.current!
    message.textContent = ""
    let renderer: T.WebGLRenderer
    try { renderer = new T.WebGLRenderer({canvas:el, antialias:true, alpha:true}) }
    catch { message.textContent = "This preview needs WebGL 2. Switch to Plan to keep editing."; return }
    webgl.current=renderer
    renderer.toneMapping=T.NeutralToneMapping
    renderer.setPixelRatio(Math.min(devicePixelRatio,2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    return ()=>{renderer.dispose(); webgl.current=null}
  },[])
  useEffect(()=>{
    const renderer=webgl.current
    if(!renderer) return
    const el=renderer.domElement
    const message=error.current!
    message.textContent=""
    renderer.shadowMap.needsUpdate = true
    const scene = new T.Scene()
    const b = bounds(L), cx = b.x+b.w/2, cz = b.y+b.h/2
    const blocks = buildModel(scene,L,layout.items.filter(i=>i.floor===floor && !(hide && isFurniture(i))),walk,evening,layout.flooring,uppers)
    if(highlighted!==null) {
      const border=new T.MeshBasicMaterial({color:0x20b99e, toneMapped:false})
      for(const r of L.rooms as Room[]) {
        if(highlighted && highlighted!==r.finishKeys[0]) continue
        for(const side of [0,1]) {
          const edge=new T.Mesh(new T.BoxGeometry(r.w,.15,1.7),border)
          edge.position.set(r.x+r.w/2,.19,r.y+1.5+side*(r.h-3))
          const end=new T.Mesh(new T.BoxGeometry(1.7,.15,r.h-3),border)
          end.position.set(r.x+1.5+side*(r.w-3),.19,r.y+r.h/2)
          scene.add(edge,end)
        }
      }
    }
    const fixtures = new T.Group()
    scene.add(fixtures)
    const ordered = point ? [point,...lights.filter(p=>p!==point)] : []
    const active = ordered.filter(p=>(!solo || p===point) && p.brightness!==0).slice(0,limit)
    let extra=limit-active.length
    for(const p of ordered) {
      const lit=active.includes(p)
      const wide=p.f==="chandelier" || p.f==="panel"
      const sources=lit && wide && extra>0 ? 2 : 1
      if(sources===2) extra--
      const lamp=fixture(p,editing && !walk && p===point,lit,lit ? sources : 0)
      if(colorCheck) lamp.traverse(o=>{if(o instanceof T.SpotLight) o.color.set(0xffffff)})
      if(!walk && !editing) lamp.traverse(o=>{if(o instanceof T.Mesh) o.layers.set(1)})
      fixtures.add(lamp)
    }
    const indirect=active.reduce((sum,p)=>sum+(p.brightness ?? 100)/100,0)
    const tint=(color:number)=>colorCheck ? 0xffffff : color
    scene.add(new T.HemisphereLight(tint(0xfff9ef),tint(0xffe0ca),evening ? .25+Math.min(.48,indirect*.42) : walk ? 1.85 : 1.55))
    if(evening && active.length) {
      // A little diffuse fill approximates light bounced off the walls and ceiling.
      const fill = new T.HemisphereLight(tint(0xffe6ca),tint(0xfff6ea),Math.min(.28,indirect*.15))
      scene.add(fill)
    }
    const sun = new T.DirectionalLight(tint(0xfff1d6),evening ? 0 : 2.3)
    sun.position.set(cx+280,530,cz+190)
    sun.target.position.set(cx,0,cz)
    sun.castShadow = !evening
    Object.assign(sun.shadow.camera,{left:-360,right:360,top:360,bottom:-360,near:1,far:1200})
    sun.shadow.mapSize.set(2048,2048)
    sun.shadow.normalBias = .3
    scene.add(sun,sun.target)
    const camera = new T.PerspectiveCamera(walk ? 72 : 34,1,walk ? 1 : 8,4000)
    const previous = pose.current
    const resume = previous?.room === room.name && previous.reset === reset && previous.walk === walk
    const render = () => renderer.render(scene,camera)
    const controls = walk ? null : new OrbitControls(camera,el)
    const events = new AbortController(), options = { signal:events.signal }
    if (walk && document.activeElement?.getAttribute("role") === "radio") el.focus({preventScroll:true})
    let start: T.Vector2 | undefined
    el.addEventListener("pointerdown",e=>{
      start=e.isPrimary && e.button===0 ? new T.Vector2(e.clientX,e.clientY) : undefined
    },options)
    el.addEventListener("pointermove",e=>{
      if(start && Math.hypot(start.x-e.clientX,start.y-e.clientY)>5) start=undefined
    },options)
    el.addEventListener("pointercancel",()=>{start=undefined},options)
    el.addEventListener("pointerup",e=>{
      if(!start || !e.isPrimary || start.distanceTo(new T.Vector2(e.clientX,e.clientY))>5) return
      start=undefined
      const rect=el.getBoundingClientRect(), ray=new T.Raycaster()
      ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera)
      const targets=flooring ? scene.children.filter(o=>o!==fixtures) : walk ? scene.children : fixtures.children
      const hit=ray.intersectObjects(targets,true)[0]
      pick(hit?.object.userData.pointId,flooring ? hit?.point ?? null :
        ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3()))
    },options)
    const keys = held.current
    let frame = 0
    if (controls) {
      controls.target.set(cx,12,cz)
      controls.maxPolarAngle = Math.PI*.48
      controls.minDistance = 80
      controls.maxDistance = 2300
      controls.addEventListener("change",render)
    } else {
      el.style.touchAction = "none"
      scene.background = new T.Color("#dae9ec")
      const clear = (x:number,z:number) => L.blocks.some((r:Rect)=>x>r.x && x<r.x+r.w && z>r.y && z<r.y+r.h) &&
        blocks.every(r=>x<r.x-8 || x>r.x+r.w+8 || z<r.y-8 || z>r.y+r.h+8)
      const range=layout.items.find(i=>{
        if(i.floor!==floor || i.kind!=="range") return false
        const f=P.footprint(i)
        return P.roomAt(L,f.x+f.w/2,f.y+f.h/2)===room
      })
      const target=range && P.footprint(range)
      let best = Infinity
      for (let x=room.x+8; x<room.x+room.w; x+=4) for (let z=room.y+8; z<room.y+room.h; z+=4) {
        const score = Math.hypot(x-room.x-room.w/2,z-room.y-room.h*(target ? .5 : .82))
        if (score<best && clear(x,z)) { best=score; camera.position.set(x,62,z) }
      }
      if (!Number.isFinite(best)) message.textContent = "No clear standing space here. Choose another room or hide items."
      camera.rotation.order = "YXZ"
      if(target) camera.lookAt(target.x+target.w/2,40,target.y+target.h/2)
      else camera.rotation.x = -.22
      if (resume && clear(previous.position.x, previous.position.z)) {
        camera.position.copy(previous.position)
        camera.rotation.copy(previous.rotation)
      }
      let lastX=0, lastY=0
      el.addEventListener("pointerdown",e=>{ el.setPointerCapture(e.pointerId); lastX=e.clientX; lastY=e.clientY },options)
      el.addEventListener("pointermove",e=>{
        if (!el.hasPointerCapture(e.pointerId)) return
        camera.rotation.y -= (e.clientX-lastX)*.006
        camera.rotation.x = T.MathUtils.clamp(camera.rotation.x-(e.clientY-lastY)*.006,-1.45,1.45)
        lastX=e.clientX; lastY=e.clientY; render()
      }, options)
      window.addEventListener("keydown",e=>{
        const k=e.key.toLowerCase()
        if (!(k in directions) || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest("input,select,textarea,[role=dialog],[role=menu],[role=radio]")) return
        e.preventDefault(); keys.add(k)
      },options)
      window.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()),options)
      window.addEventListener("blur",()=>keys.clear(),options)
      let last = 0
      function tick(now:number) {
        const step = Math.min(.05,(now-last)/1000)*54
        last=now
        for (const key of keys) {
          const angle=camera.rotation.y-directions[key]*Math.PI/2
          const p=camera.position, x=p.x-Math.sin(angle)*step, z=p.z-Math.cos(angle)*step
          if (clear(x,p.z)) p.x=x
          if (clear(p.x,z)) p.z=z
        }
        if (keys.size) render()
        frame=requestAnimationFrame(tick)
      }
      frame=requestAnimationFrame(tick)
    }
    let firstSize = true
    const resize = new ResizeObserver(()=>{
      const w=el.clientWidth,h=el.clientHeight
      if (!w || !h) return
      renderer.setSize(w,h,false)
      camera.aspect=w/h
      camera.updateProjectionMatrix()
      if (controls) {
        const wide=w/h>1.1
        const distance = Math.max(wide ? b.h*.95 : b.h*1.68,(wide ? b.h*1.93 : b.w*3.15)/camera.aspect)
        camera.position.set(cx+(wide ? .73 : .13)*distance,.82*distance,cz+(wide ? .24 : .6)*distance)
        if (firstSize && resume && previous.target && Math.abs(previous.aspect-camera.aspect)<.01) {
          camera.position.copy(previous.position)
          controls.target.copy(previous.target)
        }
        firstSize = false
        controls.update()
      }
      render()
    })
    resize.observe(el)
    return ()=>{
      if (walk || !firstSize) pose.current = { aspect:camera.aspect, room:room.name, reset, walk, position:camera.position.clone(), rotation:camera.rotation.clone(), target:controls?.target.clone() }
      resize.disconnect(); events.abort(); keys.clear(); cancelAnimationFrame(frame)
      controls?.dispose()
      disposeModel(scene)
    }
  },[L,layout.items,layout.flooring,floor,walk,hide,room,reset,evening,lights,point,editing,solo,flooring,highlighted,colorCheck,uppers])
  return <div className={["scene",evening && "evening",panel && "tools-open",flooring && "floor-pick",placing && !walk && "placing"].filter(Boolean).join(" ")}>
    <canvas tabIndex={0} ref={canvas} aria-label={walk ? "Walk through the floor" : "Orbit the floor in 3D"} />
    <div className="scene-tools">
      {walk && <select aria-label="Start in room" value={rooms.indexOf(room)} onChange={e=>{
        const next=rooms[Number(e.target.value)]
        setRoom(Number(e.target.value))
        setSelected(lights.find(p=>P.roomAt(L,p.x,p.y)===next)?.id ?? "")
        setArea(next.finishKeys[0])
        setSolo(false)
      }}>
        {rooms.map((r,i)=><option key={i} value={i}>{r.name}</option>)}
      </select>}
      {(["Lights","Flooring"] as const).map(name=><button key={name} aria-expanded={panel===name} onClick={()=>openPanel(panel===name ? null : name)}>{name}</button>)}
      <button aria-label={evening ? "Day lighting" : "Evening lighting"} onClick={()=>{setEvening(!evening);setNeutral(false)}}>{evening ? "Day" : "Evening"}</button>
      {floor==="f1" && !hide && <button aria-pressed={uppers} onClick={()=>setUppers(!uppers)}>{uppers ? "Hide" : "Show"} uppers</button>}
      <button onClick={toggle}>{hide ? "Show" : "Hide"} items</button>
      <button onClick={()=>setReset(n=>n+1)}>Reset view</button>
    </div>
    {panel && <aside className="scene-panel" aria-label={panel}>
      <div className="scene-heading"><strong>{editing ? "Ceiling lights" : "Flooring"}</strong>
        <button onClick={()=>openPanel(null)} aria-label="Close panel">✕</button></div>
      {editing ? <LightTools proposed={proposed} setProposed={setProposed} layout={layout} lights={lights} point={point} select={setSelected} solo={solo} setSolo={setSolo}
        walk={walk} placing={placing} place={setPlacing} limit={limit}/> :
        <FlooringTools rooms={L.rooms} neutral={neutral} setNeutral={setNeutral} layout={layout} floor={floor} area={area} onArea={setArea}/>}
    </aside>}
    <p className="scene-error" role="alert" ref={error} />
      {walk && <div className="pad">{["Forward","Right","Back","Left"].map((label,i)=>{
        const key="wdsa"[i]
        return <button key={key} aria-label={label} onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId); held.current.add(key)
        }} onLostPointerCapture={()=>held.current.delete(key)}>{["↑","→","↓","←"][i]}</button>
      })}</div>}
      <div className="scene-tip">{walk ? "Drag to look · WASD to move" : "Drag to orbit · Pinch or scroll to zoom"}<br />
        <small>{walk ? "Eye level 5′ 2″ · Approximate clearances" : "Cutaway · Edit dimensions in Plan"}</small>
      </div>
  </div>
}
