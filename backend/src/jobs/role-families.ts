import { checkTargetRole } from './role-filter.js';

/**
 * Role families a user can pick in their profile (decision D-041). Sources save
 * a job when it fits any family (a software engineering role); each user's job
 * list then keeps only their own families. `node-backend` is the original
 * ApplyMate rule (role-filter.ts), unchanged.
 */
export const ROLE_FAMILIES = ['node-backend', 'backend', 'full-stack', 'frontend', 'mobile', 'ai-ml', 'devops', 'data'] as const;
export type RoleFamily = (typeof ROLE_FAMILIES)[number];

export const ROLE_FAMILY_LABELS: Record<RoleFamily, { label: string; hint: string }> = {
  'node-backend': { label: 'Backend, Node.js focus', hint: 'Backend titles, Node.js / NestJS / TypeScript roles with any title, and AI backend' },
  backend: { label: 'Backend (any language)', hint: 'Python, Java, Go, Ruby, PHP, .NET and other server-side roles' },
  'full-stack': { label: 'Full-stack', hint: 'Front end and back end' },
  frontend: { label: 'Frontend', hint: 'React, Angular, Vue, web UI' },
  mobile: { label: 'Mobile', hint: 'iOS, Android, React Native, Flutter' },
  'ai-ml': { label: 'AI / machine learning', hint: 'ML, LLM and data science engineering' },
  devops: { label: 'DevOps / platform', hint: 'SRE, cloud, infrastructure, platform' },
  data: { label: 'Data engineering', hint: 'Pipelines, warehouses, analytics engineering' },
};

const JUNIOR_PROGRAMME = /\b(intern|internship|trainee|traineeship|working student|werkstudent|praktikum|apprentice|apprenticeship|stage de fin)\b/i;
const AI_TRAINING_GIG = /\b(ai trainer|ai tutor|trainer|tutor|annotator|annotation|evaluator|ai evaluation|rater|audio engineer|sound engineer)\b/i;
const NON_ENGINEERING = /\b(sales engineer|sales|account executive|account manager|marketing|recruit\w*|talent|designer|design lead|counsel|legal|lawyer|accountant|finance|controller|human resources|people partner|customer success|customer support|support agent|copywriter|content|social media|business development|bdr|sdr)\b/i;
const ENGINEERING_TITLE = /\b(engineer|engineering|developer|programmer|architect|sde|swe|sre|devops|tech lead|technical lead|team lead|scientist|dev)\b/i;

const FULL_STACK = /\bfull[- ]?stack\b/i;
const FRONTEND = /\b(front[- ]?end|react(?![- ]?native)|angular|vue(\.?js)?|ui engineer|ui developer|web developer|javascript developer)\b/i;
const MOBILE = /\b(ios|android|mobile|react[- ]?native|flutter|swift|kotlin)\b/i;
const BACKEND_TITLE = /\b(back[- ]?end|server[- ]side|api (engineer|developer)|python|java|golang|go (engineer|developer)|ruby|rails|php|laravel|django|\.net|dotnet|c#|scala|elixir|rust|node\.?js|nest\.?js|typescript)\b/i;
const GENERIC_SOFTWARE = /\b(software|application|product|staff|principal|senior|lead)\s+(engineer|developer)\b|\bsoftware (engineer|developer)\b|\b(sde|swe)\b/i;
const BACKEND_TEXT = /\b(back[- ]?end|apis?|microservices?|server[- ]side|rest|graphql|databases?|postgres(ql)?|mysql|distributed systems)\b/i;
const AI_ML = /\b(ai|a\.i\.|llm|genai|gen ai|generative ai|machine learning|ml|mlops|nlp|computer vision|deep learning|data scientist)\b/i;
const DEVOPS = /\b(devops|dev ops|sre|site reliability|platform engineer(ing)?|infrastructure|cloud engineer|kubernetes|devsecops)\b/i;
const DATA = /\b(data engineer(ing)?|analytics engineer|etl|data platform|big data|data pipeline)\b/i;

function plain(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');
}

/** The families a job belongs to (empty: not a software engineering role ApplyMate keeps). */
export function roleFamiliesOf(title: string, description = '', tags: string[] = []): RoleFamily[] {
  const t = title.trim();
  if (JUNIOR_PROGRAMME.test(t) || AI_TRAINING_GIG.test(t)) return [];
  const families = new Set<RoleFamily>();
  if (checkTargetRole(t, description, tags).match) families.add('node-backend');
  if (!ENGINEERING_TITLE.test(t) && !DEVOPS.test(t)) return [...families];
  if (NON_ENGINEERING.test(t) && !AI_ML.test(t)) return [...families];

  if (FULL_STACK.test(t)) families.add('full-stack');
  else if (FRONTEND.test(t)) families.add('frontend');
  if (MOBILE.test(t)) families.add('mobile');
  if (DEVOPS.test(t)) families.add('devops');
  if (DATA.test(t)) families.add('data');
  if (AI_ML.test(t)) families.add('ai-ml');
  const otherSide = FULL_STACK.test(t) || FRONTEND.test(t) || MOBILE.test(t);
  if (!otherSide && (BACKEND_TITLE.test(t) || families.has('node-backend'))) families.add('backend');
  // A plain "Software Engineer": backend when the post is about server-side work.
  if (families.size === 0 && GENERIC_SOFTWARE.test(t) && BACKEND_TEXT.test(plain(description))) families.add('backend');
  return [...families];
}

/** Fetch-time rule: keep any software engineering role (with a reason for the refresh funnel). */
export function checkSoftwareRole(title: string, description = '', tags: string[] = []): { match: boolean; reason: string } {
  const families = roleFamiliesOf(title, description, tags);
  if (families.length > 0) return { match: true, reason: families.join(', ') };
  return { match: false, reason: checkTargetRole(title, description, tags).reason };
}

/**
 * Title-only check while reading a company board (before the description is
 * known): passes titles that match, or that can match once the description is read.
 */
export function mayBeSoftwareRole(title: string): boolean {
  if (roleFamiliesOf(title).length > 0) return true;
  const t = title.trim();
  return !JUNIOR_PROGRAMME.test(t) && !AI_TRAINING_GIG.test(t) && !NON_ENGINEERING.test(t) && GENERIC_SOFTWARE.test(t);
}

export const SENIORITY_LEVELS = ['junior', 'mid', 'senior'] as const;
export type Seniority = (typeof SENIORITY_LEVELS)[number];

const JUNIOR_TITLE = /\b(junior|jr\.?|entry[- ]level|graduate|grad|fresher|new grad|associate)\b/i;
const SENIOR_TITLE = /\b(senior|sr\.?|staff|principal|lead|head|architect|manager|director|vp)\b/i;

/** The level a job title asks for; no word either way counts as mid. */
export function seniorityOf(title: string): Seniority {
  if (JUNIOR_TITLE.test(title)) return 'junior';
  if (SENIOR_TITLE.test(title)) return 'senior';
  return 'mid';
}

/** Junior people see junior and mid roles; mid see mid and senior; senior see mid and senior. */
export function fitsSeniority(user: Seniority, job: Seniority): boolean {
  if (user === 'junior') return job !== 'senior';
  return job !== 'junior';
}
