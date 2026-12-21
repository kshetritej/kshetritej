import * as THREE from 'three';

/** Lays the scene on a silver screen and traces its edges with a light stylus line. */
const SKETCH = /* glsl */ `
  uniform sampler2D scene;
  uniform vec2 size;
  uniform float px;
  varying vec2 vUv;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

  // Colour at a point, with the empty background read as blank screen.
  vec3 shade(vec2 p) {
    vec4 c = texture2D(scene, p / size);
    return mix(vec3(0.84, 0.84, 0.815), pow(c.rgb / max(c.a, 0.001), vec3(0.4545)), c.a);
  }
  float tone(vec2 p) { return dot(shade(p), vec3(0.299, 0.587, 0.114)); }

  void main() {
    vec2 p = vUv * size;
    float gx = tone(p + vec2(px, 0.0)) - tone(p - vec2(px, 0.0));
    float gy = tone(p + vec2(0.0, px)) - tone(p - vec2(0.0, px));
    float ink = smoothstep(0.3, 0.7, length(vec2(gx, gy)));
    vec3 colour = shade(p) + (hash(floor(p)) - 0.5) * 0.05;
    gl_FragColor = vec4(mix(colour, vec3(0.1), ink * 0.6), 1.0);
  }
`;

/** A flat picture painted in code, for the faces the cover photo does not show. */
function painted(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function mountShelf(root: HTMLElement) {
  const view = root.querySelector<HTMLElement>('.view')!;
  const link = view.querySelector<HTMLAnchorElement>('a')!;
  const image = link.querySelector('img')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 0.6, 8.4);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 4, 5);
  scene.add(sun);

  const paint = (color: number, map?: THREE.Texture) => new THREE.MeshLambertMaterial({ color, map: map ?? null });
  const sharpen = (texture: THREE.Texture) => {
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return texture;
  };
  const cover = sharpen(new THREE.TextureLoader().load(image.src, () => draw()));
  cover.colorSpace = THREE.SRGBColorSpace;

  const RED = '#a3271f';
  const spine = painted(128, 720, (pen) => {
    pen.fillStyle = RED;
    pen.fillRect(0, 0, 128, 720);
    pen.fillStyle = '#e9c65a';
    pen.fillRect(0, 36, 128, 10);
    pen.fillRect(0, 674, 128, 10);
    pen.translate(64, 360);
    pen.rotate(Math.PI / 2);
    pen.textAlign = 'center';
    pen.fillStyle = '#f7ecd0';
    pen.font = '600 40px Georgia, serif';
    pen.fillText(root.dataset.title!, 0, -4, 600);
    pen.font = '26px Georgia, serif';
    pen.fillText(root.dataset.author!, 0, 38, 600);
  });
  const back = painted(460, 720, (pen) => {
    pen.fillStyle = RED;
    pen.fillRect(0, 0, 460, 720);
    pen.strokeStyle = '#e9c65a';
    pen.lineWidth = 8;
    pen.strokeRect(28, 28, 404, 664);
  });
  /** Stacked leaves: thin lines along one direction. */
  const leaves = (across: boolean) =>
    painted(128, 128, (pen) => {
      pen.fillStyle = '#f1e9d2';
      pen.fillRect(0, 0, 128, 128);
      pen.fillStyle = '#c9bc98';
      for (let i = 3; i < 128; i += 6) pen.fillRect(across ? 0 : i, across ? i : 0, across ? 128 : 2, across ? 2 : 128);
    });

  const red = paint(0xa3271f);
  const slab = (w: number, h: number, d: number, x: number, z: number, faces: THREE.Material | THREE.Material[]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), faces);
    mesh.position.set(x, 0.15, z);
    return mesh;
  };
  // Faces in three.js order: +x, -x, top, bottom, front, back.
  const foreEdge = paint(0xffffff, leaves(false));
  const headTail = paint(0xffffff, leaves(true));
  const volume = new THREE.Group();
  volume.add(
    slab(2.3, 3.6, 0.08, 0, 0.29, [red, red, red, red, paint(0xffffff, cover), red]),
    slab(2.3, 3.6, 0.08, 0, -0.29, [red, red, red, red, red, paint(0xffffff, sharpen(back))]),
    slab(0.08, 3.6, 0.5, -1.11, 0, [red, paint(0xffffff, sharpen(spine)), red, red, red, red]),
    slab(2.15, 3.48, 0.5, 0.005, 0, [foreEdge, red, headTail, headTail, red, red]),
  );
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 1.3), paint(0x8a6440));
  shelf.position.y = -1.75;
  const world = new THREE.Group();
  world.add(volume, shelf);
  scene.add(world);

  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const uniforms = { scene: { value: target.texture }, size: { value: new THREE.Vector2() }, px: { value: dpr } };
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Scene();
  quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.0); }',
    fragmentShader: SKETCH,
  })));

  function draw() {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(quad, flat);
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = view;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    target.setSize(w * dpr, h * dpr);
    uniforms.size.value.set(w * dpr, h * dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }

  view.prepend(renderer.domElement);
  root.classList.add('live');
  new ResizeObserver(resize).observe(view);

  // Pointer mode opens the book's page; hand mode grabs it and turns it.
  let hand = false;
  let grabbed: { x: number; y: number } | undefined;
  const turn = { x: 0, y: -0.45 };

  const air = root.querySelector<HTMLElement>('.air')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const say = (text: string) => {
    if (status.textContent !== text) status.textContent = text;
  };
  let session: Promise<ReturnType<typeof import('./air').openAir>> | undefined;

  async function useHands(on: boolean) {
    say('');
    if (!on) return (await session)?.stop();
    Object.assign(turn, { x: 0, y: -0.45 });
    say('Loading hand tracking');
    session ??= import('./air').then(({ openAir }) => {
      const layer = openAir(air, volume, {
        view,
        say,
        turn: () => world.quaternion,
        take: (taken) => (volume.visible = !taken),
      });
      layer.button.onclick = () => select(false);
      return layer;
    });
    const ready = await session;
    if (hand) ready.start();
  }

  function select(next: boolean) {
    if (next === hand) return;
    hand = next;
    root.classList.toggle('hand', hand);
    for (const button of buttons) button.setAttribute('aria-pressed', String((button.dataset.mode === 'hand') === hand));
    useHands(hand);
  }
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-mode]');
  for (const button of buttons) button.addEventListener('click', () => select(button.dataset.mode === 'hand'));
  const handButton = root.querySelector<HTMLButtonElement>('[data-mode=hand]')!;
  for (const type of ['pointerenter', 'focus'] as const) {
    handButton.addEventListener(type, () => import('./hands').then((hands) => hands.preload()), { once: true });
  }
  // The camera stays off while nobody is looking.
  document.addEventListener('visibilitychange', () => document.hidden && select(false));
  document.addEventListener('keydown', (event) => event.key === 'Escape' && select(false));

  view.addEventListener('pointerdown', (event) => {
    if (!hand) return;
    event.preventDefault();
    view.setPointerCapture(event.pointerId);
    grabbed = { x: event.clientX, y: event.clientY };
  });
  view.addEventListener('pointermove', (event) => {
    if (!grabbed) return;
    turn.y += (event.clientX - grabbed.x) * 0.012;
    turn.x = THREE.MathUtils.clamp(turn.x + (event.clientY - grabbed.y) * 0.012, -0.9, 0.9);
    grabbed = { x: event.clientX, y: event.clientY };
  });
  for (const type of ['pointerup', 'pointercancel'] as const) view.addEventListener(type, () => (grabbed = undefined));
  link.addEventListener('click', (event) => {
    if (hand) event.preventDefault();
  });

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setAnimationLoop((time) => {
    const sway = still || hand ? 0 : Math.sin(time / 1400) * 0.25;
    world.rotation.y += (turn.y + sway - world.rotation.y) * 0.15;
    world.rotation.x += (turn.x - world.rotation.x) * 0.15;
    if (view.clientWidth) draw();
  });
}
