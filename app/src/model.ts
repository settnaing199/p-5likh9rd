import { ceilingHeight } from "./lighting"
import * as T from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import { finishes, type Finish, type Flooring, P, type Item, type Rect } from "./core"

const walnut = "#85583d", oak = "#bc885d", linen = "#fff7e9", sage = "#60847b", metal = "#394342"

function box(parent: T.Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0) {
  const geometry = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d)
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: .82 }))
  mesh.position.set(x, y + h / 2, z)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// Normalized parts stay inside the item's actual width, height and depth.
function furnish(scene: T.Scene, item: Item) {
  const f = P.footprint(item), group = new T.Group()
  group.position.set(f.x + f.w/2, .05, f.y + f.h/2)
  group.rotation.y = -item.rot * Math.PI / 180
  group.scale.set(item.w, Math.max(.35, P.height(item)), item.d)
  scene.add(group)
  const part = (color: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) =>
    box(group, color, x, y, z, w, h, d, r)
  const slab = (color: string, y: number, h: number, r = 0) => part(color, 0, y, 0, 1, h, 1, r)
  const sides = [-1, 1]
  switch (item.kind) {
    case "rug":
      slab("#a7694b", 0, .5)
      part("#ecd3ae", 0, .5, 0, .95, .25, .93)
      part("#c78c68", 0, .75, 0, .92, .25, .89)
      break
    case "bed":
      slab(walnut, 0, .32)
      slab(linen, .32, .4, .06)
      part("#a4b4a6", 0, .72, .14, 1, .23, .72, .05)
      part("#426560", 0, .95, .32, 1, .05, .19)
      for (const s of sides) part(linen, s*.225, .72, -.34, .42, .28, .22, .09)
      break
    case "sofa":
    case "chair": {
      const fabric = item.kind === "chair" ? "#bb774f" : sage
      for (const x of sides) for (const z of sides) part(walnut,x*.43,0,z*.39,.055,.11,.075)
      slab(walnut, .06, .18, .03)
      part(fabric, 0, .23, -.4, 1, .77, .2, .06)
      for (const s of sides) part(fabric, s*.45, .23, .1, .1, .45, .8, .04)
      const count = item.w > 65 ? 3 : item.w > 42 ? 2 : 1
      for (let i = 0; i < count; i++) {
        const x = .8 * ((i + .5)/count - .5)
        part(fabric, x, .23, .1, .79/count, .29, .8, .045)
        part(fabric, x, .51, -.24, .79/count, .48, .18, .055)
      }
      break
    }
    case "table":
    case "desk":
      slab(oak, .91, .09, .02)
      for (const x of sides) for (const z of sides) part(walnut, x*.42, 0, z*.39, .055, .91, .08)
      break
    case "round": {
      const drum = new T.Mesh(new T.CylinderGeometry(.5,.5,1,48), new T.MeshStandardMaterial({color: oak}))
      drum.castShadow = true
      group.add(drum)
      if (/table/i.test(item.name)) {
        drum.scale.y = .09
        drum.position.y = .955
        part(walnut,0,0,0,.2,.91,.2)
      } else drum.position.y = .5
      break
    }
    case "stairs":
      for (let i=0; i<13; i++) {
        if (item.floor === "f2") part(i%2 ? "#72533c" : walnut,0,0,(i-6)/13,1,.01,1/13)
        else part("#555358",0,0,(i-6)/13,1,(13-i)/13,1/13)
      }
      break
    case "radiator":
      for (let i=0; i<12; i++) part("#d0c9b9",(i-5.5)/12,0,0,.075,1,1,.03)
      break
    case "toilet":
      part(linen,0,0,-.39,1,1,.22,.06)
      part(linen,0,0,.11,.94,.56,.78,.25)
      part("#b6cccb",0,.56,.11,.58,.01,.5,.22)
      break
    case "tub": case "freetub": case "shower": case "neo": case "walkin": {
      const tub = item.kind.includes("tub")
      slab(linen,0,tub ? .94 : .06,.05)
      if (tub) part("#bbd5d6",0,.94,0,.84,.06,.78,.03)
      else for (const s of sides) {
        const glass = part("#a8d5d4",s*.49,.06,0,.02,.94,1)
        Object.assign(glass.material,{transparent:true,opacity:.42})
      }
      break
    }
    case "range": case "washer": case "fridge":
      slab("#eeeae1",0,.99,.03)
      part(metal,0,.35,.49,.86,.045,.02)
      if (item.kind === "range") {
        slab(metal,.99,.01)
        part("#363637",0,.12,.496,.8,.42,.01)
        for(const x of [-.32,-.1,.1,.32]) part(metal,x,.81,.495,.09,.08,.02,.01)
      }
      if (item.kind === "fridge") part(metal,0,.69,.495,.97,.012,.01)
      break
    case "cabinet": {
      const tall = P.height(item)>60
      slab(walnut,0,.96)
      const doors = Math.max(1,Math.round(item.w/20))
      for(let i=0;i<doors;i++) {
        const x=(i+.5)/doors-.5
        part(oak,x,.06,.482,.98/doors,.88,.03,.008)
        part("#a66e41",x,.13,.498,.8/doors,.74,.004)
        part(metal,x+.32/doors,.71,.5,.04/doors,.1,.01)
      }
      slab(tall ? oak : linen,.96,.04)
      break
    }
    default:
      slab(oak,0,.94,.015)
      slab(item.kind === "box" ? walnut : linen,.94,.06)
      if (item.kind === "sink") part("#aac5c4",0,.999,0,.65,.001,.6)
      for (const s of sides) part(walnut,s*.05,.72,.49,.025,.16,.02)
  }
}

