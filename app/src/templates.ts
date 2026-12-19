/* Starting points for a new file. Each builds on the house as it is today.
 * Positions are inches from a
 * room's left wall (x) and rear wall (y). */
import { confine, houseToday, level, newId, P, type Floor, type Item, type Layout } from "./core"

type Data = Pick<Layout, "items" | "elec" | "walls">
type Place = [name: string, floor: Floor, room: string, x: number, y: number, rot?: number]

function furnish(d: Data, list: Place[]): Data {
  const items = [...d.items]
  for (const [name, floor, roomName, x, y, rot = 0] of list) {
    const e = (P.CATALOG as [string, [string, string, number, number][]][]).flatMap(([, l]) => l).find(c => c[0] === name)
    if (!e) continue
    const L = level(floor, d.walls), r = L.rooms.find((r: { name: string }) => r.name === roomName)
    if (!r) continue
    let it: Item = { id: newId(), name: e[0], kind: e[1], floor, w: e[2], d: e[3], rot, x: r.x + x, y: r.y + y, ...(e[1] === "rug" ? { soft: true } : {}) }
    it = confine(L, it) || it
    items.push(it)
  }
  return { ...d, items }
}
const wallId = (floor: Floor, label: string) =>
  (P.walls(P.LEVELS[floor], floor) as { id: string; label: string }[]).find(w => w.label === label)?.id

const FURNITURE: Place[] = [
  ["Rug 8×5", "f1", "Living Room", 36, 24, 90],
  ["Sofa", "f1", "Living Room", 112, 30, 90],
  ["Coffee table", "f1", "Living Room", 62, 48, 90],
  ["TV console", "f1", "Living Room", 0, 30, 270],
  ["Armchair", "f1", "Living Room", 40, 150],
  ["Table, 6 seat", "f1", "Dining Area", 70, 60],
  ["Queen bed", "f2", "Primary Bedroom", 94, 0],
  ["Nightstand", "f2", "Primary Bedroom", 74, 0],
  ["Nightstand", "f2", "Primary Bedroom", 154, 0],
  ["Dresser", "f2", "Primary Bedroom", 161, 40, 270],
  ["Full bed", "f2", "Bedroom 2", 20, 39, 180],
  ["Twin bed", "f2", "Rear Bedroom", 100, 0],
  ["Desk", "f2", "Rear Bedroom", 10, 91, 180],
]

// The side entry leaves a passage from the kitchen to the rear exit.
function sideEntryBath(d: Data) {
  const wall = newId()
  d.walls.added.push({ id: wall, floor: "f1", o: "v", t: 4.5, at: 57.5, px: 59.75, py: 67 })
  d.walls.removedDoors.push("f1:27.6,97,30,6")
  d.walls.removed.push("f1:62,97,34,6")
  d.walls.doors.push({ id: newId(), floor: "f1", wall, off: 46.5, dw: 32 })
  d.items = d.items.map(it => {
    if (it.id === "cur6") return { ...it, name: "Corner shower 36×36", kind: "neo", x: 0, y: 15, w: 36, d: 36, rot: 0 }
    if (it.id === "cur7") return { ...it, x: 0, y: 79, rot: 270 }
    if (it.id === "cur8") return { ...it, x: 0, y: 53, rot: 90 }
    return it
  })
}

function kitchen(layout: "oak" | "baking" | "bar"): Data {
  const d = houseToday()
  d.items = d.items.filter(it => it.floor !== "f1" || !["Base cabinets", "Pantry tower", "Range", "Fridge"].includes(it.name))
  const parts: Place[] = []
  const place = (name: string, x: number, y: number, rot: number) =>
    parts.push([name, "f1", "Kitchen", x, y, rot])

  // Leave the stair-door end of the cooking wall free.
  place('Prep drawers 36"', 0, 52, 270)
  place('Range 30"', 0, 22, 270)
  place('Tray pullout 12"', 0, 10, 270)

  if (layout === "oak") {
    place('Integrated fridge 30"', 146, 91, 180)
    place('Microwave base 24"', 155, 6, 90)
  } else {
    place('Fridge 30"', 149, 4, 90)
    place('Microwave base 24"', 150, 91, 180)
  }
  place('Waste pullout 18"', 72, 91, 180)
  place(layout === "oak" ? 'Sink base 30"' : 'Sink base 36"', 90, 91, 180)
  place("Dishwasher", layout === "oak" ? 120 : 126, 91, 180)

  if (layout === "bar") {
    const id = wallId("f1", "Dining Area ↔ Kitchen")
    if (id) d.walls.removed.push(id)
    parts.push(["Breakfast ledge", "f1", "Dining Area", 72, -4.5, 180],
      ["Counter stool", "f1", "Dining Area", 84, 11, 180],
      ["Counter stool", "f1", "Dining Area", 120, 11, 180])
  }
  sideEntryBath(d)
  return furnish(d, parts)
}

export type Template = { id: string; name: string; about: string; build: () => Data }
export const TEMPLATES: Template[] = [
  { id: "today", name: "House today", about: "Walls, fixtures, lights and outlets as they are now. No furniture.", build: houseToday },
  { id: "kitchen-oak", name: "Kitchen A · Pantry swap", about: "Integrated fridge at the pantry end, prep drawers beside the range and a microwave station by the window.", build: () => kitchen("oak") },
  { id: "kitchen-baking", name: "Kitchen B · Baking counter", about: "Fridge in the old hutch corner and 48 inches of uninterrupted worktop beside the sink.", build: () => kitchen("baking") },
  { id: "kitchen-bar", name: "Kitchen C · Breakfast bar", about: "Open the dining wall for two seats behind the sink. Check the structure and utilities first.", build: () => kitchen("bar") },
  { id: "furnished", name: "Furnished", about: "The house today with a sofa, dining table and beds in every bedroom.", build: () => furnish(houseToday(), FURNITURE) },
  {
    id: "open-kitchen", name: "Open kitchen", about: "Furnished, with the dining–kitchen wall taken out and an island.",
    build: () => {
      const d = houseToday(), id = wallId("f1", "Dining Area ↔ Kitchen")
      if (id) d.walls.removed.push(id)
      return furnish(d, [...FURNITURE, ["Island", "f1", "Kitchen", 60, 24]])
    },
  },
  {
    id: "open-floor", name: "Open first floor", about: "Furnished, with both first-floor walls taken out: one long living, dining and kitchen space.",
    build: () => {
      const d = houseToday()
      for (const l of ["Living Room ↔ Dining Area", "Dining Area ↔ Kitchen"]) { const id = wallId("f1", l); if (id) d.walls.removed.push(id) }
      return furnish(d, FURNITURE)
    },
  },
  {
    id: "walk-in", name: "Walk-in shower", about: "Furnished, with the first-floor tub swapped for a shower in the same spot.",
    build: () => {
      const d = furnish(houseToday(), FURNITURE)
      const L = level("f1", d.walls)
      d.items = d.items.map(it => {
        if (it.name !== "Tub (bath 1)") return it
        const room = P.effectiveRoom(L, "f1", L.removed, P.footprint(it))
        return { ...P.swapItem(it, ["Shower 60×30 (in tub spot)", "shower", 60, 30], room), name: "Shower (bath 1)" }
      })
      return d
    },
  },
]
