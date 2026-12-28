import { ROLE_FAMILIES, ROLE_FAMILY_LABELS, SENIORITY_LEVELS, fitsSeniority, roleFamiliesOf, seniorityOf, type RoleFamily, type Seniority } from '../jobs/role-families.js';

/**
 * A user's profile (decision D-041). It replaces the profile that used to be
 * built into ApplyMate. Location is India for everyone for now: the
 * eligibility rules are written for people living in India.
 */
export const WORK_MODES = ['india', 'visa', 'uae'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const WORK_MODE_LABELS: Record<WorkMode, { label: string; hint: string }> = {
  india: { label: 'From India', hint: 'Remote jobs open to India, and jobs in India' },
  visa: { label: 'Abroad, with a visa', hint: 'Jobs in other countries that sponsor or may sponsor a visa' },
  uae: { label: 'UAE, with an employer visa', hint: 'Jobs in the UAE where the employer provides the visa' },
};

export const SENIORITY_LABELS: Record<Seniority, string> = { junior: 'Junior (0–2 years)', mid: 'Mid-level (2–5 years)', senior: 'Senior (5+ years)' };

export interface Profile {
  roles: RoleFamily[];
  seniority: Seniority;
  workModes: WorkMode[];
  country: 'IN';
  onboarded: boolean;
}

export const PROFILE_OPTIONS = {
  roles: ROLE_FAMILIES.map((value) => ({ value, ...ROLE_FAMILY_LABELS[value] })),
  seniority: SENIORITY_LEVELS.map((value) => ({ value, label: SENIORITY_LABELS[value] })),
  workModes: WORK_MODES.map((value) => ({ value, ...WORK_MODE_LABELS[value] })),
  country: { value: 'IN', label: 'India', note: 'ApplyMate supports people living in India for now.' },
};

/** Checks the body of PUT /profile. Returns the clean profile or the reasons it is refused. */
export function parseProfile(body: unknown): { ok: true; value: Pick<Profile, 'roles' | 'seniority' | 'workModes'> } | { ok: false; errors: string[] } {
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const errors: string[] = [];
  const list = <T extends string>(value: unknown, allowed: readonly T[], name: string): T[] => {
    if (!Array.isArray(value) || value.length === 0) { errors.push(`Choose at least one ${name}.`); return []; }
    const bad = value.filter((item) => !allowed.includes(item as T));
    if (bad.length > 0) errors.push(`Unknown ${name}: ${bad.map(String).join(', ').slice(0, 80)}.`);
    return [...new Set(value.filter((item): item is T => allowed.includes(item as T)))];
  };
  const roles = list(input.roles, ROLE_FAMILIES, 'role');
  const workModes = list(input.workModes, WORK_MODES, 'place to work');
  const seniority = input.seniority as Seniority;
  if (!SENIORITY_LEVELS.includes(seniority)) errors.push('Choose your experience level.');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { roles, seniority, workModes } };
}

/** Which work mode an eligibility label needs; null means it is shown to everyone ("unclear"). */
export function workModeOf(eligibilityLabel: string): WorkMode | null {
  if (eligibilityLabel === 'India OK') return 'india';
  if (eligibilityLabel === 'visa confirmed' || eligibilityLabel === 'visa possible') return 'visa';
  if (eligibilityLabel === 'Visa by employer (UAE)' || eligibilityLabel === 'Unclear, ask recruiter') return 'uae';
  return null;
}

/**
 * Does a job belong in this user's list? Pasted jobs always do (the user chose
 * them). `ignoreWorkModes` is the "Show not eligible" switch: it shows jobs
 * whatever the place, but roles and level still apply.
 */
export function jobFitsProfile(
  job: { title: string; description: string; source: string; ownerUserId?: string | null },
  eligibilityLabel: string,
  profile: Pick<Profile, 'roles' | 'seniority' | 'workModes'>,
  ignoreWorkModes = false,
): boolean {
  if (job.ownerUserId) return true;
  const families = roleFamiliesOf(job.title, job.description);
  if (!families.some((family) => profile.roles.includes(family))) return false;
  if (!fitsSeniority(profile.seniority, seniorityOf(job.title))) return false;
  if (ignoreWorkModes) return true;
  const mode = workModeOf(eligibilityLabel);
  return mode === null || profile.workModes.includes(mode);
}
