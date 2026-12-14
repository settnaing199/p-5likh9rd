import { useMemo, useState } from "react"
import { Button } from "@ui-sdk/react/button"
import { toast } from "@ui-sdk/react/toast"
import type { Item, Layout } from "./core"
import { floorName, floors, roomName, useHouseMap } from "./useHouseMap"
import { HouseMap } from "./HouseMap"
import { findings, fixtures, survey, systems, type Fixture, type Pipe } from "./pipeFixtures"

const pipes = Object.keys(systems) as Pipe[]
const labels = { Cold: "Main", Hot: "Heater", Waste: "Trap" }

export default function Plumbing({ layout, onEdit }: { layout: Layout; onEdit: (item: Item) => void }) {
  const [plan, setPlan] = useState(true)
  const [filter, setFilter] = useState<Pipe | "">("")
  const [selected, select] = useState("")
  const [issue, inspect] = useState<number | null>(null)
  const source = plan ? layout : survey
  const map = useHouseMap(source.walls)
  const { focus, zoomTo, k, pos, project, base, remote, half, moving } = map
  const all = useMemo(() => fixtures(source), [source])
  const heater = all.find(f => f.heater)
  const visible = all.filter(f => (!focus || f.floor === focus) && (!filter || f.pipes.includes(filter) || (filter === "Hot" && f.heater)))
  const active = visible.find(f => f.id === selected)
  const finding = issue === null ? null : findings[issue]
  const room = (f: Fixture) => roomName(map.lv(f.floor), f.x, f.y)
  function trace(id: string) { select(id); inspect(null) }
  function clear() { trace(""); setFilter("") }
  function showFinding(i: number) {
    clear()
    inspect(i)
    zoomTo(findings[i].pin?.floor ?? "")
  }
  async function copy() {
    const lines = ["Plumbing walkthrough — " + (plan ? layout.name : "Existing house"), "Confirm all routes, connections and venting on site."]
    for (const f of all) lines.push([floorName(f.floor), room(f), f.name, f.pipes.join(" / "), f.note].filter(Boolean).join(" · "))
    lines.push("", "July 2026 inspection — confirm repair status")
    for (const v of findings) lines.push(v.area + " (p. " + v.pages + ") — " + v.note)
    try { await navigator.clipboard.writeText(lines.join("\n")); toast("Plumber checklist copied") }
    catch { toast("Could not copy. Check clipboard permissions.") }
  }

  // Basement service symbols are schematic. Focused floors use a separate legend strip.
  function origin(pipe: Pipe) {
    if (remote) return [half + 58, (pipes.indexOf(pipe) - 1) * 82]
    if (pipe === "Hot" && heater) return pos(heater, 48)
    return pipe === "Waste" ? project(130, 215, -14) : project(28, 380, 34)
  }
  const end = (f: Fixture) => pos(f, f.heater ? 48 : 30)
  // Give each system its own riser and floor branch. Draw shared runs once
  // so that highlights and flow stay continuous through the junctions.
  const routes = pipes.map((pipe, lane) => {
    if ((filter && filter !== pipe) || (pipe === "Hot" && !heater)) return null
    const waste = pipe === "Waste"
    const x = 63 + lane * 17, y = 146 + lane * 25
    const h = (f: Fixture) => base(f.floor) + (waste ? -5 : 6 + lane * 15)
    const fixtures = visible.filter(f => f.pipes.includes(pipe) && (!active || active === f ||
      (active.heater && pipe === "Hot") || (f.heater && active.pipes.includes("Hot"))))
    const branches = fixtures.filter(f => !f.heater)
    const diameter = Math.max(waste ? 8 : 6, k * (waste ? 5.6 : 4.2))
    const tube = (key: string, points: number[][]) => <Tube key={key} points={waste ? points.reverse() : points}
      color={systems[pipe]} width={diameter} moving={moving} />
    const outlet = waste ? -12 : 52
    const upper = branches.filter(f => h(f) > outlet)
    const lower = branches.filter(f => h(f) <= outlet)
    const junction = project(x, y, outlet)
    return <g key={pipe} aria-label={pipe + " pipes"}>
      {heater && fixtures.includes(heater) && tube("feed", [origin("Cold"), project(28, heater.y, 34), end(heater)])}
      {branches.length > 0 && tube("service", [origin(pipe), junction])}
      {upper.length > 0 && tube("up", [junction, project(x, y, Math.max(...upper.map(h)))])}
      {lower.length > 0 && tube("down", [junction, project(x, y, Math.min(...lower.map(h)))])}
      {branches.map(f => {
        const z = f.y + (lane - 1) * 5
        return tube(f.id, [project(x, y, h(f)), project(x, z, h(f)), project(f.x, z, h(f)), end(f)])
      })}
      {!focus && branches.length > 0 && [outlet, ...new Set(branches.map(h))].map(height => {
        const [cx, cy] = project(x, y, height)
        return <circle key={height} cx={cx} cy={cy} r={diameter*.62} fill={systems[pipe]} stroke="#1c3541" strokeWidth={diameter*.15}/>
      })}
    </g>
  })
  return <section className="wiring" aria-label="Plumbing explorer">
    <div className="wire-map">
      <HouseMap map={map} clear={clear} paths={routes}>
        {visible.filter(f => !f.heater).map(f => <g key={f.id} transform={`translate(${end(f)})`} onClick={() => trace(f.id)}
          className="wire-pin" opacity={!active || active === f || active.heater ? 1 : .45}>
          <title>{f.name}</title>
          <circle r={13*k} fill="transparent" />
          <circle r={(active === f ? 9 : 6)*k} stroke="#fff" strokeWidth={1.5*k} fill={active === f ? "white" : "#143042"} />
          {f.pipes.map((p,i) => <circle key={p} cx={(i-(f.pipes.length-1)/2)*3.5*k} r={1.6*k} fill={systems[p]} />)}
        </g>)}
        {pipes.map(pipe => {
          if ((filter && pipe !== filter && !(pipe === "Hot" && filter === "Cold" && !remote)) || (pipe === "Hot" && !heater)) return null
          const scale = Math.min(1.7, Math.max(.7, k))
          const [x, y] = origin(pipe)
          const offset = focus ? 0 : pipe === "Hot" ? -13 : 13
          return <g key={pipe} className="wire-pin" transform={`translate(${x} ${y}) scale(${scale}) translate(0 ${offset})`}
            onClick={() => {
              if (pipe === "Hot" && heater && !remote) trace(heater.id)
              else { trace(""); setFilter(filter === pipe ? "" : pipe) }
            }}>
            <rect x="-24" y="-11" width="48" height="22" rx="6" fill="#102432" stroke={systems[pipe]} strokeWidth="2" />
            <text y="4" textAnchor="middle" fill={systems[pipe]} fontSize="12" fontWeight="700">{labels[pipe]}</text>
          </g>
        })}
        {finding?.pin && <g transform={`translate(${pos(finding.pin, 30)}) scale(${k})`} pointerEvents="none">
          <path d="M0 0v-24" stroke="#ffac95" strokeWidth="2" />
          <circle cy="-26" r="12" fill="#ad3c2f" stroke="white" />
          <text y="-22" fontSize="13" fill="white" textAnchor="middle">{issue! + 1}</text>
        </g>}
      </HouseMap>
      <div className="wire-caption" aria-live="polite">
        {active || finding ? <div className="wire-card">
          {active && <>
            <strong>{active.name} · {room(active)}</strong>
            <p>{floorName(active.floor)} · {active.pipes.join(" · ")}{active.heater && " → Hot"}</p>
            {active.note && <p>{active.note}</p>}
          </>}
          {finding && <><strong>{finding.area} · p. {finding.pages}</strong><p>{finding.note}</p></>}
          <div className="wire-card-actions">
            {plan && active?.item && <Button onClick={() => onEdit(active.item!)}>Edit in plan</Button>}
            <Button onClick={() => trace("")}>Close</Button>
          </div>
        </div> : <>
          <div className="wire-legend">{pipes.map(p => <span key={p} style={{color:systems[p]}}>● {p}</span>)}</div>
          <strong>Drag to rotate · Select a fixture to trace its pipes</strong>
        </>}
        <small>Illustrative routes and pipe sizes. Verify locations, slopes and vents on site.</small>
      </div>
    </div>
    <aside className="wire-info">
      <h2>Plumbing</h2>
      <p>Public supply · ¾″ supply pipe · Basement shutoff and trap</p>
      <div className="wire-mode">{["Existing","Proposed"].map((name,i) => <Button key={name} aria-pressed={plan === !!i}
        onClick={() => { setPlan(!!i); clear() }}>{name}</Button>)}</div>
      <p>{plan ? "Fixtures follow the open plan. Edit them in Furniture to update these paths." : "Original fixtures before renovation."}</p>
      <div className="wire-groups">{pipes.map(pipe => <Button key={pipe} aria-pressed={filter === pipe}
        onClick={() => { trace(""); setFilter(filter === pipe ? "" : pipe) }}><span style={{background:systems[pipe]}}/>{pipe}</Button>)}
        <Button aria-pressed={!filter} onClick={clear}>All pipes</Button>
      </div>
      {!heater && <p role="status">Water heater missing. Hot paths are hidden.</p>}
      <Button className="pipe-jump" onClick={() => {
        document.getElementById("pipe-inspection")?.scrollIntoView({block:"start"})
      }}>View {findings.length} inspection notes ↓</Button>
      <div className="wire-heading"><h3>Fixtures</h3><Button onClick={copy}>Copy for plumber</Button></div>
      {!visible.length && <p>No matching fixtures on this floor.</p>}
      {floors.map(floor => {
        const list = visible.filter(f => f.floor === floor)
        return list.length ? <div key={floor} className="wire-rooms">
          <h4>{floorName(floor)}</h4>
          {list.map(f => <button key={f.id} aria-pressed={f === active} onClick={() => trace(f === active ? "" : f.id)}>
            <span className="name">{f.name}</span><span className="count">{room(f)}</span>
            <span className="chips" aria-label={f.pipes.join(", ")}>{f.pipes.map(p => <span key={p} title={p} style={{color:systems[p]}}>●</span>)}</span>
          </button>)}
        </div> : null
      })}
      <h3 id="pipe-inspection">Inspection · July 2026</h3>
      <p>Select a finding to see the original location, where known. Confirm repairs with a licensed plumber.</p>
      {findings.map((v,i) => <div key={v.area} className="wire-finding">
        <Button aria-pressed={issue === i} onClick={() => issue === i ? inspect(null) : showFinding(i)}>
          <b className="wire-num">{i+1}</b><span>{v.title}<small>{v.area} · p. {v.pages}</small></span>
        </Button>
      </div>)}
    </aside>
  </section>
}

