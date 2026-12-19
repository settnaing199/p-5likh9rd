import { houseToday, level, P, type Floor, type Item, type Layout } from "./core"

export const survey = houseToday()
export const systems = { Cold: "#63c1ff", Hot: "#ff846b", Waste: "#5ce0b3" }
export type Pipe = keyof typeof systems
export type Fixture = {
  id: string; name: string; item?: Item; x: number; y: number; floor: Floor
  pipes: Pipe[]; note?: string; heater?: boolean
}
function center(item: Item) {
  const r = P.footprint(item)
  return { x: r.x + r.w / 2, y: r.y + r.h / 2, floor: item.floor }
}

// The survey models the kitchen run as one cabinet, without a separate sink.
export function fixtures(source: Pick<Layout, "items" | "walls">) {
  const kitchen = level("f1", source.walls)
  const hasSink = source.items.some(i => {
    if (i.kind !== "sink" || i.floor !== "f1") return false
    const { x, y } = center(i)
    return P.roomAt(kitchen, x, y)?.name.includes("Kitchen")
  })
  const list: Fixture[] = []
  for (const item of source.items) {
    const { id, kind, name } = item
    const f: Fixture = { id, name, item, ...center(item), pipes: ["Cold", "Hot", "Waste"] }
    if (kind === "toilet") f.pipes = ["Cold", "Waste"]
    else if (kind === "round" && (id === "cur21" || /water heater/i.test(name))) {
      f.heater = true
      f.pipes = ["Cold"]
      f.note = "Cold supply in, hot water out. The surveyed heater was a 50-gallon gas unit."
    } else if (kind === "cabinet" && id === "cur2" && !hasSink) {
      f.name = "Kitchen sink"
      f.note = "Approximate location within the original base cabinets."
    } else if (kind === "dishwasher" || (kind === "box" && /dishwasher/i.test(name))) {
      f.pipes = ["Hot", "Waste"]
      f.note = "Assumes a hot inlet. Check the appliance specification."
    } else if (kind === "washer") {
      if (/dryer/i.test(name)) continue
      f.note = "Assumes both supply connections. Check the washer specification."
    } else if (!["sink", "tub", "freetub", "shower", "walkin", "neo"].includes(kind)) continue
    list.push(f)
  }
  if (!list.some(f => f.floor === "b" && f.item?.kind === "sink")) {
    list.push({ id: "utility", name: "Utility sink", floor: "b", x: 164, y: 209, pipes: ["Cold", "Hot", "Waste"],
      note: "Seen in basement photos. Location and supply connections are estimates." })
  }
  return list
}

// Findings remain at the original fixture locations when a renovation moves or removes them.
const original = fixtures(survey)
const at = (id: string) => original.find(f => f.id === id)!
export const findings = [
  { area: "Downstairs vanity", title: "Leaking supply lines", pages: "64–65", pin: at("cur8"),
    note: "Corroded lines were leaking during inspection. The cabinet floor had elevated moisture. Prioritize leak repair and check for damage behind the vanity." },
  { area: "Upstairs vanity", title: "Heavy corrosion", pages: "59–60", pin: at("cur14"),
    note: "The inspector recommended replacing the supply lines before they leak. No active leak was reported here." },
  { area: "Downstairs tub", title: "Leaking faucet and missing grout", pages: "63", pin: at("cur6"),
    note: "The faucet leaked in use. The shower head was loose, grout was missing and the stopper failed. Check for concealed moisture before converting to a shower." },
  { area: "Kitchen sink", title: "Past moisture damage", pages: "42", pin: at("cur2"),
    note: "The cabinet showed damage and apparent microbial growth. Moisture was not elevated during inspection. Verify the source before replacing cabinets." },
  { area: "Waste system", title: "Galvanized waste pipe", pages: "48–49",
    note: "Galvanized steel was visible. Have a plumber assess its condition and extent. The report does not establish that all drains are galvanized." },
  { area: "Basement", title: "Water heater past warranty", pages: "54–55", pin: at("cur21"),
    note: "The 2014 heater worked during inspection. Budget for replacement and confirm its current condition." },
  { area: "Upstairs tub", title: "Loose shower head", pages: "58–59", pin: at("cur13"),
    note: "The shower head moved when tested. Minor tub damage was visible. Confirm drain and vent locations before the planned shower conversion." },
  { area: "Coordination", title: "Water pipe grounding", pages: "26, 47",
    note: "The water pipe was the only reported grounding electrode. Coordinate the plumber and electrician before any supply changes or the planned service upgrade." },
]
