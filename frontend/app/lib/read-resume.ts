'use client';

/**
 * Reads a resume's text in the browser (Part 6, decision D-044), so only the
 * text goes to the server: Vercel takes at most 4.5 MB a request and keeps
 * no files. Uses the same readers as the server: pdf.js (inside pdf-parse)
 * for PDF and mammoth for DOCX. Returns null when it cannot read the file;
 * the page then sends the file and the server tries.
 */
export async function readResumeText(file: File): Promise<string | null> {
  const name = file.name.toLowerCase();
  try {
    const data = await file.arrayBuffer();
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) return tidy(await readPdf(new Uint8Array(data)));
    if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const mammoth = await import('mammoth/mammoth.browser');
      return tidy((await mammoth.extractRawText({ arrayBuffer: data })).value);
    }
  } catch {
    return null;
  }
  return null;
}

async function readPdf(data: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const document = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  try {
    const pages: string[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const content = await (await document.getPage(number)).getTextContent();
      pages.push(content.items.map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ''}` : '')).join(''));
    }
    return pages.join('\n\n');
  } finally {
    await document.destroy();
  }
}

/** Trailing spaces off, at most one empty line in a row. Empty means nothing was read (a scanned PDF). */
function tidy(text: string): string | null {
  const value = text.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return value ? value : null;
}
