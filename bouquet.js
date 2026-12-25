// Builds every part of the bouquet procedurally: no models, no image files.
import * as THREE from 'three';

const { sin, cos, abs, pow, PI, sqrt, max, min } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Seeded, so the bouquet is identical every time she opens it.
let seed = 20;
export const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const range = (a, b) => lerp(a, b, rnd());

export const TIE = V(0, -2.75, 0);

/* ---------- petals ---------- */

// One petal, folded in the vertex shader so a bud can open smoothly.
// aP = (across -1..1, along 0..1, order centre 0..outer 1, angle)
const PETAL_GLSL = /* glsl */`
attribute vec4 aP; attribute float aR;
uniform float uRuffle, uFull;
vec3 petal(float a, float v, float k, float phi, float q, float b){
  float o = smoothstep(0., 1., clamp(b*1.7 - (1.-k)*.7, 0., 1.));
  float L = mix(.62, 1., k) * mix(.72, 1., o) * (.94 + .12*fract(q*7.3));
  L *= 1. - .27*pow(abs(a), 2.7) + .035*exp(-a*a*30.)*k;
  float th = mix(.40, mix(.62, 1.36 - uFull*.22, pow(k, 1.1)) + (fract(q*3.7)-.5)*.16*k, o);
  float c = mix(-.78, mix(-1.15, .10 - uFull*.35, smoothstep(.12, 1., k)), o);
  if (abs(c) < .02) c = .02;
  float t1 = th + c*v;
  float r = .02 + .06*k + L*(cos(th) - cos(t1))/c;
  float y = L*(sin(t1) - sin(th))/c - .14*k;
  float W = mix(.44, .66, k) * mix(.30, 1., smoothstep(0., .6, v)) * (1. - min(uFull, 1.)*.16);
  float ang = phi + a*W/(max(r, 0.) + .17);
  r += .045*a*(1.-k*.6);
  float e = max(0., (v - .68)/.32); e *= e;
  y -= (.17*k*k*o + .03*k) * e * (.6 + .8*fract(q*11.));
  r += .05*k*o*e;
  y -= .10*k*o*a*a*a*a*v;
  float w = v*v*v*(.25 + k)*uRuffle;
  y += w*(.034*sin(a*4.3 + q*40.) + .020*sin(a*9.1 + q*70.));
  r += w*.026*sin(a*6.7 + q*55.);
  return vec3(cos(ang)*r, y, sin(ang)*r);
}`;

// The same fold as PETAL_GLSL. Opened flowers use shapes computed once here, so phones
// only run the full shader for the few flowers that are opening at that moment.
const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = x => x - Math.floor(x);
function petalPoint(a, v, k, phi, q, b, ruffle, full) {
  const o = step(0, 1, b * 1.7 - (1 - k) * .7);
  let L = lerp(.62, 1, k) * lerp(.72, 1, o) * (.94 + .12 * fract(q * 7.3));
  L *= 1 - .27 * pow(abs(a), 2.7) + .035 * Math.exp(-a * a * 30) * k;
  const th = lerp(.40, lerp(.62, 1.36 - full * .22, pow(k, 1.1)) + (fract(q * 3.7) - .5) * .16 * k, o);
  let c = lerp(-.78, lerp(-1.15, .10 - full * .35, step(.12, 1, k)), o);
  if (abs(c) < .02) c = .02;
  const t1 = th + c * v;
  let r = .02 + .06 * k + L * (cos(th) - cos(t1)) / c, y = L * (sin(t1) - sin(th)) / c - .14 * k;
  const W = lerp(.44, .66, k) * lerp(.30, 1, step(0, .6, v)) * (1 - min(full, 1) * .16);
  const ang = phi + a * W / (max(r, 0) + .17);
  r += .045 * a * (1 - k * .6);
  const e = pow(max(0, (v - .68) / .32), 2);
  y -= (.17 * k * k * o + .03 * k) * e * (.6 + .8 * fract(q * 11));
  r += .05 * k * o * e;
  y -= .10 * k * o * a * a * a * a * v;
  const w = v * v * v * (.25 + k) * ruffle;
  y += w * (.034 * sin(a * 4.3 + q * 40) + .020 * sin(a * 9.1 + q * 70));
  r += w * .026 * sin(a * 6.7 + q * 55);
  return [cos(ang) * r, y, sin(ang) * r];
}
const BUD = .08, HALF_OPEN = .8;
function bake(g, ruffle, full) {
  const { aP, aR } = g.attributes, n = aR.count, A = V(), B = V(), C = V();
  for (const [name, b] of [['', BUD], ['0', HALF_OPEN], ['1', 1]]) {
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = aP.getX(i), v = aP.getY(i), k = aP.getZ(i), phi = aP.getW(i), q = aR.getX(i);
      A.fromArray(petalPoint(a, v, k, phi, q, b, ruffle, full));
      B.fromArray(petalPoint(a + .02, v, k, phi, q, b, ruffle, full)).sub(A);
      C.fromArray(petalPoint(a, v + .02, k, phi, q, b, ruffle, full)).sub(A);
      A.toArray(pos, i * 3); B.cross(C).normalize().toArray(nor, i * 3);
    }
    g.setAttribute(name ? 'bP' + name : 'position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute(name ? 'bN' + name : 'normal', new THREE.BufferAttribute(nor, 3));
  }
}

