import * as THREE from 'three';
import { createHolder, type Point, type Pose } from '../lib/gestures';
import { BONES, trackHands } from './hands';

/** Camera space is scaled up a little, so the edges of the screen are within easy reach. */
const REACH = 1.3;
/** World units visible from top to bottom of the full screen. */
const TALL = 10;
/** Height of the book model, and how much of the shelf view it fills. */
const BOOK = 3.6;
const SHELF_FILL = BOOK / (2 * 8.4 * Math.tan(THREE.MathUtils.degToRad(16)));
/** Milliseconds for the book to leave the shelf, or to return to it. */
const FLIGHT = 700;

/** Wrists only turn so far, so the book turns this many times further than the hand does. */
const GAIN = 2.6;
/** World units per second squared that pull a thrown book down. */
const GRAVITY = 16;
/** The inspect flourish, in milliseconds, and its stops as [when, pitch, yaw, roll]. */
const INSPECT = 4200;
const TOUR = [
  [0, 0, 0, 0],
  [0.18, 0.15, 1.45, -0.15],
  [0.4, 0, Math.PI, 0.1],
  [0.6, -0.2, 4.6, 0.2],
  [0.8, 1.1, Math.PI * 2, 0],
  [1, 0, Math.PI * 2, 0],
];
const HINTS = {
  free: 'Pinch or grab the book to pick it up',
  hold: 'Two fingers: inspect. One finger: spin. Flick: throw. Both hands: turn and stretch. Open hand: put back.',
  fly: 'Grab it to catch it',
};

/** How far a spinning book's far edge is lifted, so its flat cover can be seen. */
const SPIN_TILT = 0.45;
/** A book lying flat on a fingertip: cover up, turning about the upright axis. */
const flat = (spin: number) =>
  new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(1, 0, 0), SPIN_TILT)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Hand mode: draws your hands over the whole page, and lets one of them take the book
 * off the shelf and turn it about as if it were real. `start` turns the camera on.
 */
