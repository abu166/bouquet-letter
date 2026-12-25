import config from './config.js';

const $ = s => document.querySelector(s);
const cover = $('#cover'), opening = $('#opening'), closing = $('#closing'), read = $('#read'), letter = $('#letter'), canvas = $('#scene');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const frozen = query.has('t') ? +query.get('t') : null;   // ?t=12 shows one moment, for checking the design

/* ---------- words ---------- */

$('.env-name').textContent = config.envelope;
opening.textContent = config.opening;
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
    import('three/addons/environments/RoomEnvironment.js'), import('./bouquet.js'),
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
    side: THREE.BackSide, depthWrite: false, uniforms: { uR: { value: new THREE.Vector2(1, 1) }, uG: { value: 0 } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec2 uR; uniform float uG;
      float n(vec2 p){ return fract(sin(dot(p, vec2(12.99,78.23)))*43758.55); }
      void main(){ vec2 p = (gl_FragCoord.xy - uR*vec2(.5,.60))/uR.y;
        float d = length(p*vec2(1.15,1.));
        vec3 c = mix(vec3(.066,.006,.022)*(1.+uG*.7), vec3(.007,.002,.004), smoothstep(0., .72, d));
        gl_FragColor = vec4(c + (n(gl_FragCoord.xy)-.5)*.0025, 1.); }`,
  }));
  world.add(back);

  world.add(new THREE.HemisphereLight('#ffe3ea', '#6a2844', .55));
  const key = new THREE.DirectionalLight('#fff1ee', 2.5);
  key.position.set(-4.2, 7.2, 6.2); key.target.position.set(0, -.8, 0);
  key.castShadow = true;
  const small = Math.min(innerWidth, innerHeight) < 600;
  key.shadow.mapSize.setScalar(small ? 1536 : 2048);
  Object.assign(key.shadow.camera, { left: -3.8, right: 3.8, top: 4, bottom: -4, near: 1, far: 20 });
  key.shadow.normalBias = .025; key.shadow.bias = -.0006; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight('#ff5b9a', 1.9); rim.position.set(4.5, 3.4, -5);
  const fill = new THREE.DirectionalLight('#ffd6e2', .75); fill.position.set(3, -1, 8);
  world.add(key, key.target, rim, fill);

  const b = B.buildBouquet({ tag: config.tag, chars: 'iloveyou', lite: small });
  world.add(b.root);
  const drift = B.driftingPetals(small ? 46 : 70);
  world.add(drift.mesh);

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const glow = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .6, .9);
  composer.addPass(new RenderPass(world, camera)); composer.addPass(glow); composer.addPass(new OutputPass());

  /* framing */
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
    const free = 1 - Math.min(.3, 150 / H), dist = Math.max(3.8 / (half * free), 3.3 / (half * camera.aspect));
    wideT.set(0, -1.25 - (1 - free) * dist * half * .55, 0);
    wideP.set(0, .30, 1).normalize().multiplyScalar(dist).add(wideT);
    macroP.copy(macroT).addScaledVector(new THREE.Vector3(.10, .62, .80).normalize(), Math.max(1.28 / half, 1.02 / (half * camera.aspect)));
  }
  addEventListener('resize', resize); resize();

  /* turn it by hand; tap the tag for the letter */
  let yaw = 0, pitch = 0, vy = 0, drag = null, idle = 1;
  const ray = new THREE.Raycaster(), m = new THREE.Vector2();
  const onTag = e => {
    m.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(m, camera);
    return !read.disabled && ray.intersectObject(b.label.card).length > 0;
  };
  canvas.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (!drag) { canvas.classList.toggle('over-tag', onTag(e)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    vy = dx * .007; yaw += vy; pitch = THREE.MathUtils.clamp(pitch + dy * .003, -.22, .5); idle = 0;
  };
  canvas.onpointerup = e => { if (drag && drag.far < 8 && onTag(e)) openLetter(); drag = null; };
  canvas.onpointercancel = () => { drag = null; };

  /* timeline, in seconds */
  const span = (t, a, z) => THREE.MathUtils.clamp((t - a) / (z - a), 0, 1);
  const smooth = x => x * x * x * (x * (x * 6 - 15) + 10);
  const out = x => 1 - Math.pow(1 - x, 3);
  const T = { real: 4.0, pull: 4.6, wrap: 6.0, bloom: 7.8, last: 15.4, close: 17.6, end: 20 };

  function pose(t, clock) {
    b.letters.u.uIn.value = span(t, 0, 2.0);
    b.letters.u.uOut.value = span(t, T.real, T.real + 3);
    b.letters.u.uTime.value = clock;
    b.letters.pts.visible = t < T.real + 3;
    b.letters.u.uBloom.value = .62 + .38 * smooth(span(t, .4, 4.2));
    b.hero.update(() => 1);
    b.hero.mesh.geometry.attributes.iBloom.array[0] = b.letters.u.uBloom.value;
    b.hero.uniforms.uReal.value = .012 + .988 * smooth(span(t, T.real - .2, T.real + 2.2));

    const grow = f => span(t, T.bloom + f.at * (T.last - T.bloom - 2.2), T.bloom + f.at * (T.last - T.bloom - 2.2) + 2.4);
    if (t < T.last + .5 || !pose.done) {
      b.roses.update(grow); b.peonies.update(grow);
      b.wrap.sheets.forEach(s => {
        const g = out(span(t, T.wrap + s.userData.order * 1.6, T.wrap + s.userData.order * 1.6 + 1.7));
        s.visible = g > 0; s.scale.set(.25 + .75 * g, Math.max(.001, g), .25 + .75 * g);
      });
      const g = out(span(t, T.wrap + .3, T.wrap + 2.9));
      b.green.visible = g > 0; b.green.scale.set(.3 + .7 * g, Math.max(.001, g), .3 + .7 * g);
      const r = span(t, T.wrap + 1.7, T.wrap + 3), pop = 1 + 1.9 * Math.pow(r - 1, 3) + .9 * Math.pow(r - 1, 2);
      b.bow.visible = r > 0; b.bow.scale.setScalar(Math.max(.001, pop));
      const l = out(span(t, T.wrap + 2.5, T.wrap + 3.5));
      b.label.group.visible = l > 0; b.label.group.scale.setScalar(Math.max(.001, l));
      b.roses.mesh.visible = b.peonies.mesh.visible = t > T.bloom;
      pose.done = t > T.last + .5;
    }
    const alive = span(t, T.last, T.close);
    b.label.pivot.rotation.z = -.30 + Math.sin(clock * 1.3) * .05;
    b.shared.uGlow.value = alive * (.5 + .5 * Math.sin(clock * 1.1));
    glow.strength = THREE.MathUtils.lerp(.70, .09, smooth(span(t, T.real, T.real + 2.5))) + alive * .03 * (1 + Math.sin(clock * 1.1));
    back.material.uniforms.uG.value = alive;
    drift.uTime.value = clock + 30;

    const c = smooth(span(t, T.pull, T.pull + 4.6));
    camera.position.lerpVectors(macroP, wideP, c);
    const look = new THREE.Vector3().lerpVectors(macroT, wideT, c);
    camera.position.x += Math.sin(t * .35) * .25 * (1 - c);
    camera.lookAt(look);
    b.root.rotation.y = c * (yaw + Math.sin((t - T.pull) * .32) * .30 * idle);
    b.root.rotation.x = c * pitch;
    if (c === 0) b.root.rotation.y = (t - T.pull) * .035;
  
    opening.style.opacity = span(t, 8.4, 9.6) * (1 - span(t, 14.2, 15.4));
    typeClosing((t - T.close) * 11);
    if (t > T.close + 2) showRead();
  }

  let start = null, prev = 0, frame = 0, slow = 0, seen = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (start === null || letter.open) { if (start !== null) { start += now - prev; prev = now; } return; }
    const dt = Math.min(100, now - prev);
    if (now - prev > 400) start += now - prev - 16;      // she switched tabs: carry on where it stopped
    prev = now;
    if (!drag) { yaw += vy; vy *= .94; }
    const t = frozen ?? (calm ? 30 : (now - start) / 1000);
    pose(t, calm ? 4 : t);
    if (frame++ % (t < T.last ? 2 : 3) === 0) renderer.shadowMap.needsUpdate = true;
    composer.render();
    // phones that struggle get a slightly softer picture, not a stutter
    seen++; if (dt > 42) slow++;
    if (seen === 50) { if (slow > 25 && ratio > 1) { ratio = Math.max(1, ratio * .8); resize(); } seen = slow = 0; }
  }

  pose(30, 0); renderer.shadowMap.needsUpdate = true; composer.render();   // warm up every shader behind the envelope
  pose.done = false; pose(0, 0); typeClosing(0); read.disabled = true; read.classList.remove('on');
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
