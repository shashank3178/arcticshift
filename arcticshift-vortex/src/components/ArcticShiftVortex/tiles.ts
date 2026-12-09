import { BRAND_MARKS } from "./brandMarks";

export type TileConcept = "warehouse" | "lake" | "etl" | "api" | "sync" | "storage";

export interface TileSpec {
  id: string;
  name: string;
  /** Small category label, e.g. DATABASE */
  category: string;
  /** brand = authentic mark from brandMarks.ts · concept = technical illustration · wordmark = typographic only */
  kind: "brand" | "concept" | "wordmark";
  brand?: keyof typeof BRAND_MARKS;
  concept?: TileConcept;
  /** width / height of the tile (mix of portrait, landscape and square) */
  aspect: number;
  /** Wordmark accent colour */
  accent?: string;
  /**
   * Optional override: URL of a logo image (SVG/PNG, same-origin or CORS-enabled).
   * If it fails to load, the built-in drawing stays in place.
   */
  logoUrl?: string;
}

export const DEFAULT_TILES: TileSpec[] = [
  { id: "postgresql", name: "PostgreSQL", category: "DATABASE", kind: "brand", brand: "postgresql", aspect: 1.0 },
  { id: "mysql", name: "MySQL", category: "DATABASE", kind: "brand", brand: "mysql", aspect: 1.42 },
  { id: "oracle", name: "Oracle Database", category: "DATABASE", kind: "brand", brand: "oracle", aspect: 0.74 },
  { id: "bigquery", name: "Google BigQuery", category: "DATA WAREHOUSE", kind: "brand", brand: "googlebigquery", aspect: 1.42 },
  { id: "gcloud", name: "Google Cloud", category: "CLOUD PLATFORM", kind: "brand", brand: "googlecloud", aspect: 0.74 },
  { id: "redshift", name: "Amazon Redshift", category: "DATA WAREHOUSE", kind: "brand", brand: "amazonredshift", aspect: 1.0 },
  { id: "s3", name: "Amazon S3", category: "CLOUD STORAGE", kind: "brand", brand: "amazons3", aspect: 1.42 },
  { id: "snowflake", name: "Snowflake", category: "DATA WAREHOUSE", kind: "brand", brand: "snowflake", aspect: 0.74 },
  { id: "databricks", name: "Databricks", category: "LAKEHOUSE", kind: "brand", brand: "databricks", aspect: 1.0 },
  { id: "mongodb", name: "MongoDB", category: "DATABASE", kind: "brand", brand: "mongodb", aspect: 0.74 },
  { id: "kafka", name: "Apache Kafka", category: "STREAMING", kind: "brand", brand: "apachekafka", aspect: 1.42 },
  { id: "spark", name: "Apache Spark", category: "PROCESSING ENGINE", kind: "brand", brand: "apachespark", aspect: 1.0 },
  { id: "azure", name: "Microsoft Azure", category: "CLOUD PLATFORM", kind: "wordmark", accent: "#3b9cf0", aspect: 1.42 },
  { id: "fabric", name: "Microsoft Fabric", category: "DATA PLATFORM", kind: "wordmark", accent: "#35c2a8", aspect: 0.74 },
  { id: "warehouses", name: "Data Warehouses", category: "ARCHITECTURE", kind: "concept", concept: "warehouse", aspect: 1.0 },
  { id: "lakes", name: "Data Lakes", category: "ARCHITECTURE", kind: "concept", concept: "lake", aspect: 1.42 },
  { id: "etl", name: "ETL Pipelines", category: "DATA PIPELINE", kind: "concept", concept: "etl", aspect: 1.42 },
  { id: "api", name: "API Connections", category: "INTEGRATION", kind: "concept", concept: "api", aspect: 0.74 },
  { id: "sync", name: "Database Synchronization", category: "REPLICATION", kind: "concept", concept: "sync", aspect: 1.0 },
  { id: "storage", name: "Cloud Storage", category: "CLOUD STORAGE", kind: "concept", concept: "storage", aspect: 0.74 },
];

