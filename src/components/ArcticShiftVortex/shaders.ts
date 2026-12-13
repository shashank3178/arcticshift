/* ------------------------------------------------------------------ */
/*  Card tile shader                                                   */
/*  - mip-bias blur for atmospheric depth                              */
/*  - darkening near the viewport edge and near the singularity        */
/*  - soft exclusion around the title block so it is never covered     */
/* ------------------------------------------------------------------ */

export const CARD_VERT = /* glsl */ `
varying vec2 vUv;
varying vec2 vScreen;
uniform float uD;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  // Undo the perspective scale so vScreen is in on-screen pixels from the centre.
  vScreen = w.xy * (uD / (uD - w.z));
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const CARD_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uAlpha;
uniform float uBright;
uniform float uBlur;
uniform vec2  uHalf;     // half viewport in px
uniform vec3  uTitle;    // x,y = half-size of title block in px, z = feather in px
varying vec2 vUv;
varying vec2 vScreen;

void main() {
  vec4 t = texture2D(uMap, vUv, uBlur);
  vec3 col = t.rgb * uBright;

  // title exclusion (signed distance to a box)
  vec2 d = abs(vScreen) - uTitle.xy;
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float keep = smoothstep(0.0, uTitle.z, sd);

  // darken toward the viewport boundary (dark vignette baked into the tiles)
  float ed = max(abs(vScreen.x) / uHalf.x, abs(vScreen.y) / uHalf.y);
  col *= 1.0 - 0.24 * smoothstep(0.62, 1.18, ed);

  float a = t.a * uAlpha * keep;
  gl_FragColor = vec4(col, a);
}
`;

/* ------------------------------------------------------------------ */
/*  Black hole pass (full-screen, drawn ABOVE the cards)               */
/*  Output is premultiplied:  rgb = emitted light, a = absorption.     */
/*  Cards underneath are multiplied by (1 - a) and light is added, so  */
/*  tiles are visibly swallowed by the gravity well and the horizon.   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Subtle background lift around (not inside) the event horizon       */
/* ------------------------------------------------------------------ */

