import config from './config.js?v=7';

const $ = s => document.querySelector(s);
const cover = $('#cover'), closing = $('#closing'), read = $('#read'), letter = $('#letter'), canvas = $('#scene');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const frozen = query.has('t') ? +query.get('t') : null;   // ?t=12 shows one moment, for checking the design

/* ---------- words ---------- */

$('.env-name').textContent = config.envelope;
$('.greeting').textContent = config.letter.greeting;
$('.body').append(...config.letter.paragraphs.map(t => Object.assign(document.createElement('p'), { textContent: t })));
$('.signoff').textContent = [config.letter.signoff, config.letter.signature].filter(Boolean).join('\n');

const openLetter = () => { if (!letter.open) letter.showModal(); };
read.onclick = openLetter;
$('#close').onclick = () => letter.close();
letter.onclick = e => { if (e.target === letter) letter.close(); };

let typed = -1;
function typeClosing(n) {
  n = Math.max(0, Math.min(config.closing.length + 1, Math.floor(n)));
  if (n === typed) return;
  typed = n;
  closing.textContent = config.closing.slice(0, n);
  if (n > config.closing.length) closing.append(Object.assign(document.createElement('span'), { className: 'heart', textContent: '♥\uFE0E' }));
}
function showRead() { read.disabled = false; read.classList.add('on'); }

/* ---------- scene ---------- */

let play = () => { typeClosing(999); showRead(); };   // without WebGL she still gets the letter