function petalGeometry(count, na, nv) {
  const P = [], R = [], I = [], Z = [];
  for (let i = 0; i < count; i++) {
    const k = i / (count - 1), phi = i * 2.399963, q = rnd(), base = R.length;
    for (let y = 0; y <= nv; y++) for (let x = 0; x <= na; x++) {
      P.push((x / na) * 2 - 1, y / nv, k, phi); R.push(q); Z.push(0, 0, 0);
    }
    for (let y = 0; y < nv; y++) for (let x = 0; x < na; x++) {
      const p = base + y * (na + 1) + x, n = p + na + 1;
      I.push(p, p + 1, n, p + 1, n + 1, n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Z, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Z, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(P, 4));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 1));
  g.setIndex(I);
  return g;
}

function petalMaterials(uniforms) {
  const head = PETAL_GLSL + `
    attribute float iBloom; attribute vec3 iDeep, iPale, bP0, bP1, bN0, bN1;
    varying vec3 vDeep, vPale; varying vec4 vP; varying float vBloom, vQ;`;
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .62, metalness: 0 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + head)
      .replace('#include <beginnormal_vertex>', `
        vec3 pp, objectNormal;
        if (iBloom < .081) { pp = position; objectNormal = normal; }
        else if (iBloom >= .8) { float m = (iBloom - .8)*5.; pp = mix(bP0, bP1, m); objectNormal = mix(bN0, bN1, m); }
        else {
          pp = petal(aP.x, aP.y, aP.z, aP.w, aR, iBloom);
          vec3 pa = petal(aP.x + .02, aP.y, aP.z, aP.w, aR, iBloom);
          vec3 pv = petal(aP.x, aP.y + .02, aP.z, aP.w, aR, iBloom);
          objectNormal = normalize(cross(pa - pp, pv - pp) + vec3(0., 1e-7, 0.));
        }
        vP = aP; vQ = aR; vDeep = iDeep; vPale = iPale; vBloom = iBloom;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = pp;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uReal, uGlow;
        varying vec3 vDeep, vPale; varying vec4 vP; varying float vBloom, vQ;`)
      .replace('#include <color_fragment>', `
        float k = vP.z, v = vP.y, a = vP.x;
        vec3 tint = mix(vDeep, vPale, smoothstep(.18, 1.12, k*.50 + v*v*.55 + (vQ-.5)*.20));
        tint = mix(tint, vPale*1.08, smoothstep(.80, 1., max(v, abs(a)*v))*.42);
        float vein = sin(a*46./(.5+v) + vQ*30.)*.5 + sin(a*83. + v*7. + vQ*50.)*.5;
        tint *= 1. + vein*.035*(1. - v*.5);
        if (!gl_FrontFacing) tint = mix(tint, vPale, .22);
        float ao = mix(.10, 1., smoothstep(.16, .92, v + k*.06));
        ao *= mix(.70, 1., smoothstep(0., .45, k));
        float grain = fract(sin(dot(floor(vec2(a*70. + vQ*90., v*90.)), vec2(12.9898, 78.233)))*43758.5453);
        tint *= .975 + grain*.05;
        vec3 shade = vDeep*vDeep*.42;
        diffuseColor.rgb = mix(shade, tint, ao*ao*(3.-2.*ao)) * uReal;`)
      // before it is real, the rose takes the colour of the backdrop, so only its letters show
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(vec3(.080, .010, .027), gl_FragColor.rgb, smoothstep(0., .35, uReal));')
      .replace('#include <emissivemap_fragment>', `
        float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.);
        totalEmissiveRadiance += tint * ao * uReal * (.04 + rim*.20 + uGlow*.09);
        totalEmissiveRadiance += vPale * uReal * (1. - smoothstep(.0, .22, abs(vBloom-.45))) * rim * .3;`);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + PETAL_GLSL + 'attribute float iBloom; attribute vec3 bP0, bP1;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        if (iBloom >= .8) transformed = mix(bP0, bP1, (iBloom - .8)*5.);
        else if (iBloom >= .081) transformed = petal(aP.x, aP.y, aP.z, aP.w, aR, iBloom);`);
  };
  return { mat, depth };
}

const PALETTE = [
  ['#b3003f', '#ff4f93'], ['#cf1560', '#ff84b3'], ['#d2366f', '#ffa9c6'],
  ['#960034', '#e8286f'], ['#dc5583', '#ffc7d6'], ['#c8245f', '#ff94b9'],
];
const BLUSH = [['#dc6a90', '#ffd6e0'], ['#e08a9c', '#ffe6e2'], ['#cf4a80', '#ffb6cf']];

// A batch of flowers of one variety. `items`: [{pos, dir, size, spin, at, colors}]
function flowerBatch(items, { petals, na, nv, ruffle, full }, shared) {
  const uniforms = { uRuffle: { value: ruffle }, uFull: { value: full }, uReal: { value: 1 }, uGlow: shared.uGlow };
  const geo = petalGeometry(petals, na, nv);
  bake(geo, ruffle, full);
  const n = items.length, deep = [], pale = [];
  for (const f of items) {
    deep.push(...new THREE.Color(f.colors[0]).toArray());
    pale.push(...new THREE.Color(f.colors[1]).toArray());
  }
  const bloom = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  geo.setAttribute('iBloom', bloom);
  geo.setAttribute('iDeep', new THREE.InstancedBufferAttribute(new Float32Array(deep), 3));
  geo.setAttribute('iPale', new THREE.InstancedBufferAttribute(new Float32Array(pale), 3));
  const { mat, depth } = petalMaterials(uniforms);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const up = V(0, 1, 0), m = new THREE.Matrix4(), s = V(), p = V();
  for (const f of items) {
    f.quat = new THREE.Quaternion().setFromUnitVectors(up, f.dir)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, f.spin));
    f.foot = TIE.clone().add(V(f.pos.x * .06, 0, f.pos.z * .06));
    f.from = f.foot.clone().lerp(f.pos, .35);
  }
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.25, 1, 6, 1, true),
    new THREE.MeshStandardMaterial({ color: '#3d6b38', roughness: .65 }), n);
  stems.frustumCulled = false; stems.receiveShadow = true;
  const q = new THREE.Quaternion(), d = V();
  // rise(f): the bud climbing out of the paper on its stem. open(f): bud to full bloom. Both 0..1.
  const update = (rise, open) => {
    items.forEach((f, i) => {
      const u = rise(f), o = open(f), up1 = 1 - pow(1 - u, 3);
      p.lerpVectors(f.from, f.pos, up1);
      s.setScalar(max(1e-4, f.size * lerp(.62, 1, o * (2 - o)) * min(1, u * 3)));
      mesh.setMatrixAt(i, m.compose(p, f.quat, s));
      d.subVectors(p, f.foot); const len = d.length();
      q.setFromUnitVectors(up, d.normalize());
      s.set(.021, u > 0 ? len : 1e-4, .021);
      stems.setMatrixAt(i, m.compose(p.addScaledVector(d, -len / 2), q, s));
      bloom.array[i] = lerp(BUD, f.open ?? 1, o * o * (3 - 2 * o));
    });
    mesh.instanceMatrix.needsUpdate = stems.instanceMatrix.needsUpdate = bloom.needsUpdate = true;
  };
  return { mesh, stems, uniforms, update, items };
}

/* ---------- the opening rose, written in letters ---------- */

function letterRose(hero, text, uniforms) {
  const chars = [...new Set(text)], cell = 64;
  const c = document.createElement('canvas');
  c.width = cell * chars.length; c.height = cell;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.font = '600 50px ui-monospace, Menlo, Consolas, monospace';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  chars.forEach((ch, i) => x.fillText(ch, cell * (i + .5), cell * .5));
  const map = new THREE.CanvasTexture(c);

  const P = [], R = [], C = [], pos = [], N = 34;
  for (let i = 0; i < N; i++) {
    // which way this petal runs on screen, so the words always read left to right
    const phi = i * 2.399963, flip = V(-sin(phi), 0, cos(phi)).applyQuaternion(hero.quat).x < 0;
    const k = i / (N - 1), q = hero.petalSeeds[i], rows = Math.round(lerp(6, 15, k)), cols = Math.round(lerp(7, 26, k));
    for (let r = 2; r <= rows; r++) for (let j = 0; j <= cols; j++) {
      P.push((j / cols) * 2 - 1, r / rows, k, i * 2.399963); R.push(q);
      C.push(chars.indexOf(text[((flip ? cols - j : j) + r * 3) % text.length])); pos.push(0, 0, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(P, 4));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 1));
  g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 1));
  const u = {
    ...uniforms, map: { value: map }, uN: { value: chars.length }, uOut: { value: 0 }, uIn: { value: 0 },
    uPx: { value: 1 }, uBloom: { value: 1 }, uTime: { value: 0 },
    uDeep: { value: new THREE.Color('#e8004f') }, uPale: { value: new THREE.Color('#ff5a9b') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: PETAL_GLSL + `
      attribute float aC; uniform float uPx, uOut, uIn, uBloom, uTime; uniform vec3 uDeep, uPale;
      varying float vC, vAl; varying vec3 vCol;
      float h(float n){ return fract(sin(n)*43758.5453); }
      void main(){
        vec3 p = petal(aP.x, aP.y, aP.z, aP.w, aR, uBloom);
        vec3 pa = petal(aP.x+.02, aP.y, aP.z, aP.w, aR, uBloom), pv = petal(aP.x, aP.y+.02, aP.z, aP.w, aR, uBloom);
        vec3 n = normalize(cross(pa-p, pv-p));
        float id = h(dot(aP, vec4(12.9, 78.2, 37.7, 9.1)));
        float inn = smoothstep(id*.7, id*.7+.3, uIn), o = smoothstep(id*.6, id*.6+.4, uOut);
        vec3 far = normalize(vec3(h(id*9.)-.5, h(id*17.)-.3, h(id*31.)-.5));
        p += n*.008 + far*(1.-inn)*1.6 + (far*.9 + vec3(0.,.5,0.))*o;
        vec4 mv = modelViewMatrix*vec4(p, 1.);
        vec3 vn = normalize(normalMatrix*n); vn *= sign(vn.z + 1e-4);
        float lit = .22 + .9*pow(max(0., dot(vn, normalize(vec3(-.4,.75,.55)))), 1.4);
        vCol = mix(uDeep, uPale, smoothstep(.15, 1.1, aP.z*.7 + aP.y*.4)) * lit * mix(.3, 1.15, smoothstep(.1,.9,aP.y));
        vCol *= 1. + .35*sin(uTime*2. + id*40.);
        vAl = inn*(1.-o); vC = aC;
        gl_Position = projectionMatrix*mv;
        gl_PointSize = uPx*mix(.036, .060, smoothstep(0., .7, aP.z))*length(modelMatrix[0].xyz)*projectionMatrix[1][1]/-mv.z;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uN; varying float vC, vAl; varying vec3 vCol;
      void main(){
        float t = texture2D(map, vec2((gl_PointCoord.x + vC)/uN, 1.-gl_PointCoord.y)).a * vAl;
        if (t < .04) discard; gl_FragColor = vec4(vCol*2.1, t);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return { pts, u };
}

/* ---------- helpers for paper, ribbon, leaves ---------- */

function sheet(nu, nv, fn) {
  const p = [], uv = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    p.push(...fn((i / nu) * 2 - 1, j / nv)); uv.push(i / nu, j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1;
    I.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(I); g.computeVertexNormals();
  return g;
}

function shadowed(mesh) { mesh.castShadow = mesh.receiveShadow = true; return mesh; }

// Florist paper: overlapping sheets with pointed corners, lower at the front.
function wrapping() {
  const group = new THREE.Group(), sheets = [];
  // crumpled-paper relief, drawn once
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 46; i++) {
    const px = rnd() * 512, py = rnd() * 512, a = rnd() * 6.28, l = range(90, 260), w = range(26, 80);
    for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
      const g = x.createLinearGradient(px + ox - sin(a) * w, py + oy + cos(a) * w, px + ox + sin(a) * w, py + oy - cos(a) * w);
      const tone = i % 2 ? '#ffffff' : '#000000';
      g.addColorStop(0, tone + '00'); g.addColorStop(.5, tone + '34'); g.addColorStop(1, tone + '00');
      x.save(); x.translate(px + ox, py + oy); x.rotate(a); x.translate(-px - ox, -py - oy);
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = g;
      x.beginPath(); x.moveTo(px + ox - cos(a) * l, py + oy - sin(a) * l);
      x.lineTo(px + ox + sin(a) * w, py + oy - cos(a) * w); x.lineTo(px + ox + cos(a) * l, py + oy + sin(a) * l);
      x.lineTo(px + ox - sin(a) * w, py + oy + cos(a) * w); x.fill(); x.restore();
    }
  }
  const bump = new THREE.CanvasTexture(c); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(4, 1);
  const mk = (color, emissive, glow) => new THREE.MeshStandardMaterial({
    color, emissive, emissiveIntensity: glow, side: THREE.DoubleSide, roughness: .72, bumpMap: bump, bumpScale: 1.5 });

  // Every layer follows this one surface at its own fixed distance, so layers can never cut through each other.
  const radius = (a, y) => {
    const f = y / 2.6;
    const cone = .32 + 1.62 * pow(min(f, 1), .84) + .42 * max(0, f - 1) + .12 * step(.80, 1, f);   // the rim opens outwards
    const pleat = sin(a * 14) * .032 + sin(a * 23 + 1) * .014 + sin(a * 5 + .6) * .030;
    return cone + pleat * (.55 + min(f, 1) * .55);
  };
  const back = a => .5 - .5 * cos(a);                    // 0 at the front, 1 at the back
  const layer = (offset, over, height, mat, order, nu) => {
    const g = sheet(nu, 30, (s, v) => {
      const a = PI + s * (PI + over), top = height(a, s), y = v * top;
      const r = radius(a, y) + offset + (over ? .05 * s : 0);
      return [sin(a) * r, y, cos(a) * r];
    });
    const m = shadowed(new THREE.Mesh(g, mat));
    m.userData.order = order; group.add(m); sheets.push(m);
  };
  const tissue = mk('#fff3f1', '#e59aae', .20), cream = mk('#fde3e4', '#d9809a', .20), blush = mk('#f6a9c1', '#cf4a7a', .22);
  layer(0, 0, a => 2.50 + .92 * back(a) + .06 * sin(a * 9) + .035 * sin(a * 17 + 2), tissue, 0, 200);
  layer(.045, 0, a => 2.38 + .80 * back(a) + .11 * abs(sin(a * 2.5 + .7)), cream, .25, 160);
  // the outer sheet wraps round once and crosses over at the front in a V
  layer(.125, .42, (a, s) => 2.42 + .60 * back(a) + .10 * abs(sin(a * 1.5)) - 1.15 * pow(max(0, (abs(s) - .74) / .26), 1.25), blush, .5, 200);

  const skirt = (offset, len, mat, order) => {
    const g = sheet(170, 16, (s, v) => {
      const a = s * PI, y = -v * (len + .07 * sin(a * 4 + offset * 30) + .03 * sin(a * 14));
      const r = .32 + offset + .50 * pow(v, 1.3) + (sin(a * 14) * .042 + sin(a * 23 + 1) * .016) * (.4 + v);
      return [sin(a) * r, y, cos(a) * r];
    });
    const m = shadowed(new THREE.Mesh(g, mat));
    m.userData.order = order; group.add(m); sheets.push(m);
  };
  skirt(0, 1.50, cream, .3); skirt(.05, 1.30, blush, .55);
  group.position.copy(TIE);
  return { group, sheets };
}