const FONT = `"Inter","Helvetica Neue",Helvetica,Arial,system-ui,sans-serif`;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}
function mulberry(seed: number) {
  let a = Math.floor(seed * 4294967295) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  // letterSpacing is not available everywhere — purely cosmetic, so ignore if missing.
  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${px}px`;
}

/* ------------------------------------------------------------------ */
/*  Concept illustrations – clean line drawings inside a box           */
/* ------------------------------------------------------------------ */

type Box = { x: number; y: number; w: number; h: number };

function stroke(ctx: CanvasRenderingContext2D, u: number, alpha = 0.85) {
  ctx.strokeStyle = `rgba(196,220,255,${alpha})`;
  ctx.fillStyle = `rgba(196,220,255,${alpha})`;
  ctx.lineWidth = 2.1 * u;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}
function cylinder(ctx: CanvasRenderingContext2D, cx: number, top: number, w: number, h: number, u: number) {
  const ry = h * 0.16;
  ctx.beginPath();
  ctx.ellipse(cx, top + ry, w / 2, ry, 0, 0, Math.PI * 2);
  ctx.moveTo(cx - w / 2, top + ry);
  ctx.lineTo(cx - w / 2, top + h - ry);
  ctx.ellipse(cx, top + h - ry, w / 2, ry, 0, Math.PI, 0, true);
  ctx.lineTo(cx + w / 2, top + ry);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, top + ry + h * 0.26, w / 2, ry, 0, 0, Math.PI);
  ctx.globalAlpha *= 0.55;
  ctx.stroke();
  ctx.globalAlpha /= 0.55;
  void u;
}
function arrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(ang - 0.5) * s, y - Math.sin(ang - 0.5) * s);
  ctx.lineTo(x, y);
  ctx.lineTo(x - Math.cos(ang + 0.5) * s, y - Math.sin(ang + 0.5) * s);
  ctx.stroke();
}

function drawConcept(ctx: CanvasRenderingContext2D, kind: TileConcept, b: Box, u: number) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  ctx.save();
  stroke(ctx, u);
  switch (kind) {
    case "warehouse": {
      const rows = 3, cols = 4;
      const cw = Math.min(b.w / (cols + 1.2), b.h / (rows + 0.8) * 1.15);
      const gap = cw * 0.34;
      const totalW = cols * cw + (cols - 1) * gap;
      const totalH = rows * cw * 0.78 + (rows - 1) * gap;
      const x0 = cx - totalW / 2, y0 = cy - totalH / 2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = x0 + c * (cw + gap), y = y0 + r * (cw * 0.78 + gap);
          ctx.globalAlpha = 0.45 + 0.55 * (1 - r / rows) * (0.6 + 0.4 * ((c + r) % 2));
          roundRect(ctx, x, y, cw, cw * 0.78, 3 * u);
          ctx.stroke();
          if ((c + r * 2) % 3 === 0) { ctx.globalAlpha *= 0.6; ctx.fillRect(x + cw * 0.2, y + cw * 0.3, cw * 0.6, 2.4 * u); }
        }
      }
      break;
    }
    case "lake": {
      const n = 5;
      for (let i = 0; i < n; i++) {
        ctx.globalAlpha = 0.9 - i * 0.14;
        ctx.beginPath();
        const y = b.y + b.h * (0.42 + i * 0.12);
        for (let x = 0; x <= b.w; x += 4 * u) {
          const yy = y + Math.sin(x / (b.w / 5.5) + i * 1.1) * 4.2 * u;
          if (x === 0) ctx.moveTo(b.x + x, yy); else ctx.lineTo(b.x + x, yy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 0.9;
      const srcs = [0.18, 0.4, 0.62, 0.84];
      srcs.forEach((s, i) => {
        const x = b.x + b.w * s, y = b.y + b.h * 0.1 + (i % 2) * 5 * u;
        ctx.beginPath(); ctx.arc(x, y, 3.6 * u, 0, 7); ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.beginPath(); ctx.moveTo(x, y + 6 * u); ctx.lineTo(x, b.y + b.h * 0.4); ctx.stroke();
        ctx.globalAlpha = 0.9;
      });
      break;
    }
    case "etl": {
      const labels = ["E", "T", "L"];
      const bw = Math.min(b.w * 0.22, b.h * 0.7), gap = (b.w - bw * 3) / 2;
      labels.forEach((l, i) => {
        const x = b.x + i * (bw + gap), y = cy - bw / 2;
        ctx.globalAlpha = 0.95;
        roundRect(ctx, x, y, bw, bw, 6 * u); ctx.stroke();
        ctx.font = `700 ${bw * 0.46}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(l, x + bw / 2, y + bw / 2 + u);
        if (i < 2) {
          ctx.globalAlpha = 0.7;
          ctx.beginPath(); ctx.moveTo(x + bw + 5 * u, cy); ctx.lineTo(x + bw + gap - 6 * u, cy); ctx.stroke();
          arrowHead(ctx, x + bw + gap - 5 * u, cy, 0, 6 * u);
        }
      });
      break;
    }
    case "api": {
      ctx.font = `600 ${Math.min(b.h, b.w) * 0.52}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.globalAlpha = 0.95; ctx.fillText("{ }", cx, cy - 2 * u);
      const nodes: [number, number][] = [[0.08, 0.2], [0.92, 0.2], [0.1, 0.84], [0.9, 0.84]];
      nodes.forEach(([nx, ny]) => {
        const x = b.x + b.w * nx, y = b.y + b.h * ny;
        ctx.globalAlpha = 0.4;
        ctx.setLineDash([3 * u, 4 * u]);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx + (nx < 0.5 ? -b.w * 0.2 : b.w * 0.2), cy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.95;
        ctx.beginPath(); ctx.arc(x, y, 4.2 * u, 0, 7); ctx.fill();
      });
      break;
    }
    case "sync": {
      const cw = Math.min(b.w * 0.26, b.h * 0.8), ch = cw * 1.05;
      ctx.globalAlpha = 0.95;
      cylinder(ctx, b.x + cw / 2 + b.w * 0.02, cy - ch / 2, cw, ch, u);
      cylinder(ctx, b.x + b.w - cw / 2 - b.w * 0.02, cy - ch / 2, cw, ch, u);
      const mx = cx, ar = Math.min(b.w * 0.16, b.h * 0.3);
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(mx, cy, ar, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      arrowHead(ctx, mx + Math.cos(Math.PI * 1.9) * ar, cy + Math.sin(Math.PI * 1.9) * ar, Math.PI * 1.9 + Math.PI / 2, 6 * u);
      ctx.beginPath(); ctx.arc(mx, cy, ar, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
      arrowHead(ctx, mx + Math.cos(Math.PI * 0.9) * ar, cy + Math.sin(Math.PI * 0.9) * ar, Math.PI * 0.9 + Math.PI / 2, 6 * u);
      break;
    }
    case "storage": {
      const w = Math.min(b.w * 0.8, b.h * 1.5), h = w * 0.58;
      const x = cx - w / 2, y = cy - h / 2 - 3 * u;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.22, y + h);
      ctx.bezierCurveTo(x - w * 0.06, y + h, x - w * 0.04, y + h * 0.42, x + w * 0.24, y + h * 0.46);
      ctx.bezierCurveTo(x + w * 0.24, y - h * 0.08, x + w * 0.66, y - h * 0.1, x + w * 0.7, y + h * 0.36);
      ctx.bezierCurveTo(x + w * 1.04, y + h * 0.26, x + w * 1.08, y + h, x + w * 0.78, y + h);
      ctx.closePath(); ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.moveTo(cx, y + h * 0.82); ctx.lineTo(cx, y + h * 0.3); ctx.stroke();
      arrowHead(ctx, cx, y + h * 0.28, -Math.PI / 2, 7 * u);
      ctx.globalAlpha = 0.45;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(cx + i * 12 * u, y + h + 12 * u, 2.6 * u, 0, 7); ctx.fill(); }
      break;
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/*  Tile painter                                                       */
/* ------------------------------------------------------------------ */

/** Pixel size of a tile's canvas for a given maximum texture edge. */
export function tileSize(aspect: number, maxEdge: number): { w: number; h: number } {
  return aspect >= 1
    ? { w: maxEdge, h: Math.round(maxEdge / aspect) }
    : { w: Math.round(maxEdge * aspect), h: maxEdge };
}

export function paintTile(canvas: HTMLCanvasElement, spec: TileSpec, logoImg?: HTMLImageElement | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const u = Math.min(W, H) / 300;
  const pad = 22 * u;
  const rnd = mulberry(hashStr(spec.id));
  ctx.clearRect(0, 0, W, H);
  ctx.save();

  const R = 15 * u;
  roundRect(ctx, 0, 0, W, H, R);
  ctx.clip();

  // body
  const g = ctx.createLinearGradient(0, 0, W * 0.8, H);
  g.addColorStop(0, "#1a1d23");
  g.addColorStop(1, "#0b0c0f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // restrained brand glow
  const brandHex = spec.kind === "brand" && spec.brand ? BRAND_MARKS[spec.brand]?.hex : spec.accent ?? "#8fb4ff";
  const glow = ctx.createRadialGradient(W * 0.18, H * 0.16, 0, W * 0.18, H * 0.16, Math.max(W, H) * 0.7);
  glow.addColorStop(0, rgba(brandHex || "#8fb4ff", 0.26));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // faint connection motif (top-right)
  {
    const mw = Math.min(W * 0.4, 130 * u), mh = Math.min(H * 0.3, 80 * u);
    const mx = W - pad - mw, my = pad;
    const pts: [number, number][] = [];
    for (let i = 0; i < 5; i++) pts.push([mx + rnd() * mw, my + rnd() * mh]);
    ctx.strokeStyle = "rgba(255,255,255,0.07)"; ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    pts.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 2.4 * u, 0, 7); ctx.fill(); });
  }

  // hero area
  const heroH = H * (spec.aspect > 1.2 ? 0.52 : spec.aspect < 0.9 ? 0.5 : 0.5);
  if (spec.kind === "concept" && spec.concept) {
    drawConcept(ctx, spec.concept, { x: pad, y: pad + 4 * u, w: W - pad * 2, h: heroH - 4 * u }, u);
  } else if (spec.kind === "brand" && spec.brand) {
    const L = Math.min(heroH * 0.92, W * 0.5, 112 * u);
    if (logoImg) {
      const k = Math.min(L / logoImg.width, L / logoImg.height);
      ctx.drawImage(logoImg, pad, pad, logoImg.width * k, logoImg.height * k);
    } else {
      const mark = BRAND_MARKS[spec.brand];
      let col = mark.hex;
      if (luminance(col) < 0.28) col = "#e9ecef";
      ctx.save();
      ctx.translate(pad, pad);
      ctx.scale(L / 24, L / 24);
      ctx.fillStyle = col;
      ctx.fill(new Path2D(mark.path));
      ctx.restore();
    }
  } else {
    // wordmark tile – no invented logo, just clean type + a neutral lattice motif
    ctx.fillStyle = spec.accent ?? "#8fb4ff";
    const n = 3, s = 7 * u, gp = 5 * u;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      ctx.globalAlpha = 0.25 + 0.75 * ((i + j) % 3 === 0 ? 1 : 0.35);
      roundRect(ctx, pad + i * (s + gp), pad + j * (s + gp), s, s, 1.6 * u); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // labels
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.font = `600 ${11.5 * u}px ${FONT}`;
  setSpacing(ctx, 1.9 * u);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  const nameSize = 27 * u;
  const maxW = W - pad * 2;
  ctx.fillText(spec.category, pad, H - pad - nameSize - 10 * u);
  setSpacing(ctx, -0.3 * u);
  let fs = nameSize;
  ctx.font = `700 ${fs}px ${FONT}`;
  while (ctx.measureText(spec.name).width > maxW && fs > 11 * u) { fs -= 0.6 * u; ctx.font = `700 ${fs}px ${FONT}`; }
  if (ctx.measureText(spec.name).width > maxW) {
    // Two-line fallback for long names on narrow portrait tiles
    const words = spec.name.split(" ");
    const mid = Math.ceil(words.length / 2);
    ctx.font = `700 ${nameSize * 0.82}px ${FONT}`;
    ctx.fillStyle = "#f2f4f7";
    ctx.fillText(words.slice(0, mid).join(" "), pad, H - pad - nameSize * 0.9);
    ctx.fillText(words.slice(mid).join(" "), pad, H - pad + 2 * u);
  } else {
    ctx.fillStyle = "#f2f4f7";
    ctx.fillText(spec.name, pad, H - pad);
  }
  setSpacing(ctx, 0);
  ctx.restore();

  // border (drawn after restore so the clip doesn't cut it)
  ctx.save();
  roundRect(ctx, u, u, W - 2 * u, H - 2 * u, R - u);
  ctx.lineWidth = 2 * u;
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "rgba(255,255,255,0.20)");
  bg.addColorStop(0.45, "rgba(255,255,255,0.07)");
  bg.addColorStop(1, "rgba(255,255,255,0.12)");
  ctx.strokeStyle = bg;
  ctx.stroke();
  ctx.restore();
}

/** Loads an optional logo override. Resolves null on any failure so callers keep the drawn tile. */
export function loadLogo(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img.width > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
