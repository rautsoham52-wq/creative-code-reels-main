// GPU side of the sunflower bouquet. Every particle remembers which petal/leaf/stem it belongs to and where
// on it; the shaders rebuild that surface each frame (bud -> bloom, wind), then draw a tiny round dot.

const common = /* glsl */ `
  uniform float uT, uWind, uSize, uPxScale;
  uniform vec3 uDomeC;

  float easeOut(float x) { return 1.0 - pow(1.0 - x, 3.0); }

  // occasional stronger breeze on top of the steady one
  float gust(float t) { return 1.0 + 1.3 * pow(0.5 + 0.5 * sin(t * 0.23 + 1.3), 8.0) + 0.35 * pow(0.5 + 0.5 * sin(t * 0.61 + 4.0), 6.0); }

  // layered sines = smooth pseudo-noise; each sunflower has its own phase, so they sway out of step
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

/* ------------------------------------------------------------------ sunflowers */
export const sunflowerVertex = common + /* glsl */ `
  attribute vec4 aRoseA, aRoseB, aRoseT, aPetal, aPetal2, aUV;
  varying vec3 vColor;

  const float NSEED = 560.0;      // seeds in the golden-angle disc (must match particles.js)
  const float DISC_R = 0.26;      // radius of the brown seed disc
  const float GOLDEN = 2.39996323;

  // a ray petal (shape 0) or a bract (shape 1), lying in the flower's plane (axis = +y).
  // a0 = angle of the base above the plane, bend = extra angle toward the tip (negative = droops back)
  vec3 blade(float u, float v, float theta, float r0, float L, float W, float a0, float bend, float cup, float shape) {
    float rad = r0, y = 0.0;
    float du = u / 6.0;
    for (int i = 0; i < 6; i++) {
      float s = (float(i) + 0.5) * du;
      float a = a0 + bend * s * s;
      rad += cos(a) * L * du;
      y += sin(a) * L * du;
    }
    float aU = a0 + bend * u * u;
    float w = shape < 0.5
      ? W * sin(3.14159265 * pow(u, 0.72))                                   // lanceolate ray, pointed tip
      : W * pow(max(1.0 - u, 0.0), 0.8) * (0.55 + 0.45 * smoothstep(0.0, 0.25, u)); // bract: wide base, long tip
    float off = -cup * w * v * v;                                              // edges curl away from the viewer
    float lat = v * w;
    vec2 n2 = vec2(-sin(aU), cos(aU));
    vec2 dr = vec2(cos(theta), sin(theta));
    float rr = rad + n2.x * off;
    return vec3(dr.x * rr - dr.y * lat, y + n2.y * off, dr.y * rr + dr.x * lat);
  }

  void main() {
    float id = aPetal2.w, type = aPetal2.z;
    float appear = aRoseT.x, bloomT = aRoseT.y, dur = aRoseT.z, fin = aRoseT.w;
    float t = uT;

    // particles gather into the flower over ~3 s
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
    float seed = 0.0, sr = 0.0;   // disc only: seed index and radial fraction
    float openAmt = 1.0;          // rays only: 0 = folded bud, 1 = open

    if (type < 0.5) {
      // ray petals: the back row opens first, the front row follows; tips droop as they open
      float b = clamp((bloom - k * 0.3) / 0.7, 0.0, 1.0);
      float e = b * b * (3.0 - 2.0 * b);
      openAmt = e;
      float Lr = aPetal.z * mix(0.5, 1.0, e);   // folded petals stay short, hidden inside the green bracts
      float flutter = gw * (0.02 + 0.1 * u * u) * sin(t * 2.4 + aUV.w * 0.6 + aPetal.x * 3.0 + id);
      float a0 = mix((80.0 - 6.0 * k) * D, (7.0 + 9.0 * k + aPetal2.y) * D, e) + flutter;
      float bend = mix(40.0 * D, -(30.0 + 16.0 * (1.0 - k)) * D, e);
      float cup = mix(0.3, 0.2, e);
      l  = blade(u, v, aPetal.x, aPetal2.x, Lr, aPetal.w, a0, bend, cup, 0.0);
      lu = blade(min(u + 0.02, 1.0) - (u > 0.98 ? 0.04 : 0.0), v, aPetal.x, aPetal2.x, Lr, aPetal.w, a0, bend, cup, 0.0);
      lv = blade(u, v + dv, aPetal.x, aPetal2.x, Lr, aPetal.w, a0, bend, cup, 0.0);
    } else if (type < 1.5) {
      // green bracts behind the head: closed around the bud, then they fold back
      float se = clamp(bloom * 1.6, 0.0, 1.0);
      se = se * se * (3.0 - 2.0 * se);
      float Lb = aPetal.z * mix(1.3, 1.0, se);
      float flutter = gw * 0.05 * u * sin(t * 2.0 + id + aPetal.x * 2.0);
      float a0 = mix(74.0 * D, (-24.0 + aPetal2.y) * D, se) + flutter;
      float bend = mix(28.0 * D, -50.0 * D, se);
      l  = blade(u, v, aPetal.x, aPetal2.x, Lb, aPetal.w, a0, bend, 0.25, 1.0) - vec3(0.0, 0.04, 0.0);
      lu = blade(min(u + 0.02, 1.0) - (u > 0.98 ? 0.04 : 0.0), v, aPetal.x, aPetal2.x, Lb, aPetal.w, a0, bend, 0.25, 1.0) - vec3(0.0, 0.04, 0.0);
      lv = blade(u, v + dv, aPetal.x, aPetal2.x, Lb, aPetal.w, a0, bend, 0.25, 1.0) - vec3(0.0, 0.04, 0.0);
    } else {
      // seed disc: Fibonacci / golden-angle spiral, slightly domed, widening as the flower matures
      seed = floor(u * NSEED);
      sr = sqrt((seed + 0.5) / NSEED);
      float ph = seed * GOLDEN;
      float disc = DISC_R * mix(0.78, 1.0, smoothstep(0.0, 0.7, bloom));
      float rr = disc * sr;
      float h = 0.075 * (1.0 - sr * sr) + 0.02;
      vec2 jit2 = (aUV.zw - 0.5) * 0.017;
      l = vec3(cos(ph) * rr + jit2.x, h, sin(ph) * rr + jit2.y);
      float dydr = -2.0 * 0.075 * sr / disc;
      lu = l + 0.01 * vec3(cos(ph), dydr, sin(ph));
      lv = l + 0.01 * vec3(-sin(ph), 0.0, cos(ph));
    }

    // flower frame + wind: the head sways, its axis nods with it
    vec3 wo = windOffset(id, t) * uWind;
    vec3 head = headNow(aRoseA.xyz, appear, t) + wo;
    vec3 A = normalize(aRoseB.xyz + vec3(wo.x, 0.0, wo.z) * 1.6);
    vec3 ref = abs(A.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 E = normalize(cross(ref, A));
    vec3 F = cross(E, A);
    float sp = aRoseB.w;
    mat3 M = mat3(E * cos(sp) + F * sin(sp), A, -E * sin(sp) + F * cos(sp));
    vec3 world = head + scale * (M * l);
    // guard degenerate spots (petal base, tip) - a single NaN would blank the bloom pass
    vec3 cr = cross(lu - l, lv - l);
    vec3 N = dot(cr, cr) > 1e-14 ? normalize(M * cr) : A;

    // the journey in: from a loose swirl to its place
    vec3 rd = normalize(vec3(aUV.z - 0.5, aUV.w - 0.25, fract(aUV.z * 13.7) - 0.5) + 1e-4);
    float e = easeOut(asmb);
    vec3 pos = mix(world + rd * (0.35 + 1.1 * aUV.w) + vec3(0.0, 0.25, 0.0), world, e);

    // colour
    float tone = 0.9 + 0.2 * fract(sin(id * 12.9898) * 43758.5453);
    vec3 base;
    float ao = 1.0;
    if (type < 0.5) {
      // orange at the root -> golden -> lemon tips, darker midrib and a faint vein pattern
      vec3 c0 = vec3(0.95, 0.5, 0.03), c1 = vec3(1.0, 0.74, 0.04), c2 = vec3(1.0, 0.87, 0.1), c3 = vec3(1.0, 0.93, 0.25);
      base = u < 0.2 ? mix(c0, c1, u / 0.2) : u < 0.75 ? mix(c1, c2, (u - 0.2) / 0.55) : mix(c2, c3, (u - 0.75) / 0.25);
      float vein = step(fract(v * 4.5 + 0.5), 0.12) * 0.1;
      base *= (1.0 - 0.28 * smoothstep(0.12, 0.0, abs(v)) - vein);
      base = mix(vec3(0.4, 0.62, 0.12), base, smoothstep(0.0, 0.3, openAmt));   // green while still a bud
      base *= tone;
      ao = mix(0.55, 1.0, smoothstep(0.0, 0.4, u)) * mix(0.86, 1.0, k);
    } else if (type < 1.5) {
      base = mix(vec3(0.1, 0.3, 0.06), vec3(0.4, 0.58, 0.13), u);
      base = mix(base, vec3(0.4, 0.34, 0.09), smoothstep(0.9, 1.0, u) * 0.6);
      ao = mix(0.7, 1.0, u) * mix(0.75, 1.0, k);
    } else {
      // centre green -> dark chocolate seeds with lighter spiral arms -> ring of golden florets
      vec3 cen = vec3(0.17, 0.16, 0.03), choc = vec3(0.09, 0.04, 0.016), arm = vec3(0.2, 0.09, 0.025);
      float arms = step(mod(seed, 21.0), 1.0) + step(mod(seed, 13.0), 0.5);
      base = mix(cen, choc, smoothstep(0.12, 0.34, sr));
      base = mix(base, arm, clamp(arms, 0.0, 1.0) * smoothstep(0.25, 0.5, sr));
      float fl = step(0.55, fract(sin(seed * 12.9898) * 43758.5453));
      vec3 flor = mix(vec3(0.5, 0.2, 0.02), vec3(0.95, 0.6, 0.06), fl);
      base = mix(base, flor, smoothstep(0.72, 0.9, sr) * (0.55 + 0.45 * fl));
      ao = mix(0.75, 1.0, smoothstep(0.0, 0.5, sr));
    }
    base = pow(base, vec3(2.2));
    vec3 V = normalize(cameraPosition - pos);
    if (dot(N, V) < 0.0) N = -N;
    vec3 L1 = normalize(vec3(-0.5, 0.75, 0.62));
    vec3 L2 = normalize(vec3(0.75, -0.25, 0.5));
    float diff = max(dot(N, L1), 0.0), fill = max(dot(N, L2), 0.0);
    float rim = pow(1.0 - abs(dot(N, V)), 3.0);
    vColor = base * (0.32 + 1.2 * diff) * ao
           + base * fill * 0.35
           + vec3(0.6, 0.4, 0.04) * rim * 0.05 * ao * (type < 1.5 ? 1.0 : 0.0)
           + (1.0 - e) * vec3(0.12, 0.07, 0.01);

    vec4 mv = viewMatrix * vec4(pos, 1.0);
    gl_PointSize = uSize * (0.75 + 0.5 * fract(aUV.z * 7.31)) * uPxScale / -mv.z * mix(0.35, 1.0, e) * (type > 1.5 ? 0.8 : 1.0);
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

/* ------------------------------------------------------------------ leaves and stems */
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
      vec3 em = vec3(0.09, 0.34, 0.07), fo = vec3(0.05, 0.22, 0.05), sa = vec3(0.34, 0.5, 0.16);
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
      base = kind < 1.5 ? mix(vec3(0.1, 0.25, 0.07), vec3(0.28, 0.42, 0.12), 0.5 + 0.5 * aParam.y) : vec3(0.2, 0.3, 0.1);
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
    gl_FragColor = vec4(mix(vec3(1.0, 0.7, 0.12), vec3(1.0, 0.92, 0.55), vS) * a, 1.0);
  }
`
