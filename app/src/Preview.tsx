import { useEffect, useMemo, useRef, useState } from "react"
import * as T from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { bounds, isFurniture, level, type Floor, type Layout, type Rect } from "./core"
import { buildModel } from "./model"

type Room = Rect & { name: string; label: boolean }
type Props = { layout: Layout; floor: Floor; walk: boolean; hide: boolean; toggle: () => void }
const directions: Record<string, number> = { w:0, arrowup:0, d:1, arrowright:1, s:2, arrowdown:2, a:3, arrowleft:3 }

export default function Preview({layout, floor, walk, hide, toggle}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const pose = useRef<{ room: Room; reset: number; walk: boolean; position: T.Vector3; rotation: T.Euler; target?: T.Vector3 } | null>(null)
  const held = useRef(new Set<string>())
  const error = useRef<HTMLParagraphElement>(null)
  const [evening, setEvening] = useState(false)
  const [roomIndex, setRoom] = useState(0)
  const [reset, setReset] = useState(0)
  const L = useMemo(() => level(floor,layout.walls),[floor,layout.walls])
  const rooms = (L.rooms as Room[]).filter(r => r.label !== false)
  const room = rooms[roomIndex] ?? rooms[0]
  useEffect(() => {
    const el = canvas.current!
    const message = error.current!
    message.textContent = ""
    let renderer: T.WebGLRenderer
    try { renderer = new T.WebGLRenderer({canvas:el, antialias:true, alpha:true}) }
    catch { message.textContent = "This preview needs WebGL 2. Switch to Plan to keep editing."; return }
    renderer.setPixelRatio(Math.min(devicePixelRatio,2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    const scene = new T.Scene()
    const b = bounds(L), cx = b.x+b.w/2, cz = b.y+b.h/2
    const blocks = buildModel(scene,L,layout.items.filter(i=>i.floor===floor && !(hide && isFurniture(i))),walk,evening)
    scene.add(new T.HemisphereLight(0xfff9ef,0xffe0ca,evening ? .55 : walk ? 1.85 : 1.55))
    const sun = new T.DirectionalLight(0xfff1d6,evening ? .28 : 2.3)
    sun.position.set(cx+280,530,cz+190)
    sun.target.position.set(cx,0,cz)
    sun.castShadow = true
    Object.assign(sun.shadow.camera,{left:-360,right:360,top:360,bottom:-360,near:1,far:1200})
    sun.shadow.mapSize.set(2048,2048)
    sun.shadow.normalBias = .3
    scene.add(sun,sun.target)
    const camera = new T.PerspectiveCamera(walk ? 72 : 34,1,walk ? 1 : 8,4000)
    const previous = pose.current
    const resume = previous?.room === room && previous.reset === reset && previous.walk === walk
    const render = () => renderer.render(scene,camera)
    const controls = walk ? null : new OrbitControls(camera,el)
    const events = new AbortController(), options = { signal:events.signal }
    if (walk && document.activeElement?.getAttribute("role") === "radio") el.focus({preventScroll:true})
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
      let best = Infinity
      for (let x=room.x+8; x<room.x+room.w; x+=4) for (let z=room.y+8; z<room.y+room.h; z+=4) {
        const score = Math.hypot(x-room.x-room.w/2,z-room.y-room.h*.82)
        if (score<best && clear(x,z)) { best=score; camera.position.set(x,62,z) }
      }
      if (!Number.isFinite(best)) message.textContent = "No clear standing space here. Choose another room or hide items."
      camera.rotation.order = "YXZ"
      camera.rotation.x = -.22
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
        if (firstSize && resume && previous.target) {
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
      if (walk || !firstSize) pose.current = { room, reset, walk, position:camera.position.clone(), rotation:camera.rotation.clone(), target:controls?.target.clone() }
      resize.disconnect(); events.abort(); keys.clear(); cancelAnimationFrame(frame)
      controls?.dispose()
      scene.traverse(o=>{ if(o instanceof T.Mesh){o.geometry.dispose(); o.material.dispose()} })
      sun.shadow.dispose(); renderer.dispose()
    }
  },[L,layout.items,floor,walk,hide,room,reset,evening])
  return <div className={evening ? "scene evening" : "scene"}>
    <canvas tabIndex={0} ref={canvas} aria-label={walk ? "Walk through the floor" : "Orbit the floor in 3D"} />
    <div className="scene-tools">
      {walk && <select aria-label="Start in room" value={rooms.indexOf(room)} onChange={e=>setRoom(Number(e.target.value))}>
        {rooms.map((r,i)=><option key={i} value={i}>{r.name}</option>)}
      </select>}
      <button aria-label={evening ? "Day lighting" : "Evening lighting"} onClick={()=>setEvening(!evening)}>{evening ? "Day" : "Evening"}</button>
      <button onClick={toggle}>{hide ? "Show" : "Hide"} items</button>
      <button onClick={()=>setReset(n=>n+1)}>Reset view</button>
    </div>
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
