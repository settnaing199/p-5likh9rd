import { useRef, type ReactNode } from "react"
import { Button } from "@ui-sdk/react/button"
import { FLOORS, fitText, type Floor } from "./core"
import { floorName, type useHouseMap } from "./useHouseMap"
import "./house-map.css"

export function HouseMap({ map, room, clear, paths, children }: {
  map: ReturnType<typeof useHouseMap>; room?: string; clear: () => void; paths: ReactNode; children: ReactNode
}) {
  const { focus, zoomTo, spread, explode, moving, animate, svg, top, width, margin, angle, rotate,
    shown, polygon, C, S, half, k, project, base } = map
  const dragRef = useRef<{ x: number; angle: number } | null>(null)
  return <>
      <div className="wire-toolbar">
        <select aria-label="Zoom to floor" value={focus} onChange={e => { zoomTo(e.target.value as Floor | ""); clear() }}>
          <option value="">All floors</option>
          {FLOORS.map(f => <option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
        {!focus && <Button aria-pressed={spread} onClick={() => explode(!spread)}>{spread ? "Stack floors" : "Separate floors"}</Button>}
        <Button aria-pressed={moving} onClick={() => animate(!moving)}>{moving ? "Pause flow" : "Play flow"}</Button>
        <Button onClick={() => { zoomTo(""); explode(true); clear() }}>Reset view</Button>
      </div>
      <svg ref={svg} viewBox={[-half, -top, width, top + margin].join(" ")} tabIndex={0}
        aria-label="House systems map. Drag sideways or use the arrow keys to rotate."
        onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); rotate(angle + (e.key === "ArrowLeft" ? -15 : 15)) } }}
        onPointerDown={e => { dragRef.current = { x: e.clientX, angle } }}
        onPointerMove={e => {
          const d = dragRef.current
          if (!d || !e.buttons) return
          const dx = e.clientX - d.x
          if (Math.abs(dx) > 4) { e.currentTarget.setPointerCapture(e.pointerId); rotate(d.angle + dx * .5) }
        }}
        onPointerUp={() => { dragRef.current = null }} onPointerCancel={() => { dragRef.current = null }}>
        {shown.map(({ f, rooms, walls }) => <g key={f}>
          {rooms.map((r, i) => <polygon key={i} points={polygon(r, base(f)).join(" ")} fill="#204456" fillOpacity=".56" stroke="#578295" strokeWidth={focus ? k : 1} />)}
          {walls.map((r, i) => {
            const low = polygon(r, base(f))
            if (focus) return <polygon key={i} points={low.join(" ")} fill="#92baca" fillOpacity=".75" />
            const high = polygon(r, base(f) + 96)
            return <g key={i} stroke="#92baca" strokeWidth=".85" fill="#72b5d1" fillOpacity=".055">
              <polygon points={high.join(" ")} />
              {[0, 1].map(j => <polygon key={j} points={[low[j], low[j + 1], high[j + 1], high[j]].join(" ")} strokeOpacity=".45" />)}
            </g>
          })}
          {!focus && <text x={-half + 14} y={-base(f) - 139} fill="#c4dee9" fontSize={Math.max(21, 13 * k)} fontWeight="600">{floorName(f)}</text>}
        </g>)}
        {paths}
        {shown.map(({ f, spaces }) => <g key={f}>
          {spaces.map(s => {
            const [x, y] = project(s.cx, s.cy, base(f))
            const on = room === f + ":" + s.name
            // shrink a name to its room's on-screen width, then shorten it if it still won't fit
            const roomWidth = (Math.abs(s.w * C) + Math.abs(s.h * S)) * .9
            const want = (focus ? 13 : 9.5) * Math.max(1, k)
            const size = Math.max(want * .65, Math.min(want, roomWidth / (s.name.length * .56)))
            const name = fitText(s.name, roomWidth, size)
            return name && <text key={s.name + s.x + s.y} x={x} y={y} className="wire-room" textAnchor="middle" dominantBaseline="middle"
              fontSize={size} fill={on ? "#fff" : "#a9cddc"} fontWeight={on ? 700 : 500}
              opacity={room && !on ? .45 : 1}><title>{s.name}</title>{name}</text>
          })}
        </g>)}
        {children}
      </svg>
  </>
}
