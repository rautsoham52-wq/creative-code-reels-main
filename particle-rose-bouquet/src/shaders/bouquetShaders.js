// GPU side of the bouquet. Every particle remembers which petal/leaf/stem it belongs to and where
// on it; the shaders rebuild that surface each frame (bud -> bloom, wind), then draw a tiny round dot.

const common = /* glsl */ `
  uniform float uT, uWind, uSize, uPxScale;
  uniform vec3 uDomeC;

  float easeOut(float x) { return 1.0 - pow(1.0 - x, 3.0); }

  // occasional stronger breeze on top of the steady one
  float gust(float t) { return 1.0 + 1.3 * pow(0.5 + 0.5 * sin(t * 0.23 + 1.3), 8.0) + 0.35 * pow(0.5 + 0.5 * sin(t * 0.61 + 4.0), 6.0); }

  // layered sines = smooth pseudo-noise; each rose has its own phase, so they sway out of step
  vec3 windOffset(float id, float t) {
    float x = sin(t * 0.83 + id * 1.37) * 0.55 + sin(t * 1.71 + id * 0.53) * 0.22 + sin(t * 0.31 + id * 2.1) * 0.35 + sin(t * 2.9 + id) * 0.05;
    float z = sin(t * 0.67 + id * 0.91 + 1.0) * 0.45 + sin(t * 1.43 + id * 1.9) * 0.18 + sin(t * 0.27 + id * 0.7) * 0.25;
    return vec3(x, 0.12 * x * z - 0.05 * abs(x), z) * 0.055 * gust(t);
  }

  // buds start deeper inside the bouquet and move out to their places as they grow
  vec3 headNow(vec3 head, float appear, float t) {
    float k = smoothstep(0.0, 1.0, clamp((t - appear) / 7.5, 0.0, 1.0));
    return mix(uDomeC + (head - uDomeC) * 0.5, head, k);
  }
`