function strip(center, width, side, n = 60) {
  return sheet(6, n, (s, t) => {
    const c = center(t), w = width(t) * .5 * s, d = side(t);
    return [c[0] + d[0] * w, c[1] + d[1] * w, c[2] + d[2] * w + .03 * (1 - s * s)];
  });
}

function ribbon() {
  const g = new THREE.Group();
  const satin = new THREE.MeshPhysicalMaterial({
    color: '#ffdbe3', roughness: .36, sheen: 1, sheenRoughness: .3, sheenColor: new THREE.Color('#ffc2d4'),
    clearcoat: .25, clearcoatRoughness: .4, side: THREE.DoubleSide, emissive: '#e0688f', emissiveIntensity: .20 });
  const add = geo => { const m = shadowed(new THREE.Mesh(geo, satin)); g.add(m); return m; };
  add(sheet(96, 10, (s, v) => {                          // the band round the paper
    const a = s * PI, r = .535 + .018 * sin(v * PI) + .010 * sin(v * 19 + sin(a * 2));
    return [sin(a) * r, (v - .5) * .36, cos(a) * r];
  }));
  for (const d of [-1, 1]) {
    const loop = (L, H, tilt, z, W) => add(sheet(8, 72, (s, t) => {
      const f = t * 2 * PI, body = pow(sin(t * PI), .8);
      const x = L * .5 * (1 - cos(f)), y = H * sin(f) * pow(sin(f / 2), 1.1);
      const nx = -cos(f), ny = sin(f), w = s * .5 * lerp(.10, W, body);
      const X = x + nx * w * .52, Y = y + ny * w * .52;
      const fold = .022 * cos(s * 7) * (1 - body * .6);   // gathers near the knot
      return [d * (X * cos(tilt) - Y * sin(tilt)), X * sin(tilt) + Y * cos(tilt), z + .16 * sin(f / 2) + w * .85 + fold];
    }));
    loop(1.16, .40, .30, .62, .46); loop(.98, .32, -.20, .68, .42);
    const tail = (len, out, q, z) => add(sheet(8, 70, (s, t0) => {
      const t = t0 * (1 - .085 * (1 - abs(s))), w = s * .5 * lerp(.10, .33, min(1, t * 5));   // swallow-tail end
      const turn = .30 * sin(t * 4.5 + q);
      return [d * (.04 + out * pow(t, .85)) + .06 * sin(t * 6 + q) * t + w * cos(turn), -len * t + .05 * sin(t * PI),
        z + .09 * sin(t * 5.5 + q) * t + .16 * t + w * sin(turn) + .018 * cos(s * 6) * (1 - t)];
    }));
    tail(1.98, .50, d * .8, .62);
  }
  // the knot: a gathered fold of the same satin
  const k = new THREE.SphereGeometry(1, 40, 28), pos = k.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), square = v => Math.sign(v) * pow(abs(v), .72);
    const f = 1 + .07 * sin(x * 11 + y * 1.5);
    pos.setXYZ(i, square(x) * .135 * (1 + .14 * y * y), square(y) * .195, square(z) * .13 * f);
  }
  k.computeVertexNormals();
  add(k).position.set(0, 0, .74);
  g.position.copy(TIE);
  return g;
}

