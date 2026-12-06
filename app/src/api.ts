/* The planner's API for AI agents and scripts: window.planner in the page,
 * the same functions as the "Floor plan" component's actions in the UI SDK
 * agent bridge, and documented in public/agents.md. Every edit goes into the
 * shared plan, so people in the room see an agent's changes as they happen,
 * and Undo takes them back.
 *
 * Lengths are inches, or text like 3' 6", 42in, 2.5 ft. Positions inside a
 * room are measured from its left wall (x) and its rear wall (y), facing the
 * house from the street. */
import {
  bounds, confine, FLOORS, HOUSE_TODAY, houseToday, kindName, level, newId, P, placePoint, r2,
  type Floor, type Item, type Layout, type Mode, type Point, type Rect,
} from "./core"
import {
  AGENT, addLayout, type Selection, copyLink, currentLayout, edit, exportPlan, history, importPlan, layouts, resetLayout, transact, ui, uniqueName,
} from "./store"
import { roomLink } from "./sync"
import { diff } from "./diff"
import { TEMPLATES } from "./templates"

type Len = number | string
const fail = (msg: string): never => { throw new Error(msg) }
const lower = (s: string) => s.toLowerCase().trim()

function len(v: Len | undefined, what: string): number | undefined {
  if (v === undefined || v === null || v === "") return undefined
  const n = typeof v === "number" ? v : P.parseLen(v)
  if (n == null || !Number.isFinite(n)) fail(`${what} "${v}" isn't a length. Use inches (42) or text like 3' 6".`)
  return n as number
}
const here = (): Layout => currentLayout() || fail("The plan is still loading.")
const floorOf = (f?: string): Floor => {
  if (f === undefined) return ui.get().floor
  const k = lower(f)
  const hit = FLOORS.find(x => x.key === k || lower(x.name) === k || (k.startsWith("base") && x.key === "b") ||
    ((k === "1" || k.startsWith("1") || k.includes("first") || k === "ground") && x.key === "f1") ||
    ((k === "2" || k.startsWith("2") || k.includes("second") || k === "upstairs") && x.key === "f2"))
  return hit ? hit.key : fail(`No floor "${f}". Floors: b (Basement), f1 (1st floor), f2 (2nd floor).`)
}
const lvl = (floor: Floor) => level(floor, here().walls)
const show = (floor: Floor, sel: Selection, mode?: Mode) =>
  ui.set({ floor, sel, page: "file", ...(mode ? { mode } : {}) })

type Space = Rect & { name: string; sqft: number }
function spacesOn(floor: Floor): Space[] {
  return P.spaces(lvl(floor)).map((s: Space & { label: boolean }) => ({ name: s.name, x: s.x, y: s.y, w: s.w, h: s.h, sqft: Math.round(s.sqft) }))
}
function roomNamed(floor: Floor, name: string): Space {
  const k = lower(name), all = spacesOn(floor)
  const hit = all.find(s => lower(s.name) === k) || all.find(s => lower(s.name).includes(k))
  return hit || fail(`No room "${name}" on ${floor}. Rooms there: ${all.map(s => s.name).join(", ")}.`)
}
/** Where a spec puts something: a room (centre by default) or plan x, y. */
function spot(floor: Floor, s: { room?: string; x?: Len; y?: Len }, size = { w: 0, h: 0 }) {
  const x = len(s.x, "x"), y = len(s.y, "y")
  if (s.room) {
    const r = roomNamed(floor, s.room)
    return { x: r.x + (x ?? (r.w - size.w) / 2), y: r.y + (y ?? (r.h - size.h) / 2), room: r }
  }
  if (x === undefined || y === undefined) fail("Say where: { room: \"Kitchen\" } (optionally with x, y inside it), or plan coordinates { x, y }.")
  return { x: x as number, y: y as number, room: null }
}

