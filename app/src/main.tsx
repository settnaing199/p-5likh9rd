import "@ui-sdk/core/web.css"
import "./index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./api"
import "./agent"
import App, { Welcome } from "./App"
import { followAddress, getSession, start } from "./sync"

addEventListener("hashchange", followAddress)
// A trackpad pinch zooms the plan (Plan.tsx), never the whole page: page zoom
// pushes the header and side panel off screen.
addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
for (const g of ["gesturestart", "gesturechange"]) addEventListener(g, e => e.preventDefault())   // Safari
const root = createRoot(document.getElementById("root")!)
function openPlanner() {
  void start()
  root.render(<StrictMode><App /></StrictMode>)
}

if (getSession().me.name) openPlanner()
else root.render(<StrictMode><Welcome onContinue={openPlanner} /></StrictMode>)
