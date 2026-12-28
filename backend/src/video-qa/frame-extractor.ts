import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export interface ExtractedFrame {
  file: string;
  seconds: number;
}

export interface FrameExtraction {
  durationSec: number | null;
  frames: ExtractedFrame[];
}

/** Thrown with a message that can be shown to the user as is. `log` is ffmpeg's full output. */
export class VideoReadError extends Error {
  constructor(message: string, readonly log = '') {
    super(message);
  }
}

export type RunFfmpeg = (args: string[]) => Promise<{ stderr: string }>;

/** The ffmpeg binary from the ffmpeg-static package, or FFMPEG_PATH, or "ffmpeg" on PATH. */
export function ffmpegPath(configured?: string): string {
  if (configured) return configured;
  try {
    const found = createRequire(import.meta.url)('ffmpeg-static') as string | null;
    if (found) return found;
  } catch {
    // Fall back to an ffmpeg on PATH.
  }
  return 'ffmpeg';
}

export function runFfmpegWith(binary: string): RunFfmpeg {
  return (args) => new Promise((resolve, reject) => {
    // Arguments go straight to ffmpeg (no shell), so file names are never interpreted.
    execFile(binary, args, { maxBuffer: 32 * 1024 * 1024, timeout: 15 * 60_000 }, (error, _stdout, stderr) => {
      if (!error) return resolve({ stderr: String(stderr) });
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return reject(new VideoReadError('ffmpeg is not installed. Run "npm install" in backend/ (it installs ffmpeg-static).'));
      }
      const reason = String(stderr).trim().split('\n').filter(Boolean).pop() ?? error.message;
      reject(new VideoReadError(`This file could not be read as a video (${reason.slice(0, 200)}).`, String(stderr)));
    });
  });
}

/** "Duration: 00:01:23.45" from ffmpeg's log. */
export function parseDuration(log: string): number | null {
  const match = log.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Frame times from the showinfo filter, in output order. */
export function parseFrameTimes(log: string): number[] {
  const times: number[] = [];
  for (const line of log.split('\n')) {
    if (!line.includes('showinfo')) continue;
    const match = line.match(/\bn:\s*\d+.*?\bpts_time:\s*(-?\d+(?:\.\d+)?)/);
    if (match) times.push(Math.max(0, Number(match[1])));
  }
  return times;
}

/** One frame a second, fewer for long videos, so a recording never gives more than maxFrames. */
export function framesPerSecond(durationSec: number | null, maxFrames: number): number {
  if (!durationSec || durationSec <= maxFrames) return 1;
  return Math.max(maxFrames / durationSec, 0.001);
}

/** Checks the file is a video ffmpeg can read, and returns its length in seconds (null if unknown). */
export async function probeVideo(run: RunFfmpeg, video: string): Promise<number | null> {
  // ffmpeg with no output prints the file's details and exits with an error: that is expected.
  let probeLog: string;
  try {
    probeLog = (await run(['-hide_banner', '-i', video])).stderr;
  } catch (error) {
    if (!(error instanceof VideoReadError) || /not installed/.test(error.message)) throw error;
    probeLog = error.log || error.message;
  }
  if (!/Stream #.*Video:/.test(probeLog)) {
    throw new VideoReadError('This file is not a video ApplyMate can read. Use an MP4, MOV, WebM or MKV screen recording.');
  }
  return parseDuration(probeLog);
}

/**
 * Takes a frame each time the screen changes. mpdecimate drops frames that
 * look the same as the one before, so a question that stays on screen for
 * a minute gives one frame, not sixty.
 */
export async function extractFrames(run: RunFfmpeg, video: string, outDir: string, maxFrames: number): Promise<FrameExtraction> {
  const durationSec = await probeVideo(run, video);

  const fps = framesPerSecond(durationSec, maxFrames);
  const { stderr } = await run([
    '-hide_banner', '-nostdin', '-loglevel', 'info',
    '-i', video,
    '-an',
    '-vf', `fps=${fps.toFixed(4)},mpdecimate,scale='min(1280,iw)':-2,showinfo`,
    '-fps_mode', 'vfr',
    '-frames:v', String(maxFrames),
    '-q:v', '3',
    join(outDir, 'frame_%06d.jpg'),
  ]);

  const files = (await readdir(outDir)).filter((name) => /^frame_\d+\.jpg$/.test(name)).sort();
  const times = parseFrameTimes(stderr);
  const frames = files.map((name, index) => ({
    file: join(outDir, name),
    seconds: Math.round((times[index] ?? index / fps) * 10) / 10,
  }));
  if (frames.length === 0) throw new VideoReadError('No frames could be taken from this video.');
  return { durationSec, frames };
}