function findItem(ref: string): Item {
  const L = here(), k = lower(String(ref))
  const byId = L.items.find(i => i.id === ref)
  if (byId) return byId
  const named = L.items.filter(i => lower(i.name) === k)
  const loose = named.length ? named : L.items.filter(i => lower(i.name).includes(k))
  const onFloor = loose.filter(i => i.floor === ui.get().floor)
  const list = onFloor.length === 1 ? onFloor : loose
  if (list.length === 1) return list[0]
  if (!list.length) return fail(`No item "${ref}" in "${L.name}". Call planner.state() for the item ids.`)
  return fail(`"${ref}" matches ${list.length} items: ${list.slice(0, 8).map(i => `${i.id} (${i.name}, ${i.floor})`).join("; ")}. Use an id.`)
}
function findPoint(ref: string): Point {
  const L = here(), k = lower(String(ref))
  const list = L.elec.filter(p => p.id === ref).concat(L.elec.filter(p => p.id !== ref && lower(p.name).includes(k)))
  if (list.length && list[0].id === ref) return list[0]
  if (list.length === 1) return list[0]
  return fail(list.length ? `"${ref}" matches ${list.length} lights or outlets. Use an id from planner.state().` : `No light or outlet "${ref}".`)
}
function catalogEntry(name: string): [string, string, number, number] | null {
  const k = lower(name), all = P.CATALOG.flatMap(([, l]: [string, [string, string, number, number][]]) => l)
  return all.find((e: [string]) => lower(e[0]) === k) || all.find((e: [string]) => lower(e[0]).includes(k)) || null
}
const describe = (it: Item) => {
  const f = P.footprint(it), L = lvl(it.floor), room = P.effectiveRoom(L, it.floor, L.removed, f)
  return { id: it.id, name: it.name, kind: it.kind, floor: it.floor, room: room?.name ?? null, x: it.x, y: it.y, w: it.w, d: it.d, rot: it.rot,
    size: `${P.fmtLen(it.w)} × ${P.fmtLen(it.d)}`, ...(it.locked ? { locked: true } : {}), ...(it.soft ? { soft: true } : {}) }
}
const describePoint = (p: Point) => {
  const r = P.roomAt(lvl(p.floor), p.x, p.y)
  return { id: p.id, layer: p.layer, type: kindName(p), f: p.f, status: P.STATUS[p.layer][p.k], k: p.k, name: p.name, floor: p.floor,
    room: r?.name ?? null, x: p.x, y: p.y, height: p.h, ...(p.notes ? { notes: p.notes } : {}) }
}
function wallNamed(floor: Floor, label: string) {
  const L = lvl(floor), ws = P.walls(L, floor) as (Rect & { id: string; label: string })[], k = lower(label)
  const parts = k.split(/\s*(?:↔|<->|-|\band\b|\/|,)\s*/).filter(Boolean)
  const hit = ws.find(w => w.id === label || lower(w.label) === k) ||
    ws.find(w => parts.length > 1 && parts.every(p => lower(w.label).includes(p)))
  return { L, w: hit || fail(`No wall "${label}" on ${floor}. Walls there: ${ws.map(w => w.label).join("; ")}.`) }
}

