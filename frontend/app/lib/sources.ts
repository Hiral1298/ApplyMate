const NAMES: Record<string, string> = {
  himalayas: 'Himalayas', arbeitnow: 'Arbeitnow', remotive: 'Remotive', remoteok: 'Remote OK', jobicy: 'Jobicy',
  weworkremotely: 'We Work Remotely', hackernews: 'Hacker News', manual: 'Added by hand', adzuna: 'Adzuna',
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', workable: 'Workable', smartrecruiters: 'SmartRecruiters',
};

/** "lever:gohighlevel" -> "Lever", "remoteok" -> "Remote OK". Unknown names are shown as they are. */
export function sourceLabel(source: string): string {
  const base = source.split(':')[0];
  return NAMES[base] ?? source;
}
