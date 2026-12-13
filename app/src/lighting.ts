import * as T from "three"
import { P, type Point } from "./core"

export const temperatures = { 2700: 0xffbc78, 3500: 0xffdaac, 5000: 0xfff4e6 }
export const ceilingHeight = (floor: string) => floor === "b" ? 84 : 96
export const lightNames: Record<string,string> = {
  flush: "Flush mount", recessed: "Recessed", pendant: "Pendant", chandelier: "Chandelier",
  fan: "Fan light", panel: "LED panel", exhaust: "Bath fan", bulb: "Bare bulb",
}

// Fixture geometry uses the same drop and origin as its shadow camera.
export function fixture(p: Point, selected: boolean, lit: boolean, sources: number) {
  const kind = P.ceilingType(p)
  const {drop, angle, edge, softness, power} = P.ceilingFixtures[kind]
  const group = new T.Group()
  group.position.set(p.x, ceilingHeight(p.floor)-drop, p.y)
  const color = new T.Color(temperatures[(p.kelvin ?? 2700) as keyof typeof temperatures])
  const level = lit ? (p.brightness ?? 100)/100 : 0
  const brass = new T.MeshStandardMaterial({color:0xc69a55, metalness:.42, roughness:.32})
  const paint = new T.MeshStandardMaterial({color:0xeeeae1})
  const glass = new T.MeshStandardMaterial({color:0xfaf6e8, emissive:color, emissiveIntensity:level*1.5})
  function part(geometry:T.BufferGeometry, material:T.Material, x:number, y:number, z:number) {
    const mesh = new T.Mesh(geometry,material)
    mesh.position.set(x,y,z)
    mesh.userData.pointId = p.id
    group.add(mesh)
    return mesh
  }
  const disc = (radius:number,h:number,y:number,mat:T.Material) =>
    part(new T.CylinderGeometry(radius,radius,h,32),mat,0,y,0)
  const globe = (x:number,z:number,r:number) => part(new T.SphereGeometry(r,24,16),glass,x,0,z)
  if (selected) {
    const ring = part(new T.TorusGeometry(kind==="fan" ? 27 : 18, .85, 8, 64),new T.MeshBasicMaterial({color:0x53dbd0}),0,1,0)
    ring.rotation.x = Math.PI/2
  }
  if (kind === "panel" || kind === "exhaust") {
    const w = kind==="panel" ? 36 : 12
    part(new T.BoxGeometry(w,2,12),paint,0,1.8,0)
    part(new T.BoxGeometry(w-2,1,10),glass,0,.4,0)
  } else if (kind === "flush" || kind === "recessed") {
    const r = kind==="flush" ? 7 : 3.25
    disc(r,drop*.65,drop*.66,paint)
    disc(r*.88,drop*.45,drop*.19,glass)
  } else {
    disc(3,1,drop-.5,brass)
    disc(.4,drop,drop/2,brass)
    if (kind === "chandelier") {
      for (let i=0;i<5;i++) {
        const a = i*2*Math.PI/5, x = Math.cos(a)*11, z = Math.sin(a)*11
        part(new T.BoxGeometry(11,.68,.68),brass,x/2,3.5,z/2).rotation.y=-a
        part(new T.CylinderGeometry(1.6,1.6,2),brass,x,3,z)
        globe(x,z,3.4)
      }
    } else if (kind === "fan") {
      disc(5,4,6,paint)
      for (let i=0;i<5;i++) {
        const a=i*2*Math.PI/5
        part(new T.BoxGeometry(20,.55,5),paint,Math.cos(a)*14,6,Math.sin(a)*14).rotation.y=-a
      }
      globe(0,0,5).scale.y=.8
    } else if (kind==="pendant") {
      disc(2.2,3,6,brass)
      globe(0,0,6).scale.y=.86
      disc(5,.6,-2.9,brass)
    } else globe(0,0,2)
  }
  for(let i=0;i<sources;i++) {
    const lamp = new T.SpotLight(color,power*level/sources,265,T.MathUtils.degToRad(angle),edge)
    // A wide fitting emits from two separated locations, producing overlapping shadows.
    const offset = sources===2 ? (i===0 ? -1 : 1)*(kind==="panel" ? 10 : 8) : 0
    lamp.position.set(offset,0,0)
    lamp.target.position.set(offset,-100,0)
    lamp.castShadow = true
    lamp.shadow.camera.layers.enable(1)
    lamp.shadow.camera.near=1
    lamp.shadow.mapSize.set(512,512)
    lamp.shadow.bias=-.00015
    lamp.shadow.normalBias=.18
    lamp.shadow.radius=softness
    group.add(lamp,lamp.target)
  }
  return group
}

export function disposeModel(group:T.Object3D) {
  group.traverse(o=>{
    if(o instanceof T.Mesh) {
      o.geometry.dispose()
      o.material.map?.dispose()
      o.material.dispose()
    }
    if(o instanceof T.SpotLight || o instanceof T.DirectionalLight) o.shadow.dispose()
  })
}
