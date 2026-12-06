import "@ui-sdk/core/web.css"
import "./index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./api"
import "./agent"
import App from "./App"
import { followAddress, start } from "./sync"

addEventListener("hashchange", followAddress)
// A trackpad pinch zooms the plan (Plan.tsx), never the whole page: page zoom
// pushes the header and side panel off screen.
addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
for (const g of ["gesturestart", "gesturechange"]) addEventListener(g, e => e.preventDefault())   // Safari
void start()
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>)
