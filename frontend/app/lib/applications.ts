import { apiFetch } from './api';

export const STATUSES = ['saved', 'applied', 'replied', 'interview', 'offer', 'rejected'] as const;
export type ApplicationStatus = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<ApplicationStatus, string> = { saved: 'Saved', applied: 'Applied', replied: 'Replied', interview: 'Interview', offer: 'Offer', rejected: 'Rejected' };

export interface Stats { appliedThisWeek: number; weekStart: string; byStatus: Record<ApplicationStatus, number>; overdue: number }

export async function setStatus(jobId: string, status: ApplicationStatus): Promise<boolean> {
  try {
    const response = await apiFetch(`/applications/${encodeURIComponent(jobId)}/status`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchStats(): Promise<Stats | null> {
  try {
    const response = await apiFetch(`/applications/stats`, { cache: 'no-store' });
    return response.ok ? await response.json() as Stats : null;
  } catch {
    return null;
  }
}
