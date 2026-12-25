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
  float W = mix(.44, .66, k) * mix(.30, 1., smoothstep(0., .6, v)) * (1. - uFull*.22);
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
  const W = lerp(.44, .66, k) * lerp(.30, 1, step(0, .6, v)) * (1 - full * .22);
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
const HALF_OPEN = .8;
function bake(g, ruffle, full) {
  const { aP, aR } = g.attributes, n = aR.count, A = V(), B = V(), C = V();
  for (const [name, b] of [['0', HALF_OPEN], ['1', 1]]) {
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = aP.getX(i), v = aP.getY(i), k = aP.getZ(i), phi = aP.getW(i), q = aR.getX(i);
      A.fromArray(petalPoint(a, v, k, phi, q, b, ruffle, full));
      B.fromArray(petalPoint(a + .02, v, k, phi, q, b, ruffle, full)).sub(A);
      C.fromArray(petalPoint(a, v + .02, k, phi, q, b, ruffle, full)).sub(A);
      A.toArray(pos, i * 3); B.cross(C).normalize().toArray(nor, i * 3);
    }
    g.setAttribute('bP' + name, new THREE.BufferAttribute(pos, 3));
    g.setAttribute('bN' + name, new THREE.BufferAttribute(nor, 3));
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
        if (iBloom < .051) { pp = vec3(0.); objectNormal = vec3(0., 1., 0.); }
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
        vec3 tint = mix(vDeep, vPale, smoothstep(.12, 1.15, k*.62 + v*.42 + (vQ-.5)*.16));
        tint = mix(tint, vPale*1.08, smoothstep(.80, 1., max(v, abs(a)*v))*.42);
        float vein = sin(a*46./(.5+v) + vQ*30.)*.5 + sin(a*83. + v*7. + vQ*50.)*.5;
        tint *= 1. + vein*.035*(1. - v*.5);
        if (!gl_FrontFacing) tint = mix(tint, vPale, .22);
        float ao = mix(.16, 1., smoothstep(.12, .86, v + k*.10));
        ao *= mix(.72, 1., smoothstep(0., .4, k));
        diffuseColor.rgb = tint * mix(vec3(ao*ao, ao*ao, ao*ao), vec3(1.), ao*.55) * uReal;`)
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
      .replace('#include <begin_vertex>', `vec3 transformed = iBloom < .051 ? vec3(0.) : vec3(1.);
        if (iBloom >= .8) transformed = mix(bP0, bP1, (iBloom - .8)*5.);
        else if (iBloom >= .051) transformed = petal(aP.x, aP.y, aP.z, aP.w, aR, iBloom);`);
  };
  return { mat, depth };
}

const PALETTE = [
  ['#c4064f', '#ff5c9c'], ['#d41a66', '#ff86b4'], ['#d02a6a', '#ff93b8'],
  ['#b00343', '#f23f82'], ['#d9447a', '#ffafc6'], ['#d93671', '#ff9dbf'],
];
const BLUSH = [['#d84a7e', '#ffb8cd'], ['#d9608a', '#ffc9da'], ['#c93272', '#ff94b9']];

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
    f.from = f.pos.clone().lerp(TIE, .3);
  }
  // grow(item) -> 0..1 how far that flower has risen and opened
  const update = grow => {
    items.forEach((f, i) => {
      const g = grow(f), rise = 1 - pow(1 - min(1, g * 2.2), 3);
      p.lerpVectors(f.from, f.pos, rise);
      s.setScalar(max(1e-4, f.size * lerp(.35, 1, min(1, g * 1.3)) * min(1, g * 8)));
      mesh.setMatrixAt(i, m.compose(p, f.quat, s));
      bloom.array[i] = lerp(.05, f.open ?? 1, g * g * (3 - 2 * g));
    });
    mesh.instanceMatrix.needsUpdate = bloom.needsUpdate = true;
  };
  return { mesh, uniforms, update, items };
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
    const k = i / (N - 1), q = hero.petalSeeds[i], rows = Math.round(lerp(8, 15, k)), cols = Math.round(lerp(9, 26, k));
    for (let r = 2; r <= rows; r++) for (let j = 0; j <= cols; j++) {
      P.push((j / cols) * 2 - 1, r / rows, k, i * 2.399963); R.push(q);
      C.push(chars.indexOf(text[(j + r * 3) % text.length])); pos.push(0, 0, 0);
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
        gl_PointSize = uPx*.058*length(modelMatrix[0].xyz)*projectionMatrix[1][1]/-mv.z;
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
  const mk = (color, emissive) => new THREE.MeshStandardMaterial({
    color, emissive, emissiveIntensity: .30, side: THREE.DoubleSide, roughness: .8 });
  const blush = mk('#f7b3c8', '#c8406f'), ivory = mk('#f8e6e2', '#b8707f'), rose = mk('#ee86a8', '#b82a5e');
  const add = (phi, spread, height, r0, mat, q, order) => {
    const g = sheet(44, 26, (s, v) => {
      const top = height * (1 - .30 * pow(abs(s), 1.6)), y = v * top;
      const f = y / 3;
      const a = phi + s * spread * lerp(1.15, .92, v);
      const pleat = (sin(a * 15) * .034 + sin(a * 26 + 1) * .016) * max(.25, 1.15 - f * .7);
      const crumple = sin(a * 5 + y * 3.1) * .025 * f + sin(a * 9 - y * 5.3) * .010 * f;
      const flare = pow(v, 6) * (.16 + .10 * sin(s * 5 + q * 20));
      const r = .30 + r0 + 2.22 * pow(max(f, 0), .88) + pleat * (.4 + f) + crumple + .03 * s + flare;
      return [sin(a) * r, y, cos(a) * r];
    });
    const m = shadowed(new THREE.Mesh(g, mat));
    m.userData.order = order; group.add(m); sheets.push(m);
  };
  // back → front
  add(PI, 1.35, 4.05, .02, ivory, .1, 0); add(PI - .95, 1.15, 3.85, .05, blush, .5, .1); add(PI + .95, 1.15, 3.85, .06, blush, .8, .15);
  add(1.45, 1.05, 3.3, .08, ivory, .3, .3); add(-1.45, 1.05, 3.3, .09, ivory, .7, .35);
  add(.66, .95, 2.74, .11, blush, .2, .5); add(-.66, .95, 2.74, .135, blush, .9, .6);
  add(-.1, .62, 1.95, .165, rose, .45, .75);
  // the skirt under the ribbon
  for (let i = 0; i < 6; i++) {
    const phi = i * PI / 3 + .2, q = i * .37;
    const g = sheet(26, 14, (s, v) => {
      const y = -v * (1.55 + .14 * cos(s * 3 + q)) * (1 - .10 * abs(s));
      const a = phi + s * .82;
      const r = .30 + .014 * i + .52 * pow(v, 1.25) + (sin(a * 13) * .04 + sin(a * 23) * .015) * (.3 + v) + .03 * s;
      return [sin(a) * r, y, cos(a) * r];
    });
    const m = shadowed(new THREE.Mesh(g, i % 2 ? blush : ivory));
    m.userData.order = .2 + i * .05; group.add(m); sheets.push(m);
  }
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
    color: '#ffe9e8', roughness: .34, sheen: 1, sheenRoughness: .35, sheenColor: new THREE.Color('#ffb9cd'),
    side: THREE.DoubleSide, emissive: '#b8627c', emissiveIntensity: .05 });
  const add = geo => { const m = shadowed(new THREE.Mesh(geo, satin)); g.add(m); return m; };
  add(sheet(80, 6, (s, v) => {
    const a = s * PI, r = .50 + .02 * sin(v * PI) + .008 * sin(a * 9 + v * 6);
    return [sin(a) * r, (v - .5) * .34, cos(a) * r];
  }));
  for (const d of [-1, 1]) {
    const loop = (L, H, tilt, z) => strip(t => {
      const f = t * 2 * PI, x = L * .5 * (1 - cos(f)), y = H * sin(f) * pow(sin(f / 2), 1.2);
      return [d * (x * cos(tilt) - y * sin(tilt)), x * sin(tilt) + y * cos(tilt), z + .20 * sin(f / 2) - .10 * sin(f)];
    }, t => lerp(.14, .44, pow(sin(t * PI), .7)), t => {
      // the ribbon flares towards the viewer, so its width can be seen all the way round
      const f = t * 2 * PI, nx = -cos(f), ny = sin(f), rx = nx * cos(tilt) - ny * sin(tilt), ry = nx * sin(tilt) + ny * cos(tilt);
      return [d * rx * .66, ry * .66, .75];
    });
    add(loop(1.22, .37, .26, .55)); add(loop(1.0, .30, -.16, .60));
    const tail = (len, out, q, z) => strip(t =>
      [d * (.05 + out * pow(t, .8)) + .05 * sin(t * 7 + q) * t, -len * t + .06 * sin(t * PI), z + .10 * sin(t * 6 + q) * t + .13 * t],
      t => lerp(.15, .30, min(1, t * 4)), t => [cos(.25 * d * t), sin(.35 * d) * .5, .28 * sin(t * 5 + q)], 70);
    add(tail(2.05, .62, d, .58)); add(tail(1.55, .92, d + 2, .54));
  }
  const knot = shadowed(new THREE.Mesh(new THREE.SphereGeometry(.18, 24, 18), satin));
  knot.scale.set(.95, 1.1, .75); knot.position.set(0, 0, .66); g.add(knot);
  g.position.copy(TIE);
  return g;
}

function giftTag(text) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 416;
  const x = c.getContext('2d');
  x.fillStyle = '#eed6cc'; x.fillRect(0, 0, 768, 416);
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
  pivot.position.set(.70, -.62, 1.02); pivot.rotation.set(-.06, -.12, -.30);
  const curve = new THREE.CatmullRomCurve3([V(.04, 0, .74), V(.30, -.22, .96), V(.55, -.52, 1.05), pivot.position.clone()]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .012, 6), new THREE.MeshStandardMaterial({ color: '#d8a56c', roughness: .6 }));
  const g = new THREE.Group(); g.add(cord, pivot); g.position.copy(TIE);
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
  // flower stems
  for (const f of flowers) twig(TIE.clone().add(V(f.pos.x * .05, 0, f.pos.z * .05)), f.pos, .032, '#3f6b3a');
  // cut ends under the paper
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4, r = .06 + .30 * sqrt(i / 22);
    twig(TIE.clone().add(V(cos(a) * r * .6, 0, sin(a) * r * .6)), TIE.clone().add(V(cos(a) * r * 1.4, range(-1.95, -1.65), sin(a) * r * 1.4)), .036, i % 3 ? '#4c7a45' : '#6a8f4f');
  }
  // eucalyptus sprays reaching past the flowers
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399963 + .4, el = lerp(.10, .95, rnd()), R = range(2.6, 3.05);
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
  for (let i = 0; i < 260; i++) {
    const a = i * 2.399963, el = lerp(-.12, 1.35, rnd()), n = V(cos(a) * cos(el), sin(el), sin(a) * cos(el));
    if (!clear(n, .62)) continue;
    const p = n.clone().multiply(V(1.66, 1.18, 1.66)), s = range(.6, .9);
    if (flowers.some(f => f.dir.distanceTo(n) < .24)) continue;
    const dir = n.clone().add(V(range(-.8, .8), range(-.5, .6), range(-.8, .8)));
    blades.push({ p, q: basis(dir, n), s: V(s, s, s), c: new THREE.Color().setHSL(range(.30, .37), range(.35, .5), range(.10, .20)) });
  }
  // baby's breath
  const white = [new THREE.Color('#fffaf5'), new THREE.Color('#ffe3ea')];
  for (let i = 0; i < 58; i++) {
    const a = i * 2.399963 + 1.1, el = lerp(.05, 1.0, rnd()), n = V(cos(a) * cos(el), sin(el), sin(a) * cos(el));
    if (!clear(n, .95)) continue;
    const root = n.clone().multiply(V(1.8, 1.3, 1.8)), hub = n.clone().multiply(V(1, .82, 1)).multiplyScalar(range(2.4, 2.75));
    twig(root, hub, .009, '#8fa77c');
    for (let j = 0; j < 28; j++) {
      const e = hub.clone().add(V(range(-1, 1), range(-1, 1), range(-1, 1)).normalize().multiplyScalar(range(.06, .34))).addScaledVector(n, .1);
      if (j % 2 === 0) twig(hub, e, .005, '#9db58a');
      const s = range(.017, .036);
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
  const g = sheet(6, 8, (s, t) => {
    const w = .5 * pow(sin(PI * pow(lerp(.06, .93, t), .72)), .7) * s;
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
        vec3 transformed = T*position*(.13 + .13*iA.w);
        transformed += vec3((iA.x-.5)*11. + sin(uTime*.6 + iA.w*20.)*.5, 5.2 - fall*11., (iA.w-.5)*8. + cos(uTime*.5 + iA.x*20.)*.4);`);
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
  const heroDir = V(0, .66, .75).normalize();
  const dirs = arrange(total, heroDir);
  const place = d => {                       // tuck the lowest ring in so it sits inside the paper
    const w = 1.80 * lerp(.80, 1, min(1, max(0, (d.y + .1) / .5)));
    return d.clone().multiply(V(w, 1.36, w));
  };
  const rest = dirs.slice(1).map((dir, i) => {
    const peony = i % 3 === 1;
    return { dir: dir.clone().add(V(0, .14 + .42 * max(0, .4 - dir.y), 0)).normalize(), pos: place(dir).multiplyScalar(range(.98, 1.05)), peony, spin: range(0, 6.28),
      size: peony ? range(.58, .66) : range(.52, .64), open: range(.80, 1),
      colors: peony ? BLUSH[i % BLUSH.length] : PALETTE[(i * 5 + (i >> 2)) % PALETTE.length] };
  });
  // Bloom from the front rose outwards.
  rest.sort((a, b) => a.dir.distanceTo(heroDir) - b.dir.distanceTo(heroDir));
  rest.forEach((f, i) => { f.at = i / (rest.length - 1); });

  const hero = flowerBatch([{ dir: heroDir, pos: place(heroDir).multiplyScalar(1.15), size: .86, spin: .4, at: 0, colors: ['#c0034c', '#ff5f9e'] }],
    { petals: 34, na: 18, nv: 18, ruffle: 1, full: 0 }, shared);
  const roses = flowerBatch(rest.filter(f => !f.peony), { petals: 32, na: lite ? 7 : 9, nv: lite ? 9 : 10, ruffle: 1, full: 0 }, shared);
  const peonies = flowerBatch(rest.filter(f => f.peony), { petals: 58, na: lite ? 6 : 8, nv: lite ? 7 : 9, ruffle: 1.35, full: 1 }, shared);

  const aR = hero.mesh.geometry.attributes.aR, per = aR.count / 34;
  const letters = letterRose({ petalSeeds: Array.from({ length: 34 }, (_, i) => aR.getX(i * per)) }, chars, hero.uniforms);
  const h = hero.items[0];
  letters.pts.position.copy(h.pos); letters.pts.quaternion.copy(h.quat); letters.pts.scale.setScalar(h.size);

  const wrap = wrapping(), bow = ribbon(), label = giftTag(tag), green = greenery([h, ...rest], lite);
  root.add(hero.mesh, roses.mesh, peonies.mesh, letters.pts, wrap.group, bow, label.group, green);
  return { root, shared, hero, roses, peonies, letters, wrap, bow, label, green, heroDir, heroPos: h.pos };
}
