import * as THREE from "three";
import { BACKGROUND_FRAG, CARD_FRAG, CARD_VERT, HOLE_FRAG, HOLE_VERT } from "./shaders";
import { DEFAULT_TILES, loadLogo, paintTile, tileSize, type TileSpec } from "./tiles";

/* ===================================================================
 *  ArcticShift vortex engine
 *  ------------------------------------------------------------------
 *  Every card owns a persistent state machine:
 *
 *    A  entry   – critically-damped glide from beyond the viewport onto its lane,
 *                 opacity/scale ramp from zero while it crosses the screen edge.
 *    B  orbit   – clockwise travel on an elliptical lane (shared lane phase ⇒ even
 *                 angular spacing), gentle breathing, individual spin and tilt.
 *    C  infall  – gravity ramps in smoothly (smoothstep), the radial acceleration
 *                 grows as ~1/r², angular velocity rises as (r_lane/r)^k, the card
 *                 spins up, shrinks, darkens and is swallowed under the event horizon.
 *
 *  Angles are stored RELATIVE to their lane's phase, so entry + orbit keep the
 *  lane's equal spacing exactly; only infall perturbs it (and then the card is leaving).
 * =================================================================== */

const D = 1000; // camera distance (world units == CSS px at z = 0)

interface LaneConfig {
  r: number; // lane radius, 1 = viewport half-height (ellipse touches the edges at r = 1)
  count: number;
  size: number; // card area multiplier
  z: number; // depth (parallax only – on-screen layout is perspective-corrected)
  omega: number; // clockwise angular velocity in rad/s
  blur: number; // mip bias
  bright: number;
  orbit: [number, number]; // seconds spent on the orbit stage
}

const LANES: LaneConfig[] = [
  { r: 0.86, count: 10, size: 1.3, z: 230, omega: 0.13, blur: 0.9, bright: 1.05, orbit: [9, 15] },
  { r: 0.73, count: 9, size: 0.95, z: 0, omega: 0.17, blur: 0.3, bright: 1.12, orbit: [8, 13] },
  { r: 0.60, count: 8, size: 0.68, z: -210, omega: 0.215, blur: 0.0, bright: 1.12, orbit: [7, 11] },
];

// Physics tuning
const RAMP = 3.0; // seconds for gravity to fade in (smooth orbit → spiral transition)
const GRAV = 0.045;
const DRAG = 0.5;
const OMEGA_EXP = 2.3; // angular velocity ∝ (r_lane / r)^exp inside the lane
const SETTLE_A = 0.95; // natural frequency of the entry glide
const SETTLE_B = 1.4; // natural frequency while holding the orbit

