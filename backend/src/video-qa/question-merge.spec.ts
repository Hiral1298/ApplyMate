import { cleanOptions, mergeQuestions, normalizeQuestion, similarity } from './question-merge.js';

describe('normalizeQuestion', () => {
  it('drops numbering, case and punctuation', () => {
    expect(normalizeQuestion('Q3. Which module creates an HTTP server?')).toBe('which module creates an http server');
    expect(normalizeQuestion('Question 2 of 10 What is NestJS?')).toBe('what is nestjs');
    expect(normalizeQuestion('12) Explain  closures.')).toBe('explain closures');
  });
});

describe('mergeQuestions', () => {
  it('keeps one entry per question across frames, in the order first seen', () => {
    const merged = mergeQuestions([
      { question: 'What does DISTINCT do in SQL?', options: [], seconds: 7 },
      { question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http'], seconds: 0 },
      { question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http', 'path', 'events'], seconds: 1 },
      // Read slightly differently in a later frame.
      { question: 'Which Node js module creates an HTTP-server', options: ['fs', 'http'], seconds: 2 },
    ]);
    expect(merged).toEqual([
      { question: 'Which Node.js module creates an HTTP server?', options: ['fs', 'http', 'path', 'events'], firstSeenSec: 0, frames: 3 },
      { question: 'What does DISTINCT do in SQL?', options: [], firstSeenSec: 7, frames: 1 },
    ]);
  });

  it('merges a question cut off while scrolling with its full text', () => {
    const merged = mergeQuestions([
      { question: 'In NestJS, which decorator marks a class as', options: [], seconds: 3 },
      { question: 'In NestJS, which decorator marks a class as a provider?', options: ['@Injectable()'], seconds: 4 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ question: 'In NestJS, which decorator marks a class as a provider?', firstSeenSec: 3, frames: 2 });
  });

  it('keeps different questions that look alike apart', () => {
    const merged = mergeQuestions([
      { question: 'What is the time complexity of binary search?', options: [], seconds: 0 },
      { question: 'What is the space complexity of merge sort?', options: [], seconds: 5 },
    ]);
    expect(merged).toHaveLength(2);
    expect(similarity(normalizeQuestion(merged[0].question), normalizeQuestion(merged[1].question))).toBeLessThan(0.85);
  });

  it('drops empty and too-short text, de-duplicates options, and respects the limit', () => {
    const merged = mergeQuestions([
      { question: '  ', options: [], seconds: 0 },
      { question: 'Q1.', options: [], seconds: 0 },
      { question: 'Which keyword declares a constant in JavaScript?', options: ['const', ' const ', 'let'], seconds: 1 },
      { question: 'Explain the event loop in Node.js', options: [], seconds: 2 },
    ], 1);
    expect(merged).toEqual([{ question: 'Which keyword declares a constant in JavaScript?', options: ['const', 'let'], firstSeenSec: 1, frames: 1 }]);
  });
});

describe('cleanOptions', () => {
  it('removes the letters or numbers the page put before each option (as qwen2.5vl returned them)', () => {
    expect(cleanOptions(['A. fs', 'B. http', 'C. path', 'D. events'])).toEqual(['fs', 'http', 'path', 'events']);
    expect(cleanOptions(['(a) @Module()', '(b) @Injectable()'])).toEqual(['@Module()', '@Injectable()']);
    expect(cleanOptions(['1) O(n)', '2) O(log n)'])).toEqual(['O(n)', 'O(log n)']);
  });
  it('leaves options alone when not every option is labelled', () => {
    expect(cleanOptions(['A. fs', 'http'])).toEqual(['A. fs', 'http']);
    expect(cleanOptions(['B. http'])).toEqual(['B. http']);
  });
});
