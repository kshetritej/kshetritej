export type Point = { x: number; y: number; z: number };

/** hold: in the hand. spin: balanced on a raised index finger. inspect: two fingers up. */
export type Pose = 'hold' | 'spin' | 'inspect';

export type Frame = {
  /** The hand holding the book, if any. */
  holder?: Point[];
  /** A second hand steadying it: both together turn and stretch it. */
  other?: Point[];
  pose: Pose;
  /** Set on the frame the book is flicked away: camera pixels per frame. */
  thrown?: { x: number; y: number };
};

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Frames an open or missing hand is tolerated before the book goes back, so a flicker does not drop it. */
const OPEN_FRAMES = 10;
const LOST_FRAMES = 30;
/** Knuckle speed, in palm lengths per frame, that counts as a throw. */
const FLICK = 0.45;
/** Frames after a throw before the same closed hand can catch the book again. */
const RELOAD = 8;

/**
 * MediaPipe landmark numbers: 0 wrist, 4 thumb tip, 8 index tip, 9 middle knuckle, 12/16/20 other tips.
 * `canGrab` says whether a grip at this point is on the book.
 */
export function createHolder(canGrab: (at: Point) => boolean) {
  let holding: Point | undefined; // wrist of the holding hand in the last frame
  let trail: Point[] = []; // recent knuckle positions of that hand
  let open = 0;
  let lost = 0;
  let reload = 0;
  let before: { wrist: Point; grip: boolean }[] = [];
  const pinched = new Map<number, boolean>();

  const reset = () => {
    holding = undefined;
    trail = [];
    open = lost = 0;
  };

  /** While `flying`, any closed hand on the book catches it. */
  const read = (hands: Point[][], flying = false): Frame => {
    const seen = hands.slice(0, 2).map((hand, i) => {
      const palm = dist(hand[0], hand[9]) || 1;
      // Two thresholds, so a pinch held near the edge does not flicker.
      const pinch = dist(hand[4], hand[8]) / palm < (pinched.get(i) ? 0.6 : 0.4);
      pinched.set(i, pinch);
      const up = [8, 12, 16, 20].map((tip) => dist(hand[0], hand[tip]) > 1.6 * palm);
      const stretched = up.filter(Boolean).length;
      const at = { x: (hand[4].x + hand[8].x) / 2, y: (hand[4].y + hand[8].y) / 2, z: 0 };
      const pose: Pose = !pinch && up[0] && stretched === 1 ? 'spin' : !pinch && up[0] && up[1] && stretched === 2 ? 'inspect' : 'hold';
      // A pinch or a closed hand grips; a mostly stretched hand lets go.
      return { hand, palm, at, pose, wrist: hand[0], pinch, grip: pinch || stretched <= 1, open: !pinch && stretched >= 3 };
    });

    let holder: (typeof seen)[number] | undefined;
    let thrown: Frame['thrown'];
    if (reload) reload--;

    if (holding) {
      const from = holding;
      holder = [...seen].sort((a, b) => dist(a.wrist, from) - dist(b.wrist, from))[0];
      if (!holder) {
        if (++lost >= LOST_FRAMES) reset();
      } else {
        // A jump after losing sight of the hand is not a flick.
        if (lost) trail = [];
        lost = 0;
        holding = holder.wrist;
        trail = [...trail, holder.hand[9]].slice(-4);
        const [first] = trail;
        const last = trail[trail.length - 1];
        const velocity = { x: (last.x - first.x) / 3, y: (last.y - first.y) / 3 };
        open = holder.open ? open + 1 : 0;
        if (trail.length === 4 && Math.hypot(velocity.x, velocity.y) / holder.palm > FLICK) {
          thrown = velocity;
          reload = RELOAD;
          reset();
          holder = undefined;
        } else if (open >= OPEN_FRAMES) {
          reset();
          holder = undefined;
        }
      }
    } else if (!reload) {
      // Only closing the hand picks up: a fist carried onto the book does not.
      holder = seen.find((s) => {
        const was = [...before].sort((a, b) => dist(a.wrist, s.wrist) - dist(b.wrist, s.wrist))[0];
        return s.grip && (flying || (was && !was.grip)) && canGrab(s.at);
      });
      holding = holder?.wrist;
    }
    before = seen;

    const other = holder && seen.find((s) => s !== holder);
    return { holder: holder?.hand, other: other?.hand, pose: holder?.pose ?? 'hold', thrown };
  };

  return { read, reset };
}
