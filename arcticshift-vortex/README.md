# ArcticShift Black-Hole Image Vortex

Drop-in client component (Next.js / Vite / any React 18 app).

    npm i three && npm i -D @types/three
    import ArcticShiftVortex from "@/components/ArcticShiftVortex";
    <ArcticShiftVortex />            // props: title, tagline, tiles, className, children

Files (src/components/ArcticShiftVortex):
- ArcticShiftVortex.tsx  React shell ("use client"), lifecycle, reduced-motion, WebGL fallback
- VortexEngine.ts        Three.js scene, per-card state machine (entry → clockwise orbit → infall), interaction, dispose
- shaders.ts             card shader (depth blur, vignette, title exclusion) + black-hole pass (horizon, disk, lensed halo, spiral arms)
- tiles.ts               canvas-generated tiles; edit DEFAULT_TILES or pass `tiles`; optional per-tile `logoUrl` override with safe fallback
- brandMarks.ts          local SVG path data for 12 brand marks (simple-icons, CC0 data; the marks remain trademarks of their owners)

Tuning: lane radii/counts/speeds in LANES, physics in RAMP / GRAV / DRAG / OMEGA_EXP (top of VortexEngine.ts).
Azure and Fabric have no mark in the icon set, so they use clean wordmark tiles. Swap in official assets via `logoUrl` if you hold them.