function giftTag(text) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 416;
  const x = c.getContext('2d');
  x.fillStyle = '#f6e0d6'; x.fillRect(0, 0, 768, 416);
  x.strokeStyle = '#d98aa4'; x.lineWidth = 5; x.strokeRect(26, 26, 716, 364);
  x.fillStyle = '#9d174b'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = 190;
  do { x.font = `500 ${size}px Caveat, cursive`; size -= 8; } while (x.measureText(text).width > 540 && size > 50);
  x.fillText(text, 420, 205);
  x.beginPath(); x.arc(84, 208, 24, 0, 7); x.fillStyle = '#5b2136'; x.fill();
  x.lineWidth = 9; x.strokeStyle = '#d8a56c'; x.stroke();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map, roughness: .75, emissive: '#fff', emissiveMap: map, emissiveIntensity: .03 });
  const edge = new THREE.MeshStandardMaterial({ color: '#f1d9cf' });
  const w = 1.12, h = .607;
  const card = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, .025), [edge, edge, edge, edge, face, face]));
  card.position.set(w / 2 - .12, 0, 0);          // pivot at the eyelet
  const pivot = new THREE.Group(); pivot.add(card);
  pivot.position.set(.66, -.50, 1.10); pivot.rotation.set(-.06, -.12, -.30);
  const curve = new THREE.CatmullRomCurve3([V(.06, -.08, .84), V(.26, -.20, 1.03), V(.50, -.40, 1.10), pivot.position.clone()]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .012, 6), new THREE.MeshStandardMaterial({ color: '#d8a56c', roughness: .6 }));
  const g = new THREE.Group(); g.add(cord, pivot); g.position.copy(TIE);
  for (const o of [cord, pivot]) o.position.z -= .8;     // grows forward from the knot, never through it
  g.position.z += .8;
  return { group: g, pivot, card };
}

