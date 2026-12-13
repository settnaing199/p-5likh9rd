import * as T from "three"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import { P, type Item, type Rect } from "./core"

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
      if (item.name.includes("table")) {
        drum.scale.y = .09
        drum.position.y = .955
        part(walnut,0,0,0,.2,.91,.2)
      } else drum.position.y = .5
      break
    }
    case "stairs":
      for (let i=0; i<13; i++) {
        if (item.floor === "f2") part(i%2 ? "#72533c" : walnut,0,0,(i-6)/13,1,.01,1/13)
        else part(oak,0,0,(i-6)/13,1,(13-i)/13,1/13)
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
      slab("#b3bab9",0,.99,.03)
      part(metal,0,.35,.49,.86,.045,.02)
      if (item.kind === "range") slab(metal,.99,.01)
      break
    default:
      slab(oak,0,.94,.015)
      slab(item.kind === "box" ? walnut : linen,.94,.06)
      if (item.kind === "sink") part("#aac5c4",0,.999,0,.65,.001,.6)
      for (const s of sides) part(walnut,s*.05,.72,.49,.025,.16,.02)
  }
}

export function buildModel(scene: T.Scene, L: ReturnType<typeof P.buildLevel>, items: Item[], walk: boolean, evening: boolean) {
  const height = L.key === "b" ? 84 : 96
  const walls: Rect[] = P.wallBlocks(L)
  const solid = (r: Rect, color: string, base: number, h: number) =>
    box(scene,color,r.x+r.w/2,base,r.y+r.h/2,r.w,h,r.h)
  for (const block of L.blocks) {
    solid(block, "#624b39", -6, 5.8)
    for (let offset=0; offset<block.w; offset+=6) {
      const w = Math.min(block.w-offset,6)
      solid({...block,x:block.x+offset,w:w-.04}, ["#d9b58c","#deb991","#d6af86","#e0bf9a"][offset/6%4], -.1, .1)
    }
    if (walk) solid(block,linen,height,2).castShadow = false
  }
  for (const room of L.rooms) {
    if (/bath/i.test(room.name)) solid(room,"#c2cdca",0,.04)
    if (evening && room.label && room.w > 45 && room.h > 45) {
      const light = new T.PointLight(0xffbd77, 12500, 260)
      light.position.set(room.x+room.w/2, height-8, room.y+room.h/2)
      scene.add(light)
    }
  }
  for (const r of walls) {
    solid(r,linen,0,walk ? height : 32)
    solid(r,"#514c45",walk ? height : 32,.5)
  }
  for (const r of L.windows) {
    const sill = walk ? r.sill : Math.min(15,r.sill)
    solid(r,linen,0,sill)
    solid(r,oak,sill,1)
    if (walk) {
      const pane = solid(r,"#d8eff9",sill+1,82-sill)
      pane.material.color.set(evening ? "#233452" : "#d8eff9")
      pane.material.emissive.set(evening ? "#101931" : "#c7deea")
      pane.castShadow = false
      solid(r,linen,83,height-83)
    }
  }
  if (walk) for (const r of L.doors) solid(r,linen,82,height-82)
  for (const i of items) furnish(scene,i)
  return [...walls,...L.windows,...items.filter(i=>!i.soft).map(i=>P.footprint(i))] as Rect[]
}
