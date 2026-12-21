import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Point } from '../lib/gestures';

// Fetched only once someone picks hand mode. The camera picture itself never leaves the device.
const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const BONES = () => HandLandmarker.HAND_CONNECTIONS;

let model: Promise<HandLandmarker> | undefined;
const load = () =>
  (model ??= FilesetResolver.forVisionTasks(WASM)
    .then((files) => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'VIDEO', numHands: 2 }))
    .catch((error) => {
      model = undefined;
      throw error;
    }));

/** Starts the download early, when someone looks likely to want it. A failure is reported later, on use. */
export const preload = () => void load().catch(() => {});

/**
 * Starts the camera and reports the hands in every frame, mirrored, in camera pixels.
 * The video is never put on the page. Returns a function that stops everything.
 */
export function trackHands(
  say: (text: string) => void,
  act: (hands: Point[][], width: number, height: number) => void,
) {
  let stopped = false;
  let frame = 0;
  let stream: MediaStream | undefined;
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };

  (async () => {
    try {
      // The download runs while the visitor answers the camera question.
      preload();
      say('Allow the camera');
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
      if (stopped) return stop();
      video.srcObject = stream;
      await video.play();
      say('Loading hand tracking. The first time takes a while.');
      const tracker = await load();
      if (stopped) return;
      say('Pinch or grab the book. Two fingers inspects, one spins, a flick throws.');

      let seen = -1;
      const loop = () => {
        if (stopped) return;
        frame = requestAnimationFrame(loop);
        if (video.currentTime === seen) return;
        seen = video.currentTime;
        const { videoWidth: w, videoHeight: h } = video;
        const found = tracker.detectForVideo(video, performance.now()).landmarks;
        // Mirrored, so moving your hand right moves it right on screen.
        act(found.map((hand) => hand.map(({ x, y, z }) => ({ x: (1 - x) * w, y: y * h, z: z * w }))), w, h);
      };
      loop();
    } catch (error) {
      console.error(error);
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      stop();
      say(`${denied ? 'Camera blocked' : 'Camera tracking unavailable'}. Drag with the mouse instead.`);
    }
  })();

  return stop;
}
