import { franc } from 'franc-min';

export function detectLanguage(text: string): { languageCode: string; isEnglish: boolean } {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length < 20) return { languageCode: 'und', isEnglish: true };

  const code = franc(normalized, { minLength: 20 });
  return { languageCode: code, isEnglish: code === 'eng' };
}
