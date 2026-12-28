/** A question read from one frame of a screen recording. */
export interface FrameQuestion {
  question: string;
  options: string[];
  seconds: number;
}

/** The same question merged across every frame it appeared in. */
export interface MergedQuestion {
  question: string;
  options: string[];
  firstSeenSec: number;
  frames: number;
}

const NUMBERING = /^\s*(?:q(?:uestion)?\s*)?\d{1,3}\s*(?:[.):-]|of\s+\d+)\s*/i;

/** Lower case, no numbering ("Q3.", "Question 2 of 10"), no punctuation, single spaces. */
export function normalizeQuestion(text: string): string {
  return text.replace(NUMBERING, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function bigrams(text: string): Map<string, number> {
  const grams = new Map<string, number>();
  const compact = text.replace(/ /g, '');
  for (let i = 0; i < compact.length - 1; i += 1) {
    const gram = compact.slice(i, i + 2);
    grams.set(gram, (grams.get(gram) ?? 0) + 1);
  }
  return grams;
}

/** Dice similarity of character pairs, 0 to 1. Tolerates small reading errors between frames. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const ga = bigrams(a);
  const gb = bigrams(b);
  let total = 0;
  for (const count of ga.values()) total += count;
  for (const count of gb.values()) total += count;
  if (total === 0) return 0;
  let shared = 0;
  for (const [gram, count] of ga) shared += Math.min(count, gb.get(gram) ?? 0);
  return (2 * shared) / total;
}

export const SAME_QUESTION = 0.85;
export const MIN_QUESTION_LENGTH = 8;

function sameQuestion(a: string, b: string): boolean {
  if (similarity(a, b) >= SAME_QUESTION) return true;
  // A question cut off while the page scrolled: one is the start of the other.
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 20 && short.length / long.length >= 0.6 && long.startsWith(short);
}

/** "A. fs", "(b) http", "3) path": the letter or number the page put before an option. */
const OPTION_LABEL = /^\s*\(?(?:[A-Ha-h]|[1-9])[.)]\s+/;

export function cleanOptions(options: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  // Only strip labels when every option has one, so an answer like "1) is wrong" is left alone.
  const labelled = options.length > 1 && options.every((option) => OPTION_LABEL.test(option));
  for (const option of options) {
    const text = (labelled ? option.replace(OPTION_LABEL, '') : option).replace(/\s+/g, ' ').trim();
    const key = normalizeQuestion(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    kept.push(text);
  }
  return kept;
}

/**
 * Questions stay on screen for many frames and are read slightly differently
 * each time. Keeps one entry per question, in the order they first appeared:
 * the longest wording and the longest option list win.
 */
export function mergeQuestions(found: FrameQuestion[], limit = 100): MergedQuestion[] {
  const merged: Array<MergedQuestion & { key: string }> = [];
  for (const item of [...found].sort((a, b) => a.seconds - b.seconds)) {
    const question = item.question.replace(/\s+/g, ' ').trim();
    const key = normalizeQuestion(question);
    if (key.length < MIN_QUESTION_LENGTH) continue;
    const options = cleanOptions(item.options);
    const existing = merged.find((entry) => sameQuestion(entry.key, key));
    if (!existing) {
      if (merged.length < limit) merged.push({ key, question, options, firstSeenSec: item.seconds, frames: 1 });
      continue;
    }
    existing.frames += 1;
    if (key.length > existing.key.length) {
      existing.key = key;
      existing.question = question;
    }
    if (options.length > existing.options.length) existing.options = options;
  }
  return merged.map(({ key: _key, ...entry }) => entry);
}
