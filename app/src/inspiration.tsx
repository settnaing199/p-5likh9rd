import { useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import "./inspiration.css"

const rooms = ["Living room", "Dining room", "Bathroom", "Kitchen"]
const styles = [
  ["Sage & Brass", "Transitional", "Ivory linen and sage armchairs", "Oak table and a brass globe chandelier", "Sage vanity with ivory subway tile"],
  ["Paper Lantern", "Japandi", "Low linen sofa and a dark drum table", "Woven seats under a paper lantern", "Floating ash vanity with matte black fittings"],
  ["Walnut Radio", "Mid-century modern", "Cognac leather and olive lounge chairs", "Tapered walnut legs and amber glass", "Vertical olive tile and walnut drawers"],
  ["The Library", "English traditional", "Navy upholstery and a red Persian rug", "Botanical wallpaper above blue paneling", "Antique mirror and a navy vanity"],
  ["Birch Light", "Scandinavian", "Powder blue sofa and pale birch shelving", "Pale timber and a layered white pendant", "Blue cabinetry with an oak mirror"],
  ["Peacock Club", "Art Deco", "Emerald velvet and geometric rugs", "Globe lighting over green velvet chairs", "Fluted walnut and deep green tile"],
  ["Olive Courtyard", "Mediterranean", "Terracotta curtains and linen seating", "Rush chairs and a woven pendant", "Plaster arch and warm glazed tile"],
  ["Harbor House", "Coastal classic", "Striped armchairs and a blue rug", "Navy coffee bar and a glass lantern", "Nickel sconces and white beadboard"],
  ["Ink & Chalk", "Minimalist", "Sculptural ivory seating and a dark sideboard", "Dark dining table and linear pendant", "Slab sink and smoked oak"],
  ["Marigold House", "Eclectic", "Coral sofa and a cobalt armchair", "Bright gallery wall and a blue coffee cabinet", "Scalloped mirror and patterned tile"],
]

const photos = styles.flatMap(([name, style, ...details], i) =>
  details.map((alt, j) => ({ name, style, alt, room: rooms[j], src: ["living","dining","bath"][j] + "-" + (i + 1) }))
)
for (const [src, alt] of [
  ["kitchen-4", "Pantry swap · cooking wall"],
  ["kitchen-5", "Pantry swap · sink and refrigerator"],
  ["kitchen-1", "Open floor with a prep cart"],
  ["kitchen-2", "Cooking wall with prep drawers"],
]) photos.push({ name: "Kitchen studies", style: "Kitchen studies", room: "Kitchen", alt, src })

export function Inspiration() {
  const [room, setRoom] = useState("")
  const [style, setStyle] = useState("")
  const [current, setCurrent] = useState(0)
  const viewer = useRef<HTMLDialogElement>(null)
  const visible = photos.filter(p => (!room || p.room === room) && (!style || p.style === style))
  const photo = visible[current]
  function move(step: number) {
    setCurrent(i => (i + step + visible.length) % visible.length)
  }
  return <main>
    <header>
      <a href="./"><span aria-hidden="true">←</span> House planner</a>
      <h1>Inspiration</h1>
      <p>Room ideas for Austin Street · AI design studies</p>
      <a className="collection" href="./#collection=interiors" target="_blank" rel="noopener">Open editable copies of all 10 designs ↗</a>
    </header>
    <section className="filters" aria-label="Gallery filters">
      <div role="group" aria-label="Room">
        {["", ...rooms].map(r => <button key={r} aria-pressed={room === r} onClick={() => {
          setRoom(r)
          if (style && r && !photos.some(p => p.room === r && p.style === style)) setStyle("")
        }}>{r || "All rooms"}</button>)}
      </div>
      <select aria-label="Style" value={style} onChange={e => {
        const next = e.target.value
        setStyle(next)
        if (room && next && !photos.some(p => p.room === room && p.style === next)) setRoom("")
      }}>
        <option value="">All styles</option>
        {[...new Set(photos.map(p => p.style))].map(s => <option key={s}>{s}</option>)}
      </select>
      <span role="status">{visible.length} {visible.length === 1 ? "image" : "images"}</span>
    </section>
    <div className="gallery">
      {visible.map((p,i) => <button key={p.src} onClick={() => { setCurrent(i); viewer.current?.showModal() }}>
        <img alt={p.room === "Kitchen" ? "" : p.alt} src={`./inspiration/${p.src}.webp`} loading={i<6 ? "eager" : "lazy"} />
        <strong>{p.room === "Kitchen" ? p.alt : p.name}</strong>
        <span>{p.room}{p.room !== "Kitchen" && " · " + p.style}</span>
      </button>)}
    </div>
    <dialog ref={viewer} aria-label="Full image" onClick={e => { if (e.target === e.currentTarget) viewer.current?.close() }}
      onKeyDown={e => {
        if (e.key === "ArrowLeft") move(-1)
        if (e.key === "ArrowRight") move(1)
      }} onClose={() => setCurrent(0)}>
      {photo && <figure>
        <button className="close" aria-label="Close image" onClick={() => viewer.current?.close()}>×</button>
        <img src={`./inspiration/${photo.src}.webp`} alt={photo.alt}/>
        <figcaption>
          <div aria-live="polite"><strong>{photo.name}</strong>
            <span>{photo.room} · {photo.alt}</span></div>
          {visible.length > 1 && <div className="arrows">
            <button aria-label="Previous image" onClick={() => move(-1)}>←</button>
            {current+1} / {visible.length}
            <button aria-label="Next image" onClick={() => move(1)}>→</button>
          </div>}
        </figcaption>
      </figure>}
    </dialog>
  </main>
}

createRoot(document.getElementById("root")!).render(<Inspiration />)
