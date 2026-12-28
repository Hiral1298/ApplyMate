import { Injectable } from '@nestjs/common';
import { decodeHtmlEntities } from '../sources/html.js';

/** A request for the candidate to pay something. "feedback" etc. must not match. */
const FEE_REQUEST = /\b(application|registration|processing|training|placement|recruitment|recruiting|visa|permit|onboarding|joining|interview|document|medical)\s+(fees?|charges?|costs?|deposit)\b|\b(security|refundable|caution)\s+deposit\b|\bpay\s+(a|an|the|your)?\s*(\w+\s+){0,2}(fees?|deposit|charges?)\b|\bpurchase (your own )?(equipment|laptop|starter kit)\b/i;
/** The employer, not the candidate, pays (e.g. "we pay all visa costs"). */
const EMPLOYER_PAYS = /\b(we|company|employer|they|us)\b[^,;.]{0,30}\b(pay|pays|cover|covers|covered|reimburse|reimburses|sponsor|sponsors|handle|handles)\b|\b(paid|covered|borne|reimbursed)\s+by\s+(us|the company|the employer|[A-Z][a-z]+)|\bfree of charge\b|\bno (fees?|charges?|cost)\b|\bat no cost\b/i;
/** A request to send identity or bank documents. */
const DOCUMENT_REQUEST = /\b(aadhaar|aadhar)\b|\b(send|share|provide|submit|upload|email|whatsapp|forward)\b[^.]{0,40}\b(your pan\b|pan (card|number|details)|passport (copy|scan|details|number)|copy of (your )?passport|bank (account )?(details|number))/i;