export const BACKGROUND_FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform float uRH;

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (uRes.y * 0.5);
  float r = length(p);

  // Keep the central horizon dark. Lift only the surrounding annulus,
  // then smoothly return to the original dark background farther out.
  float rise = smoothstep(uRH * 1.12, uRH * 2.15, r);
  float fall = 1.0 - smoothstep(uRH * 4.0, uRH * 6.0, r);
  float halo = rise * fall;
  vec3 base = vec3(0.012, 0.014, 0.020);
  vec3 lifted = vec3(0.045, 0.055, 0.078);
  gl_FragColor = vec4(mix(base, lifted, halo), 1.0);
}
`;

export const HOLE_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const HOLE_FRAG = /* glsl */ `
precision highp float;
uniform vec2  uRes;      // drawing-buffer size in px
uniform float uB;        // half viewport height in drawing-buffer px (unit length)
uniform float uRH;       // event-horizon radius in uB units
uniform float uSpin;     // accumulated, drag-modulated clockwise phase (seconds)
uniform float uCalm;     // 0..1 (0 = reduced motion style static render)

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = frag / uRes;
  vec2 p = (frag - 0.5 * uRes) / uB;      // y up, 1.0 = half viewport height
  float r = length(p);
  float rh = uRH;

  // ---- screen-edge vignette (dark, no colour) ------------------------
  vec2 vv = (uv - 0.5) * vec2(1.0, 1.0);
  float vig = smoothstep(0.38, 0.86, length(vv * vec2(1.05, 1.0)));

  // ---- gravity well: darkness that swallows tiles --------------------
  // Keep the event horizon fully dark, but soften the surrounding falloff so
  // orbiting cards remain readable for longer before crossing the horizon.
  float well = smoothstep(rh * 2.65, rh * 1.08, r);
  float hor  = 1.0 - smoothstep(rh * 0.985, rh * 1.0, r);   // inside the horizon
  float absorb = clamp(well * well * 0.68 + hor + vig * 0.5, 0.0, 1.0);

  vec3 light = vec3(0.0);

  if (r < rh * 8.0) {
    // ---- tilted accretion disk plane ---------------------------------
    float rot = -0.11;
    float cr = cos(rot), sr = sin(rot);
    vec2 pr = vec2(cr * p.x + sr * p.y, -sr * p.x + cr * p.y);
    float tilt = 0.30;
    vec2 q = vec2(pr.x, pr.y / tilt);
    float dq = length(q);
    float rd0 = rh * 1.34;
    float rd1 = rh * 3.5;

    // differential rotation with flow-map crossfade (no endless winding)
    float T = 16.0;
    float w = 0.36 * pow(rd0 / max(dq, rd0), 1.5);
    float acc = 0.0, wsum = 0.0;
    for (int k = 0; k < 2; k++) {
      float ph = fract(uSpin / T + 0.5 * float(k));
      float wt = 1.0 - abs(2.0 * ph - 1.0);
      float ang = ph * T * w;
      float ca = cos(ang), sa = sin(ang);
      vec2 s = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);   // pattern drifts clockwise
      float a2 = atan(s.y, s.x);
      float n = vnoise(vec3(cos(a2) * 2.4, sin(a2) * 2.4, dq * 16.0 + float(k) * 7.3)) * 0.6
              + vnoise(vec3(cos(a2) * 6.0, sin(a2) * 6.0, dq * 44.0 + float(k) * 3.1)) * 0.4;
      acc += n * wt; wsum += wt;
    }
    float n = acc / max(wsum, 1e-3);

    float rad = clamp((dq - rd0) / (rd1 - rd0), 0.0, 1.0);
    float band = smoothstep(rd0, rd0 + rh * 0.12, dq) * (1.0 - smoothstep(0.35, 1.0, rad));
    float inten = pow(1.0 - rad, 2.0);
    float streak = smoothstep(0.28, 0.88, n);
    float dopp = 1.0 + 0.5 * (-q.x / max(dq, 1e-3));          // approaching side is brighter
    float disk = band * inten * (0.14 + 0.86 * streak) * dopp;

    // the far side of the disk is hidden behind the horizon, the near side passes in front
    float front = smoothstep(0.02, -0.04, q.y);
    disk *= mix(1.0 - hor, 1.0, front);

    vec3 cool = vec3(0.46, 0.58, 0.86);
    vec3 hot  = vec3(0.95, 0.97, 1.0);
    light += mix(cool, hot, clamp(streak * inten * 1.6, 0.0, 1.0)) * disk * 0.85;

    // ---- lensed halo: the back of the disk bent over the horizon ------
    float rl = rh * 1.10;
    // swirl clockwise: sample a rotated angle
    float ca2 = cos(uSpin * 0.55), sa2 = sin(uSpin * 0.55);
    vec2 pw = vec2(ca2 * p.x - sa2 * p.y, sa2 * p.x + ca2 * p.y);
    float aw = atan(pw.y, pw.x);
    float sw = vnoise(vec3(cos(aw) * 3.2, sin(aw) * 3.2, r * 26.0));
    float ring = exp(-pow((r - rl) / (rh * 0.085), 2.0));
    float top = 0.35 + 0.65 * smoothstep(-0.35, 0.85, p.y / max(r, 1e-3));
    light += vec3(0.82, 0.9, 1.0) * ring * top * (0.45 + 0.55 * sw) * 0.55;
    float halo = exp(-(r - rl) / (rh * 0.45)) * step(rl, r);
    light += vec3(0.36, 0.5, 0.82) * halo * top * 0.07;

    // ---- event horizon rim ------------------------------------------
    float rim = exp(-pow((r - rh) / (rh * 0.022), 2.0));
    light += vec3(0.9, 0.95, 1.0) * rim * 0.26;
  }

  // ---- spiral gravity arms + light trails (very faint) ----------------
  if (r < 1.5 && r > rh * 1.1) {
    float lr = log(max(r, 0.04));
    float aP = atan(p.y, p.x);
    // trailing arms: phi - a*ln(r) = const  → inner matter leads, outer lags (clockwise)
    float arm = 0.5 + 0.5 * cos(3.0 * (aP - 1.7 * lr) + uSpin * 0.26);
    float trail = pow(0.5 + 0.5 * cos(13.0 * (aP - 1.7 * lr) + uSpin * 0.52
                      + 2.0 * vnoise(vec3(cos(aP) * 1.5, sin(aP) * 1.5, lr * 3.0))), 18.0);
    float m = smoothstep(rh * 1.25, rh * 3.2, r) * (1.0 - smoothstep(0.75, 1.5, r));
    light += vec3(0.5, 0.6, 0.85) * (arm * 0.014 + trail * 0.04) * m;
  }

  // tiny dither to avoid banding in the dark gradients
  light += (hash(vec3(frag, 1.0)) - 0.5) / 255.0;

  gl_FragColor = vec4(max(light, 0.0), absorb);
}
`;
