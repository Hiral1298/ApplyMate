'use client';

/** A frame the browser took: when, and a JPEG as base64 (no "data:" prefix). */
export interface BrowserFrame { seconds: number; image: string }

/** Below this share of change (0 to 1) a frame counts as the same screen. */
const SAME_SCREEN = 0.02;

/** One frame a second, or fewer for long recordings: the server's rule (framesPerSecond in frame-extractor.ts). */
export function sampleStep(durationSec: number, maxFrames: number): number {
  return durationSec <= maxFrames ? 1 : durationSec / maxFrames;
}

/**
 * Mean change between two small pictures (RGBA), 0 (same) to 1. Each colour
 * is compared on its own: as greys, red and blue are the same.
 */
export function screenChange(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  let count = 0;
  for (let index = 0; index < a.length; index += 4) {
    sum += Math.abs(a[index] - b[index]) + Math.abs(a[index + 1] - b[index + 1]) + Math.abs(a[index + 2] - b[index + 2]);
    count += 3;
  }
  return count ? sum / count / 255 : 1;
}

function seeked(video: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The recording stopped responding while frames were taken.')), 15_000);
    video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
    video.currentTime = seconds;
  });
}

/**
 * Takes a frame each time the screen changes, in this browser (Part 6,
 * D-044), so a 1 GB recording never leaves the computer: only the frames
 * go to the server, one per request. Frames are at most 1280 px wide.
 */
export async function takeFrames(file: File, options: { maxFrames?: number; onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}): Promise<{ durationSec: number; frames: BrowserFrame[] }> {
  const maxFrames = options.maxFrames ?? 120;
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('This browser cannot play this recording. Try an MP4 (H.264) or WebM file.')), { once: true });
      video.src = url;
    });
    let duration = video.duration;
    // Recordings made in a browser (WebM) often report no length until the end is reached.
    if (!Number.isFinite(duration)) {
      await seeked(video, 1e9);
      duration = video.duration;
      await seeked(video, 0);
    }
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('The length of this recording could not be read.');

    const width = Math.min(1280, video.videoWidth || 1280);
    const height = Math.max(2, Math.round(width * ((video.videoHeight || 720) / (video.videoWidth || 1280))));
    const big = Object.assign(document.createElement('canvas'), { width, height });
    const small = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
    const bigContext = big.getContext('2d');
    const smallContext = small.getContext('2d', { willReadFrequently: true });
    if (!bigContext || !smallContext) throw new Error('This browser cannot take frames from a video.');

    const step = sampleStep(duration, maxFrames);
    const total = Math.max(1, Math.floor(duration / step) + 1);
    const frames: BrowserFrame[] = [];
    let last: Uint8ClampedArray | null = null;
    for (let index = 0; index < total && frames.length < maxFrames; index += 1) {
      if (options.signal?.aborted) throw new Error('Stopped.');
      const seconds = Math.min(index * step, Math.max(duration - 0.05, 0));
      await seeked(video, seconds);
      smallContext.drawImage(video, 0, 0, 64, 36);
      const pixels = smallContext.getImageData(0, 0, 64, 36).data;
      if (!last || screenChange(last, pixels) >= SAME_SCREEN) {
        last = pixels;
        bigContext.drawImage(video, 0, 0, width, height);
        frames.push({ seconds: Math.round(seconds * 10) / 10, image: big.toDataURL('image/jpeg', 0.8).split(',')[1] ?? '' });
      }
      options.onProgress?.(index + 1, total);
    }
    return { durationSec: duration, frames };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
