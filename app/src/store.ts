/* The plan lives in a Yjs document: every layout, item, light, wall and door.
 * Edits from this tab, from an AI agent and from people in the same room all
 * go through it, so they merge instead of overwriting each other.
 *
 *   doc.layouts : Y.Map<layoutId, Y.Map{ name, order,
 *                   items, elec, added, doors : Y.Map<id, object>,
 *                   removed, removedDoors : Y.Map<id, true> }>
 *
 * Each object is stored whole under its id, so two people moving two
 * different sofas both win, and two people moving the same one end with the
 * last move. The document is saved in this browser (IndexedDB) and synced
 * peer to peer with everyone who has the room link open (see sync.ts). */
import { useSyncExternalStore } from "react"
import { TEMPLATES } from "./templates"
import * as Y from "yjs"
import {
  cleanFlooring, type Finish, cleanItem, cleanPoint, cleanWalls, houseToday, HOUSE_TODAY, isFloor, newId,
  type AddedWall, type Door, type Floor, type Item, type Layout, type Mode, type Point, type Tool, type Walls,
} from "./core"

export const doc = new Y.Doc()
const layoutsY = doc.getMap<Y.Map<unknown>>("layouts")

export const LOCAL = "local"    // this person
export const AGENT = "agent"    // an AI agent on this page
export const REMOTE = "remote"  // someone else in the room

export const history = new Y.UndoManager(layoutsY, { trackedOrigins: new Set([LOCAL, AGENT]), captureTimeout: 400 })

// ---------------------------------------------------------------- tiny stores
type Listener = () => void
function createUIStore(initial: UI) {
  let value = initial
  const ls = new Set<Listener>()
  return {
    get: () => value,
    set(next: Partial<UI>) {
      const previous = value
      value = { ...value, ...next }
      if (value.page !== previous.page || value.layoutId !== previous.layoutId) value.hideFurniture = false
      ls.forEach(l => l())
    },
    subscribe(l: Listener) { ls.add(l); return () => { ls.delete(l) } },
  }
}

export type Selection = { type: "item" | "point" | "wall" | "door"; id: string } | null
export type UI = {
  /** "files" is the list of files; "file" is one open in the editor. */
  page: "files" | "file"
  layoutId: string; floor: Floor; mode: Mode; tool: Tool; sel: Selection; doorWidth: number
  /** Leave movable furniture off the plan (fixtures stay). */
  hideFurniture: boolean
}
export const ui = createUIStore({
  page: "files", layoutId: "", floor: "f1", mode: "furniture", tool: "select", sel: null, doorWidth: 32, hideFurniture: false,
})
export const useUI = () => useSyncExternalStore(ui.subscribe, ui.get)

// ---------------------------------------------------------------- reading
let version = 0, plain: Layout[] | null = null
const docListeners = new Set<Listener>()
doc.on("update", () => { version++; plain = null; docListeners.forEach(l => l()) })

const values = <T>(m: unknown, clean: (v: unknown) => T | null): T[] =>
  m instanceof Y.Map ? [...m.values()].map(clean).filter((v): v is T => v !== null) : []
const keys = (m: unknown) => (m instanceof Y.Map ? [...m.keys()] : [])

function toLayout(id: string, m: Y.Map<unknown>): Layout {
  const walls = cleanWalls({
    added: values(m.get("added"), v => v), doors: values(m.get("doors"), v => v),
    removed: keys(m.get("removed")), removedDoors: keys(m.get("removedDoors")),
  })
  return {
    id, name: String(m.get("name") ?? "Untitled").slice(0, 200), order: Number(m.get("order")) || 0,
    updated: Number(m.get("updated")) || Number(m.get("order")) || 0,
    flooring: cleanFlooring(Object.fromEntries([...m.entries()].filter(([k])=>k.startsWith("finish:")).map(([k,v])=>[k.slice(7),v])),walls),
    items: values(m.get("items"), cleanItem),
    elec: values(m.get("elec"), cleanPoint),
    walls,
  }
}