function addItemNow(spec: ItemSpec, origin = AGENT): ReturnType<typeof describe> {
  const floor = floorOf(spec.floor)
  const entry = spec.catalog ? catalogEntry(spec.catalog) || fail(`Nothing called "${spec.catalog}" in the catalog. Call planner.catalog().`) : null
  const w = len(spec.w, "w") ?? entry?.[2] ?? fail("Give a width w (inches), or a catalog name.")
  const d = len(spec.d, "d") ?? entry?.[3] ?? fail("Give a depth d (inches), or a catalog name.")
  const rot = [0, 90, 180, 270].includes(Number(spec.rot)) ? Number(spec.rot) : 0
  const side = rot % 180 !== 0, size = { w: side ? d : w, h: side ? w : d }
  const at = spot(floor, spec, size)
  const kind = spec.kind || entry?.[1] || "box"
  let it: Item = { id: newId(), name: spec.name || entry?.[0] || "Item", kind, floor, rot, w, d, x: r2(at.x), y: r2(at.y), ...(kind === "rug" ? { soft: true } : {}) }
  it = confine(lvl(floor), it, at.x + size.w / 2, at.y + size.h / 2) || fail("That spot isn't inside a room.")
  transact(() => edit.setItem(here().id, it), origin)
  show(floor, { type: "item", id: it.id }, "furniture")
  return describe(it)
}
type ItemSpec = { catalog?: string; name?: string; kind?: string; w?: Len; d?: Len; floor?: string; room?: string; x?: Len; y?: Len; rot?: number }
type PointSpec = { type: string; name?: string; floor?: string; room?: string; x?: Len; y?: Len; status?: string; notes?: string; height?: string }

function pointType(type: string): [string, "light" | "outlet", string] {
  const k = lower(type)
  const list = P.ELEC_CATALOG.flatMap(([, l]: [string, [string, "light" | "outlet", string][]]) => l)
  return list.find((e: string[]) => lower(e[0]) === k || e[2] === k) || list.find((e: string[]) => lower(e[0]).includes(k))
    || fail(`No light or outlet type "${type}". Types: ${list.map((e: string[]) => e[0]).join(", ")}.`)
}
function status(layer: "light" | "outlet", s: string | undefined, f: string) {
  if (!s) return f === "switch" ? "newswitch" : "add"
  const k = lower(s), all = P.STATUS[layer] as Record<string, string>
  return Object.keys(all).find(key => key === k || lower(all[key]).includes(k))
    || fail(`No status "${s}" for ${layer}s. Statuses: ${Object.entries(all).map(([key, v]) => `${key} (${v})`).join(", ")}.`)
}

