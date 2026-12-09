import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import ArcticShiftVortex from "../components/ArcticShiftVortex";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ArcticShiftVortex />
  </StrictMode>,
);
