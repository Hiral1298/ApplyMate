'use client';

import { useApplyPrompt } from '../../lib/apply-prompt';
import { STATUS_LABELS, type ApplicationStatus } from '../../lib/applications';
import { useState } from 'react';
import { sourceLabel } from '../../lib/sources';

export function ApplyButtons({ job, initialStatus }: { job: { id: string; title: string; company: string; applyUrl: string; sourceUrl: string; source: string }; initialStatus: ApplicationStatus | null }) {
  const [status, setStatus] = useState(initialStatus);
  const { startApply, dialog } = useApplyPrompt((answer) => { if (answer) setStatus(answer); });
  return (
    <div className="detail-actions">
      {job.applyUrl
        ? <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" onClick={() => startApply(job)} className="apply-link wide">Apply</a>
        : <span className="detail-note">No apply link saved for this job.</span>}
      {job.sourceUrl && <a href={job.sourceUrl} target="_blank" rel="noopener noreferrer" className="ghost-button wide">{job.source === 'manual' ? 'Open the saved link' : `View on ${sourceLabel(job.source)}`}</a>}
      {status && <span className="app-status-pill" data-testid="application-status">Tracked: {STATUS_LABELS[status]}</span>}
      {dialog}
    </div>
  );
}
