/**
 * Target roles (CLAUDE.md candidate profile): Node.js, backend, TypeScript,
 * NestJS, full-stack with Node, and AI backend. Used by every source before
 * a job is saved, and by the clean-up script for jobs saved earlier.
 */
export interface RoleCheck {
  match: boolean;
  reason: string;
}

/** About 6 years of experience: internships and traineeships never fit. */
const JUNIOR_PROGRAMME = /\b(intern|internship|trainee|traineeship|working student|werkstudent|praktikum|apprentice|apprenticeship|stage de fin)\b/i;
/** Job families that are not engineering even when the title says "engineer". */
const NON_ENGINEERING = /\b(sales engineer|sales|account executive|account manager|marketing|recruit\w*|talent|designer|design lead|counsel|legal|lawyer|accountant|finance|controller|human resources|hr (manager|partner|business partner|generalist)|people partner|customer success|customer support|support agent|copywriter|content|social media|business development|bdr|sdr)\b/i;
/** AI-training and rating gigs (Mercor, Outlier style), even when they name a stack. */
const AI_TRAINING_GIG = /\b(ai trainer|ai tutor|trainer|tutor|annotator|annotation|evaluator|ai evaluation|rater|audio engineer|sound engineer)\b/i;
const FRONTEND_ONLY = /\b(front[- ]?end|ios|android|mobile|ui engineer|ux)\b/i;

const NODE_STACK = /\b(node\.?js|node|nest\.?js|express\.?js|typescript)\b/i;
const BACKEND_TITLE = /\b(back[- ]?end|server[- ]side|api (engineer|developer))\b/i;
/** node, node.js, nodejs, nestjs, express.js, typescript (and "Node/Express"). */
const STACK_TITLE = /\b(node\.?js|nest\.?js|express\.?js|typescript)\b|\bnode\b|\bnode\s*\/\s*express\b/i;
const FULL_STACK_TITLE = /\bfull[- ]?stack\b/i;
const AI_TITLE = /\b(ai|a\.i\.|llm|genai|gen ai|generative ai|machine learning|ml)\b/i;
const ENGINEER_TITLE = /\b(engineer|developer|programmer|architect|sde|swe|tech lead|technical lead|team lead|lead engineer)\b/i;
const GENERIC_SOFTWARE_TITLE = /\b(software|application|product|staff|principal|senior|lead)\s+(engineer|developer)\b|\bsoftware (engineer|developer)\b|\bengineer\b|\b(sde|swe|tech lead|technical lead|team lead)\b/i;
/** Tags or categories that name the target stack (Remote OK "nodejs", Himalayas "Node.js-Developer"). */
const STACK_TAG = /^(node|node\.?js|nodejs|nest|nest\.?js|nestjs|express|express\.?js|expressjs|typescript)([- ](developer|engineer|development))?$/i;
const BACKEND_TAG = /^(back[- ]?end|backend)([- ](developer|engineer|development))?$/i;
const BACKEND_IN_TEXT = /\b(back[- ]?end|api|apis|microservices?|server[- ]side|rest|graphql|python|fastapi|node\.?js|typescript|services|production)\b/i;

function plain(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');
}

/**
 * Counts Node/NestJS/Express/TypeScript mentions in the description (a
 * requirement, not a passing word). "Node" counts only with a capital N, so
 * "each node in the graph" does not.
 */
function nodeMentions(description: string): number {
  const text = plain(description);
  return (text.match(/\b(node\.?js|nest\.?js|express\.?js|typescript)\b/gi)?.length ?? 0)
    + (text.match(/\bNode\b(?!\.?js)/g)?.length ?? 0);
}

function normalizeTag(tag: string): string {
  return tag.trim().replace(/_/g, '-').replace(/\s+/g, ' ');
}

export function checkTargetRole(title: string, description = '', tags: string[] = []): RoleCheck {
  const t = title.trim();
  const cleanTags = tags.map(normalizeTag);
  const stackTag = cleanTags.find((tag) => STACK_TAG.test(tag));
  const backendTag = cleanTags.find((tag) => BACKEND_TAG.test(tag));
  if (!ENGINEER_TITLE.test(t) && !STACK_TITLE.test(t) && !BACKEND_TITLE.test(t)) return { match: false, reason: 'not an engineering title' };
  if (JUNIOR_PROGRAMME.test(t)) return { match: false, reason: 'internship or traineeship' };
  if (AI_TRAINING_GIG.test(t)) return { match: false, reason: 'AI training or rating gig' };

  // Clear target titles win over words like "Sales" in "AI Agents for B2B Sales".
  if (STACK_TITLE.test(t)) return { match: true, reason: 'Node.js/NestJS/TypeScript in title' };
  if (BACKEND_TITLE.test(t) && !FRONTEND_ONLY.test(t)) return { match: true, reason: 'backend title' };
  if (AI_TITLE.test(t) && ENGINEER_TITLE.test(t) && !/\bsales engineer\b/i.test(t)) {
    return BACKEND_IN_TEXT.test(plain(description)) || BACKEND_TITLE.test(t)
      ? { match: true, reason: 'AI role with backend/API work' }
      : { match: false, reason: 'AI role without backend work' };
  }
  if (NON_ENGINEERING.test(t)) return { match: false, reason: 'non-engineering title' };
  if (FULL_STACK_TITLE.test(t)) {
    if (NODE_STACK.test(plain(description))) return { match: true, reason: 'full-stack with Node/TypeScript' };
    return stackTag ? { match: true, reason: `full-stack tagged ${stackTag}` } : { match: false, reason: 'full-stack without Node' };
  }
  if (FRONTEND_ONLY.test(t)) return { match: false, reason: 'frontend/mobile title' };
  // Generic "Software Engineer": keep only when the post asks for Node/NestJS/TypeScript,
  // or the source tags it with the target stack or backend.
  if (GENERIC_SOFTWARE_TITLE.test(t)) {
    if (nodeMentions(description) >= 2) return { match: true, reason: 'software engineer using Node/TypeScript' };
    if (stackTag) return { match: true, reason: `software engineer tagged ${stackTag}` };
    // Sources tag Go, .NET and Elixir jobs "backend" too: a backend tag counts only with Node/TypeScript in the post.
    if (backendTag && nodeMentions(description) >= 1) return { match: true, reason: `software engineer tagged ${backendTag}, post uses Node/TypeScript` };
  }
  return { match: false, reason: 'no target stack' };
}

export function isTargetRoleJob(title: string, description = '', tags: string[] = []): boolean {
  return checkTargetRole(title, description, tags).match;
}