// Round the bends in screen space, including when a floor is viewed from above.
function Tube({ points, width, color, moving }: {
  points: number[][]; width: number; color: string; moving: boolean
}) {
  const distance = (a: number[], b: number[]) => Math.hypot(a[0]-b[0], a[1]-b[1])
  const line = points.filter((p,i) => !i || distance(p, points[i-1]) > .1)
  if (line.length < 2) return null
  let d = "M" + line[0]
  for (let i=1; i<line.length-1; i++) {
    const a = line[i-1], b = line[i], c = line[i+1]
    const radius = Math.min(width * 1.6, distance(a,b)/2, distance(b,c)/2)
    const toward = (p: number[]) => b.map((v,j) => v + (p[j]-v)*radius/distance(b,p))
    d += " L" + toward(a) + " Q" + b + " " + toward(c)
  }
  d += " L" + line[line.length-1]
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
    <path d={d} stroke="#081c28" strokeWidth={width*1.34}/>
    <path d={d} stroke={color} strokeWidth={width}/>
    <path d={d} stroke="#062333" strokeOpacity=".38" strokeWidth={width*.33}
      transform={`translate(${width*.13} ${width*.22})`}/>
    <path d={d} stroke="#fff" strokeOpacity=".52" strokeWidth={width*.19}
      transform={`translate(${-width*.15} ${-width*.24})`}/>
    {moving && <path d={d} stroke="white" strokeOpacity=".9" strokeWidth={width*.33}
      strokeDasharray="2 24" className="wire-flow"/>}
  </g>
}
