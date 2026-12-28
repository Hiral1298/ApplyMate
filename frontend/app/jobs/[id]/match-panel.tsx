'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';

interface Match { score?: number | null; reason?: string | null; matchedSkills?: string[]; missingSkills?: string[] }
interface ScoreResponse extends Match { status?: string }


/**
 * Scores the job with local AI after the page has loaded, so the page never
 * waits for Ollama (a call takes 20–60 s and may queue behind "Score top 20").
 */
export function MatchPanel({ jobId, initial }: { jobId: string; initial: Match }) {
  const [match, setMatch] = useState<Match>(initial);
  const [state, setState] = useState<'scoring' | 'done' | 'unclear'>('scoring');
  const [note, setNote] = useState('');

  useEffect(() => {
    // Cancel the request when the page is left. Scoring can take minutes,
    // and Chrome allows only 6 open connections to the backend: requests
    // left open from earlier job pages would block everything else,
    // including the job list. The backend keeps scoring and saves the result.
    const controller = new AbortController();
    apiFetch(`/jobs/${encodeURIComponent(jobId)}/score`, { method: 'POST', signal: controller.signal })
      .then(async (response) => {
        const value = await response.json().catch(() => ({})) as ScoreResponse;
        if (controller.signal.aborted) return;
        if (response.ok && value.status === 'ok' && typeof value.score === 'number') {
          setMatch(value);
          setState('done');
        } else {
          setState('unclear');
          setNote(value.reason ?? `Scoring returned ${response.status}`);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) { setState('unclear'); setNote('Backend is not reachable.'); }
      });
    return () => controller.abort();
  }, [jobId]);

  const score = match.score;
  return (
    <section className="detail-card" aria-label="AI match" data-testid="match-panel">
      <div className="detail-card-head">
        <h2 className="detail-card-title">AI match</h2>
        {score != null ? <span className="score-pill">{score}% match</span> : <span className="score-pill pending">Not scored yet</span>}
      </div>
      {score != null && <div className="match-meter" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, score))}%` }} /></div>}
      {state === 'scoring' && <p role="status" className="detail-note"><span className="spinner small" /> Scoring with local AI… this can take up to a minute.</p>}
      {state === 'unclear' && <p role="status" className="detail-note warn">Could not score: {note}</p>}
      {match.reason && <p className="detail-text">{match.reason}</p>}
      {match.matchedSkills && match.matchedSkills.length > 0 && <p className="detail-skills"><strong>Matched:</strong> {match.matchedSkills.join(', ')}</p>}
      {match.missingSkills && match.missingSkills.length > 0 && <p className="detail-skills"><strong>Missing:</strong> {match.missingSkills.join(', ')}</p>}
    </section>
  );
}