export const planner = {
  /** What the planner is and how to use this API. */
  help: () => [
    "Austin St planner API. Lengths: inches or text (3' 6\"). Floors: b, f1, f2.",
    "Read: state(), layouts(), rooms(floor?), catalog(), check(floor?).",
    "Furniture: addItem({ catalog: 'Queen bed', room: 'Primary Bedroom', x?, y?, rot? }), moveItem(ref, { room?, x, y }), updateItem(ref, { name?, w?, d?, rot? }), rotateItem(ref), removeItem(ref).",
    "Lights and outlets: addPoint({ type: 'Ceiling light', room: 'Kitchen', x?, y?, status? }), updatePoint(ref, {...}), removePoint(ref).",
    "Walls: removeWall('Living Room ↔ Dining Area', floor?), restoreWall(label, floor?), addWall({ room, orientation: 'h'|'v', at, floor? }).",
    "Files (the API calls them layouts): layouts(), templates(), useLayout(name) opens one, showFiles() shows the list, newLayout(name, { from? | template? }), compare(a, b?), renameLayout(name), deleteLayout(name?), resetLayout().",
    "View: setFloor(floor), setMode('furniture'|'electrical'|'walls'). History: undo(), redo(). Sharing: shareLink(), copyLink(), exportPlan(), importPlan(json).",
    "x, y inside a room: from its left wall and its rear wall (facing the house from the street). Plan x, y: inches from the plan origin; rooms() gives every room's rect.",
    "Full guide: agents.md next to this page.",
  ].join("\n"),

  /** The current layout: its items, lights and outlets, and wall changes. */
  state(floor?: string) {
    const L = here(), f = floor ? floorOf(floor) : null
    const on = <T extends { floor: Floor }>(a: T[]) => (f ? a.filter(x => x.floor === f) : a)
    return {
      layout: L.name, layoutId: L.id, floor: ui.get().floor, mode: ui.get().mode,
      selected: ui.get().sel,
      items: on(L.items).map(describe),
      points: on(L.elec).map(describePoint),
      walls: {
        removed: L.walls.removed, added: on(L.walls.added), doors: on(L.walls.doors), removedDoors: L.walls.removedDoors,
      },
    }
  },
  layouts: () => layouts().map(l => ({ id: l.id, name: l.name, items: l.items.length, current: l.id === here().id })),
  rooms(floor?: string) {
    const f = floorOf(floor)
    return spacesOn(f).map(s => ({ ...s, size: `${P.fmtLen(s.w)} × ${P.fmtLen(s.h)}` }))
  },
  catalog: () => ({
    furniture: P.CATALOG.map(([group, list]: [string, [string, string, number, number][]]) =>
      ({ group, items: list.map(([name, kind, w, d]) => ({ name, kind, w, d })) })),
    electrical: P.ELEC_CATALOG.map(([group, list]: [string, string[][]]) => ({ group, types: list.map(e => e[0]) })),
  }),
  /** Problems: items overlapping, outside rooms or blocking windows; rooms with no light; outlets hidden behind furniture. */
  check(floor?: string) {
    const L = here(), floors = floor ? [floorOf(floor)] : (["f2", "f1", "b"] as Floor[])
    return floors.map(f => {
      const lv = lvl(f), items = L.items.filter(i => i.floor === f), pts = L.elec.filter(p => p.floor === f)
      const probs = P.problems(lv, items) as Map<string, string[]>
      const hidden = P.elecProblems(pts, items) as Map<string, string[]>
      return {
        floor: f,
        items: [...probs].map(([id, why]) => ({ id, name: items.find(i => i.id === id)?.name, problems: why })),
        darkRooms: P.darkRooms(lv, pts) as string[],
        hiddenOutlets: [...hidden].map(([id, why]) => ({ id, name: pts.find(p => p.id === id)?.name, problems: why })),
      }
    })
  },

  addItem: (spec: ItemSpec) => addItemNow(spec),
  moveItem(ref: string, to: { room?: string; x?: Len; y?: Len; floor?: string }) {
    const it = findItem(ref)
    if (it.locked) fail(`${it.name} is fixed in place.`)
    const floor = to.floor ? floorOf(to.floor) : it.floor, f = P.footprint(it)
    const at = spot(floor, to, { w: f.w, h: f.h })
    const moved = confine(lvl(floor), { ...it, floor, x: r2(at.x), y: r2(at.y) }, at.x + f.w / 2, at.y + f.h / 2) || fail("That spot isn't inside a room.")
    transact(() => edit.setItem(here().id, moved), AGENT)
    show(floor, { type: "item", id: it.id }, "furniture")
    return describe(moved)
  },
  updateItem(ref: string, patch: { name?: string; w?: Len; d?: Len; rot?: number; kind?: string }) {
    const it = findItem(ref)
    let n: Item = { ...it, name: patch.name?.trim() || it.name, kind: patch.kind || it.kind,
      w: len(patch.w, "w") ?? it.w, d: len(patch.d, "d") ?? it.d }
    if (patch.rot !== undefined) {
      if (![0, 90, 180, 270].includes(Number(patch.rot))) fail("rot is 0, 90, 180 or 270.")
      while (n.rot !== Number(patch.rot)) n = P.rotateItem(n)
    }
    n = confine(lvl(n.floor), n) || n
    transact(() => edit.setItem(here().id, n), AGENT)
    show(n.floor, { type: "item", id: n.id })
    return describe(n)
  },
  rotateItem(ref: string) {
    const it = findItem(ref), n = confine(lvl(it.floor), P.rotateItem(it)) || P.rotateItem(it)
    transact(() => edit.setItem(here().id, n), AGENT)
    return describe(n)
  },
  removeItem(ref: string) {
    const it = findItem(ref)
    transact(() => edit.delItem(here().id, it.id), AGENT)
    if (ui.get().sel?.id === it.id) ui.set({ sel: null })
    return `Removed ${it.name}.`
  },

  addPoint(spec: PointSpec) {
    const floor = floorOf(spec.floor), entry = pointType(spec.type)
    const at = spot(floor, spec)
    let p: Point = P.newPoint(entry, floor, 0, 0, newId())
    p = placePoint(lvl(floor), { ...p, name: spec.name || p.name, notes: spec.notes || "", h: spec.height || p.h, k: status(p.layer, spec.status, p.f) }, at.x, at.y)
    transact(() => edit.setPoint(here().id, p), AGENT)
    show(floor, { type: "point", id: p.id }, "electrical")
    return describePoint(p)
  },
  updatePoint(ref: string, patch: Partial<PointSpec>) {
    const p = findPoint(ref)
    let n: Point = { ...p, name: patch.name?.trim() || p.name, notes: patch.notes ?? p.notes, h: patch.height ?? p.h }
    if (patch.type) { const e = pointType(patch.type); if (e[1] !== p.layer) fail("A light can't become an outlet. Remove it and add one."); n.f = e[2] }
    if (patch.status) n.k = status(n.layer, patch.status, n.f)
    if (patch.room || patch.x !== undefined) { const at = spot(n.floor, patch); n = placePoint(lvl(n.floor), n, at.x, at.y) }
    transact(() => edit.setPoint(here().id, n), AGENT)
    show(n.floor, { type: "point", id: n.id }, "electrical")
    return describePoint(n)
  },
  removePoint(ref: string) {
    const p = findPoint(ref)
    transact(() => edit.delPoint(here().id, p.id), AGENT)
    return `Removed ${p.name}.`
  },

  removeWall(label: string, floor?: string) {
    const f = floorOf(floor), { w } = wallNamed(f, label), L = here()
    if (!L.walls.removed.includes(w.id)) transact(() => edit.setRemoved(L.id, [...L.walls.removed, w.id]), AGENT)
    show(f, null, "walls")
    return `Removed the wall ${w.label}.`
  },
  restoreWall(label: string, floor?: string) {
    const f = floorOf(floor), { w } = wallNamed(f, label), L = here()
    transact(() => edit.setRemoved(L.id, L.walls.removed.filter(id => !(id.startsWith(f + ":") && P.within(w, P.idRect(id))))), AGENT)
    show(f, null, "walls")
    return `Put back the wall ${w.label}.`
  },
  addWall(spec: { room: string; orientation: "h" | "v"; at: Len; floor?: string; thickness?: Len }) {
    const f = floorOf(spec.floor), r = roomNamed(f, spec.room), t = len(spec.thickness, "thickness") ?? 4.5
    if (spec.orientation !== "h" && spec.orientation !== "v") fail("orientation is \"h\" (runs left to right) or \"v\" (runs front to back).")
    const along = spec.orientation === "h" ? r.h : r.w
    const at0 = len(spec.at, "at") ?? fail("Give at: how far from the room's rear wall (h) or left wall (v).")
    if (along < 24 + t) fail(`${r.name} is too small to split.`)
    const at = Math.min(Math.max(at0, 12), along - 12 - t) + (spec.orientation === "h" ? r.y : r.x)
    const w = { id: newId(), floor: f, o: spec.orientation, t, at,
      px: spec.orientation === "h" ? r.x + r.w / 2 : at + t / 2, py: spec.orientation === "h" ? at + t / 2 : r.y + r.h / 2 }
    transact(() => edit.setWall(here().id, w), AGENT)
    show(f, { type: "wall", id: w.id }, "walls")
    return { id: w.id, room: r.name }
  },
  removeAddedWall(id: string) {
    if (!here().walls.added.some(w => w.id === id)) fail(`No added wall "${id}".`)
    transact(() => edit.delWall(here().id, id), AGENT)
    return "Removed."
  },

  useLayout(name: string) {
    const l = layouts().find(x => x.id === name) || layouts().find(x => lower(x.name) === lower(name)) || layouts().find(x => lower(x.name).includes(lower(name)))
    if (!l) fail(`No layout "${name}". Layouts: ${layouts().map(x => x.name).join(", ")}.`)
    ui.set({ layoutId: l!.id, page: "file", sel: null })
    return l!.name
  },
  /** Starting points for new layouts: newLayout(name, { template: id }). */
  templates: () => TEMPLATES.map(t => ({ id: t.id, name: t.name, about: t.about })),
  newLayout(name: string, opts: { from?: string; template?: string; blank?: boolean } = {}) {
    const src = opts.from ? layouts().find(l => lower(l.name) === lower(opts.from!) || l.id === opts.from) || fail(`No layout "${opts.from}".`) : here()
    const tpl = opts.template ? TEMPLATES.find(t => t.id === opts.template || lower(t.name) === lower(opts.template!)) || fail(`No template "${opts.template}". Templates: ${TEMPLATES.map(t => t.id).join(", ")}.`) : null
    const data = tpl ? tpl.build() : opts.blank ? houseToday() : src
    let id = ""
    transact(() => { id = addLayout(uniqueName(name || `${src.name} copy`), data) }, AGENT)
    ui.set({ layoutId: id, page: "file", sel: null })
    return { id, name: layouts().find(l => l.id === id)?.name }
  },
  renameLayout(name: string) { const L = here(); transact(() => edit.rename(L.id, name), AGENT); return name },
  deleteLayout(name?: string) {
    const L = name ? layouts().find(l => lower(l.name) === lower(name) || l.id === name) || fail(`No layout "${name}".`) : here()
    if (layouts().length < 2) fail("This is the only layout. Make another one first.")
    transact(() => edit.delLayout(L.id), AGENT)
    return `Deleted "${L.name}". Undo brings it back.`
  },
  resetLayout() { const L = here(); transact(() => resetLayout(L.id), AGENT); return `"${L.name}" is the house as it is today again (${HOUSE_TODAY}).` },

  /** Show the person the list of files. */
  showFiles() { ui.set({ page: "files", sel: null }); return layouts().map(l => l.name) },
  /** What differs between two layouts, floor by floor. */
  compare(a: string, b?: string) {
    const find = (n: string) => layouts().find(l => l.id === n || lower(l.name) === lower(n)) || fail(`No layout "${n}".`)
    const A = b ? find(a) : here(), B = find(b ?? a)
    return { a: A.name, b: B.name, floors: diff(A, B) }
  },
  setFloor(floor: string) { const f = floorOf(floor); ui.set({ floor: f, sel: null }); return f },
  setMode(mode: Mode) {
    if (!["furniture", "electrical", "walls"].includes(mode)) fail("mode is furniture, electrical or walls.")
    ui.set({ mode, sel: null, tool: "select" }); return mode
  },
  select(ref: string | null) {
    if (!ref) { ui.set({ sel: null }); return null }
    const p = here().elec.find(x => x.id === ref)
    if (p) { show(p.floor, { type: "point", id: p.id }, "electrical"); return describePoint(p) }
    const it = findItem(ref); show(it.floor, { type: "item", id: it.id }, "furniture"); return describe(it)
  },
  undo() { history.undo(); return "Undone." },
  redo() { history.redo(); return "Redone." },
  shareLink: () => roomLink(),
  copyLink: () => copyLink(),
  exportPlan: () => exportPlan(),
  importPlan(json: unknown) { const id = importPlan(typeof json === "string" ? JSON.parse(json) : json, AGENT); ui.set({ layoutId: id, page: "file" }); return planner.layouts() },
  /** The house outline of a floor, for working out plan coordinates. */
  outline(floor?: string) { const f = floorOf(floor); return bounds(lvl(f)) },
}

export type PlannerApi = typeof planner
declare global { interface Window { planner: PlannerApi } }
window.planner = planner
