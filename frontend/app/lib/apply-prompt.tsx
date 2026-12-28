'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { setStatus, type ApplicationStatus } from './applications';

export interface ApplyTarget { id: string; title: string; company: string }
export const PENDING_KEY = 'applymate-pending-apply';

function readPending(): ApplyTarget | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? 'null') as ApplyTarget | null;
    return value && typeof value.id === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * After the user clicks Apply (the employer page opens in a new tab), asks
 * "Did you apply?" when they come back to this tab, and saves the answer.
 */
export function useApplyPrompt(onAnswered?: (status: ApplicationStatus | null) => void) {
  const [asking, setAsking] = useState<ApplyTarget | null>(null);
  const [error, setError] = useState('');
  const leftTab = useRef(false);

  useEffect(() => {
    // Came back by navigation or reload after an Apply click.
    const pending = readPending();
    if (pending) queueMicrotask(() => setAsking(pending));
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { leftTab.current = true; return; }
      const current = readPending();
      if (leftTab.current && current) setAsking(current);
      leftTab.current = false;
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const startApply = useCallback((job: ApplyTarget) => {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify({ id: job.id, title: job.title, company: job.company }));
  }, []);

  const answer = useCallback(async (status: ApplicationStatus | null) => {
    if (!asking) return;
    if (status && !(await setStatus(asking.id, status))) { setError('Could not save. Is the backend running?'); return; }
    window.localStorage.removeItem(PENDING_KEY);
    setAsking(null); setError('');
    onAnswered?.(status);
  }, [asking, onAnswered]);

  const dialog = asking ? (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="apply-question" aria-describedby="apply-job">
        <h2 id="apply-question">Did you apply?</h2>
        <p id="apply-job">{asking.title} · {asking.company}</p>
        <div className="modal-actions">
          <button type="button" autoFocus onClick={() => void answer('applied')}>Yes, I applied</button>
          <button type="button" className="secondary" onClick={() => void answer('saved')}>Not yet, save it</button>
          <button type="button" className="secondary" onClick={() => void answer(null)}>No</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  ) : null;

  return { startApply, dialog };
}
