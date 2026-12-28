/**
 * Arbeitnow's `company_name` field sometimes holds another job's title,
 * e.g. "Legal Counsel - 12 month FTC at Rightmove Greenhouse" for every
 * Rightmove job. The API has no other company field, so the real company is
 * recovered from that text; when it can't be, the name says so.
 */
const JOB_WORDS = /\b(engineer|developer|manager|specialist|scientist|counsel|director|analyst|associate|intern|internship|agent|executive|lead|designer|consultant|coordinator|officer|assistant|representative|architect|administrator|ftc|month|junior|senior|forecast|support)\b/i;
const ATS_SUFFIX = /\s+(greenhouse|lever|workday|ashby|smartrecruiters|workable|personio|recruitee|teamtailor)$/i;

export const UNKNOWN_COMPANY = 'Unknown company';

export function cleanArbeitnowCompany(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');

  // "<job title> at <Company> [ATS name]"
  const at = name.match(/^(.+?)\s+at\s+(.+)$/i);
  if (at && JOB_WORDS.test(at[1])) {
    const company = at[2].replace(ATS_SUFFIX, '').trim();
    if (company) return company;
  }

  // "<job title> - <Company>"
  const dash = name.match(/^(.+)\s+-\s+([^-]+)$/);
  if (dash && JOB_WORDS.test(dash[1]) && !JOB_WORDS.test(dash[2]) && !dash[2].endsWith('...')) {
    return dash[2].trim();
  }

  // A truncated job title with no company in it.
  if (name.endsWith('...') && JOB_WORDS.test(name)) return UNKNOWN_COMPANY;

  return name;
}
