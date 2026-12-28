import { decodeHtmlEntities, normalizeDescriptionHtml } from './html.js';

describe('HTML description normalizing', () => {
  it('decodes entity-escaped HTML once', () => {
    expect(normalizeDescriptionHtml('&lt;p&gt;R&amp;amp;D &amp;ndash; team&lt;/p&gt;')).toBe('<p>R&amp;D &ndash; team</p>');
  });

  it('leaves real HTML and plain text alone', () => {
    expect(normalizeDescriptionHtml('<p>Use &lt;div&gt; tags</p>')).toBe('<p>Use &lt;div&gt; tags</p>');
    expect(normalizeDescriptionHtml('5 &lt; 6')).toBe('5 &lt; 6');
    expect(normalizeDescriptionHtml(undefined)).toBe('');
  });

  it('decodes an escaped Arbeitnow body that ends with a real-HTML footer (real API shape)', () => {
    const raw = '&lt;h2&gt;&lt;strong&gt;The role&lt;/strong&gt;&lt;/h2&gt;\n&lt;p&gt;Build things.&lt;/p&gt;\n&lt;ul&gt;&lt;li&gt;A&lt;/li&gt;&lt;/ul&gt;<p>Find more <a href="https://www.arbeitnow.com">Jobs in Germany</a></p>';
    expect(normalizeDescriptionHtml(raw)).toBe('<h2><strong>The role</strong></h2>\n<p>Build things.</p>\n<ul><li>A</li></ul><p>Find more <a href="https://www.arbeitnow.com">Jobs in Germany</a></p>');
  });

  it('decodes numeric entities', () => {
    expect(decodeHtmlEntities('&#8211; &#x2014; &bogus;')).toBe('– — &bogus;');
  });
});