// Repeatable surface variation keeps the same finish when switching views.
function flooring(finish: Finish) {
  const tiled=finishes[finish][2]==="Tile"
  const wood=finishes[finish][2]==="Wood"
  const canvas = document.createElement("canvas")
  canvas.width=canvas.height=256
  const ctx=canvas.getContext("2d")!
  let seed=43
  const random=()=> (seed = seed*16807 % 2147483647)/2147483647
  ctx.fillStyle=finishes[finish][1]
  ctx.fillRect(0,0,256,256)
  if(wood) {
    for(let x=0;x<256;x+=32) {
      ctx.fillStyle=random()>.5 ? "#ffffff12" : "#38170012"
      ctx.fillRect(x,0,32,256)
      ctx.fillStyle="#44281066"
      ctx.fillRect(x,0,1,256)
      ctx.fillRect(x,random()*256,32,1)
      for(let j=0;j<45;j++) {
        const a=x+3+random()*26,b=random()*256
        ctx.strokeStyle=random()>.5 ? "#fff8e322" : "#502c151f"
        ctx.beginPath()
        ctx.moveTo(a,b)
        ctx.bezierCurveTo(a-4,b-42,a+4,b-55,a,b-90)
        ctx.stroke()
      }
    }
  }
  if(tiled) for(let n=0;n<4;n++) {
    for(let m=0;m<4;m++) {
      ctx.fillStyle = random()>.5 ? "#ffffff17" : "#00000014"
      ctx.fillRect(n*64,m*64,64,64)
      ctx.strokeStyle="#ddd7cd";ctx.strokeRect(n*64,m*64,64,64)
    }
  }
  for(let i=0;i<(wood ? 6000 : 42000);i++) {
    ctx.fillStyle=random()>.5 ? "#ffffff19" : "#00000020"
    ctx.fillRect(random()*256,random()*256,tiled ? 4 : 1,tiled ? 3 : 2)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}

export function buildModel(scene: T.Scene, L: ReturnType<typeof P.buildLevel>, items: Item[], walk: boolean, evening: boolean, choices:Flooring = {}) {
  const height = ceilingHeight(L.key)
  const walls: Rect[] = P.wallBlocks(L)
  const solid = (r: Rect, color: string, base: number, h: number) =>
    box(scene,color,r.x+r.w/2,base,r.y+r.h/2,r.w,h,r.h)
  for (const block of L.blocks) {
    solid(block, "#585454", -6, 5.85)
    solid(block,L.key==="b" ? "#999a9a" : "#505057",-.15,.15)
    if (walk) {
      solid(block,L.key==="b" ? "#4b372b" : "#faf9f4",height,2).castShadow = false
      if(L.key==="b") for(let z=10;z<block.h;z+=16)
        box(scene,"#503928",block.x+block.w/2,height-5,block.y+z,block.w,5,2)
    }
  }
  // Use the original room boundaries so partitions can move without losing finishes.
  const rooms = P.LEVELS[L.key].rooms as (Rect & {name:string})[]
  const finishFor = (room:typeof rooms[number]) => choices[L.key+":"+room.name] ??
    (L.key==="b" ? "concrete" : /bath|kitchen/i.test(room.name) ? "tile" : "carpet")
  function cover(r:Rect, finish:Finish) {
    const map= flooring(finish)
    map.repeat.set(r.w/48,r.h/48)
    map.offset.set(r.x/48,-(r.y+r.h)/48)
    const surface=solid(r,"#ffffff",0,.04)
    surface.material.map=map
    surface.material.roughness=finishes[finish][2]==="Carpet" ? 1 : .55
  }
  for(const room of rooms) cover(room,finishFor(room))
  for(const d of L.doors) {
    const adjacent=rooms.find(r=>P.overlaps({...d,x:d.x-1,y:d.y-1,w:d.w+2,h:d.h+2},r))
    if(adjacent) cover(d,finishFor(adjacent))
  }
  for(const w of P.walls(L,L.key)) if(P.isRemoved(L.key,L.removed,w)) {
    const r=L.rooms[w.rooms[0]]
    const base=P.roomAt(P.LEVELS[L.key],r.x+r.w/2,r.y+r.h/2)
    if(base) cover(w,finishFor(base))
  }
  // Upper walls are invisible in the cutaway but still occlude ceiling lights.
  const occluder = (r:Rect, base:number) => {
    const m=solid(r,linen,base,height-base)
    m.layers.set(1)
  }
  for (const r of walls) {
    const expanded=r.w>r.h ? {...r,y:r.y-.4,h:r.h+.8} : {...r,x:r.x-.4,w:r.w+.8}
    solid(r,"#dedbd4",0,walk ? height : 32)
    solid(expanded,"#fffefa",0,5).castShadow=false
    if(!walk) occluder(r,32)
    solid(r,"#514c45",walk ? height : 32,.5)
  }
  for (const r of L.windows) {
    const sill = walk ? r.sill : Math.min(15,r.sill)
    solid(r,linen,0,sill)
    solid(r,"#fefdf8",sill,1.5)
    if (walk) {
      const pane = solid(r,"#d8eff9",sill+1,82-sill)
      pane.material.color.set(evening ? "#233452" : "#d8eff9")
      pane.material.emissive.set(evening ? "#101931" : "#c7deea")
      pane.castShadow = false
      solid(r,linen,83,height-83)
      const frame={x:r.x-.3,y:r.y-.3,w:r.w+.6,h:r.h+.6}
      const inside=r.w>r.h ? {...frame,x:frame.x+2,w:frame.w-4} : {...frame,y:frame.y+2,h:frame.h-4}
      solid(inside,linen,(sill+83)/2,1.7)
      if (L.key!=="b") for(let i=0;i<6;i++) {
        const slat=solid(inside,"#f4f0ea",82-i*1.25,.75)
        slat.castShadow=false
      }
      for(const side of [0,1]) {
        const stile=r.w>r.h ? {...frame,x:frame.x+side*(frame.w-2),w:2} : {...frame,y:frame.y+side*(frame.h-2),h:2}
        solid(stile,linen,sill,83-sill)
      }
    }
  }
  for (const r of L.doors) {
    if (walk) {
      solid(r,linen,82,height-82)
      // Keep the casing on the two wall faces. A solid trim block through
      // the opening would share the jamb plane and flicker at grazing angles.
      const horizontal=r.w>r.h
      const span=horizontal ? r.w : r.h
      for(const side of [0,1]) {
        const face=(horizontal ? r.y : r.x)+side*(horizontal ? r.h : r.w)+(side ? .32 : -.32)
        const casing=(at:number,width:number,base:number,h:number)=>{
          const strip=horizontal ? {x:r.x+at,y:face-.32,w:width,h:.64} : {x:face-.32,y:r.y+at,w:.64,h:width}
          // The wall already casts the opening's shadow. Thin trim can self-shadow.
          solid(strip,"#ffffff",base,h).castShadow=false
        }
        casing(-2.5,span+5,82,3)
        casing(-2.5,2.5,0,82)
        casing(span,2.5,0,82)
      }
    }
    else occluder(r,82)
  }
  for (const i of items) furnish(scene,i)
  return [...walls,...L.windows,...items.filter(i=>!i.soft).map(i=>P.footprint(i))] as Rect[]
}
