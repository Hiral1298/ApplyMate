import { Injectable, Optional } from '@nestjs/common';
import { fetchText } from '../http-fetch.js';
import type { FetchLike } from '../http-fetch.js';
import { decodeHtmlEntities } from '../html.js';
import { emptyStats } from '../job-source.interface.js';
import type { JobSource, NormalizedJob, SourceStats } from '../job-source.interface.js';
import { countAge, feedJob, MinIntervalCache, sevenDayCutoff } from './feed-job.js';

export interface RssItem {
  title: string;
  region: string;
  category: string;
  description: string;
  pubDate: string;
  guid: string;
  link: string;
}

function tag(item: string, name: string): string {
  const match = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!match) return '';
  const raw = match[1].trim();
  const cdata = raw.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  // XML text is entity-escaped once (description holds escaped HTML).
  return cdata ? cdata[1] : decodeHtmlEntities(raw);
}

/** Reads the <item>s of an RSS 2.0 feed. Small on purpose: WWR's feed is flat. */
export function parseRssItems(xml: string): RssItem[] {
  return xml.split(/<item>/i).slice(1).map((chunk) => {
    const item = chunk.split(/<\/item>/i)[0];
    return {
      title: tag(item, 'title'),
      region: tag(item, 'region'),
      category: tag(item, 'category'),
      description: tag(item, 'description'),
      pubDate: tag(item, 'pubDate'),
      guid: tag(item, 'guid'),
      link: tag(item, 'link'),
    };
  });
}

/** WWR titles are "Company: Job title". */
export function splitWwrTitle(title: string): { company: string; title: string } {
  const index = title.indexOf(':');
  if (index <= 0) return { company: 'Unknown company', title: title.trim() };
  return { company: title.slice(0, index).trim(), title: title.slice(index + 1).trim() };
}

/**
 * We Work Remotely programming RSS feed. The feed carries no terms of its
 * own; every job links back to its WWR page (guid, without utm tracking).
 * Feed TTL is 60 minutes, so responses are reused for an hour.
 */
export const WWR_URL = 'https://weworkremotely.com/categories/remote-programming-jobs.rss';

@Injectable()
export class WeWorkRemotelySource implements JobSource {
  readonly name = 'weworkremotely';
  readonly filterLocation = true;
  lastStats: SourceStats = emptyStats();
  private readonly cache = new MinIntervalCache<RssItem[]>(60 * 60 * 1000);
  readonly minIntervalMs = 60 * 60 * 1000;

  constructor(@Optional() private readonly fetchImpl?: FetchLike, @Optional() private readonly now?: () => Date) {}

  async fetchJobs(since: Date): Promise<NormalizedJob[]> {
    const { value: items } = await this.cache.get(async () => parseRssItems(await fetchText(WWR_URL, { fetchImpl: this.fetchImpl, headers: { Accept: 'application/rss+xml' } })));
    const { recent, stats } = countAge(items, (item) => (item.pubDate ? new Date(item.pubDate) : null), sevenDayCutoff(since, this.now?.()));
    this.lastStats = stats;
    return recent.flatMap(({ item, postedAt }) => {
      const url = item.guid || item.link.split('?')[0];
      if (!item.title || !url) return [];
      const { company, title } = splitWwrTitle(item.title);
      // "Back-End Programming" / "Full-Stack Programming" categories feed the role filter as tags.
      const tags = /back[- ]?end/i.test(item.category) ? ['backend'] : [];
      return [feedJob({
        source: this.name,
        externalId: url,
        title,
        company,
        location: item.region || null,
        isRemote: true,
        description: item.description,
        sourceUrl: url,
        postedAt,
        tags,
      })];
    });
  }
}