function leafGeometry(shape, bend, fold) {
  return sheet(4, 7, (s, t) => {
    const w = shape(t) * s;
    return [w, t, bend * t * t + fold * abs(w)];
  });
}

function instanced(geo, mat, list) {
  const m = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4();
  list.forEach((o, i) => {
    m.setMatrixAt(i, M.compose(o.p, o.q, o.s));
    if (o.c) m.setColorAt(i, o.c);
  });
  m.frustumCulled = false;
  return shadowed(m);
}

function basis(yAxis, zHint) {
  const y = yAxis.clone().normalize(), x = V().crossVectors(y, zHint).normalize(), z = V().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

function greenery(flowers, lite) {
  const front = flowers[0].dir, clear = (n, d) => n.clone().normalize().distanceTo(front) > d;
  const g = new THREE.Group();
  const leafMat = (r) => new THREE.MeshStandardMaterial({ color: '#fff', roughness: r, side: THREE.DoubleSide });
  const euca = [], blades = [], twigs = [], buds = [];
  const up = V(0, 1, 0);
  const twig = (a, b, r, color) => {
    const d = b.clone().sub(a), len = d.length();
    twigs.push({ p: a.clone().addScaledVector(d, .5), q: new THREE.Quaternion().setFromUnitVectors(up, d.normalize()),
      s: V(r, len, r), c: new THREE.Color(color) });
  };
  // cut ends under the paper
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4, r = .06 + .30 * sqrt(i / 22);
    twig(TIE.clone().add(V(cos(a) * r * .6, 0, sin(a) * r * .6)), TIE.clone().add(V(cos(a) * r * 1.4, range(-1.78, -1.52), sin(a) * r * 1.4)), .026, i % 3 ? '#4c7a45' : '#6a8f4f');
  }
  // eucalyptus sprays reaching past the flowers
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399963 + .4, el = lerp(.44, 1.0, rnd()), R = range(2.15, 2.5);
    const end = V(cos(a) * cos(el) * R, sin(el) * R * .82 - .1, sin(a) * cos(el) * R);
    if (!clear(end, .9)) continue;
    const mid = end.clone().multiplyScalar(.55).add(V(0, -.35, 0)), start = V(end.x * .15, -1.2, end.z * .15);
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    let prev = curve.getPoint(.45);
    for (let j = 1; j <= 11; j++) {
      const t = .45 + .55 * j / 11, p = curve.getPoint(t), tan = curve.getTangent(t);
      twig(prev, p, .012, '#7a6a55'); prev = p;
      const side = V().crossVectors(tan, up).normalize().applyAxisAngle(tan, j * 1.35);
      for (const d of [-1, 1]) {
        const s = lerp(.36, .15, (t - .45) / .55) * range(.85, 1.15);
        const dir = side.clone().multiplyScalar(d).addScaledVector(tan, .55);
        euca.push({ p, q: basis(dir, tan.clone().add(V(range(-.4, .4), .4, range(-.4, .4)))), s: V(s, s, s),
          c: new THREE.Color().setHSL(range(.36, .43), range(.16, .28), range(.24, .40)) });
      }
    }
  }
  // rose leaves tucked between blooms
  for (let i = 0; i < 420; i++) {
    const a = i * 2.399963, el = lerp(-.12, 1.35, rnd()), n = V(cos(a) * cos(el), sin(el), sin(a) * cos(el));
    if (n.z > .15 || el > .9 || el < .38) continue;               // never in front, where they would cut through petals
    const p = n.clone().multiply(V(1.42, 1.06, 1.42)), s = range(.62, .86);
    if (flowers.some(f => f.dir.distanceTo(n) < .215)) continue;
    const dir = n.clone().add(V(range(-.35, .35), range(-.1, .35), range(-.35, .35)));
    blades.push({ p, q: basis(dir, n), s: V(s, s, s), c: new THREE.Color().setHSL(range(.30, .37), range(.35, .5), range(.10, .20)) });
  }
  // baby's breath
  const white = [new THREE.Color('#fffaf5'), new THREE.Color('#ffe3ea')];
  for (let i = 0; i < 74; i++) {
    const a = i * 2.399963 + 1.1, el = lerp(.40, 1.05, rnd()), n = V(cos(a) * cos(el), sin(el), sin(a) * cos(el));
    if (!clear(n, .95)) continue;
    const root = n.clone().multiply(V(1.8, 1.3, 1.8)), hub = n.clone().multiply(V(1, .82, 1)).multiplyScalar(range(2.0, 2.32));
    twig(root, hub, .009, '#8fa77c');
    for (let j = 0; j < 26; j++) {
      const e = hub.clone().add(V(range(-1, 1), range(-1, 1), range(-1, 1)).normalize().multiplyScalar(range(.05, .25))).addScaledVector(n, .1);
      if (j % 2 === 0) twig(hub, e, .005, '#9db58a');
      const s = range(.013, .029);
      buds.push({ p: e, q: new THREE.Quaternion().random(), s: V(s, s, s), c: white[j % 5 ? 0 : 1] });
    }
  }
  g.add(instanced(leafGeometry(t => .52 * pow(sin(PI * pow(t, .8)), .6), .14, .12), leafMat(.6), euca));
  g.add(instanced(leafGeometry(t => .27 * pow(sin(PI * pow(t, .75)), .9), -.18, .30), leafMat(.45), blades));
  const stems = instanced(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), leafMat(.7), twigs);
  g.add(stems);
  const fluff = new THREE.MeshStandardMaterial({ color: '#e9dcd8', roughness: .9, emissive: '#ffd9e2', emissiveIntensity: .05, flatShading: true });
  const breath = instanced(new THREE.IcosahedronGeometry(1, lite ? 0 : 1), fluff, buds);
  g.add(breath);
  stems.castShadow = breath.castShadow = false;      // too fine to matter, and costly on phones
  // scale from the tie so it grows out of the hand
  g.children.forEach(m => m.position.copy(TIE).negate());
  g.position.copy(TIE);
  return g;
}

