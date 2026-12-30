import Image from 'next/image';
import Link from 'next/link';
import { Briefcase, ChevronDown, FileText, Mail, MapPin, RefreshCw, ShieldCheck, Sparkles, SquarePlus, UserPlus, UserRound, type LucideIcon } from 'lucide-react';
import { Suspense } from 'react';
import { AppShell } from '../components/app-shell';
import { BarActions, CtaButton, RedirectIfSignedIn, SignInCard } from './sign-in';

// The public landing page and sign-in (decision D-039). The text is rendered on
// the server; only the sign-in parts run in the browser (./sign-in.tsx).
// Everything here is public: no user data is shown.

const FEATURES: Array<{ Icon: LucideIcon; title: string; text: string }> = [
  { Icon: RefreshCw, title: 'Fresh jobs every day', text: 'Jobs from the last 7 days, from official public job APIs and company career boards. No scraping.' },
  { Icon: MapPin, title: 'Can you apply from where you live?', text: 'Each job is labelled India OK, visa confirmed, visa by employer, unclear or not eligible, with the sentence from the post that decided it.' },
  { Icon: ShieldCheck, title: 'Scam warnings', text: 'Posts that ask you to pay for a visa, training or recruitment are flagged. Trust is said in words, never as a percentage.' },
  { Icon: Sparkles, title: 'AI match score', text: 'Every job is scored against your resume, with the skills you have and the ones the job asks for that you do not.' },
  { Icon: Briefcase, title: 'Application tracker', text: 'Mark jobs as applied, set follow-up dates, and see at a glance what is overdue.' },
  { Icon: SquarePlus, title: 'Add any job', text: 'Paste a post from LinkedIn or Naukri. ApplyMate pulls out the details, labels it and scores it too.' },
  { Icon: Mail, title: 'Email drafts', text: 'A short note to the recruiter that uses only facts from your resume.' },
  { Icon: UserRound, title: 'Jobs that fit you', text: 'Pick the roles you want, your experience level and where you can work. Mid and senior profiles never see junior roles.' },
];

const STEPS = [
  { title: 'Sign up with Google', text: 'No password to remember. ApplyMate asks Google for your email address only.' },
  { title: 'Upload your resume', text: 'PDF or Word. Only you can see it.' },
  { title: 'Open Matches', text: 'The best-fitting jobs come first. Apply on the employer’s site, then track it here.' },
];

const SHOTS = [
  { src: '/landing/matches.webp', alt: 'The Matches page: a list of jobs with match scores, eligibility labels and trust labels', caption: 'Matches: jobs ranked by how well they fit your resume.' },
  { src: '/landing/job.webp', alt: 'A job page with the AI match score, matched and missing skills, and the Apply button', caption: 'Each job: the AI match, why it fits, and the label reasons.' },
  { src: '/landing/tracker.webp', alt: 'The Applications page with applied, saved and overdue follow-ups', caption: 'Applications: what you applied to and when to follow up.' },
];

const FAQ = [
  { q: 'Is ApplyMate free?', a: 'Yes. It runs on the free plans of its hosting and AI services. When the AI is busy, scoring waits and tries again.' },
  { q: 'Who can see my resume and applications?', a: 'Only you. Each account’s resume, scores, applications and pasted jobs are private. To score jobs, the text of your resume is sent to the AI service this server uses.' },
  { q: 'Where do the jobs come from?', a: 'From official public APIs and company job boards, such as Himalayas, Remotive, Remote OK, Greenhouse, Lever and Ashby. ApplyMate never scrapes websites. Jobs from LinkedIn or Naukri can be pasted by hand.' },
  { q: 'Does ApplyMate apply for me?', a: 'No. Apply opens the employer’s own page. You apply there, then mark it in the tracker.' },
  { q: 'Who is it for?', a: 'Software developers looking for remote jobs or jobs with visa support. For now, the eligibility labels assume you live in India.' },
  { q: 'Does it work on my phone?', a: 'Yes, in any modern browser. On a phone, use Add to Home Screen to open it like an app.' },
  { q: 'Why only Google sign-in?', a: 'So ApplyMate never stores a password. It asks Google for your email address and nothing else.' },
];