async function scene() {
  const THREE = await import('three');
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { RoomEnvironment }, B] = await Promise.all([
    import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'), import('three/addons/postprocessing/OutputPass.js'),
    import('three/addons/environments/RoomEnvironment.js'), import('./bouquet.js?v=7'),
    document.fonts.load('500 40px Caveat', config.tag),
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const world = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  world.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  world.environmentIntensity = .20;

  const camera = new THREE.PerspectiveCamera(32, 1, .1, 80);

  // plum backdrop with a soft light behind the flowers
  const back = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uR: { value: new THREE.Vector2(1, 1) }, uG: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec2 uR; uniform float uG, uT;
      float n(vec2 p){ return fract(sin(dot(p, vec2(12.99,78.23)))*43758.55); }
      void main(){ vec2 p = (gl_FragCoord.xy - uR*vec2(.5,.60))/uR.y;
        float d = length(p*vec2(1.15,1.));
        vec3 c = mix(vec3(.105,.014,.036)*(1.+uG*.45), vec3(.006,.001,.003), smoothstep(-.05, .74, d));
        for (int i = 0; i < 12; i++) {
          float f = float(i), a = fract(f*.618), z = fract(f*.387 + .2);
          vec2 q = vec2((a - .5)*max(1.1, uR.x/uR.y*1.1), fract(f*.273 + .1 + uT*.004*(.5+z)) - .62);
          float r = mix(.018, .055, z), e = length(p - q);
          float disc = smoothstep(r, r*.80, e)*(.55 + .45*smoothstep(r*.5, r, e));
          c += vec3(.16,.030,.062)*disc*(.22 + .20*sin(uT*.5 + f*2.1))*(.4 + uG*.6);
        }
        gl_FragColor = vec4(c + (n(gl_FragCoord.xy)-.5)*.0025, 1.); }`,
  }));
  back.renderOrder = -1;
  world.add(back);

  world.add(new THREE.HemisphereLight('#ffe3ea', '#8e3f5c', .65));
  const key = new THREE.DirectionalLight('#fff3ea', 2.85);
  key.position.set(-3.8, 6.2, 7.4); key.target.position.set(0, -.8, 0);
  key.castShadow = true;
  const small = Math.min(innerWidth, innerHeight) < 600;
  key.shadow.mapSize.setScalar(small ? 1536 : 2048);
  Object.assign(key.shadow.camera, { left: -3.8, right: 3.8, top: 4, bottom: -4, near: 1, far: 20 });
  key.shadow.normalBias = .025; key.shadow.bias = -.0006; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight('#ff6fa6', 2.3); rim.position.set(4.5, 3.4, -5);
  const fill = new THREE.DirectionalLight('#ffdde4', 1.0); fill.position.set(2.5, -1.5, 8);
  world.add(key, key.target, rim, fill);

  const b = B.buildBouquet({ tag: config.tag, chars: 'ilovemimi', lite: small });
  world.add(b.root);
  const drift = B.driftingPetals(small ? 34 : 54);
  world.add(drift.mesh);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const glow = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .6, .9);
  composer.addPass(new RenderPass(world, camera)); composer.addPass(glow); composer.addPass(new OutputPass());

  /* framing */
  let dirty = false;
  const wideP = new THREE.Vector3(), wideT = new THREE.Vector3(0, -1.32, 0), macroP = new THREE.Vector3(), macroT = b.heroPos.clone().addScaledVector(b.heroDir, .25);
  let ratio = Math.min(devicePixelRatio || 1, 2), W = 0, H = 0;
  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
    composer.setPixelRatio(ratio); composer.setSize(W, H);
    back.material.uniforms.uR.value.set(W * ratio, H * ratio);
    b.letters.u.uPx.value = H * ratio;
    camera.aspect = W / H; camera.updateProjectionMatrix();
    const half = Math.tan(camera.fov * Math.PI / 360);
    // fit the whole bouquet on any screen shape, above the closing line and button
    const free = 1 - Math.min(.3, 150 / H), dist = Math.max(3.72 / (half * free), 2.78 / (half * camera.aspect));
    wideT.set(0, -1.25 - (1 - free) * dist * half * .55, 0);
    wideP.set(0, .42, 1).normalize().multiplyScalar(dist).add(wideT);
    macroP.copy(macroT).addScaledVector(new THREE.Vector3(.10, .62, .80).normalize(), Math.max(1.12 / half, .92 / (half * camera.aspect)));
  }
  // resizing wipes the canvas, so it only happens right before a frame is drawn
  addEventListener('resize', () => { dirty = true; }); resize();

  /* turn it by hand; tap the tag for the letter */
  let yaw = 0, pitch = 0, vy = 0, drag = null, idle = 1, touched = -1e9, ready = false;
  const ray = new THREE.Raycaster(), m = new THREE.Vector2();
  const onTag = e => {
    m.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(m, camera);
    return !read.disabled && ray.intersectObject(b.label.card).length > 0;
  };
  canvas.onpointerdown = e => { if (!ready) return; vy = 0; drag = { x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (!drag) { canvas.classList.toggle('over-tag', onTag(e)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    vy = dx * .007; yaw += vy; pitch = THREE.MathUtils.clamp(pitch + dy * .003, -.22, .4); touched = performance.now();
  };
  canvas.onpointerup = e => { if (drag && drag.far < 8 && onTag(e)) openLetter(); drag = null; };
  canvas.onpointercancel = () => { drag = null; };

  /* timeline, in seconds */
  const span = (t, a, z) => THREE.MathUtils.clamp((t - a) / (z - a), 0, 1);
  const smooth = x => x * x * x * (x * (x * 6 - 15) + 10);
  const out = x => 1 - Math.pow(1 - x, 3);
  const T = { real: 3.2, pull: 3.7, wrap: 4.3, bloom: 6.4, last: 13.2, close: 14.2 };

  function pose(t, clock) {
    b.letters.u.uIn.value = span(t, 0, 1.7);
    b.letters.u.uOut.value = span(t, T.real, T.real + 3);
    b.letters.u.uTime.value = clock;
    b.letters.pts.visible = t < T.real + 3;
    b.letters.u.uBloom.value = .62 + .38 * smooth(span(t, .3, 3.6));
    b.hero.update(() => 1, () => 1);
    b.hero.mesh.material.colorWrite = t > T.real - .2;   // until then it only hides the letters behind it
    b.hero.stems.visible = t > T.wrap;
    b.hero.mesh.geometry.attributes.iBloom.array[0] = b.letters.u.uBloom.value;
    b.hero.uniforms.uReal.value = .001 + .999 * smooth(span(t, T.real - .2, T.real + 2.2));

    const grow = f => span(t, T.bloom + f.at * (T.last - T.bloom - 2.2), T.bloom + f.at * (T.last - T.bloom - 2.2) + 2.4);
    if (t < T.last + .5 || !pose.done) {
      const rise = f => span(t, T.wrap + .5 + f.delay * .9, T.wrap + 2.2 + f.delay * .9);
      b.roses.update(rise, grow); b.peonies.update(rise, grow);
      b.wrap.sheets.forEach(s => {
        const g = out(span(t, T.wrap + s.userData.order * 1.6, T.wrap + s.userData.order * 1.6 + 1.7));
        s.visible = g > 0; s.scale.set(.06 + .94 * g, Math.max(.001, g), .06 + .94 * g);
      });
      const g = out(span(t, T.wrap + .3, T.wrap + 2.9));
      b.green.visible = g > 0; b.green.scale.set(.3 + .7 * g, Math.max(.001, g), .3 + .7 * g);
      const r = span(t, T.wrap + 1.5, T.wrap + 2.7), pop = 1 + 1.9 * Math.pow(r - 1, 3) + .9 * Math.pow(r - 1, 2);
      b.bow.visible = r > 0; b.bow.scale.setScalar(Math.max(.001, pop));
      const l = out(span(t, T.wrap + 2.5, T.wrap + 3.5));
      b.label.group.visible = l > 0; b.label.group.scale.setScalar(Math.max(.001, l));
      b.roses.mesh.visible = b.peonies.mesh.visible = b.roses.stems.visible = b.peonies.stems.visible = t > T.wrap + .5;
      pose.done = t > T.last + .5;
    }
    const alive = span(t, T.last, T.close);
    b.label.pivot.rotation.z = -.30 + Math.sin(clock * 1.3) * .05;
    b.shared.uGlow.value = alive * (.5 + .5 * Math.sin(clock * 1.1));
    glow.strength = THREE.MathUtils.lerp(.70, .09, smooth(span(t, T.real, T.real + 2.5))) + alive * .03 * (1 + Math.sin(clock * 1.1));
    back.material.uniforms.uG.value = alive; back.material.uniforms.uT.value = clock;
    drift.uTime.value = clock + 30;

    const c = smooth(span(t, T.pull, T.pull + 4));
    camera.position.lerpVectors(macroP, wideP, c);
    const look = new THREE.Vector3().lerpVectors(macroT, wideT, c);
    camera.position.x += Math.sin(t * .35) * .25 * (1 - c);
    camera.lookAt(look);
    b.root.rotation.y = c * (yaw + Math.sin((t - T.pull) * .32) * .24 * idle);
    b.root.rotation.x = c * pitch;
    ready = c === 1;
    if (c === 0) b.root.rotation.y = (t - T.pull) * .035;
  
    typeClosing((t - T.close) * 11);
    if (t > T.close + 1.8) showRead();
  }

  let start = null, prev = 0, frame = 0, slow = 0, seen = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if ((start === null || letter.open) && !dirty) { if (start !== null) { start += now - prev; prev = now; } return; }
    const dt = Math.min(100, now - prev);
    if (start !== null && now - prev > 400) start += now - prev - 16;      // she switched tabs: carry on where it stopped
    prev = now;
    const k = dt / 16.7, resting = !drag && now - touched > 3500;
    if (!drag) { yaw += vy * k; vy *= Math.pow(.94, k); }
    idle += ((resting ? 1 : 0) - idle) * Math.min(1, .03 * k);
    if (resting) {                                       // drifts back so the tag faces her again
      const front = Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
      yaw += (front - yaw) * Math.min(1, .015 * k); pitch -= pitch * Math.min(1, .015 * k);
    }
    if (dirty) { dirty = false; resize(); }
    const t = frozen ?? (start === null ? 0 : calm ? 30 : (now - start) / 1000);
    pose(t, calm ? 4 : t);
    if (frame++ % (t < T.last ? 2 : 3) === 0) renderer.shadowMap.needsUpdate = true;
    composer.render();
    // phones that struggle get a slightly softer picture, not a stutter
    seen++; if (dt > 42) slow++;
    if (seen === 50) { if (slow > 25 && ratio > 1) { ratio = Math.max(1, ratio * .8); dirty = true; } seen = slow = 0; }
  }

  pose(30, 0); renderer.shadowMap.needsUpdate = true; composer.render();   // warm up every shader behind the envelope
  pose.done = false; pose(0, 0); composer.render();   // and leave the first moment on screen, not the last
  typeClosing(0); read.disabled = true; read.classList.remove('on');
  requestAnimationFrame(tick);
  play = () => { prev = performance.now(); start = prev; pose.done = false; };
}

const ready = scene().catch(e => { console.error(e); canvas.style.display = 'none'; });

$('#envelope').onclick = () => {
  if (cover.classList.contains('open')) return;
  cover.classList.add('open');
  Promise.all([ready, new Promise(r => setTimeout(r, calm ? 0 : 1000))]).then(() => play());
};
if (frozen !== null) { cover.style.display = 'none'; ready.then(() => play()); }