/* ---------- loose petals in the air ---------- */

export function driftingPetals(count) {
  const g = sheet(8, 14, (s, t) => {
    const w = .5 * pow(sin(PI * pow(lerp(.02, .985, t), .72)), .62) * s;
    return [w, t - .5, .35 * w * w * 2 + .25 * pow(t - .4, 2)];
  });
  const A = [], C = [];
  for (let i = 0; i < count; i++) {
    A.push(rnd(), rnd(), rnd(), rnd());
    C.push(...new THREE.Color(PALETTE[i % PALETTE.length][i % 3 ? 1 : 0]).toArray());
  }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4));
  g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C), 3));
  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .6 });
  mat.onBeforeCompile = s => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 iA; attribute vec3 iC; uniform float uTime; varying vec3 vPC;
      mat3 tumble(){ float a = uTime*(.5+iA.x) + iA.y*6.28, b = uTime*(.35+iA.z*.8) + iA.w*6.28;
        return mat3(cos(a),0.,-sin(a), 0.,1.,0., sin(a),0.,cos(a)) * mat3(1.,0.,0., 0.,cos(b),sin(b), 0.,-sin(b),cos(b)); }`)
      .replace('#include <beginnormal_vertex>', 'vPC = iC; mat3 T = tumble(); vec3 objectNormal = T*normal;')
      .replace('#include <begin_vertex>', `
        float fall = fract(iA.y + uTime*(.018 + .022*iA.z));
        vec3 transformed = T*position*(.10 + .09*iA.x);
        transformed += vec3((iA.x-.5)*11. + sin(uTime*.6 + iA.w*20.)*.5, 5.2 - fall*11., iA.w*7.5 - 6.2 + cos(uTime*.5 + iA.x*20.)*.4);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPC;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vPC;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPC*.10;');
  };
  const m = new THREE.InstancedMesh(g, mat, count), I = new THREE.Matrix4();
  for (let i = 0; i < count; i++) m.setMatrixAt(i, I);
  m.frustumCulled = false;
  return { mesh: m, uTime };
}

