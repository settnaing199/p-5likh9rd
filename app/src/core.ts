/* The house, geometry and checks come from the original planner's core
 * (../../planner-core.js), shared with the old single-file planner and its
 * tests. They are UMD scripts that set globals when imported here. */
import * as coreModule from "../../planner-core.js"
import * as elecModule from "../../planner-electrical.js"

/* eslint-disable @typescript-eslint/no-explicit-any */
// In dev the scripts set globals; in the build they're bundled as CommonJS modules.
const pick = (m: any, global: string) => (globalThis as any)[global] ?? m?.default ?? m
export const P: any = pick(coreModule, "Planner")
export const HOUSE_ELECTRICAL: any = pick(elecModule, "PlannerElectrical")

export type Floor = "b" | "f1" | "f2"
export const FLOORS: { key: Floor; name: string }[] = [
  { key: "f2", name: "2nd floor" },
  { key: "f1", name: "1st floor" },
  { key: "b", name: "Basement" },
]
export const isFloor = (f: unknown): f is Floor => f === "b" || f === "f1" || f === "f2"

/** Furniture and fixtures. Inches; x, y = top-left of the footprint. */
export type Item = {
  id: string; name: string; kind: string; floor: Floor
  x: number; y: number; w: number; d: number; rot: number
  color?: string; soft?: boolean; locked?: boolean; ht?: number
}
/** A light, switch or outlet. x, y = its centre. */
export type Point = {
  id: string; layer: "light" | "outlet"; floor: Floor; x: number; y: number
  k: string; f: string; name: string; notes: string; src: string; h: string; out?: boolean; brightness?: number; kelvin?: number
}
/** A wall added across a room. o = "h" runs left-right; at = its top or left edge. */
export type AddedWall = { id: string; floor: Floor; o: "h" | "v"; t: number; at: number; px: number; py: number }
/** A door you added: a rect in an existing wall, or (wall, off, dw) in an added one. */
export type Door = {
  id: string; floor: Floor; x?: number; y?: number; w?: number; h?: number
  wall?: string; off?: number; dw?: number; from?: string
}
export type Walls = { added: AddedWall[]; removed: string[]; doors: Door[]; removedDoors: string[] }
// Wood stain references sampled from the center of DuraSeal's white oak gallery.
// https://www.duraseal.com/stain-gallery/ — previews vary with surface and lighting.
export const finishes = {
  whiteOak: ["White oak", "#ddc29b", "Wood"],
  countryWhite: ["Country White", "#bfb7a2", "Wood"],
  silveredGray: ["Silvered Gray", "#a79b84", "Wood"],
  neutral: ["Neutral", "#9d8c69", "Wood"],
  rusticBeige: ["Rustic Beige", "#958b75", "Wood"],
  weatheredOak: ["Weathered Oak", "#95876d", "Wood"],
  oak: ["Honey oak", "#bc8651", "Wood"],
  goldenOak: ["Golden Oak", "#91805d", "Wood"],
  earlyAmerican: ["Early American", "#7c6a4e", "Wood"],
  walnut: ["Walnut", "#774b36", "Wood"],
  warmGray: ["Warm Gray", "#817a6b", "Wood"],
  classicGray: ["Classic Gray", "#726d66", "Wood"],
  agedBarrel: ["Aged Barrel", "#716a5e", "Wood"],
  darkWalnut: ["Dark Walnut", "#625646", "Wood"],
  jacobean: ["Jacobean", "#574f44", "Wood"],
  trueBlack: ["True Black", "#353438", "Wood"],
  ivory: ["Ivory", "#e6dfd2", "Tile"],
  sand: ["Sand", "#cdb397", "Tile"],
  tile: ["Stone tile", "#bab7b1", "Tile"],
  sage: ["Sage", "#899888", "Tile"],
  clay: ["Terracotta", "#b3674e", "Tile"],
  slate: ["Slate", "#505962", "Tile"],
  oatmeal: ["Oatmeal", "#c7b6a0", "Carpet"],
  dove: ["Dove gray", "#a8a7a4", "Carpet"],
  taupe: ["Taupe", "#897967", "Carpet"],
  carpet: ["Charcoal", "#505057", "Carpet"],
  concrete: ["Concrete", "#969695", "Concrete"],
  graphite: ["Graphite", "#55575a", "Concrete"],
} as const
export type Finish = keyof typeof finishes
export type Flooring = Record<string,Finish>
export type FloorRoom = Rect & {name:string; finishKeys:string[]}
export function cleanFlooring(raw:unknown,walls:Walls): Flooring | undefined {
  if (!raw || typeof raw!=="object") return
  const result:Flooring = {}
  for (const {key} of FLOORS) {
    const rooms = P.buildLevel(key,walls).rooms as FloorRoom[]
    for(const name of new Set(rooms.flatMap(r=>r.finishKeys))) {
      const id=key+":"+name, value=(raw as Record<string,unknown>)[id]
      if(typeof value==="string" && Object.hasOwn(finishes,value)) result[id]=value as Finish
    }
  }
  return Object.keys(result).length ? result : undefined
}
export type Layout = { flooring?: Flooring; id: string; name: string; order: number; updated?: number; items: Item[]; elec: Point[]; walls: Walls }
export type Mode = "furniture" | "electrical" | "walls"
export type Tool = "select" | "wall-h" | "wall-v" | "door" | "remove"
export type Rect = { x: number; y: number; w: number; h: number }

