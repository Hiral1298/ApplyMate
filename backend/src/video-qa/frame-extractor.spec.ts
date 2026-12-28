import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractFrames, ffmpegPath, framesPerSecond, parseDuration, parseFrameTimes, probeVideo, runFfmpegWith, VideoReadError } from './frame-extractor.js';

const QUIZ = 'test/fixtures/video-qa/quiz-3-questions.mp4';
const NOT_VIDEO = 'test/fixtures/video-qa/not-a-video.mp4';

describe('frame extractor helpers', () => {
  it('reads the duration and showinfo frame times from ffmpeg output', () => {
    expect(parseDuration('  Duration: 01:02:03.50, start: 0.000000')).toBe(3723.5);
    expect(parseDuration('no duration here')).toBeNull();
    const log = [
      '[Parsed_showinfo_3 @ 0x1] n:   0 pts:      0 pts_time:0       duration:1',
      '[Parsed_showinfo_3 @ 0x1] color_range:tv',
      '[Parsed_showinfo_3 @ 0x1] n:   1 pts:      3 pts_time:3.5     duration:1',
    ].join('\n');
    expect(parseFrameTimes(log)).toEqual([0, 3.5]);
  });

  it('takes one frame a second, fewer for long videos', () => {
    expect(framesPerSecond(60, 120)).toBe(1);
    expect(framesPerSecond(null, 120)).toBe(1);
    expect(framesPerSecond(1200, 120)).toBeCloseTo(0.1);
  });
});

// Runs the real ffmpeg from the ffmpeg-static package on a saved 9-second recording.
describe('frame extractor with ffmpeg', () => {
  const run = runFfmpegWith(ffmpegPath());
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'applymate-frames-test-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('takes one frame per screen, with the time it appeared', async () => {
    // The recording shows question 1 for 3 s, question 2 for 4 s, question 3 for 2 s.
    const result = await extractFrames(run, QUIZ, dir, 120);
    expect(result.durationSec).toBeCloseTo(9.07, 1);
    expect(result.frames.map((frame) => frame.seconds)).toEqual([0, 3, 7]);
    expect(result.frames[0].file).toMatch(/frame_000001\.jpg$/);
  });

  it('never gives more than the frame limit', async () => {
    const result = await extractFrames(run, QUIZ, dir, 2);
    expect(result.frames.length).toBeLessThanOrEqual(2);
  });

  it('refuses a file that is not a video, with a plain message', async () => {
    await expect(probeVideo(run, NOT_VIDEO)).rejects.toThrow(VideoReadError);
    await expect(probeVideo(run, NOT_VIDEO)).rejects.toThrow(/not a video ApplyMate can read/);
  });

  it('says how to install ffmpeg when it is missing', async () => {
    await expect(probeVideo(runFfmpegWith('/nonexistent/ffmpeg'), QUIZ)).rejects.toThrow(/ffmpeg is not installed/);
  });
});
