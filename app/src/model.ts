import { surfaceSample } from "./surfaces"
import { ceilingHeight } from "./lighting"
import * as T from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import { finishes, type Finish, type FloorRoom, type Flooring, P, type Item, type Rect } from "./core"

const walnut = "#85583d", oak = "#bc885d", linen = "#fff7e9", sage = "#60847b", metal = "#394342"

function box(parent: T.Object3D, color: string, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0) {
  const geometry = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d)
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: .82 }))
  mesh.position.set(x, y + h / 2, z)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// Work in inches so adjoining units share a counter line and hardware sizes.
function kitchenUnit(group:T.Group, item:Item, backed:boolean, uppers:boolean) {
  const {kind,w,d} = item
  const h = P.height(item)
  const front=d/2, back=-front
  const wood="#cda77e", ivory="#f6efdf", brass="#b58a48", steel="#b9c1c4", glass="#232c31"
  const part=(color:string,x:number,y:number,z:number,width:number,height:number,depth:number,r=0)=>
    box(group,color,x,y,z,width,height,depth,r)
  function doors(y:number,height:number,z:number,color:string,upper=false) {
    const count=Math.ceil(w/21), width=w/count
    for(let i=0;i<count;i++) {
      const x=(i+.5)*width-w/2
      part(color,x,y,z,width-.16,height-.12,.75,.08)
      part(color,x,y+1.65,z+.39,width-3.5,height-3.4,.12)
      part(brass,x+(i%2 ? -1:1)*(width/2-1.2),y+(upper ? 2 : height-6),z+.83,.35,4,.7,.12)
    }
  }
  if(kind==="fridge") {
    part(steel,0,0,-.8,w,h,d-1.6,.3)
    for(const [base,size] of [[2,h*.3-2.2],[h*.3,h*.7]]) {
      part(steel,0,base,front-.8,w-.15,size,1.6,.4)
    }
    part(metal,0,h*.3-.2,front-.6,w-.5,.2,1)
    part(steel,w/2-2,h*.4,front+.8,.9,h*.41,1.6,.35)
    part(steel,0,h*.3-3,front+.8,w*.75,.9,1.6,.35)
  } else if(kind==="range") {
    part(steel,0,0,0,w,h-1,d,.3)
    part(glass,0,h-1,0,w,1,d)
    for(const x of [-w/4,w/4]) for(const z of [-d/4,d/4]){
      const ring=new T.Mesh(new T.TorusGeometry(Math.min(w,d)*.16,.19,8,32),new T.MeshStandardMaterial({color:steel}))
      ring.rotation.x=Math.PI/2
      ring.position.set(x,h+.12,z)
      group.add(ring)
    }
    part(glass,0,h*.18,front,w*.83,h*.48,.6,.25)
    part(steel,0,h*.72,front+.9,w*.87,1.1,1.8,.35)
    for(const x of [-.36,-.12,.12,.36]) part(metal,x*w,h*.84,front+.6,1.8,1.8,1.4,.6)
  } else {
    part(walnut,0,0,-1.5,w,4,d-3)
    part(wood,0,4,-.5,w,h-5.5,d-1)
    part(linen,0,h-1.5,.45,w,1.5,d+.9,.1)
    if(kind==="dishwasher" || kind==="microwave") {
      part(steel,0,4,front-.5,w-.2,h-5.6,1,.12)
      const microwave=kind==="microwave"
      part(glass,0,h-(microwave ? 17 : 4),front+.05,w-1,microwave ? 12 : 2,.2)
      part(steel,0,h-(microwave ? 5 : 6),front+.7,w*.82,.75,1.3,.25)
    } else if(kind==="drawers") {
      const step=(h-5.5)/3
      for(let i=0;i<3;i++){
        part(wood,0,4+i*step,front-.5,w-.15,step-.18,1,.12)
        part(brass,0,2+(i+1)*step,front+.5,w*.32,.45,.9,.16)
      }
    } else doors(4,h-5.5,front-.56,wood)
    if(kind==="sink" || item.id==="cur2"){
      const basin=Math.min(26,w*.8)
      part(steel,0,h,.7,basin,.22,d*.68,.1)
      part("#738588",0,h+.21,.7,basin*.92,.05,d*.59)
      part(brass,0,h,back+2.4,1.25,12,1.25,.5)
      part(brass,0,h+11,back+6,1.25,1.25,8,.5)
      part(brass,0,h+9,back+9.35,1.25,3,1.25,.45)
    }
  }
  if(!uppers || !backed) return
  const hood=kind==="range", fridge=kind==="fridge"
  const start=fridge ? h+1 : hood ? h+30 : 54
  if(start>=90 || h>start) return
  const depth=fridge ? d : 12
  if(!fridge) part("#eee2ce",0,h,back+.2,w,start-h,.4)
  part(ivory,0,start,back+(depth-1)/2,w,94-start,depth-1)
  if(hood) {
    part(ivory,0,start,back+9,w,6,18,.25)
    part(steel,0,start-.6,back+9,w-.4,.7,17.8)
    part(wood,0,start+5,back+9,w,1.4,18.25)
  } else doors(start,94-start,back+depth-.5,ivory,true)
  part(ivory,0,94,back+depth/2,w,1.8,depth+.8)
}

