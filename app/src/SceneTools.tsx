import { finishes, floorRooms, P, type Finish, type Floor, type Layout, type Point } from "./core"
import { lightNames } from "./lighting"
import { typeIcon } from "./glyphs"
import { edit, transact } from "./store"

export function FlooringTools({layout,floor,area,onArea}:{
  layout:Layout; floor:Floor; area:string; onArea:(area:string)=>void
}) {
  const names=floorRooms(floor)
  const keys=(area ? [area] : names).map(name=>floor+":"+name)
  const apply=(finish?:Finish)=>transact(()=>{
    for(const key of keys) edit.setFinish(layout.id,key,finish)
  })
  return <>
    <select aria-label="Flooring area" value={area} onChange={e=>onArea(e.target.value)}>
      <option value="">Whole floor</option>
      {names.map(name=><option key={name}>{name}</option>)}
    </select>
    <div className="samples">
      {(Object.keys(finishes) as Finish[]).map(f=><button key={f} aria-pressed={keys.every(key=>layout.flooring?.[key]===f)} onClick={()=>apply(f)}>
        <span style={{backgroundColor:finishes[f][1]}} className={"sample "+f} />{finishes[f][0]}
      </button>)}
    </div>
    <button className="restore" onClick={()=>apply()}>Restore original flooring</button>
    <small>Uses the original room boundaries. Changes save to this file.</small>
  </>
}

export function LightTools({proposed,setProposed,layout,lights,point,select,solo,setSolo,walk,placing,place,limit}:{
  proposed:boolean; setProposed:(value:boolean)=>void
  layout:Layout; lights:Point[]; point?:Point; select:(id:string)=>void; solo:boolean; setSolo:(v:boolean)=>void
  walk:boolean; placing:boolean; place:(v:boolean)=>void; limit:number
}) {
  function change(p:Point,patch:Partial<Point>) {
    transact(()=>edit.setPoint(layout.id,{...p,...patch}))
  }
  return <>
    <label><input type="checkbox" checked={proposed} onChange={e=>{setProposed(e.target.checked);setSolo(false)}}/> Include suggested and unverified</label>
    {!point && <small>No ceiling fixtures in this view.</small>}
    {point && <>
      <select aria-label="Ceiling fixture" value={point.id} onChange={e=>select(e.target.value)}>
        {lights.map((p,i)=><option value={p.id} key={p.id}>{i+1} · {P.roomAt(P.LEVELS[p.floor],p.x,p.y)?.name} · {lightNames[P.ceilingType(p)]}{p.k==="add" ? " (new)" : ""}</option>)}
      </select>
      <small title={point.name}>Plan label · {point.name}</small>
      <div className="samples">
        {Object.entries(lightNames).map(([f,name])=><button key={f} aria-pressed={P.ceilingType(point)===f}
          onClick={()=>{
            if(P.ceilingType(point)!==f) change(point,{f})
          }}>
          <svg className="type-ico" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{__html:typeIcon(f)}}/>
          {name}
        </button>)}
      </div>
      <label>Light color<select value={point.kelvin ?? 2700} onChange={e=>change(point,{kelvin:Number(e.target.value)})}>
        <option value={2700}>Warm · 2700 K</option><option value={3500}>Soft · 3500 K</option><option value={5000}>Daylight · 5000 K</option>
      </select></label>
      <label>Brightness<select value={point.brightness ?? 100} onChange={e=>change(point,{brightness:Number(e.target.value)})}>
        {[0,25,50,75,100].map(n=><option key={n} value={n}>{n ? n+"%" : "Off"}</option>)}
      </select></label>
      <label><input type="checkbox" checked={solo} onChange={e=>setSolo(e.target.checked)}/> Only this light</label>
    </>}
    {!walk && <button className="restore" aria-pressed={placing} onClick={()=>place(!placing)}>{placing ? "Cancel placement" : "+ Add ceiling light"}</button>}
    {lights.length>limit && <small>Showing up to {limit} active lights, starting with your selection.</small>}
    <small>{placing ? "Tap a floor position to place a recessed light above it." : walk ? "Add fixtures in 3D. Changes save to this file." : "Select a fixture in the scene or list. Changes save to this file. Move or delete in Plan."}</small>
  </>
}