const smooth = (x: number) => {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  return x * x * (3 - 2 * x);
};
const smoothstep = (a: number, b: number, x: number) => smooth((x - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

interface Lane {
  cfg: LaneConfig;
  phase: number; // radians; clockwise motion = decreasing
  offset: number;
}

interface Card {
  lane: Lane;
  slot: number;
  slotCount: number;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  stage: 0 | 1 | 2 | 3; // entry, orbit, infall, resting
  tile: number;
  aspect: number;
  area: number;
  age: number;
  tOrbit: number;
  tC: number;
  rest: number;
  r: number;
  vr: number;
  rel: number;
  laneR: number;
  spawnR: number;
  orbitT: number;
  rot0: number;
  rotExtra: number;
  selfSpin: number;
  tiltX: number;
  tiltY: number;
  ph: number;
  zJit: number;
}

export interface VortexOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  /** Element whose bounding box (title + tagline) is kept clear of cards. */
  titleBlock?: HTMLElement | null;
  tiles?: TileSpec[];
  reducedMotion?: boolean;
}

export class VortexEngine {
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private titleBlock: HTMLElement | null;
  private tiles: TileSpec[];
  private reduced: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 10, 4000);
  private geo = new THREE.PlaneGeometry(1, 1);
  private quadGeo = new THREE.PlaneGeometry(2, 2); // clip-space full-screen quad for the hole pass
  private backgroundMat: THREE.ShaderMaterial;
  private backgroundMesh: THREE.Mesh;
  private holeMat: THREE.ShaderMaterial;
  private holeMesh: THREE.Mesh;
  private textures: THREE.CanvasTexture[] = [];
  private canvases: HTMLCanvasElement[] = [];
  private lanes: Lane[] = [];
  private cards: Card[] = [];
  private deck: number[] = [];
  private inUse: number[] = [];

  private uHalf = { value: new THREE.Vector2(1, 1) };
  private uTitle = { value: new THREE.Vector3(200, 60, 60) };
  private uD = { value: D };

  // viewport
  private W = 1;
  private H = 1;
  private A = 1; // half width
  private B = 1; // half height
  private dpr = 1;
  private maxDpr = 2;
  private baseH = 150;
  private rh = 0.26;
  private rKill = 0.27;
  private rFade = 0.8;
  private countScale = 1;
  private wasNarrow = false;

  // interaction
  private par = new THREE.Vector2();
  private parTarget = new THREE.Vector2();
  private boost = 0;
  private dragging = false;
  private lastPointer = new THREE.Vector2();
  private spin = 0; // drives the shader's clockwise motion

  private raf = 0;
  private running = false;
  private visible = true;
  private last = 0;
  private slowFrames = 0;
  private frames = 0;
  private disposed = false;
  private ro: ResizeObserver;
  private io?: IntersectionObserver;
  private cleanups: Array<() => void> = [];
  private seed = 1337;

  constructor(opts: VortexOptions) {
    this.canvas = opts.canvas;
    this.container = opts.container;
    this.titleBlock = opts.titleBlock ?? null;
    this.tiles = opts.tiles?.length ? opts.tiles : DEFAULT_TILES;
    this.reduced = !!opts.reducedMotion;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x030303, 1);
    this.renderer.sortObjects = true;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = this.maxDpr;

    this.camera.position.set(0, 0, D);

    this.backgroundMat = new THREE.ShaderMaterial({
      vertexShader: HOLE_VERT,
      fragmentShader: BACKGROUND_FRAG,
      uniforms: {
        uRes: { value: new THREE.Vector2(1, 1) },
        uRH: { value: this.rh },
      },
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    this.backgroundMesh = new THREE.Mesh(this.quadGeo, this.backgroundMat);
    this.backgroundMesh.frustumCulled = false;
    this.backgroundMesh.renderOrder = -10000;
    this.scene.add(this.backgroundMesh);

    this.holeMat = new THREE.ShaderMaterial({
      vertexShader: HOLE_VERT,
      fragmentShader: HOLE_FRAG,
      uniforms: {
        uRes: { value: new THREE.Vector2(1, 1) },
        uB: { value: 1 },
        uRH: { value: this.rh },
        uSpin: { value: 0 },
        uCalm: { value: 1 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.holeMesh = new THREE.Mesh(this.quadGeo, this.holeMat);
    this.holeMesh.frustumCulled = false;
    this.holeMesh.renderOrder = 10000;
    // Keep the existing orbital/card physics, but hide the black-hole visual pass.
    this.holeMesh.visible = false;
    this.scene.add(this.holeMesh);

    this.buildTextures();
    this.lanes = LANES.map((cfg, i) => ({ cfg, phase: 0, offset: i * 1.7 }));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.container);
    if (this.titleBlock) this.ro.observe(this.titleBlock);
    this.resize(true);
    this.bindEvents();

    if (this.reduced) this.renderFrame();
  }

  /* ------------------------------ setup ------------------------------ */

  private rand(): number {
    // deterministic mulberry32 so spacing/composition is reproducible
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private buildTextures() {
    const narrow = window.innerWidth < 700;
    const maxEdge = narrow ? 448 : 640;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.tiles.forEach((spec) => {
      const { w, h } = tileSize(spec.aspect, maxEdge);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      try {
        paintTile(c, spec);
      } catch (e) {
        console.warn("[ArcticShiftVortex] tile paint failed", spec.id, e);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      tex.colorSpace = THREE.NoColorSpace; // values go straight to the framebuffer, same as canvas colours
      this.canvases.push(c);
      this.textures.push(tex);

      if (spec.logoUrl) {
        loadLogo(spec.logoUrl).then((img) => {
          if (!img || this.disposed) return;
          paintTile(c, spec, img);
          tex.needsUpdate = true;
        });
      }
    });
    this.deck = this.shuffle(this.tiles.map((_, i) => i));
    this.inUse = this.tiles.map(() => 0);
  }

  private shuffle(a: number[]): number[] {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }

  private nextTile(): number {
    // prefer a tile that isn't currently on screen; otherwise the least used
    for (let n = 0; n < this.deck.length; n++) {
      const idx = this.deck.shift()!;
      this.deck.push(idx);
      if (this.inUse[idx] === 0) return idx;
    }
    let best = 0;
    for (let i = 1; i < this.inUse.length; i++) if (this.inUse[i] < this.inUse[best]) best = i;
    return best;
  }

  private makeCardMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: CARD_VERT,
      fragmentShader: CARD_FRAG,
      uniforms: {
        uMap: { value: this.textures[0] },
        uAlpha: { value: 0 },
        uBright: { value: 1 },
        uBlur: { value: 0 },
        uHalf: this.uHalf,
        uTitle: this.uTitle,
        uD: this.uD,
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private disposeCards() {
    this.cards.forEach((c) => {
      this.scene.remove(c.mesh);
      c.mat.dispose();
    });
    this.cards = [];
    this.inUse = this.tiles.map(() => 0);
  }

  private rebuildCards() {
    this.disposeCards();
    const narrow = this.W < 700;
    this.lanes.forEach((lane, li) => {
      const n = Math.max(3, Math.round(lane.cfg.count * this.countScale * (narrow ? 0.62 : 1)));
      const golden = 0.6180339887;
      for (let k = 0; k < n; k++) {
        const mat = this.makeCardMaterial();
        const mesh = new THREE.Mesh(this.geo, mat);
        mesh.frustumCulled = false;
        mesh.visible = false;
        this.scene.add(mesh);
        const card = {
          lane,
          slot: k,
          slotCount: n,
          mesh,
          mat,
          stage: 3,
          tile: 0,
          aspect: 1,
          area: 1,
          age: 0,
          tOrbit: 0,
          tC: 0,
          rest: 0,
          r: 2,
          vr: 0,
          rel: 0,
          laneR: lane.cfg.r,
          spawnR: 2,
          orbitT: 10,
          rot0: 0,
          rotExtra: 0,
          selfSpin: 0,
          tiltX: 0,
          tiltY: 0,
          ph: 0,
          zJit: 0,
        } as Card;
        this.cards.push(card);
        // stagger the stages with a low-discrepancy sequence so neighbours never share a phase
        const frac = (k * golden + li * 0.31) % 1;
        this.spawn(card);
        const cycle = 6 + (lane.cfg.orbit[0] + lane.cfg.orbit[1]) / 2 + 8;
        this.advanceBy(card, frac * cycle);
      }
    });
  }

  private advanceBy(card: Card, seconds: number) {
    const step = 0.1;
    let t = 0;
    while (t < seconds) {
      const dt = Math.min(step, seconds - t);
      this.stepCard(card, dt, 1);
      t += dt;
    }
    this.place(card);
  }

  /* ------------------------------ lifecycle ------------------------------ */

  private spawn(c: Card) {
    const lane = c.lane;
    const cfg = lane.cfg;
    if (c.tile !== undefined && c.stage !== 3) this.inUse[c.tile] = Math.max(0, this.inUse[c.tile] - 1);
    c.tile = this.nextTile();
    this.inUse[c.tile]++;
    const spec = this.tiles[c.tile];
    c.aspect = spec.aspect;
    c.mat.uniforms.uMap.value = this.textures[c.tile];

    const spacing = (Math.PI * 2) / c.slotCount;
    c.rel = lane.offset + c.slot * spacing + (this.rand() - 0.5) * spacing * 0.28;
    c.laneR = cfg.r * (0.95 + this.rand() * 0.1);
    c.area = cfg.size * (0.9 + this.rand() * 0.22);
    c.zJit = (this.rand() - 0.5) * 90;
    c.orbitT = lerp(cfg.orbit[0], cfg.orbit[1], this.rand());
    c.rot0 = (this.rand() - 0.5) * 1.0;
    c.selfSpin = (this.rand() - 0.5) * 0.06;
    c.tiltX = (this.rand() - 0.5) * 0.6;
    c.tiltY = (this.rand() - 0.5) * 0.6;
    c.ph = this.rand() * 6.283;
    c.rotExtra = 0;
    c.age = 0;
    c.tOrbit = 0;
    c.tC = 0;
    c.vr = 0;
    c.stage = 0;

    // entry radius – guaranteed to start outside the viewport at this card's angle
    const th = lane.phase + c.rel;
    const { hw, hh } = this.halfSize(c);
    const cs = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
    const rx = cs > 1e-3 ? (1 + (hw * 1.5) / this.A) / cs : 9;
    const ry = sn > 1e-3 ? (1 + (hh * 1.5) / this.B) / sn : 9;
    const rs = Math.min(rx, ry) * 1.04;
    c.spawnR = Math.max(rs, c.laneR + 0.36);
    c.r = c.spawnR;
    c.mesh.renderOrder = Math.round(cfg.z + c.zJit + 1000);
  }

  private halfSize(c: Card) {
    const area = this.baseH * this.baseH * c.area * c.area;
    const w = Math.sqrt(area * c.aspect);
    const h = Math.sqrt(area / c.aspect);
    return { w, h, hw: w / 2, hh: h / 2 };
  }

  private stepCard(c: Card, dt: number, m: number) {
    if (c.stage === 3) {
      c.rest -= dt;
      if (c.rest <= 0) this.spawn(c);
      return;
    }
    const lane = c.lane;
    c.age += dt;

    const prog = clamp((c.spawnR - c.r) / (c.spawnR - c.laneR), 0, 1);
    if (c.stage === 0) {
      if (prog > 0.93) { c.stage = 1; c.tOrbit = 0; }
    } else if (c.stage === 1) {
      c.tOrbit += dt;
      if (c.tOrbit > c.orbitT) { c.stage = 2; c.tC = 0; }
    } else {
      c.tC += dt;
    }

    // --- radial dynamics: spring holds the lane, gravity (1/r²) ramps in smoothly ---
    const p = c.stage === 2 ? smooth(c.tC / RAMP) : 0;
    const wn = c.stage === 0 ? SETTLE_A : SETTLE_B;
    const target = c.laneR + 0.018 * Math.sin(c.age * 0.45 + c.ph);
    // sub-step for stability when dt is large
    const n = Math.ceil(dt / (1 / 60));
    const h = dt / n;
    let vr = c.vr, r = c.r;
    for (let i = 0; i < n; i++) {
      const rr2 = Math.max(r, this.rKill * 0.8);
      let a = (wn * wn * (target - r) - 2 * wn * vr) * (1 - p);
      a += -p * GRAV * Math.pow(c.laneR / rr2, 2) - p * DRAG * vr;
      vr += a * h;
      r += vr * h;
    }
    c.vr = vr;
    c.r = r;

    // --- angular dynamics: lane speed, accelerating as the radius shrinks ---
    const fac = Math.pow(Math.max(1, (c.laneR * 0.96) / Math.max(c.r, this.rKill)), OMEGA_EXP);
    const extra = (fac - 1) * lane.cfg.omega * m;
    c.rel -= extra * dt; // clockwise
    c.rotExtra += extra * 0.85 * dt;

    if (c.r <= this.rKill) {
      c.stage = 3;
      c.rest = 0.4 + this.rand() * 1.6;
      c.mesh.visible = false;
      this.inUse[c.tile] = Math.max(0, this.inUse[c.tile] - 1);
    }
  }

  /* ------------------------------ placement ------------------------------ */

  private place(c: Card) {
    if (c.stage === 3) { c.mesh.visible = false; return; }
    const lane = c.lane;
    const th = lane.phase + c.rel;
    const r = c.r;
    const e = lerp(1, this.A / this.B, smoothstep(0.25, 0.7, r));
    let x = r * this.B * e * Math.cos(th);
    let y = r * this.B * Math.sin(th);

    const z = lane.cfg.z + c.zJit;
    // depth parallax (screen-space shift that depends on depth only)
    x += this.par.x * (z / 300);
    y += this.par.y * (z / 300);
    const k = (D - z) / D;

    const prog = clamp((c.spawnR - c.r) / (c.spawnR - c.laneR), 0, 1);
    const aIn = c.stage === 0 ? smoothstep(0.3, 0.88, prog) : 1;
    const f = smoothstep(this.rKill, this.rFade, r);
    const aOut = Math.pow(f, 0.42);
    const sIn = 0.8 + 0.2 * aIn;
    const sOut = 0.22 + 0.78 * Math.pow(f, 0.55);

    const { w, h } = this.halfSize(c);
    const s = sIn * sOut;
    c.mesh.visible = aIn * aOut > 0.002;
    c.mesh.position.set(x * k, y * k, z);
    c.mesh.scale.set(w * s * k, h * s * k, 1);
    const rotZ = c.rot0 + 0.3 * th + c.rotExtra + c.selfSpin * c.age;
    c.mesh.rotation.set(
      c.tiltX + 0.1 * Math.sin(c.age * 0.3 + c.ph),
      c.tiltY + 0.1 * Math.cos(c.age * 0.27 + c.ph),
      rotZ,
    );

    const cfg = lane.cfg;
    const u = c.mat.uniforms;
    u.uAlpha.value = aIn * aOut;
    u.uBright.value = cfg.bright * (0.9 + 0.1 * f);
    u.uBlur.value = cfg.blur + (1 - f) * 0.22;
  }

  /* ------------------------------ frame loop ------------------------------ */

  private update(dt: number) {
    const m = this.reduced ? 0 : 1 + clamp(this.boost, -0.85, 2.6);
    this.boost *= Math.exp(-dt / 2.2);
    if (Math.abs(this.boost) < 1e-3) this.boost = 0;

    this.lanes.forEach((l) => (l.phase -= l.cfg.omega * m * dt)); // clockwise
    this.spin += dt * m;

    this.par.lerp(this.parTarget, 1 - Math.exp(-dt * 3));

    for (const c of this.cards) {
      this.stepCard(c, dt, m);
      this.place(c);
    }
    this.holeMat.uniforms.uSpin.value = this.spin;
  }

  private renderFrame() {
    this.renderer.render(this.scene, this.camera);
  }

  private loop = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016); // delta time, clamped after tab switches
    this.last = now;
    this.update(dt);
    this.renderFrame();

    // adaptive resolution: if we're consistently slow, shed pixels
    this.frames++;
    if (dt > 1 / 38) this.slowFrames++;
    if (this.frames >= 90) {
      if (this.slowFrames > 55 && this.dpr > 1) {
        this.dpr = Math.max(1, this.dpr - 0.25);
        this.applySize();
      }
      this.frames = 0;
      this.slowFrames = 0;
    }
  };

  /** Dev/test hook: advance the simulation by `seconds` in fixed steps and render once. */
  debugAdvance(seconds: number, step = 1 / 30) {
    for (let t = 0; t < seconds; t += step) this.update(step);
    this.renderFrame();
  }

  /** Dev/test hook: snapshot of every card (stage, radius, screen position, opacity). */
  debugSnapshot() {
    return this.cards.map((c) => ({
      lane: LANES.indexOf(c.lane.cfg), stage: c.stage, r: +c.r.toFixed(3),
      x: Math.round(c.mesh.position.x), y: Math.round(c.mesh.position.y),
      a: +(c.mat.uniforms.uAlpha.value as number).toFixed(2), tile: this.tiles[c.tile]?.id,
    }));
  }

  start() {
    if (this.reduced || this.running || this.disposed) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /* ------------------------------ layout ------------------------------ */

  private resize(force = false) {
    const rect = this.container.getBoundingClientRect();
    const W = Math.max(1, Math.round(rect.width));
    const H = Math.max(1, Math.round(rect.height));
    if (!force && W === this.W && H === this.H && !this.titleChanged()) return;
    this.W = W;
    this.H = H;
    this.A = W / 2;
    this.B = H / 2;
    this.applySize();
    this.layout();
    if (this.reduced) this.renderFrame();
  }

  private lastTitle = "";
  private titleChanged(): boolean {
    if (!this.titleBlock) return false;
    const r = this.titleBlock.getBoundingClientRect();
    const key = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (key !== this.lastTitle) { this.lastTitle = key; return true; }
    return false;
  }

  private applySize() {
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.camera.aspect = this.W / this.H;
    this.camera.fov = (2 * Math.atan(this.H / 2 / D) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
    const buf = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(buf);
    this.holeMat.uniforms.uRes.value.copy(buf);
    this.holeMat.uniforms.uB.value = (this.H / 2) * this.dpr;
    this.backgroundMat.uniforms.uRes.value.copy(buf);
    this.backgroundMat.uniforms.uRH.value = this.rh;
  }

  private layout() {
    const { W, H, A, B } = this;
    const narrow = W < 700;
    const S = Math.min(W, H);
    this.baseH = narrow ? Math.max(70, S * 0.3) : clamp(S * 0.185, 100, 280);
    this.uHalf.value.set(A, B);

    // event horizon size – tied to the title so the hole reads as sitting *behind* it
    const rhPx = 0.27 * Math.min(B, A * 1.15);
    this.rh = rhPx / B;
    this.holeMat.uniforms.uRH.value = this.rh;
    this.backgroundMat.uniforms.uRH.value = this.rh;
    this.rKill = this.rh * 1.02;
    // Begin the card fade closer to the horizon so cards stay readable longer.
    this.rFade = clamp(this.rh * 2.35, this.rKill + 0.12, 0.62);

    // title exclusion rect
    if (this.titleBlock) {
      const tr = this.titleBlock.getBoundingClientRect();
      this.uTitle.value.set(tr.width / 2 + 10, tr.height / 2 + 10, Math.max(40, tr.height * 0.9));
    }

    // card count adapts to aspect ratio, screen class and hardware
    const aspect = W / H;
    let cs = narrow ? 1 : clamp(aspect / 1.78, 0.9, 1.3);
    const cores = navigator.hardwareConcurrency || 8;
    if (cores <= 2) cs *= 0.8;
    const newScale = Math.round(cs * 20) / 20;
    const needRebuild = this.cards.length === 0 || newScale !== this.countScale || narrow !== this.wasNarrow;
    this.wasNarrow = narrow;
    this.countScale = newScale;
    if (needRebuild || this.cards.length === 0) this.rebuildCards();
    else this.cards.forEach((c) => this.place(c));
  }

  /* ------------------------------ interaction ------------------------------ */

  private bindEvents() {
    const el = this.container;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.parTarget.set(clamp(nx, -1, 1) * 26, clamp(-ny, -1, 1) * 18);
      if (this.dragging) {
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        const px = this.lastPointer.x - cx, py = this.lastPointer.y - cy;
        const qx = e.clientX - cx, qy = e.clientY - cy;
        const len = Math.hypot(px, py) * Math.hypot(qx, qy);
        if (len > 1) {
          // screen y is down, so a positive cross product is a clockwise sweep
          const ang = Math.atan2(px * qy - py * qx, px * qx + py * qy);
          this.boost = clamp(this.boost + ang * 1.1, -0.85, 2.6);
        }
        this.lastPointer.set(e.clientX, e.clientY);
      }
    };
    const onDown = (e: PointerEvent) => {
      this.dragging = true;
      this.lastPointer.set(e.clientX, e.clientY);
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    const onUp = (e: PointerEvent) => {
      this.dragging = false;
      try { el.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    };
    const onLeave = () => this.parTarget.set(0, 0);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    this.cleanups.push(() => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
    });

    const onVis = () => {
      if (document.hidden) this.stop();
      else if (this.visible) this.start();
    };
    document.addEventListener("visibilitychange", onVis);
    this.cleanups.push(() => document.removeEventListener("visibilitychange", onVis));

    this.io = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible && !document.hidden) this.start(); else this.stop();
    });
    this.io.observe(el);

    const onLost = (e: Event) => { e.preventDefault(); this.stop(); };
    const onRestored = () => { if (this.visible) this.start(); };
    this.canvas.addEventListener("webglcontextlost", onLost);
    this.canvas.addEventListener("webglcontextrestored", onRestored);
    this.cleanups.push(() => {
      this.canvas.removeEventListener("webglcontextlost", onLost);
      this.canvas.removeEventListener("webglcontextrestored", onRestored);
    });
  }

  /* ------------------------------ teardown ------------------------------ */

  dispose() {
    this.disposed = true;
    this.stop();
    this.ro.disconnect();
    this.io?.disconnect();
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    this.disposeCards();
    this.textures.forEach((t) => t.dispose());
    this.textures = [];
    this.canvases = [];
    this.geo.dispose();
    this.quadGeo.dispose();
    this.backgroundMat.dispose();
    this.holeMat.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
