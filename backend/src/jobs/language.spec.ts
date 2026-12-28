import { detectLanguage } from './language.js';

describe('job language detection', () => {
  it('detects English job text', () => {
    const result = detectLanguage('We are looking for an experienced backend engineer to build APIs in NestJS.');
    expect(result.isEnglish).toBe(true);
  });

  it('detects clearly non-English job text', () => {
    const result = detectLanguage('Wir suchen einen erfahrenen Backend Entwickler fuer die Entwicklung von REST APIs und Microservices in Berlin.');
    expect(result.isEnglish).toBe(false);
  });

  it('does not hide very short text as non-English', () => {
    const result = detectLanguage('Backend role');
    expect(result.isEnglish).toBe(true);
  });
});