export function openAir(
  air: HTMLElement,
  book: THREE.Object3D,
  shelf: { view: HTMLElement; turn: () => THREE.Quaternion; take: (taken: boolean) => void; say: (text: string) => void },
) {
  const [stage, sketch] = air.querySelectorAll('canvas');
  const hint = air.querySelector('p')!;
  const close = air.querySelector('button')!;
  const pen = sketch.getContext('2d')!;
  document.body.append(air);

  const renderer = new THREE.WebGLRenderer({ canvas: stage, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 4, 5);
  scene.add(new THREE.AmbientLight(0xffffff, 1.8), sun);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  camera.position.z = TALL / 2 / Math.tan(THREE.MathUtils.degToRad(16));
  const held = book.clone();
  held.visible = false;
  scene.add(held);

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    sketch.width = window.innerWidth;
    sketch.height = window.innerHeight;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  let size = { w: 640, h: 480 };
  const screen = (p: Point) => ({
    x: window.innerWidth * (0.5 + (p.x / size.w - 0.5) * REACH),
    y: window.innerHeight * (0.5 + (p.y / size.h - 0.5) * REACH),
  });
  const inside = (at: Point, x: number, y: number, rx: number, ry: number) => {
    const p = screen(at);
    return Math.abs(p.x - x) < rx && Math.abs(p.y - y) < ry;
  };
  /** A grip counts on the shelf, or on the book itself once it is in the air. */
  const holder = createHolder((at) => {
    if (flying) {
      const unit = window.innerHeight / TALL;
      const reach = BOOK * held.scale.x * unit * 0.8;
      return inside(at, window.innerWidth / 2 + held.position.x * unit, window.innerHeight / 2 - held.position.y * unit, reach, reach);
    }
    const box = shelf.view.getBoundingClientRect();
    return inside(at, box.left + box.width / 2, box.top + box.height / 2, box.width / 2 + 80, box.height / 2 + 80);
  });

  /** Which way a hand is turned: along the fingers, across the knuckles, and out of the palm. */
  function facing(hand: Point[]) {
    const v = (i: number) => new THREE.Vector3(hand[i].x, -hand[i].y, -hand[i].z);
    const up = v(9).sub(v(0)).normalize();
    const across = v(5).sub(v(17)).addScaledVector(up, -v(5).sub(v(17)).dot(up)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, across.clone().cross(up)));
  }
  const palm = (hand: Point[]) => Math.hypot(hand[9].x - hand[0].x, hand[9].y - hand[0].y, hand[9].z - hand[0].z);

  // Recorded at the moment of picking up, so the book moves relative to how you took it.
  let grasp: { turn: THREE.Quaternion; palm: number } | undefined;
  // The same for the second hand: how far apart they were, and at what angle and depth.
  let pair: { span: number; roll: number; lean: number; scale: number; turn: THREE.Quaternion } | undefined;
  const goal = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: 1.6 };
  let pose: Pose = 'hold';

  const place = (p: Point) => {
    const at = screen(p);
    const unit = TALL / window.innerHeight;
    return new THREE.Vector3((at.x - window.innerWidth / 2) * unit, (window.innerHeight / 2 - at.y) * unit, 0);
  };

  function amplify(turn: THREE.Quaternion) {
    const angle = 2 * Math.acos(Math.min(1, Math.abs(turn.w)));
    if (angle < 1e-4) return turn.identity();
    const axis = new THREE.Vector3(turn.x, turn.y, turn.z).multiplyScalar(Math.sign(turn.w) || 1).normalize();
    return turn.setFromAxisAngle(axis, angle * GAIN);
  }

  function carry(hand: Point[], other: Point[] | undefined) {
    const turn = facing(hand);
    grasp ??= { turn: turn.clone(), palm: palm(hand) };

    if (pose === 'spin') {
      // Balanced on the fingertip, sitting just above it.
      goal.scale = 1.2;
      goal.at.copy(place(hand[8]));
      // Half the height a tilted flat book takes up on screen, so it rests on the tip.
      const half = (BOOK * Math.sin(SPIN_TILT) * goal.scale) / 2;
      goal.at.y = Math.min(goal.at.y + half + 0.2, TALL / 2 - half - 0.2);
      pair = undefined;
      return;
    }

    if (other) {
      // Held between two hands: tilt them to roll it, push one forward to swing it round,
      // raise or lower both to tip it, and pull them apart to stretch it.
      const [left, right] = place(hand[9]).x < place(other[9]).x ? [hand, other] : [other, hand];
      const a = place(left[9]);
      const b = place(right[9]);
      const middle = a.clone().add(b).multiplyScalar(0.5);
      const span = a.distanceTo(b) || 1;
      const roll = Math.atan2(b.y - a.y, b.x - a.x);
      const lean = Math.log(palm(right) / palm(left));
      pair ??= { span, roll, lean, scale: goal.scale, turn: goal.turn.clone() };
      goal.at.copy(middle);
      goal.scale = THREE.MathUtils.clamp(pair.scale * (span / pair.span), 0.6, 4.5);
      const swing = new THREE.Euler(-middle.y * 0.35, (lean - pair.lean) * 5 + middle.x * 0.45, roll - pair.roll);
      goal.turn.setFromEuler(swing).multiply(pair.turn);
      return;
    }

    if (pair) {
      // Back to one hand: carry on from the angle and size the two left it at.
      grasp = { turn: amplify(goal.turn.clone()).identity().copy(turn), palm: palm(hand) * (1.6 / goal.scale) };
      settled.copy(goal.turn);
      pair = undefined;
    }
    goal.at.copy(place(hand[9]));
    goal.turn.copy(amplify(turn.clone().multiply(grasp.turn.clone().invert()))).multiply(settled);
    // Bringing your hand nearer the camera brings the book nearer you.
    goal.scale = THREE.MathUtils.clamp((palm(hand) / grasp.palm) * 1.6, 0.6, 4.5);
  }

  // `lift` runs from 0 (on the shelf) to 1 (out of it). The book is blended between the two.
  let holding = false;
  let flying: { speed: THREE.Vector3; spin: THREE.Vector3 } | undefined;
  let lift = 0;
  let last = 0;
  let stopCamera: (() => void) | undefined;
  const hand = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), scale: 1 };
  const settled = new THREE.Quaternion(); // orientation left behind by a two hand hold
  let spun = 0;
  let spinning = 0; // 0 held, 1 lying flat and turning
  let touring = 0; // milliseconds into the inspect flourish, 0 when not playing
  let fingers = 0; // frames two fingers have been up
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function letGo() {
    holding = false;
    grasp = pair = undefined;
    pose = 'hold';
    fingers = 0;
  }

  /** Sends the book back to the shelf from wherever it is. */
  function release() {
    letGo();
    flying = undefined;
    touring = 0;
    settled.identity();
    hand.at.copy(held.position);
    hand.turn.copy(held.quaternion);
    hand.scale = held.scale.x;
    goal.at.copy(hand.at);
    goal.turn.copy(hand.turn);
    goal.scale = hand.scale;
    air.classList.remove('holding');
  }

  function tour(t: number) {
    const i = TOUR.findIndex(([when]) => when >= t);
    const from = TOUR[Math.max(i - 1, 0)];
    const to = TOUR[Math.max(i, 0)];
    const k = ease((t - from[0]) / (to[0] - from[0] || 1));
    const at = (n: number) => THREE.MathUtils.lerp(from[n], to[n], k);
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(at(1), at(2), at(3)));
  }

  function frame(time: number) {
    const ms = Math.min(time - last, 50);
    last = time;
    const dt = ms / 1000;
    lift = THREE.MathUtils.clamp(lift + (holding || flying ? 1 : -1) * (still ? 1 : ms / FLIGHT), 0, 1);

    if (flying) {
      flying.speed.y -= GRAVITY * dt;
      held.position.addScaledVector(flying.speed, dt);
      held.rotateX(flying.spin.x * dt);
      held.rotateY(flying.spin.y * dt);
      held.rotateZ(flying.spin.z * dt);
      const wall = (TALL / 2) * camera.aspect - 0.8;
      if (Math.abs(held.position.x) > wall) {
        flying.speed.x *= -0.7;
        held.position.x = Math.sign(held.position.x) * wall;
      }
      if (held.position.y > TALL / 2 - 0.8 && flying.speed.y > 0) flying.speed.y *= -0.5;
      renderer.render(scene, camera);
      // Missed: it finds its own way home.
      if (held.position.y < -TALL / 2 - 3) release();
      return;
    }

    // The hand's pose is smoothed on its own, so tracking jitter never reaches the book.
    const follow = 1 - Math.pow(0.001, dt * 3);
    hand.at.lerp(goal.at, follow);
    hand.turn.slerp(goal.turn, follow);
    hand.scale += (goal.scale - hand.scale) * follow;

    const shown = { at: hand.at.clone(), turn: hand.turn.clone(), scale: hand.scale };
    spinning = THREE.MathUtils.clamp(spinning + (pose === 'spin' ? dt : -dt) * 3.5, 0, 1);
    spun = spinning ? spun + dt * 9 : 0;
    if (spinning) shown.turn.slerp(flat(spun), ease(spinning));
    if (touring) {
      touring += ms;
      const t = Math.min(touring / INSPECT, 1);
      // Like looking over a weapon: it comes up close, turns about, and returns to the hand.
      const near = ease(Math.min(1, t / 0.15, (1 - t) / 0.15));
      shown.at.lerp(new THREE.Vector3(0.6, -0.3, 2), near);
      shown.turn.slerp(tour(t), near);
      shown.scale = THREE.MathUtils.lerp(shown.scale, 1.9, near);
      if (t === 1) touring = 0;
    }

    // Where the book sits on the shelf right now, in full screen units. Read each frame, as the page may scroll.
    const box = shelf.view.getBoundingClientRect();
    const unit = TALL / window.innerHeight;
    const t = ease(lift);
    held.position
      .set((box.left + box.width / 2 - window.innerWidth / 2) * unit, (window.innerHeight / 2 - box.top - box.height / 2) * unit, 0)
      .lerp(shown.at, t);
    held.quaternion.copy(shelf.turn()).slerp(shown.turn, t);
    held.scale.setScalar(THREE.MathUtils.lerp((box.height * SHELF_FILL * unit) / BOOK, shown.scale, t));
    renderer.render(scene, camera);

    if (lift === 0 && !holding) rest();
  }

  /** The book is home: hand it back to the shelf, and close the layer if the camera is off. */
  function rest() {
    renderer.setAnimationLoop(null);
    held.visible = false;
    shelf.take(false);
    renderer.clear();
    if (!stopCamera) air.hidden = true;
  }

  function take() {
    holding = true;
    air.classList.add('holding');
    if (flying) {
      // Caught: carry on from how it was turned in the air.
      flying = undefined;
      settled.copy(held.quaternion);
      hand.turn.copy(held.quaternion);
      hand.at.copy(held.position);
      return;
    }
    if (held.visible) return;
    hand.scale = goal.scale;
    hand.at.copy(goal.at);
    hand.turn.copy(goal.turn);
    held.visible = true;
    last = performance.now();
    frame(last);
    shelf.take(true);
    renderer.setAnimationLoop(frame);
  }

  function draw(hands: Point[][]) {
    pen.clearRect(0, 0, sketch.width, sketch.height);
    pen.strokeStyle = pen.fillStyle = 'crimson';
    pen.lineWidth = 2;
    for (const hand of hands) {
      const points = hand.map(screen);
      for (const { start: a, end: b } of BONES()) {
        pen.beginPath();
        pen.moveTo(points[a].x, points[a].y);
        pen.lineTo(points[b].x, points[b].y);
        pen.stroke();
      }
      points.forEach((p, i) => {
        const side = i === 4 || i === 8 ? 12 : 6;
        pen.fillRect(p.x - side / 2, p.y - side / 2, side, side);
      });
    }
  }

  function tracked(hands: Point[][], w: number, h: number) {
    size = { w, h };
    const next = holder.read(hands, !!flying);
    if (next.holder) {
      pose = next.pose;
      fingers = pose === 'inspect' ? fingers + 1 : 0;
      if (fingers === 6 && !touring) touring = 1;
      if (pose === 'spin') touring = 0;
      carry(next.holder, next.other);
      if (!holding) take();
      hint.textContent = HINTS.hold;
    } else if (next.thrown && holding) {
      const perSecond = (TALL / window.innerHeight) * 30 * REACH * (window.innerHeight / size.h);
      const speed = new THREE.Vector3(next.thrown.x * perSecond, -next.thrown.y * perSecond, 0).clampLength(4, 18);
      // It goes up a little however you flick it, and tumbles with the direction of the throw.
      speed.y += 4;
      flying = { speed, spin: new THREE.Vector3(-speed.y * 0.5, speed.x * 0.8, -speed.x * 0.3) };
      letGo();
      touring = 0;
      hint.textContent = HINTS.fly;
    } else if (holding) {
      release();
      hint.textContent = HINTS.free;
    } else if (!flying) hint.textContent = HINTS.free;
    draw(hands);
  }

  return {
    button: close,
    start() {
      air.classList.remove('leaving');
      air.hidden = false;
      resize();
      stopCamera = trackHands((text) => {
        hint.textContent = text;
        shelf.say(text);
      }, tracked);
    },
    /** Turns the camera off. A held book floats home before the layer closes. */
    stop() {
      stopCamera?.();
      stopCamera = undefined;
      holder.reset();
      if (held.visible) release();
      else letGo();
      draw([]);
      hint.textContent = '';
      air.classList.add('leaving');
      if (!held.visible) air.hidden = true;
    },
  };
}