export default function LoginPage() {
  return (
    <AppShell bare barActions={<Suspense fallback={null}><BarActions /></Suspense>}>
      <Suspense fallback={null}><RedirectIfSignedIn /></Suspense>
      <div className="landing">
        <section className="landing-hero">
          <div className="landing-intro">
            <p className="eyebrow">Job search assistant</p>
            <h1 className="landing-title">Jobs you can actually get, <em>matched to your resume.</em></h1>
            <p className="page-lede">
              ApplyMate collects fresh jobs from public job boards, tells you which ones are open to you, warns you about scams,
              and scores each job against your resume with AI.
            </p>
            <ul className="landing-points">
              <li><ShieldCheck size={16} aria-hidden="true" /> Your data is private to your account</li>
              <li><FileText size={16} aria-hidden="true" /> Labels quote the job post</li>
              <li><UserPlus size={16} aria-hidden="true" /> Free, sign up with Google</li>
            </ul>
          </div>
          <Suspense fallback={<section className="card login-card" id="sign-in"><p className="notice" role="status">Checking the server…</p></section>}>
            <SignInCard />
          </Suspense>
        </section>

        <section className="landing-section" aria-labelledby="features-title">
          <p className="eyebrow">What it does</p>
          <h2 className="landing-heading" id="features-title">Less scrolling, fewer dead ends</h2>
          <ul className="feature-grid">
            {FEATURES.map(({ Icon, title, text }) => (
              <li key={title} className="card feature-card">
                <span className="feature-icon"><Icon size={20} strokeWidth={2} aria-hidden="true" /></span>
                <h3 className="feature-title">{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-section" aria-labelledby="steps-title">
          <p className="eyebrow">How it works</p>
          <h2 className="landing-heading" id="steps-title">Three steps to your first matches</h2>
          <ol className="step-list">
            {STEPS.map((step, index) => (
              <li key={step.title} className="card step-card">
                <span className="step-number" aria-hidden="true">{index + 1}</span>
                <h3 className="feature-title">{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="landing-section" aria-labelledby="shots-title">
          <p className="eyebrow">Screenshots</p>
          <h2 className="landing-heading" id="shots-title">See it before you sign up</h2>
          <div className="shot-grid">
            {SHOTS.map((shot, index) => (
              <figure key={shot.src} className={`shot${index === 0 ? ' shot-wide' : ''}`}>
                <Image src={shot.src} alt={shot.alt} width={1280} height={800} unoptimized sizes="(max-width: 900px) 100vw, 1180px" />
                <figcaption>{shot.caption}</figcaption>
              </figure>
            ))}
          </div>
          <p className="field-hint">Screenshots use sample jobs and companies.</p>
        </section>

        <section className="landing-section" aria-labelledby="faq-title">
          <p className="eyebrow">Questions</p>
          <h2 className="landing-heading" id="faq-title">Frequently asked</h2>
          <div className="faq">
            {FAQ.map((item) => (
              <details key={item.q} className="faq-item">
                <summary>{item.q}<ChevronDown className="faq-chevron" size={18} strokeWidth={2} aria-hidden="true" /></summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="card landing-cta">
          <h2 className="landing-heading">Ready to see your matches?</h2>
          <Suspense fallback={null}><CtaButton /></Suspense>
        </section>

        <footer className="landing-footer">
          <p>ApplyMate uses official public job APIs only. It never scrapes websites and never applies on your behalf.</p>
          <p><Link href="/privacy">Privacy</Link>: what is stored, where it goes, and how to delete it.</p>
        </footer>
      </div>
    </AppShell>
  );
}