/* ------------------------------------------------------------------ roses */
export const roseVertex = common + /* glsl */ `
  attribute vec4 aRoseA, aRoseB, aRoseT, aPetal, aPetal2, aUV;
  varying vec3 vColor;

  float shapeP(float u) { float x = 2.0 * pow(u, 1.3) - 1.0; return sqrt(max(0.0, 1.0 - pow(abs(x), 2.4))); }
  float shapeS(float u) { return pow(max(0.0, sin(3.14159265 * pow(u, 0.5))), 1.2) * (1.0 - 0.35 * u); }

  // parametric petal guide (axis = +y): centre line in the radial plane, wrapped around the axis,
  // cupped across its width, with rims that roll outward as it opens
  vec3 petal(float u, float v, float theta, float r0, float L, float W, float phi, float bend, float wrap, float cup, float roll, float sep) {
    float rho = 0.0, y = 0.0;
    float du = u / 6.0;
    for (int i = 0; i < 6; i++) {
      float s = (float(i) + 0.5) * du;
      float a = phi + bend * pow(s, 1.5);
      rho += sin(a) * L * du;
      y += cos(a) * L * du;
    }
    float aU = phi + bend * pow(u, 1.5);
    rho += r0;
    float w = W * (sep > 0.5 ? shapeS(u) : shapeP(u));
    float Rw = max(rho, 0.04) / max(wrap, 0.05);
    float al = clamp(v * w / Rw, -2.9, 2.9);
    float ang = theta + al;
    vec2 ec = vec2(cos(ang), sin(ang));
    float off = cup * w * v * v * (0.4 + 0.6 * u) - roll * w * (smoothstep(0.45, 1.0, u) * pow(abs(v), 2.5) + 0.45 * smoothstep(0.8, 1.0, u));
    return vec3(cos(theta) * (rho - Rw) + ec.x * Rw - cos(aU) * ec.x * off,
                y + sin(aU) * off,
                sin(theta) * (rho - Rw) + ec.y * Rw - cos(aU) * ec.y * off);
  }

  vec3 redRamp(float x) {
    x = clamp(x, 0.0, 1.0);
    vec3 c0 = vec3(0.16, 0.01, 0.03);   // deep burgundy
    vec3 c1 = vec3(0.34, 0.02, 0.06);   // dark crimson
    vec3 c2 = vec3(0.55, 0.04, 0.09);   // ruby
    vec3 c3 = vec3(0.74, 0.07, 0.12);   // rose red
    vec3 c4 = vec3(0.86, 0.1, 0.13);    // cherry
    vec3 c5 = vec3(0.98, 0.27, 0.25);   // soft scarlet highlight
    if (x < 0.2) return mix(c0, c1, x / 0.2);
    if (x < 0.42) return mix(c1, c2, (x - 0.2) / 0.22);
    if (x < 0.64) return mix(c2, c3, (x - 0.42) / 0.22);
    if (x < 0.84) return mix(c3, c4, (x - 0.64) / 0.2);
    return mix(c4, c5, (x - 0.84) / 0.16);
  }

  void main() {
    float id = aPetal2.w, type = aPetal2.z;
    float appear = aRoseT.x, bloomT = aRoseT.y, dur = aRoseT.z, fin = aRoseT.w;
    float t = uT;

    // particles gather into the rose over ~3 s
    float asmb = clamp((t - appear - aUV.z * 1.6) / 1.1, 0.0, 1.0);
    if (asmb <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec3(0.0); return; }

    float grow = clamp((t - appear) / max(2.0, bloomT - appear), 0.0, 1.0);
    float scale = aRoseA.w * mix(0.32, 1.0, 1.0 - pow(1.0 - grow, 2.0));
    float bp = clamp((t - bloomT) / dur, 0.0, 1.0);
    float bloom = fin * (0.5 - 0.5 * cos(3.14159265 * bp));
    bloom += 0.012 * fin * sin(t * 0.9 + id * 1.7) * smoothstep(24.0, 28.0, t);
    float gw = uWind * gust(t);

    float k = aPetal.y, u = aUV.x, v = aUV.y;
    const float D = 0.01745329;
    vec3 l, lu, lv;
    float dv = v > 0.9 ? -0.05 : 0.05;
    if (type < 1.5) {
      float phi, bend, wrap, cup, roll, sep = type;
      if (type < 0.5) {
        // outer petals open first, middle next, inner ones last
        float b = clamp((bloom - (1.0 - k) * 0.42) / 0.58, 0.0, 1.0);
        float e = b * b * (3.0 - 2.0 * b);
        float flutter = gw * (0.012 + 0.07 * k * u * u) * sin(t * 2.6 + aUV.w * 0.6 + k * 9.0 + id);
        phi = mix(3.0 + 12.0 * k, 12.0 + 64.0 * pow(k, 1.3) + aPetal2.y, e) * D + flutter;
        bend = mix(-(10.0 + 44.0 * k), -14.0 + 52.0 * k, e) * D;
        wrap = mix(1.0, 0.95 - 0.7 * k, e);
        cup = mix(1.0, 0.95 - 0.45 * k, e);
        roll = mix(0.0, 0.42 * k, e);
      } else {
        float se = clamp(bloom * 1.7, 0.0, 1.0);
        se = se * se * (3.0 - 2.0 * se);
        phi = mix(17.0, 122.0, se) * D;
        bend = mix(-44.0, 34.0, se) * D;
        wrap = mix(1.0, 0.2, se);
        cup = mix(0.5, 0.2, se);
        roll = 0.0;
      }
      l = petal(u, v, aPetal.x, aPetal2.x, aPetal.z, aPetal.w, phi, bend, wrap, cup, roll, sep);
      lu = petal(min(u + 0.02, 1.0) - (u > 0.98 ? 0.04 : 0.0), v, aPetal.x, aPetal2.x, aPetal.z, aPetal.w, phi, bend, wrap, cup, roll, sep);
      lv = petal(u, v + dv, aPetal.x, aPetal2.x, aPetal.z, aPetal.w, phi, bend, wrap, cup, roll, sep);
    } else {
      float th = u * 3.14159265, ph = v * 6.2831853;
      l = vec3(sin(th) * cos(ph) * 0.15, -0.06 + cos(th) * 0.13, sin(th) * sin(ph) * 0.15);
      lu = l + vec3(0.0, 0.01, 0.0);
      lv = l + vec3(-sin(ph), 0.0, cos(ph)) * 0.01;
    }

    // rose frame + wind: the head sways, its axis nods with it
    vec3 wo = windOffset(id, t) * uWind;
    vec3 head = headNow(aRoseA.xyz, appear, t) + wo;
    vec3 A = normalize(aRoseB.xyz + vec3(wo.x, 0.0, wo.z) * 1.6);
    vec3 ref = abs(A.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 E = normalize(cross(ref, A));
    vec3 F = cross(E, A);
    float sp = aRoseB.w;
    mat3 M = mat3(E * cos(sp) + F * sin(sp), A, -E * sin(sp) + F * cos(sp));
    vec3 world = head + scale * (M * l);
    // guard degenerate spots (petal base, tip) — a single NaN would blank the bloom pass
    vec3 cr = cross(lu - l, lv - l);
    vec3 N = dot(cr, cr) > 1e-14 ? normalize(M * cr) : A;

    // the journey in: from a loose swirl to its place on the petal
    vec3 rd = normalize(vec3(aUV.z - 0.5, aUV.w - 0.25, fract(aUV.z * 13.7) - 0.5) + 1e-4);
    float e = easeOut(asmb);
    vec3 pos = mix(world + rd * (0.35 + 1.1 * aUV.w) + vec3(0.0, 0.25, 0.0), world, e);

    // colour: dark folds and centre, lighter faces, brighter rims
    float tone = 0.86 + 0.26 * fract(sin(id * 12.9898) * 43758.5453);
    vec3 base;
    float ao = 1.0;
    if (type < 0.5) {
      float c = 0.14 + 0.56 * u * (0.5 + 0.5 * k) + 0.2 * smoothstep(0.86, 1.0, abs(v)) + 0.14 * smoothstep(0.88, 1.0, u);
      base = redRamp(c * tone);
      ao = mix(0.35, 1.0, smoothstep(0.0, 0.75, u)) * mix(0.55, 1.0, k);
    } else if (type < 1.5) {
      base = mix(vec3(0.05, 0.17, 0.06), vec3(0.24, 0.42, 0.14), u);
      base = mix(base, vec3(0.42, 0.08, 0.05), smoothstep(0.86, 1.0, u));
    } else {
      base = vec3(0.12, 0.3, 0.1);
    }
    base = pow(base, vec3(2.2));
    vec3 V = normalize(cameraPosition - pos);
    if (dot(N, V) < 0.0) N = -N;
    vec3 L1 = normalize(vec3(-0.5, 0.75, 0.62));
    vec3 L2 = normalize(vec3(0.75, -0.25, 0.5));
    float diff = max(dot(N, L1), 0.0), fill = max(dot(N, L2), 0.0);
    float rim = pow(1.0 - abs(dot(N, V)), 3.0);
    vColor = base * (0.22 + 1.25 * diff) * ao
           + base * fill * 0.35
           + vec3(0.5, 0.06, 0.07) * rim * 0.06 * ao
           + (1.0 - e) * vec3(0.12, 0.01, 0.02);

    vec4 mv = viewMatrix * vec4(pos, 1.0);
    gl_PointSize = uSize * (0.75 + 0.5 * fract(aUV.z * 7.31)) * uPxScale / -mv.z * mix(0.35, 1.0, e);
    gl_Position = projectionMatrix * mv;
  }
`

