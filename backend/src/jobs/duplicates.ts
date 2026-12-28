/**
 * Cross-source duplicates: the same company, title and location posted more
 * than once (by two sources, or twice by one). The copy with the most details
 * is kept; the others point to it with duplicateOfId and are hidden.
 */
export interface DuplicateCandidate {
  id: string;
  company: string;
  title: string;
  location: string | null;
  locationRestrictions: string[];
  descriptionLength: number;
  hasSalary: boolean;
  kind: 'DIRECT' | 'POST';
  firstSeenAt: Date;
  /** Jobs pasted by hand are always the copy that is kept. */
  source?: string;
}

function normalize(text: string): string {
  return text
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // gender tags: (f/m/d), (m/w/d), (all genders), (h/f)
    .replace(/\((?:[fmwdxh]\s*\/\s*)+[fmwdxh]\)|\(all genders\)|\(gn\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(gmbh|ag|inc|ltd|llc|limited|bv|sa|sas|plc|co)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function duplicateKey(job: Pick<DuplicateCandidate, 'company' | 'title' | 'location' | 'locationRestrictions'>): string {
  const place = job.location ?? job.locationRestrictions.join(', ');
  return `${normalize(job.company)}|${normalize(job.title)}|${normalize(place)}`;
}

/** Higher = more details. Ties go to the copy seen first, so the choice is stable. */
export function detailScore(job: DuplicateCandidate): number {
  return (job.source === 'manual' ? 1_000_000 : 0) + Math.min(job.descriptionLength, 20_000) + (job.hasSalary ? 2_000 : 0) + (job.location ? 500 : 0) + (job.kind === 'DIRECT' ? 1_000 : 0);
}

/** Returns, for each duplicate, the id of the copy to keep. */
export function findDuplicates(jobs: DuplicateCandidate[]): { groups: number; duplicateOf: Map<string, string> } {
  const byKey = new Map<string, DuplicateCandidate[]>();
  for (const job of jobs) {
    const key = duplicateKey(job);
    if (key.split('|')[0] === '' || key.split('|')[1] === '') continue;
    byKey.set(key, [...(byKey.get(key) ?? []), job]);
  }
  const duplicateOf = new Map<string, string>();
  let groups = 0;
  for (const group of byKey.values()) {
    if (group.length < 2) continue;
    groups += 1;
    const keeper = [...group].sort((a, b) => detailScore(b) - detailScore(a) || a.firstSeenAt.getTime() - b.firstSeenAt.getTime() || a.id.localeCompare(b.id))[0];
    for (const job of group) if (job.id !== keeper.id) duplicateOf.set(job.id, keeper.id);
  }
  return { groups, duplicateOf };
}
