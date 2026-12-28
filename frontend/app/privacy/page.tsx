import Link from 'next/link';
import { Suspense } from 'react';
import { AppShell } from '../components/app-shell';
import { PageHeader } from '../components/page-header';
import { BarActions } from '../login/sign-in';

// Facts only, kept in step with the code: D-038 (what belongs to a user),
// D-040 (delete my account), D-041 (profile), D-034 (AI services).
const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: 'What ApplyMate stores',
    points: [
      'From Google sign-in: your email address and name. ApplyMate never sees your Google password.',
      'Your profile: the roles you want, your experience level and where you can work.',
      'Your resume file and the text read from it, and the match scores worked out from it.',
      'Your application tracker and the jobs you paste in. Email drafts are made when you ask and are not kept.',
      'Screen recordings you upload to Video Q&A, with the questions and answers found in them.',
      'A sign-in session (a cookie), which lasts 30 days or until you sign out. The server keeps only a hash of it.',
    ],
  },
  {
    title: 'What it sends to other services',
    points: [
      'Your resume text and the text of a job go to the AI service the operator chose (for example Groq, OpenRouter or Cloudflare Workers AI, or a model on the same server), to score the match and to write drafts.',
      'Frames from a Video Q&A recording go to the same AI service, to read the questions on screen.',
      'Google, only to sign you in.',
      'Nothing else. There are no ads, no analytics and no tracking scripts, and your data is not sold or shared.',
    ],
  },
  {
    title: 'What it does not do',
    points: [
      'It never applies to a job for you and never sends email for you: you copy a draft and send it yourself.',
      'It does not scrape websites. Jobs come from official public job APIs.',
      'Server logs keep the page address and timing of slow or failed requests, never your email or resume.',
    ],
  },
  {
    title: 'Deleting your data',
    points: [
      'Profile → Delete my account removes your account and everything in it at once: profile, resume files, scores, tracker, pasted jobs, recordings and sessions.',
      'Jobs fetched from public job boards are shared by everyone and are not part of your account.',
      'Database backups made by the operator may keep a copy until they are replaced.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <AppShell bare barActions={<Suspense fallback={null}><BarActions /></Suspense>}>
      <PageHeader eyebrow="ApplyMate" title="Privacy" lede="What is stored about you, where it goes, and how to delete it." />
      <div className="privacy">
        {SECTIONS.map((section) => (
          <section key={section.title} className="card privacy-section">
            <h2 className="card-title">{section.title}</h2>
            <ul>
              {section.points.map((point) => <li key={point}>{point}</li>)}
            </ul>
          </section>
        ))}
        <p className="privacy-note">Questions about your data: ask the person who runs this copy of ApplyMate. <Link href="/login">Back to ApplyMate</Link></p>
      </div>
    </AppShell>
  );
}