export const dotFragment = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.3, d);
    float hl = 1.0 + 0.22 * smoothstep(0.3, 0.0, length(c - vec2(-0.12, -0.12)));
    gl_FragColor = vec4(vColor * hl, a);
  }
`

/* ------------------------------------------------------------------ leaves, stems, thorns */
export const foliageVertex = common + /* glsl */ `
  attribute vec3 aBase, aNormal;
  attribute vec4 aRose, aInfo, aParam;
  varying vec3 vColor;

  void main() {
    float kind = aInfo.x, rid = aInfo.y, appear = aInfo.z, seed = aInfo.w;
    float t = uT;
    float gw = uWind * gust(t);
    vec3 delta = vec3(0.0);
    if (aRose.w >= 0.0) delta = (headNow(aRose.xyz, aRose.w, t) - aRose.xyz) + windOffset(rid, t) * uWind;

    vec3 p = position;
    vec3 base;
    float vis = 1.0;
    float u = aParam.x, v = aParam.y;
    if (kind < 0.5) {
      // leaf: unfolds from its base, flutters more toward the tip
      float g = easeOut(clamp((t - appear) / 3.5, 0.0, 1.0));
      float asmb = clamp((t - appear - aParam.w * 1.2) / 1.0, 0.0, 1.0);
      vis = asmb;
      p = aBase + (position - aBase) * mix(0.12, 1.0, g);
      p += aNormal * sin(t * 2.2 + seed * 6.28 + u * 1.7) * 0.07 * u * u * (0.25 + gw) * (0.6 + seed);
      p += aParam.z < 0.5 ? delta * 0.85 : vec3(sin(t * 0.7 + seed * 5.0), 0.0, 0.0) * 0.03 * u * uWind;
      vec3 em = vec3(0.03, 0.24, 0.11), fo = vec3(0.02, 0.14, 0.06), sa = vec3(0.26, 0.4, 0.29);
      base = mix(mix(fo, em, smoothstep(0.0, 0.6, seed)), sa, 0.25 * smoothstep(0.6, 1.0, seed));
      float vein = abs(v) < 0.05 ? 1.0 : step(fract(u * 7.0 - abs(v) * 1.8), 0.07) * step(0.12, abs(v)) * step(abs(v), 0.88);
      base = mix(base, base * 1.7 + vec3(0.03, 0.06, 0.03), vein * 0.55);
      base *= mix(1.0, 0.6, smoothstep(0.88, 1.0, abs(v)));
      p = mix(p + aNormal * 0.35 + vec3(0.0, 0.2, 0.0), p, easeOut(asmb));
    } else {
      // stems grow downward from each bud; they bend with the swaying heads above
      float s = aParam.x;
      float grow = clamp((t - appear - 0.8) / 6.0, 0.0, 1.0);
      vis = step(s, grow * 1.02);
      p = position + delta * pow(1.0 - s, 1.6);
      base = kind < 1.5 ? mix(vec3(0.09, 0.24, 0.09), vec3(0.22, 0.42, 0.16), 0.5 + 0.5 * aParam.y) : mix(vec3(0.42, 0.13, 0.07), vec3(0.2, 0.3, 0.1), v);
    }
    if (vis <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec3(0.0); return; }

    base = pow(base, vec3(2.2));
    vec3 N = normalize(aNormal);
    vec3 V = normalize(cameraPosition - p);
    if (dot(N, V) < 0.0) N = -N;
    float diff = max(dot(N, normalize(vec3(-0.5, 0.75, 0.62))), 0.0);
    float spec = pow(max(dot(N, normalize(normalize(vec3(-0.5, 0.75, 0.62)) + V)), 0.0), 24.0);
    vColor = base * (0.3 + 1.2 * diff) + vec3(0.12, 0.2, 0.12) * spec * 0.3 * (kind < 0.5 ? 1.0 : 0.3);

    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (kind < 0.5 ? 0.95 : 0.8) * (0.8 + 0.4 * aParam.w) * uPxScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

/* ------------------------------------------------------------------ floating dust */
export const dustVertex = /* glsl */ `
  uniform float uT, uDust, uPxScale;
  attribute float seed;
  varying float vA;
  varying float vS;
  void main() {
    vec3 p = position;
    p.y = mod(p.y + 8.0 + uT * (0.06 + seed * 0.1), 18.0) - 8.0;
    p.x += sin(uT * 0.2 + seed * 40.0) * 0.4;
    p.z += cos(uT * 0.17 + seed * 23.0) * 0.3;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = (1.0 + seed * 2.2) * uPxScale * (18.0 / -mv.z);
    vA = uDust * (0.2 + 0.8 * pow(0.5 + 0.5 * sin(uT * (0.6 + seed) + seed * 60.0), 2.0));
    vS = seed;
    gl_Position = projectionMatrix * mv;
  }
`
export const dustFragment = /* glsl */ `
  varying float vA;
  varying float vS;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vA * 0.45;
    gl_FragColor = vec4(mix(vec3(0.9, 0.25, 0.28), vec3(1.0, 0.7, 0.55), vS) * a, 1.0);
  }
`
