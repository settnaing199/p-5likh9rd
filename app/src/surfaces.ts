import { finishes, type Finish } from "./core"

const textures = new Map<Finish,HTMLCanvasElement>()

// A repeating four-foot sample, shared by the finish picker and the room.
export function surfaceSample(finish:Finish) {
  const cached=textures.get(finish)
  if(cached) return cached
  const [,color,material]=finishes[finish]
  const canvas=document.createElement("canvas")
  const size=256
  canvas.width=canvas.height=size
  const ctx=canvas.getContext("2d")!
  let seed=43
  const random=()=> (seed = seed*16807 % 2147483647)/2147483647
  ctx.fillStyle=color
  ctx.fillRect(0,0,size,size)
  if(material==="Wood") {
    for(let x=0;x<256;x+=32) {
      ctx.fillStyle=random()>.5 ? "#ffffff12" : "#38170012"
      ctx.fillRect(x,0,32,256)
      ctx.fillStyle="#44281066"
      ctx.fillRect(x,0,1,256)
      ctx.fillRect(x,random()*256,32,1)
      for(let j=0;j<45;j++) {
        const a=x+3+random()*26,b=random()*256
        ctx.strokeStyle=random()>.5 ? "#fff8e322" : "#502c151f"
        ctx.beginPath()
        ctx.moveTo(a,b)
        ctx.bezierCurveTo(a-4,b-42,a+4,b-55,a,b-90)
        ctx.stroke()
      }
    }
    for(let i=0;i<6000;i++) {
      ctx.fillStyle=random()>.5 ? "#ffffff19" : "#00000020"
      ctx.fillRect(random()*256,random()*256,1,2)
    }
  } else if(material==="Tile") {
    // One pixel of grout per 12-inch tile, with a narrow bevel at each edge.
    ctx.fillStyle=finish==="ivory" ? "#bcb5aa" : "#e1ded5"
    ctx.fillRect(0,0,size,size)
    for(let y=0;y<size;y+=64) for(let x=0;x<size;x+=64) {
      ctx.fillStyle=color
      ctx.fillRect(x+1,y+1,63,63)
      ctx.fillStyle=random()>.5 ? "#ffffff09" : "#00000007"
      ctx.fillRect(x+1,y+1,63,63)
      ctx.fillStyle="#ffffff30"
      ctx.fillRect(x+1,y+1,63,1)
      ctx.fillRect(x+1,y+2,1,62)
      ctx.fillStyle="#00000022"
      ctx.fillRect(x+1,y+63,63,1)
      ctx.fillRect(x+63,y+1,1,62)
    }
  } else {
    // Vary luminance around the chosen swatch once per pixel. Repeated alpha
    // blending of black and white would pull every color towards middle gray.
    const image=ctx.getImageData(0,0,size,size)
    const carpet=material==="Carpet"
    const broad=clouds(4,random), fine=clouds(16,random)
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const delta=carpet
        ? 12*(random()-.5)+3*Math.sin(x*2.5+y*.34)+3*broad(x/size,y/size)
        : 12*broad(x/size,y/size)+6*fine(x/size,y/size)+3*(random()-.5)
      const offset=(y*size+x)*4
      for(let c=0;c<3;c++) image.data[offset+c]+=delta
    }
    ctx.putImageData(image,0,0)
  }
  textures.set(finish,canvas)
  return canvas
}

// Wrap both edges so the mottling continues across texture seams.
function clouds(n:number,random:()=>number) {
  const grid=Array.from({length:n*n},()=>random()-.5)
  const at=(x:number,y:number)=>grid[(y%n)*n+x%n]
  return (u:number,v:number)=>{
    const x=Math.floor(u*n), y=Math.floor(v*n), dx=u*n-x, dy=v*n-y
    const row=(j:number)=>at(x,j)*(1-dx)+at(x+1,j)*dx
    return row(y)*(1-dy)+row(y+1)*dy
  }
}
