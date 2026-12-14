import { useMemo, useRef, useState } from "react"
import { Button } from "@ui-sdk/react/button"
import { FLOORS, houseToday, level, P, type Floor, type Layout, type Point, type Rect } from "./core"
import "./electrical.css"

const survey = houseToday()
const panel = { floor: "b", x: 55, y: 510 } as const
type Location = { floor: Floor; x: number; y: number }
type Finding = { title: string; area: string; pages: string; note: string; pin?: Location; attic?: boolean }

// The document's printed numbers are one behind the PDF viewer.
const findings: Finding[] = [
  { title: "Improper wire terminations", area: "Basement panel", pages: "25", pin: panel,
    note: "The inspector found improperly terminated wires. Have a licensed electrician assess the panel promptly. The marker is approximate, beside the meter." },
  { title: "Overheated outlet", area: "Kitchen", pages: "43", pin: { floor: "f1", x: 90, y: 160 },
    note: "Scorching was reported on one receptacle. Avoid using it pending professional evaluation. The report also found no kitchen GFCI protection. This pin marks the room only." },
  { title: "Questionable attic wiring", area: "Attic", pages: "39", attic: true, pin: { floor: "f2", x: 90, y: 320 },
    note: "The inspector flagged a potential shock or fire hazard and could not tell whether the wiring was live. Keep clear pending professional evaluation. Exact location unknown." },
  { title: "Ungrounded branches", area: "House-wide", pages: "25, 31",
    note: "Most branch wiring was reported ungrounded. The inspector noted two-prong outlets and both cloth and plastic insulation in BX cable. Individual circuits were not traced." },
  { title: "Service grounding and rating", area: "Service", pages: "26",
    note: "Only the water pipe was identified as a grounding electrode. The inspector could not confirm the service conductor rating. Ask the electrician to verify both." },
  { title: "Missing GFCI protection", area: "Downstairs bath", pages: "65–66", pin: { floor:"f1", x: 31, y: 60 },
    note: "Outlets lacked GFCI protection. The exact outlet location is unclear. The report also notes missing mechanical exhaust." },
  { title: "Missing GFCI protection", area: "Upstairs bath", pages: "60", pin: { floor:"f2", x: 125, y: 253 },
    note: "Outlets lacked GFCI protection. No exhaust fan was installed. Marker indicates the bathroom." },
  { title: "Inoperable fan", area: "Living room", pages: "28", pin: { floor:"f1", x: 89.5, y: 480 },
    note: "The original ceiling fan did not operate during inspection. The cause was not established." },
  { title: "Unknown switch", area: "Bedroom 2", pages: "32", pin: { floor:"f2", x: 78, y: 322 },
    note: "The inspector could not identify what this switch controls. Its load is unverified." },
]
const colors = { Lighting:"#ffdb70", Outlets:"#69c0ff", Kitchen:"#ffa357", Bathrooms:"#59dfac", Appliances:"#ff8588", Mechanical:"#c9a3ff" }
function group(p: Point) {
  if (p.f==="exhaust" || /boiler|HVAC|air conditioner|AC window/i.test(p.name)) return "Mechanical"
  if (p.layer === "light") return "Lighting"
  if (p.f==="amp20" || /fridge|range|laundry|dishwasher|dryer|washer/i.test(p.name)) return "Appliances"
  if (/bath/i.test(p.name)) return "Bathrooms"
  if (/kitchen/i.test(p.name)) return "Kitchen"
  return "Outlets"
}
const floorName = (f: Floor) => FLOORS.find(v=>v.key===f)!.name
const floors: Floor[] = ["b","f1","f2"]
const proposed = (p: Point) => p.k==="add" || p.k==="newswitch"
const initialAngle = 74
export default function Electrical({layout}: {layout: Layout}) {
  const [plan,setPlan] = useState(false)
  const [filter,setFilter] = useState("")
  const [selected,select] = useState("")
  const [issue,inspect] = useState<number | null>(0)
  const [focus,focusFloor] = useState<Floor | "">("")
  const [spread,explode] = useState(true)
  const [angle,rotate] = useState(initialAngle)
  const [moving,animate] = useState(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches)
  const drag = useRef<{x:number; angle:number} | null>(null)
  const source = plan ? layout : survey
  const levels = useMemo(()=>floors.map(f=>{
    const L = level(f,source.walls)
    return {f, rooms:L.rooms as Rect[], walls:P.wallBlocks(L) as Rect[]}
  }),[source.walls])
  const points = source.elec.filter(p=>(!focus || focus===p.floor) && (plan || !proposed(p)) && (!filter || group(p)===filter))
  const active = points.find(p=>p.id===selected)
  const finding = issue===null ? null : findings[issue]
  function reveal(id:string) {
    requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"nearest"}))
  }
  function showIssue(i:number) {
    inspect(i)
    reveal("finding-"+i)
    select("")
    setFilter("")
    if (focus) focusFloor(findings[i].pin?.floor ?? "")
  }
  function trace(id:string) { select(id); inspect(null) }
  function showGroup(value:string) { setFilter(value); trace("") }

  // Orthographic cutaway. All floors use the same house coordinates in inches.
  const pitch=focus ? .68 : .32, yaw=angle*Math.PI/180, gap=focus ? 0 : spread ? 219 : 110
  const base = (f:Floor)=>floors.indexOf(f)*gap
  function project(x:number,z:number,h:number) {
    return [(z-320)*Math.sin(yaw)+(x-90)*Math.cos(yaw),
      ((z-320)*Math.cos(yaw)-(x-90)*Math.sin(yaw))*pitch-h]
  }
  const pos = (p:Location,h:number) => project(p.x,p.y,base(p.floor)+h)
  const extent = 330*Math.abs(Math.cos(yaw))+105*Math.abs(Math.sin(yaw))
  const margin=extent*pitch+30
  const top=2*gap+margin+125
  const width=2*(330*Math.abs(Math.sin(yaw))+105*Math.abs(Math.cos(yaw))+50)
  const remotePanel=focus && focus!=="b"
  const start = remotePanel ? [width/2-74,margin-66] : pos(panel,54)
  const polygon = (r:Rect,h:number) => [[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]].map(([x,z])=>project(x,z,h))
  const height = (p:Point)=>P.ceilingType(p)?92:P.mountHeight(p.h)??(p.layer==="light"?48:18)
  function route(p:Point) {
    // Space the six color bands apart where they share a schematic trunk.
    const band=Object.keys(colors).indexOf(group(p))
    const h=base(p.floor)+(p.floor==="b"?72:5)+band*4
    const x=panel.x+band*7, z=panel.y+(band-2.5)*5
    return [start,project(x,z,remotePanel?h:54),project(x,z,h),project(x,p.y,h),project(p.x,p.y,h),pos(p,height(p))].map(v=>v.join(",")).join(" ")
  }

  return <section className="wiring" aria-label="Electrical explorer">
    <div className="wire-map">
      <div className="wire-toolbar">
        <select aria-label="Zoom to floor" value={focus} onChange={e=>{focusFloor(e.target.value as Floor|""); showGroup("")}}>
          <option value="">All floors</option>
          {FLOORS.map(f=><option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
        {!focus && <Button aria-pressed={spread} onClick={()=>explode(!spread)}>{spread?"Stack floors":"Separate floors"}</Button>}
        <Button aria-pressed={moving} onClick={()=>animate(!moving)}>{moving?"Pause flow":"Play flow"}</Button>
        <Button onClick={()=>{rotate(initialAngle);focusFloor("");explode(true);showGroup("")}}>Reset view</Button>
      </div>
      <svg viewBox={[-width/2,-top,width,top+margin].join(" ")} aria-label="Three floors and basement panel. Drag sideways to rotate."
        onPointerDown={e=>{drag.current={x:e.clientX,angle}}}
        onPointerMove={e=>{
          const d=drag.current
          if(!d || !e.buttons) return
          const dx=e.clientX-d.x
          if(Math.abs(dx)>4) { e.currentTarget.setPointerCapture(e.pointerId); rotate(d.angle+dx*.5) }
        }}
        onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}>
        {levels.filter(l=>!focus || l.f===focus).map(({f,rooms,walls})=><g key={f}>
          {rooms.map((r,i)=><polygon key={i} points={polygon(r,base(f)).join(" ")} fill="#204456" fillOpacity=".56" stroke="#578295" />)}
          {walls.map((r,i)=>{
            const low=polygon(r,base(f)),high=polygon(r,base(f)+96)
            return <g key={i} stroke="#92baca" strokeWidth=".85" fill="#72b5d1" fillOpacity=".055">
              <polygon points={high.join(" ")} />
              {[0,1].map(j=><polygon key={j} points={[low[j],low[j+1],high[j+1],high[j]].join(" ")} strokeOpacity=".45" />)}
            </g>
          })}
          <text x={-width/2+14} y={-base(f)-139} fill="#c4dee9" fontSize="21" fontWeight="600">{floorName(f)}</text>
        </g>)}
        {points.map(p=><polyline key={p.id} points={route(p)} fill="none" stroke={colors[group(p)]} strokeWidth={active===p?4:2}
          strokeDasharray="7 6" opacity={active ? active===p?1:.015 : filter ? .85 : .31}
          className={moving && (!active || active===p)?"wire-flow":undefined} />)}
        {points.map(p=><g key={p.id} transform={`translate(${pos(p,height(p))})`} className="wire-pin"
          opacity={active && active!==p ? .38 : 1} onClick={()=>{trace(p.id); reveal("trace-detail")}}>
          <title>{p.name}</title>
          <circle r="14" fill="transparent"/>
          <circle r={active===p?10:6} fill={p.k==="verify"?"#122231":colors[group(p)]} stroke={active===p?"white":colors[group(p)]} strokeWidth="2"/>
          {proposed(p)&&<circle r="10" fill="none" stroke={colors[group(p)]}/>}
        </g>)}
        <g transform={`translate(${start})`} className="wire-pin" onClick={()=>showIssue(0)}>
          <rect x="-18" y="-23" width="36" height="46" rx="4" fill="#14212b" stroke="#fff" strokeWidth="2"/>
          {[-12,0,12].map(y=><path key={y} d={`M-11 ${y}h8m6 0h8`} stroke="#c6e1eb" strokeWidth="5"/>)}
          <text y="44" textAnchor="middle" fill="#fff" fontSize="21" fontWeight="600">{remotePanel?"From panel":"100 A"}</text>
        </g>
        {findings.map(({pin,attic,title},i)=>{
          if(!pin || (focus && pin.floor!==focus) || active || filter) return null
          const [x,y]=pos(pin,attic?151:i===0?54:56)
          return <g key={title+i} transform={`translate(${x+(i===0?28:0)} ${y-23})`} className="wire-pin" onClick={()=>showIssue(i)}>
            <title>{title}</title>
            <path d="M0 10v15" stroke="#ff8f72" strokeWidth="2"/>
            <circle r="17" fill={issue===i?"#fff":"#ad3c2f"} stroke="#ff9377" strokeWidth="2"/>
            <text y="5" textAnchor="middle" fontSize="18" fontWeight="700" fill={issue===i?"#922c24":"white"}>{i+1}</text>
            {attic&&<text x="21" y="5" fontSize="21" fill="#ffbaa5">Attic</text>}
          </g>
        })}
      </svg>
      <div className="wire-caption"><strong>{active ? active.name : finding ? finding.area+" · "+finding.title : "Drag to rotate · Select a dot to trace"}</strong><br/>Dashed paths are illustrative. Breakers and hidden routes are unverified.</div>
    </div>
    <aside className="wire-info">
      <h2>Electrical</h2>
      <p>Basement · Sylvania · 100 A disconnect</p>
      <div className="wire-mode">{["Existing","Proposed"].map((v,i)=><Button key={v} aria-pressed={plan===!!i} onClick={()=>{setPlan(!!i);showGroup("")}}>{v}</Button>)}</div>
      <p>{plan?"Current Lights & outlets layout. Double rings mark additions. Hollow dots need verification.":"Original survey, excluding proposed additions. Hollow dots need verification."}</p>
      <h3>Trace from panel</h3>
      <p>Filter by device use. Colors do not identify breakers.</p>
      <div className="wire-groups">{Object.entries(colors).map(([name,color])=><Button key={name} aria-pressed={filter===name} onClick={()=>showGroup(filter===name?"":name)}>
        <span style={{background:color}}/>{name}
      </Button>)}</div>
      <select aria-label="Trace device" value={active?.id??""} onChange={e=>trace(e.target.value)}>
        <option value="">{points.length ? "All "+points.length+" devices in view" : "No matching devices"}</option>
        {points.map(p=><option key={p.id} value={p.id}>{floorName(p.floor)} · {p.name}</option>)}
      </select>
      {active&&<div className="wire-detail" id="trace-detail"><strong>{active.name}</strong><p>{floorName(active.floor)} · {P.STATUS[active.layer][active.k]} · {active.h}</p>
        <p>Panel → {floorName(active.floor)} → {P.LIGHT_TYPES[active.f]??P.OUTLET_TYPES[active.f]}. Breaker unknown.</p>
        <Button onClick={()=>showGroup("")}>Clear trace</Button></div>}
      <h3>Inspection · July 2026</h3>
      <p>Original observations, independent of layout edits. Pins show approximate areas. Page numbers follow the printed report.</p>
      {findings.map((v,i)=><div key={v.area} id={"finding-"+i} className="wire-finding">
        <Button aria-expanded={issue===i} onClick={()=>issue===i?inspect(null):showIssue(i)}>
          <b>{i+1}</b><span>{v.title}<small>{v.area} · p. {v.pages}</small></span>
        </Button>
        {finding===v&&<p>{v.note}</p>}
      </div>)}
    </aside>
  </section>
}
