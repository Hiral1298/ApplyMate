const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  bull: '•', middot: '·', euro: '€', pound: '£', copy: '©', reg: '®', trade: '™',
};

/** Decodes HTML entities once (e.g. `&lt;p&gt;` -> `<p>`). */
export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED[entity.toLowerCase()] ?? match;
  });
}

/**
 * Some APIs (Greenhouse, parts of Arbeitnow) send HTML that is itself
 * entity-escaped, so the page would show literal `<p>` tags. Arbeitnow also
 * appends a real-HTML footer to an escaped body. Decode when escaped tags
 * outnumber real ones; DOMPurify still sanitizes the result on the page.
 */
export function normalizeDescriptionHtml(value: string | null | undefined): string {
  const text = value ?? '';
  const escapedTags = text.match(/&lt;\/?[a-z][a-z0-9]*(?=[\s/]|&gt;)/gi)?.length ?? 0;
  const realTags = text.match(/<\/?[a-z][a-z0-9]*[\s>/]/gi)?.length ?? 0;
  return escapedTags > 0 && escapedTags > realTags ? decodeHtmlEntities(text) : text;
}

/** HTML to one line of plain text (tags removed, entities decoded, spaces collapsed). */
export function htmlToPlainText(html: string | null | undefined): string {
  return decodeHtmlEntities((html ?? '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
