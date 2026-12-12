"use client";

import { useEffect, useRef, useState } from "react";
import { VortexEngine } from "./VortexEngine";
import { DEFAULT_TILES, type TileSpec } from "./tiles";
import "./ArcticShiftVortex.css";

export interface ArcticShiftVortexProps {
  title?: string;
  logoSrc?: string;
  tagline?: string;
  /** Replace or extend the technology tiles. */
  tiles?: TileSpec[];
  className?: string;
  /** Extra content rendered above the vortex, under the tagline (e.g. a CTA). Keep it small. */
  children?: React.ReactNode;
}

/**
 * Full-screen hero: WebGL image vortex + centred heading.
 * All animation logic lives in VortexEngine; this component only owns the DOM and lifecycle.
 */
export default function ArcticShiftVortex({
  title = "ARCTICSHIFT",
  logoSrc,
  tagline,
  tiles = DEFAULT_TILES,
  className,
  children,
}: ArcticShiftVortexProps) {
  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  // track the user's reduced-motion preference (and changes to it)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let engine: VortexEngine | null = null;
    let cancelled = false;

    const boot = () => {
      if (cancelled) return;
      try {
        engine = new VortexEngine({
          canvas,
          container,
          titleBlock: titleRef.current,
          tiles,
          reducedMotion: reduced,
        });
        engine.start();
        if (process.env.NODE_ENV !== "production") (window as unknown as { __vortex?: VortexEngine }).__vortex = engine;
      } catch (err) {
        console.warn("[ArcticShiftVortex] WebGL unavailable – showing static fallback.", err);
        setFailed(true);
      }
    };

    // Tile canvases use the page font; wait for it so labels are typeset correctly.
    if (document.fonts?.ready) document.fonts.ready.then(boot);
    else boot();

    return () => {
      cancelled = true;
      engine?.dispose();
      engine = null;
    };
  }, [tiles, reduced]);

  return (
    <section ref={containerRef} className={`asv ${className ?? ""}`} data-failed={failed || undefined}>
      <canvas ref={canvasRef} className="asv__canvas" aria-hidden="true" />
      <div className="asv__center" ref={titleRef}>
        {logoSrc ? (\n          <img className="asv__logo" src={logoSrc} alt="ArcticShift" draggable={false} />\n        ) : (\n          <h1 className="asv__title">{title}</h1>\n        )}
        {tagline ? <p className="asv__tagline">{tagline}</p> : null}
        {children}
      </div>
    </section>
  );
}