/** Anti-scam notices ("we will never ask for bank details") are not requests. */
function isDisclaimer(sentence: string): boolean {
  return /\b(scam|scams|phishing|fraud|fraudulent|impersonat\w*|unauthori[sz]ed)\b/i.test(sentence)
    || /\b(never|not|n't|no one|nobody)\b[^,;]{0,60}\b(ask|request|require|charge|pay|collect|fees?|payment|deposit|bank|passport|aadhaar|pan|money)\b/i.test(sentence);
}

function plainSentences(html: string): string[] {
  const text = decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  return text.split(/(?<=[.!?])\s+|\s*[•·]\s*/).map((sentence) => sentence.trim()).filter(Boolean);
}

export type EligibilityLabel =
  | 'India OK'
  | 'visa confirmed'
  | 'visa possible'
  | 'Visa by employer (UAE)'
  | 'Unclear, ask recruiter'
  | 'unclear'
  | 'Not eligible'
  | 'not eligible';
export type TrustLabel = 'Looks genuine' | 'Check carefully' | 'Warning';

@Injectable()
export class EligibilityTrustService {
  eligibility(job: {
    source: string;
    location: string | null;
    locationRestrictions: string[];
    description: string;
    visaFilterMatched: boolean;
  }): EligibilityLabel {
    const text = `${job.location ?? ''} ${job.locationRestrictions.join(' ')} ${job.description}`.toLowerCase();
    // UAE rules apply when the job is located in the UAE, not when the
    // description merely mentions Dubai (e.g. "offices in Berlin and Dubai").
    const place = `${job.location ?? ''} ${job.locationRestrictions.join(' ')}`.toLowerCase();
    const uaeOnSite = /\b(dubai|abu dhabi|sharjah|united arab emirates|uae)\b/.test(place) && !/remote|work from home/i.test(place);

    if (uaeOnSite) {
      if (/uae residents only|residents only|visit visa|currently in uae|must already be in uae|work authorization required/.test(text)) return 'Not eligible';
      if (/any nationality|relocation|candidates outside uae|candidate outside uae|visa sponsorship|sponsorship by employer/.test(text)) return 'Visa by employer (UAE)';
      return 'Unclear, ask recruiter';
    }

    if (/no sponsorship|no visa sponsorship|cannot sponsor|not eligible for sponsorship/.test(text)) return 'not eligible';
    if (/residents only|citizens only|no remote workers|work authorization required/.test(text)) return 'not eligible';
    // Arbeitnow lists Germany/Europe jobs: never "India OK"/worldwide, and its
    // visa filter is only a hint, never "visa confirmed".
    if (job.source === 'arbeitnow') {
      if (job.visaFilterMatched || /visa sponsorship|sponsorship available|relocation|immigration support|relocate/.test(text)) return 'visa possible';
      return 'unclear';
    }
    if (/\bindia\b|worldwide|world wide|anywhere in the world/.test(text)) return 'India OK';
    if (job.source === 'himalayas' && job.locationRestrictions.length === 0) return 'India OK';
    if (/sponsorship confirmed|confirmed sponsorship|visa sponsored/.test(text)) return 'visa confirmed';
    if (/visa sponsorship|sponsorship available|relocation|immigration support|relocate/.test(text)) return 'visa possible';
    if (job.visaFilterMatched) return 'visa possible';
    return 'unclear';
  }

  eligibilityEvidence(job: { location: string | null; locationRestrictions: string[]; description: string }): string | null {
    const text = `${job.location ?? ''} ${job.locationRestrictions.join(' ')} ${job.description}`.trim();
    const phrases = [
      'any nationality', 'relocation', 'candidates outside uae', 'uae residents only',
      'visit visa', 'currently in uae', 'no sponsorship', 'worldwide', 'india',
    ];
    const lower = text.toLowerCase();
    for (const phrase of phrases) {
      if (lower.includes(phrase)) {
        const sentences = text.split(/(?<=[.!?])\s+/);
        return sentences.find((sentence) => sentence.toLowerCase().includes(phrase)) ?? null;
      }
    }
    return null;
  }

  trust(job: {
    source: string;
    company: string;
    applyUrl: string;
    sourceUrl: string;
    description: string;
  }): { label: TrustLabel; reasons: string[] } {
    const reasons: string[] = [];
    const sentences = plainSentences(job.description);

    if (!job.company?.trim()) reasons.push('Missing company name');
    const feeSentence = sentences.find((sentence) => !isDisclaimer(sentence) && FEE_REQUEST.test(sentence) && !EMPLOYER_PAYS.test(sentence));
    if (feeSentence) reasons.push(`Requests fees, payment, deposits, recruitment or visa/permit costs: "${feeSentence.slice(0, 160)}"`);
    const documentSentence = sentences.find((sentence) => !isDisclaimer(sentence) && DOCUMENT_REQUEST.test(sentence));
    if (documentSentence) reasons.push(`Requests Aadhaar, PAN, passport or bank details: "${documentSentence.slice(0, 160)}"`);

    if (reasons.length > 0) return { label: 'Warning', reasons };

    let applyHost = '';
    try { applyHost = new URL(job.applyUrl).hostname.toLowerCase(); } catch { /* URL may be unavailable in fixtures */ }

    const knownSystems = ['greenhouse.io', 'lever.co', 'workable.com', 'ashbyhq.com', 'workday.com', 'smartrecruiters.com', 'myworkdayjobs.com', 'talent.com'];
    const knownSystem = knownSystems.some((domain) => applyHost.includes(domain));
    // Official public APIs/feeds. Hacker News comments are posted by anyone, so not here.
    const sourceKnown = ['himalayas', 'arbeitnow', 'remotive', 'remoteok', 'jobicy', 'weworkremotely'].includes(job.source) || job.source.startsWith('greenhouse:') || job.source.startsWith('lever:') || job.source.startsWith('ashby:') || job.source.startsWith('workable:') || job.source.startsWith('smartrecruiters:');
    const companyHint = job.company.toLowerCase().replace(/[^a-z0-9]/g, '');
    const domainHint = applyHost.replace(/^www\./, '').replace(/[^a-z0-9]/g, '');
    const domainMatches = companyHint.length > 2 && domainHint.includes(companyHint.slice(0, Math.min(companyHint.length, 12)));

    if (sourceKnown && (domainMatches || knownSystem)) {
      reasons.push('Known source API and apply link uses a matching company or known hiring system');
      return { label: 'Looks genuine', reasons };
    }

    reasons.push('Company/domain relationship could not be confirmed');
    return { label: 'Check carefully', reasons };
  }
}