/** Every layout as plain data, oldest first. Recomputed once per change. */
export function layouts(): Layout[] {
  if (!plain) plain = [...layoutsY.entries()].map(([id, m]) => toLayout(id, m)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  return plain
}
export const layoutById = (id: string) => layouts().find(l => l.id === id)
export function currentLayout(): Layout | undefined {
  const all = layouts()
  return all.find(l => l.id === ui.get().layoutId) || all[0]
}
const subscribeDoc = (l: Listener) => { docListeners.add(l); return () => { docListeners.delete(l) } }
export const useLayouts = () => useSyncExternalStore(subscribeDoc, layouts)
export function useVersion() { return useSyncExternalStore(subscribeDoc, () => version) }

// ---------------------------------------------------------------- writing
export function transact(fn: () => void, origin: string = LOCAL) { doc.transact(fn, origin) }

function layoutY(id: string) {
  const m = layoutsY.get(id)
  if (!m) throw new Error(`There is no layout with id "${id}".`)
  return m
}
/* Every write goes through part() or rename, which stamp the file as edited. */
function part(id: string, key: string) {
  const L = layoutY(id)
  L.set("updated", Date.now())
  let m = L.get(key) as Y.Map<unknown> | undefined
  if (!(m instanceof Y.Map)) { m = new Y.Map(); L.set(key, m) }
  return m
}

export const edit = {
  setFinish(lid:string, key:string, finish:Finish | undefined) {
    const m=layoutY(lid)
    if(finish) m.set("finish:"+key,finish)
    else m.delete("finish:"+key)
    m.set("updated",Date.now())
  },
  setItem: (lid: string, it: Item) => part(lid, "items").set(it.id, { ...it }),
  delItem: (lid: string, id: string) => part(lid, "items").delete(id),
  setPoint: (lid: string, p: Point) => part(lid, "elec").set(p.id, { ...p }),
  delPoint: (lid: string, id: string) => part(lid, "elec").delete(id),
  setWall: (lid: string, w: AddedWall) => part(lid, "added").set(w.id, { ...w }),
  delWall(lid: string, id: string) {
    part(lid, "added").delete(id)
    const doors = part(lid, "doors")
    for (const [k, d] of doors.entries()) if ((d as Door).wall === id) doors.delete(k)
  },
  setDoor: (lid: string, d: Door) => part(lid, "doors").set(d.id, { ...d }),
  delDoor: (lid: string, id: string) => part(lid, "doors").delete(id),
  setRemoved(lid: string, wallIds: string[]) {
    const m = part(lid, "removed")
    for (const k of [...m.keys()]) if (!wallIds.includes(k)) m.delete(k)
    for (const k of wallIds) if (!m.has(k)) m.set(k, true)
  },
  removeDoor: (lid: string, id: string) => part(lid, "removedDoors").set(id, true),
  restoreDoor: (lid: string, id: string) => part(lid, "removedDoors").delete(id),
  rename(lid: string, name: string) { const L = layoutY(lid); L.set("name", name.trim().slice(0, 200) || "Untitled"); L.set("updated", Date.now()) },
  delLayout: (lid: string) => layoutsY.delete(lid),
}

/** Add a layout from plain data and return its id. */
export function addLayout(name: string, data: Partial<Pick<Layout, "items" | "elec" | "walls" | "flooring">>, order = Date.now()) {
  const id = newId()
  const m = new Y.Map<unknown>()
  const fill = <T extends { id: string }>(list: T[]) => { const y = new Y.Map<unknown>(); for (const v of list) y.set(v.id, { ...v }); return y }
  const walls: Walls = cleanWalls(data.walls)
  m.set("name", name.trim().slice(0, 200) || "Untitled")
  m.set("order", order)
  m.set("updated", Date.now())
  for (const [key,value] of Object.entries(cleanFlooring(data.flooring,walls) ?? {})) m.set("finish:"+key,value)
  m.set("items", fill((data.items || []).map(cleanItem).filter((v): v is Item => !!v)))
  m.set("elec", fill((data.elec || []).map(cleanPoint).filter((v): v is Point => !!v)))
  m.set("added", fill(walls.added))
  m.set("doors", fill(walls.doors))
  const flags = (ids: string[]) => { const y = new Y.Map<unknown>(); for (const k of ids) y.set(k, true); return y }
  m.set("removed", flags(walls.removed))
  m.set("removedDoors", flags(walls.removedDoors))
  layoutsY.set(id, m)
  return id
}

export function resetLayout(lid: string) {
  const t = houseToday(), L = layoutY(lid)
  for (const k of [...L.keys()]) if (k.startsWith("finish:")) L.delete(k)
  for (const k of ["items", "elec", "added", "doors", "removed", "removedDoors"]) L.delete(k)
  for (const it of t.items) edit.setItem(lid, it)
  for (const p of t.elec) edit.setPoint(lid, p)
}

export const uniqueName = (base: string) => {
  const names = new Set(layouts().map(l => l.name))
  if (!names.has(base)) return base
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`
}

// ---------------------------------------------------------------- files and links
export type PlanFile = { app: "austin-st-planner"; v: 2; layouts: Omit<Layout, "id" | "order">[] }
/** The whole plan, or just one file of it. */
export function exportPlan(only?: string): PlanFile {
  return { app: "austin-st-planner", v: 2, layouts: layouts().filter(l => !only || l.id === only).map(({ name, items, elec, walls, flooring }) => ({ name, items, elec, walls, ...(flooring && {flooring}) })) }
}
/* Reads this app's files and the old planner's ({ current, layouts: { name: {...} } }). */
export function readPlan(data: unknown): Omit<Layout, "id" | "order">[] {
  const d = data as Record<string, unknown> | null
  if (!d || typeof d !== "object") throw new Error("That file isn't a plan.")
  const list = Array.isArray(d.layouts) ? d.layouts
    : d.layouts && typeof d.layouts === "object" ? Object.entries(d.layouts as Record<string, object>).map(([name, l]) => ({ name, ...l }))
    : null
  if (!list || !list.length) throw new Error("That file has no layouts in it.")
  const house = houseToday()
  return list.map((l: Record<string, unknown>) => {
    const walls=cleanWalls(l.walls)
    return {
      name: String(l.name ?? "Untitled").slice(0, 200),
      items: (Array.isArray(l.items) ? l.items : []).map(cleanItem).filter((v): v is Item => !!v),
      elec: Array.isArray(l.elec) ? l.elec.map(cleanPoint).filter((v): v is Point => !!v) : house.elec,
      flooring: cleanFlooring(l.flooring,walls), walls,
    }
  })
}
export function importPlan(data: unknown, origin = LOCAL) {
  const list = readPlan(data)
  let first = ""
  transact(() => {
    list.forEach((l, i) => {
      const id = addLayout(uniqueName(l.name), l, Date.now() + i)
      first ||= id
    })
  }, origin)
  return first
}

const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0))
async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer())
}
/** A link that carries a copy of every layout, for someone who opens it later. */
export async function copyLink(only?: string) {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(exportPlan(only))), new CompressionStream("deflate-raw"))
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const out = btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  return `${location.origin}${location.pathname}#copy=${out}`
}
export async function readCopyLink(hash: string) {
  const bytes = await pipe(unb64(hash), new DecompressionStream("deflate-raw"))
  return JSON.parse(new TextDecoder().decode(bytes))
}

// ---------------------------------------------------------------- starting
/** The first layouts for a new plan: whatever the old planner saved in this
 * browser, else the house as it is today. */
export function oldPlanner(): unknown {
  try { return JSON.parse(localStorage.getItem("austin-planner-v1") || "null") } catch { return null }
}
export function seed(templateId?: string) {
  const old = templateId ? null : oldPlanner()
  const t = TEMPLATES.find(x => x.id === templateId)
  transact(() => {
    if (old) { try { importPlan(old); return } catch { /* fall through */ } }
    addLayout(t?.name ?? HOUSE_TODAY, t ? t.build() : houseToday(), 0)
  })
  history.clear()
}

/** Keep ui.layoutId pointing at a file that exists; if the open one is deleted, go back to the list. */
doc.on("update", () => {
  const { layoutId, page } = ui.get()
  if (layoutsY.size && !layoutsY.has(layoutId)) ui.set({ layoutId: layouts()[0].id, sel: null, ...(page === "file" ? { page: "files" as const } : {}) })
})
ui.subscribe(() => {
  const { layoutId, floor } = ui.get()
  if (layoutId) localStorage.setItem("austin-planner:view", JSON.stringify({ layoutId, floor }))
})
try {
  const v = JSON.parse(localStorage.getItem("austin-planner:view") || "null")
  if (v && typeof v.layoutId === "string") ui.set({ layoutId: v.layoutId, floor: isFloor(v.floor) ? v.floor : "f1" })
} catch { /* fresh */ }