export const HOUSE_TODAY = "House today"
export const newId = () => "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
export const r2 = (n: number) => Math.round(n * 2) / 2

export function houseToday(): Pick<Layout, "items" | "elec" | "walls"> {
  return {
    items: P.currentItems(),
    elec: P.electricalToday(HOUSE_ELECTRICAL),
    walls: { added: [], removed: [], doors: [], removedDoors: [] },
  }
}

// ---------------------------------------------------------------- cleaning
/* Everything that reaches the plan passes through here: data from peers,
 * imports, links and agents. Numbers are numbers, text is text, and
 * anything malformed is dropped rather than drawn. */
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const str = (v: unknown, max = 400) => (typeof v === "string" ? v.slice(0, max) : v == null ? "" : String(v).slice(0, max))

export function cleanItem(v: any): Item | null {
  if (!v || typeof v !== "object" || !isFloor(v.floor)) return null
  const x = num(v.x), y = num(v.y), w = num(v.w), d = num(v.d)
  if (x == null || y == null || !w || !d || w <= 0 || d <= 0 || w > 1200 || d > 1200) return null
  const it: Item = {
    id: str(v.id, 60) || newId(), name: str(v.name, 200).trim() || "Untitled", kind: str(v.kind, 30) || "box",
    floor: v.floor, x, y, w, d, rot: [0, 90, 180, 270].includes(v.rot) ? v.rot : 0,
  }
  if (typeof v.color === "string" && /^#[0-9a-f]{6}$/i.test(v.color)) it.color = v.color
  if (v.soft) it.soft = true
  if (v.locked) it.locked = true
  if (num(v.ht) != null) it.ht = v.ht
  return it
}

export function cleanPoint(v: any): Point | null {
  if (!v || typeof v !== "object" || !isFloor(v.floor) || !P.STATUS[v.layer]) return null
  const x = num(v.x), y = num(v.y)
  if (x == null || y == null) return null
  const p: Point = {
    id: str(v.id, 60) || newId(), layer: v.layer, floor: v.floor, x, y,
    k: P.STATUS[v.layer][v.k] ? v.k : v.f === "switch" ? "newswitch" : "add",
    f: str(v.f, 30) || (v.layer === "light" ? "flush" : "duplex"),
    name: str(v.name, 200).trim() || "Untitled", notes: str(v.notes, 2000), src: str(v.src, 400), h: str(v.h, 60),
  }
  if (v.out) p.out = true
  if (p.layer === "light") {
    if (num(v.brightness) != null && v.brightness >= 0 && v.brightness <= 100) p.brightness = v.brightness
    if ([2700, 3500, 5000].includes(v.kelvin)) p.kelvin = v.kelvin
  }
  return p
}

export function cleanWalls(v: any): Walls {
  const w: Walls = { added: [], removed: [], doors: [], removedDoors: [] }
  if (!v || typeof v !== "object") return w
  for (const a of Array.isArray(v.added) ? v.added : []) {
    if (!a || !isFloor(a.floor) || (a.o !== "h" && a.o !== "v")) continue
    const t = num(a.t), at = num(a.at), px = num(a.px), py = num(a.py)
    if (t == null || at == null || px == null || py == null) continue
    w.added.push({ id: str(a.id, 60) || newId(), floor: a.floor, o: a.o, t, at, px, py })
  }
  for (const d of Array.isArray(v.doors) ? v.doors : []) {
    if (!d || !isFloor(d.floor)) continue
    const door: Door = { id: str(d.id, 60) || newId(), floor: d.floor }
    if (typeof d.wall === "string") {
      if (num(d.off) == null || !num(d.dw)) continue
      Object.assign(door, { wall: d.wall.slice(0, 60), off: d.off, dw: d.dw })
    } else {
      if ([d.x, d.y, d.w, d.h].some(n => num(n) == null)) continue
      Object.assign(door, { x: d.x, y: d.y, w: d.w, h: d.h })
    }
    if (typeof d.from === "string") door.from = d.from.slice(0, 80)
    w.doors.push(door)
  }
  const ids = (a: unknown) => (Array.isArray(a) ? a.filter(s => typeof s === "string" && s.length < 80) : [])
  w.removed = ids(v.removed)
  w.removedDoors = ids(v.removedDoors)
  return w
}

// ---------------------------------------------------------------- geometry helpers
export function bounds(L: any): Rect {
  const xs = L.blocks.flatMap((b: Rect) => [b.x, b.x + b.w]), ys = L.blocks.flatMap((b: Rect) => [b.y, b.y + b.h])
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
}
export const level = (floor: Floor, walls: Walls) => P.buildLevel(floor, walls)

/** The open space (room, or rooms joined by removed walls) at a point. */
export function spaceAt(L: any, x: number, y: number, size?: { w: number; h: number }): Rect | null {
  const r = size ? { x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h } : { x: x - 0.5, y: y - 0.5, w: 1, h: 1 }
  return P.effectiveRoom(L, L.key, L.removed, r) || P.effectiveRoom(L, L.key, L.removed, { x: x - 0.5, y: y - 0.5, w: 1, h: 1 })
}

/* Keep an item inside one open space: the one under (px, py), its centre by
 * default. Returns null when there's no room there. */
export function confine(L: any, it: Item, px?: number, py?: number): Item | null {
  const f = P.footprint(it)
  const cx = px ?? f.x + f.w / 2, cy = py ?? f.y + f.h / 2
  const s = spaceAt(L, cx, cy, f)
  if (!s) return null
  return {
    ...it,
    x: r2(Math.max(Math.min(it.x, s.x + s.w - f.w), s.x)),
    y: r2(Math.max(Math.min(it.y, s.y + s.h - f.h), s.y)),
  }
}

/** Outlets and switches sit on a wall: within 8" of a room edge, move onto it. */
export function placePoint(L: any, p: Point, x: number, y: number): Point {
  const b = bounds(L)
  const n = { ...p, x: r2(Math.min(Math.max(x, b.x - 24), b.x + b.w + 24)), y: r2(Math.min(Math.max(y, b.y - 24), b.y + b.h + 24)) }
  if (n.layer === "light" && n.f !== "switch") return n
  const r = P.roomAt(L, n.x, n.y)
  if (!r) return n
  const d = ([[n.x - r.x, "x", r.x], [r.x + r.w - n.x, "x", r.x + r.w], [n.y - r.y, "y", r.y], [r.y + r.h - n.y, "y", r.y + r.h]] as const)
    .slice().sort((a, c) => a[0] - c[0])[0]
  if (d[0] <= 8) n[d[1]] = d[2]
  return n
}

/** Everything placed in the room; the stairs are part of the house and stay. */
export const isFurniture = (it: Item) => !it.locked

export const kindName = (p: Point) =>
  (p.layer === "light" ? P.LIGHT_TYPES : P.OUTLET_TYPES)[p.f] || (p.layer === "light" ? "Light" : "Outlet")

export function fitText(t: string, width: number, fs: number, em = 0.56, middle = false) {
  const chars = [...t], max = Math.floor(width / (fs * em))
  if (chars.length <= max) return t
  if (max < 2) return ""
  if (!middle) return chars.slice(0, max - 1).join("").trimEnd() + "…"
  const tail = Math.ceil((max - 1) * 0.6)
  return chars.slice(0, max - 1 - tail).join("").trimEnd() + "…" + chars.slice(-tail).join("").trimStart()
}