function mediaConsole(group:T.Group,item:Item) {
  const {w,d}=item, h=P.height(item), face=item.color ?? oak
  const screen=P.screenWidth(item), tall=screen*9/16, z=-d*.14
  const black="#17191b"
  box(group,walnut,0,0,0,w*.94,h*.15,d*.8)
  box(group,walnut,0,h*.15,0,w,h*.85,d,.18)
  for(const side of [-1,0,1]) {
    box(group,face,side*w/3,h*.17,d*.48,w*.325,h*.77,d*.06,.1)
    box(group,metal,side*w/3,h*.8,d*.52,w*.1,.28,.35)
  }
  for(const side of [-1,1]) {
    box(group,black,side*screen*.34,h,z,1,.3,d*.58)
    box(group,black,side*screen*.34,h,z,.8,3,.8)
  }
  box(group,black,0,h+3,z,screen,tall,1.45,.24)
  const panel=box(group,"#202b37",0,h+3.38,z+.74,screen*.984,tall*.972,.08)
  panel.material.roughness=.23
  panel.castShadow=false
  box(group,"#26282a",0,h,d*.34,screen*.72,2.1,d*.2,.35)
}

// Normalized parts stay inside the item's actual width, height and depth.
function furnish(scene: T.Scene, item: Item, kitchen:boolean, walls:Rect[], uppers:boolean) {
  const f = P.footprint(item), group = new T.Group()
  group.position.set(f.x + f.w/2, .05, f.y + f.h/2)
  group.rotation.y = -item.rot * Math.PI / 180
  scene.add(group)
  if(P.isTV(item)) return mediaConsole(group,item)
  if(kitchen && ["fridge","range","dishwasher","microwave","drawers","cabinet","sink"].includes(item.kind)
    && item.w>=6 && item.d>=8 && P.height(item)>=20 && (P.height(item)<=40 || item.kind==="fridge")) {
    const edge = item.rot===0 ? f.y : item.rot===180 ? f.y+f.h : item.rot===270 ? f.x : f.x+f.w
    const backed = walls.some(r=>item.rot%180===0
      ? Math.abs((item.rot===0 ? r.y+r.h : r.y)-edge)<.5 && r.x<=f.x && r.x+r.w>=f.x+f.w
      : Math.abs((item.rot===270 ? r.x+r.w : r.x)-edge)<.5 && r.y<=f.y && r.y+r.h>=f.y+f.h)
    kitchenUnit(group,item,backed,uppers)
    return
  }
  group.scale.set(item.w, Math.max(.35, P.height(item)), item.d)
  const part = (color: string, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) =>
    box(group, color, x, y, z, w, h, d, r)
  const slab = (color: string, y: number, h: number, r = 0) => part(color, 0, y, 0, 1, h, 1, r)
  const sides = [-1, 1]
  switch (item.kind) {
    case "coffee": {
      slab(item.color ?? oak,0,.96)
      slab(linen,.96,.04)
      for(const side of sides) {
        part(walnut,side*.245,.07,.5,.48,.84,.012)
        part(item.color ?? oak,side*.245,.08,.51,.47,.82,.015)
        part("#be9355",side*.05,.64,.53,.02,.13,.04)
      }
      part(metal,-.24,1,-.04,.34,.41,.76,.03)
      part("#bcb8ae",-.24,1.24,.36,.33,.13,.08,.01)
      part(linen,-.24,1.02,.37,.09,.11,.2,.02)
      for(const x of [.13,.3]) part(linen,x,1,-.1,.1,.16,.28,.03)
      break
    }
    case "shoebench":
      for(const x of [-.48,0,.48]) part(oak,x,0,0,.04,.85,1)
      for(const y of [.04,.43,.81]) slab(oak,y,.05)
      slab(item.color ?? sage,.86,.14,.045)
      break
    case "tray":
      slab(item.color ?? metal,0,.6)
      for(const x of sides) part(metal,x*.48,.6,0,.04,.4,1)
      break
    case "sidechair":
      for(const x of sides) for(const z of sides) part(walnut,x*.41,0,z*.39,.075,.5,.075)
      slab(item.color ?? linen,.47,.1,.045)
      for(const x of sides) part(walnut,x*.41,.52,-.39,.065,.46,.065)
      part(item.color ?? linen,0,.68,-.4,.96,.32,.13,.06)
      break
    case "rug":
      slab(item.color ?? "#a7694b", 0, .5)
      part("#ecd3ae", 0, .5, 0, .95, .25, .93)
      part(item.color ?? "#c78c68", 0, .75, 0, .92, .25, .89)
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
      const fabric = item.color ?? (item.kind === "chair" ? "#bb774f" : sage)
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
      slab(item.color ?? oak, .91, .09, .02)
      for (const x of sides) for (const z of sides) part(walnut, x*.42, 0, z*.39, .055, .91, .08)
      break
    case "round": {
      const drum = new T.Mesh(new T.CylinderGeometry(.5,.5,1,48), new T.MeshStandardMaterial({color: item.color ?? oak}))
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
    case "ledge":
      slab(linen,.96,.04)
      break
    case "stool":
      for (const x of sides) for (const z of sides) part(walnut,x*.33,0,z*.33,.09,.91,.09)
      slab(oak,.9,.1,.08)
      break
    case "dishwasher": case "microwave": case "drawers": {
      const drawers = item.kind === "drawers"
      slab(drawers ? oak : metal,0,.96)
      slab(linen,.96,.04)
      if (drawers) {
        for (const y of [.06,.4,.74]) {
          part(walnut,0,y,.5,.98,.01,.01)
          part(metal,0,y+.12,.51,.36,.025,.03)
        }
      } else {
        part("#303337",0,item.kind === "microwave" ? .43 : .83,.5,.92,item.kind === "microwave" ? .38 : .1,.01)
        part(metal,0,.76,.52,.78,.035,.04)
      }
      break
    }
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
      slab(item.color ?? oak,0,.94,.015)
      slab(item.kind === "box" ? walnut : linen,.94,.06)
      if (item.kind === "sink") {
        part("#aac5c4",0,1,0,.65,.01,.6)
        part(metal,0,1,-.4,.05,.18,.05)
        part(metal,0,1.15,-.3,.05,.03,.24)
      }
      for (const s of sides) part(walnut,s*.05,.72,.49,.025,.16,.02)
  }
}

export function buildModel(scene: T.Scene, L: ReturnType<typeof P.buildLevel>, items: Item[], walk: boolean, evening: boolean, choices:Flooring = {}, uppers=true) {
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
  const rooms = L.rooms as FloorRoom[]
  const finishFor = (room:FloorRoom):Finish => P.floorFinish(L.key,room,choices)
  function cover(r:Rect, finish:Finish) {
    const map=new T.CanvasTexture(surfaceSample(finish))
    map.colorSpace=T.SRGBColorSpace
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=4
    map.repeat.set(r.w/48,r.h/48)
    map.offset.set(r.x/48,-(r.y+r.h)/48)
    const surface=solid(r,"#ffffff",0,.04)
    surface.material.map=map
    surface.material.roughness={Wood:.55,Tile:.4,Carpet:1,Concrete:.86}[finishes[finish][2]]
  }
  for(const room of rooms) cover(room,finishFor(room))
  for(const d of L.doors) {
    const adjacent=rooms.find(r=>P.overlaps({...d,x:d.x-1,y:d.y-1,w:d.w+2,h:d.h+2},r))
    if(adjacent) cover(d,finishFor(adjacent))
  }
  for(const w of P.walls(L,L.key)) if(P.isRemoved(L.key,L.removed,w)) {
    cover(w,finishFor(rooms[w.rooms[0]]))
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
  for (const i of items) {
    const f=P.footprint(i)
    const kitchen=P.roomAt(L,f.x+f.w/2,f.y+f.h/2)?.name.includes("Kitchen")
    furnish(scene,i,kitchen,walls,uppers)
  }
  return [...walls,...L.windows,...items.filter(i=>!i.soft).map(i=>P.footprint(i))] as Rect[]
}