/* ---------- arrangement ---------- */

// Spread directions evenly over the dome, keeping room around the big front rose.
function arrange(n, hero) {
  const pts = [hero.clone()];
  for (let i = 1; i < n; i++) {
    const y = 1 - (i / n) * 1.2, r = sqrt(max(0, 1 - y * y)), a = i * 2.399963;
    pts.push(V(cos(a) * r, y, sin(a) * r));
  }
  const d = V();
  for (let it = 0; it < 160; it++) for (let i = 1; i < n; i++) {
    const f = V();
    for (let j = 0; j < n; j++) if (j !== i) {
      d.subVectors(pts[i], pts[j]); const l = max(.05, d.length());
      f.addScaledVector(d, (j === 0 ? 3 : 1) / pow(l, 4));
    }
    pts[i].addScaledVector(f.clampLength(0, 40), .0006).normalize();
    if (pts[i].y < -.12) { pts[i].y = -.12; pts[i].normalize(); }
  }
  return pts;
}

export function buildBouquet({ tag, chars, lite = false, total = 49 }) {
  const root = new THREE.Group(), shared = { uGlow: { value: 0 } };
  const heroDir = V(0, .70, .72).normalize();
  const dirs = arrange(total, heroDir);
  const place = d => {                       // tuck the lowest ring in so it sits inside the paper
    const w = 1.66 * lerp(.80, 1, min(1, max(0, (d.y + .1) / .5)));
    return d.clone().multiply(V(w, 1.30, w));
  };
  const rest = dirs.slice(1).map((dir, i) => {
    const peony = i % 3 === 1;
    return { dir: dir.clone().add(V(0, .14 + .42 * max(0, .4 - dir.y), 0)).normalize(), pos: place(dir).multiplyScalar(range(.98, 1.05)), peony, spin: range(0, 6.28),
      size: peony ? range(.56, .66) : range(.52, .66), open: range(.82, 1), delay: rnd(),
      colors: peony ? BLUSH[i % BLUSH.length] : PALETTE[(i * 5 + (i >> 2)) % PALETTE.length] };
  });
  // Bloom from the front rose outwards.
  for (const f of rest) f.size *= lerp(.84, 1, min(1, max(0, f.pos.y / .6)));   // smaller blooms at the rim, so they don't crowd
  rest.sort((a, b) => a.dir.distanceTo(heroDir) - b.dir.distanceTo(heroDir));
  rest.forEach((f, i) => { f.at = i / (rest.length - 1); });

  const hero = flowerBatch([{ dir: heroDir, pos: place(heroDir).multiplyScalar(1.16), size: .74, spin: .4, at: 0, colors: ['#c0034c', '#ff5f9e'] }],
    { petals: 34, na: 18, nv: 18, ruffle: .9, full: .35 }, shared);
  const roses = flowerBatch(rest.filter(f => !f.peony), { petals: 30, na: lite ? 8 : 10, nv: lite ? 9 : 11, ruffle: .8, full: 1.25 }, shared);
  const peonies = flowerBatch(rest.filter(f => f.peony), { petals: 50, na: lite ? 8 : 10, nv: lite ? 7 : 9, ruffle: 1.25, full: 1.7 }, shared);

  const aR = hero.mesh.geometry.attributes.aR, per = aR.count / 34;
  const letters = letterRose({ petalSeeds: Array.from({ length: 34 }, (_, i) => aR.getX(i * per)), quat: hero.items[0].quat }, chars, hero.uniforms);
  const h = hero.items[0];
  letters.pts.position.copy(h.pos); letters.pts.quaternion.copy(h.quat); letters.pts.scale.setScalar(h.size);

  const wrap = wrapping(), bow = ribbon(), label = giftTag(tag), green = greenery([h, ...rest], lite);
  root.add(hero.mesh, roses.mesh, peonies.mesh, hero.stems, roses.stems, peonies.stems, letters.pts, wrap.group, bow, label.group, green);
  return { root, shared, hero, roses, peonies, letters, wrap, bow, label, green, heroDir, heroPos: h.pos };
}
