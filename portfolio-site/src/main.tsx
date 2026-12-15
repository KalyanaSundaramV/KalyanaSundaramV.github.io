import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// No <StrictMode>: its development-only double mount makes the lazily loaded
// react-three-fiber canvas force a WebGL context loss and then reuse the dead
// canvas, so the 3D demo rendered blank on the dev server.
createRoot(document.getElementById("root")!).render(<App />);
