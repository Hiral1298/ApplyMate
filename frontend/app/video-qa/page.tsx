'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from '../components/app-shell';
import { Dropzone } from '../components/dropzone';
import { PageHeader } from '../components/page-header';
import { apiFetch } from '../lib/api';
import { takeFrames } from '../lib/video-frames';

const MAX_BYTES = 1024 * 1024 * 1024;
const RUNNING = ['queued', 'extracting', 'reading', 'answering'];

interface VideoQaItem {
  question: string;
  options: string[];
  answer: string | null;
  explanation: string;
  answerSource: 'ai';
  note: string | null;
  firstSeenSec: number;
  frames: number;
}

interface VideoQa {
  id: string;
  fileName: string;
  sizeBytes: number;
  durationSec: number | null;
  status: 'queued' | 'extracting' | 'reading' | 'answering' | 'done' | 'failed';
  progressDone: number;
  progressTotal: number;
  frameCount: number;
  error: string | null;
  questions: VideoQaItem[];
  createdAt: string;
}

function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '–';
  const whole = Math.round(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function stageText(item: VideoQa): string {
  switch (item.status) {
    case 'queued': return 'Waiting to start…';
    case 'extracting': return 'Taking frames from the video…';
    case 'reading': return `Reading questions on screen: frame ${item.progressDone} of ${item.progressTotal}`;
    case 'answering': return `Answering: question ${item.progressDone} of ${item.progressTotal}`;
    case 'done': return `${item.questions.length} question${item.questions.length === 1 ? '' : 's'} from ${item.frameCount} frame${item.frameCount === 1 ? '' : 's'}`;
    case 'failed': return 'Could not finish';
  }
}

function asText(item: VideoQa): string {
  return item.questions.map((q, index) => [
    `${index + 1}. ${q.question}`,
    ...q.options.map((option, n) => `   ${String.fromCharCode(65 + n)}. ${option}`),
    `   Answer (AI, check it): ${q.answer ?? 'no answer'}`,
    q.explanation ? `   Why: ${q.explanation}` : '',
  ].filter(Boolean).join('\n')).join('\n\n');
}

async function fetchList(): Promise<VideoQa[]> {
  const response = await apiFetch(`/video-qa`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as VideoQa[];
}

export default function VideoQaPage() {
  const [items, setItems] = useState<VideoQa[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [uploading, setUploading] = useState(false);
  /**
   * Serverless (Vercel): the recording is read in this browser, frames go one
   * per request (D-044). Asked once; an upload waits for the answer, so a
   * file picked at once never goes the wrong way.
   */
  const readsInBrowser = useRef<Promise<boolean> | null>(null);
  const inBrowser = useCallback(() => {
    readsInBrowser.current ??= apiFetch('/ai/status', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() as Promise<{ steps?: boolean }> : null))
      .then((value) => Boolean(value?.steps))
      .catch(() => { readsInBrowser.current = null; return false; });
    return readsInBrowser.current;
  }, []);
  useEffect(() => { void inBrowser(); }, [inBrowser]);

  const apply = useCallback((list: VideoQa[]) => {
    setItems(list);
    setSelectedId((current) => current ?? list[0]?.id ?? null);
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await fetchList());
    } catch {
      setStatus('Backend is not reachable.');
    }
  }, [apply]);

  useEffect(() => {
    void fetchList().then(apply).catch(() => setStatus('Backend is not reachable.'));
  }, [apply]);

  const running = items.some((item) => RUNNING.includes(item.status));
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => { void load(); }, 2000);
    return () => clearInterval(timer);
  }, [running, load]);

  /** Takes the frames here, sends them one at a time, then asks for one answer at a time. */
  async function readInBrowser(file: File) {
    setUploading(true);
    try {
      setStatus(`Taking frames from ${file.name} on this computer…`);
      const { durationSec, frames } = await takeFrames(file, { onProgress: (done, total) => setStatus(`Taking frames on this computer: ${Math.round((done / total) * 100)}%. Keep this page open.`) });
      if (frames.length === 0) throw new Error('No frames could be taken from this recording.');
      const post = async (path: string, body?: unknown) => {
        const response = await apiFetch(path, { method: 'POST', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
        const value = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) throw new Error(typeof value.message === 'string' ? value.message : `The server answered ${response.status}.`);
        return value;
      };
      const run = await post('/video-qa/browser', { fileName: file.name, sizeBytes: file.size, durationSec, frameCount: frames.length }) as unknown as VideoQa;
      setSelectedId(run.id);
      await load();
      const found: unknown[] = [];
      let unreadable = 0;
      for (const [index, frame] of frames.entries()) {
        setStatus(`Reading frame ${index + 1} of ${frames.length}. Keep this page open.`);
        const value = await post(`/video-qa/${run.id}/frame`, frame) as { questions: unknown[]; unreadable: boolean };
        found.push(...value.questions);
        if (value.unreadable) unreadable += 1;
      }
      let current = await post(`/video-qa/${run.id}/frames-done`, { found, unreadable }) as unknown as VideoQa;
      while (current.status === 'answering') {
        setStatus(`Answering question ${current.progressDone + 1} of ${current.progressTotal}. Keep this page open.`);
        current = await post(`/video-qa/${run.id}/answer-step`) as unknown as VideoQa;
      }
      setStatus(current.status === 'done' ? 'Done.' : (current.error ?? 'Stopped.'));
    } catch (caught) {
      setStatus(caught instanceof Error ? caught.message : 'Reading the recording failed.');
    } finally {
      setUploading(false);
      await load();
    }
  }

  async function upload(file: File) {
    if (file.size > MAX_BYTES) {
      setStatus('Recording must be 1 GB or smaller.');
      return;
    }
    if (await inBrowser()) {
      await readInBrowser(file);
      return;
    }
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    setStatus(`Uploading ${file.name}…`);
    try {
      const response = await apiFetch(`/video-qa`, { method: 'POST', body: form });
      const value = await response.json().catch(() => ({}));
      if (!response.ok) {
        setStatus(response.status === 413 ? 'Recording must be 1 GB or smaller.' : (value.message ?? 'Upload failed.'));
        return;
      }
      setStatus('Uploaded. Reading the recording on this computer…');
      setSelectedId(value.id);
      await load();
    } catch {
      setStatus('Backend is not reachable.');
    } finally {
      setUploading(false);
    }
  }

  async function retry(id: string) {
    const response = await apiFetch(`/video-qa/${id}/retry`, { method: 'POST' }).catch(() => null);
    if (!response?.ok) setStatus('Could not start again.');
    await load();
  }

  async function remove(item: VideoQa) {
    if (!window.confirm(`Delete "${item.fileName}" and its questions? The video file is deleted too.`)) return;
    const response = await apiFetch(`/video-qa/${item.id}`, { method: 'DELETE' }).catch(() => null);
    if (!response?.ok) {
      const value = await response?.json().catch(() => ({}));
      setStatus(value?.message ?? 'Could not delete.');
      return;
    }
    setSelectedId((current) => (current === item.id ? null : current));
    setStatus(`Deleted ${item.fileName}.`);
    await load();
  }

  async function copy(item: VideoQa) {
    try {
      await navigator.clipboard.writeText(asText(item));
      setStatus('Questions and answers copied.');
    } catch {
      setStatus('Could not copy.');
    }
  }

  const selected = items.find((item) => item.id === selectedId) ?? null;

  return (
    <AppShell active="video-qa">
      <PageHeader
        eyebrow="PRACTICE"
        title="Video Q&amp;A"
        lede="Upload a screen recording of a test or quiz. ApplyMate reads each question on screen and writes an answer, all on this computer with local AI. AI answers can be wrong: check them."
      />
      <div className="layout-split">
        <section className="card" aria-label="Questions and answers">
          {selected && selected.questions.length > 0 ? (
            <>
              <div className="card-head">
                <div>
                  <h2 className="card-title">{selected.fileName} <small>{selected.questions.length} questions</small></h2>
                  <p className="card-sub">Answers marked “AI answer” come from local AI, not from the recording.</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copy(selected)}>Copy all</button>
              </div>
              <ol className="vqa-questions">
                {selected.questions.map((q, index) => (
                  <li key={`${index}-${q.question}`} className="vqa-question">
                    <p className="vqa-time">At {clock(q.firstSeenSec)}</p>
                    <h3>{q.question}</h3>
                    {q.options.length > 0 && (
                      <ul className="vqa-options">
                        {q.options.map((option, n) => (
                          <li key={option} className={option === q.answer ? 'correct' : undefined} aria-label={option === q.answer ? `${option} (AI answer)` : undefined}>
                            <span>{String.fromCharCode(65 + n)}</span>{option}
                          </li>
                        ))}
                      </ul>
                    )}
                    {q.answer !== null ? (
                      <div className="vqa-answer">
                        <span className="vqa-ai">AI answer · check it</span>
                        <p className="vqa-answer-text">{q.answer}</p>
                        {q.explanation && <p className="vqa-why">{q.explanation}</p>}
                      </div>
                    ) : selected.status === 'answering' ? <p className="vqa-why">Answering…</p> : null}
                    {q.note && <p className="vqa-note">{q.note}</p>}
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <div className="empty-state">
              {selected && selected.status === 'done'
                ? <><strong>No questions found</strong><p>No questions were found on screen in {selected.fileName}. Questions must be visible as text in the recording.</p></>
                : selected && RUNNING.includes(selected.status)
                  ? <><span className="spinner" /><strong>Reading {selected.fileName}</strong><p>Progress is shown in the list. Questions appear here when they are answered.</p></>
                  : selected && selected.status === 'failed'
                    ? <><strong>Could not read {selected.fileName}</strong><p>The reason is shown in the list. Fix it, then click Read again.</p></>
                    : <><strong>No recording yet</strong><p>Upload a recording to see its questions and answers here.</p></>}
            </div>
          )}
        </section>

        <aside className="stack side-first" aria-label="Recordings panel">
          <section className="card">
            <h2 className="card-title">Upload a recording</h2>
            <p className="card-sub">Spoken questions are not read: they must be on screen as text.</p>
            <div className="mt-4">
              <Dropzone
                label="Screen recording"
                accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
                title="Drop a screen recording here"
                busyTitle="Uploading…"
                hint="MP4, MOV, WebM or MKV · up to 1 GB"
                busy={uploading}
                onFile={(file) => void upload(file)}
              />
            </div>
            <p className="vqa-status notice" role="status">{status}</p>

            {items.length > 0 && (
              <ul className="vqa-list" aria-label="Recordings">
                {items.map((item) => {
                  const busy = RUNNING.includes(item.status);
                  const percent = item.progressTotal ? Math.round((item.progressDone / item.progressTotal) * 100) : 0;
                  return (
                    <li key={item.id} className={`vqa-row${item.id === selectedId ? ' selected' : ''}`}>
                      <button type="button" className="vqa-pick" onClick={() => setSelectedId(item.id)} aria-pressed={item.id === selectedId}>
                        <strong>{item.fileName}</strong>
                        <span className={`badge ${item.status === 'done' ? 'ok' : item.status === 'failed' ? 'bad' : 'info'}`}>{item.status === 'done' ? 'Done' : item.status === 'failed' ? 'Failed' : 'Working'}</span>
                        <small>{stageText(item)} · {clock(item.durationSec)} long</small>
                      </button>
                      {busy && <progress max={100} value={item.status === 'reading' || item.status === 'answering' ? percent : undefined} aria-label={`Progress for ${item.fileName}`} />}
                      {item.error && <p className={item.status === 'failed' ? 'vqa-error' : 'vqa-note'}>{item.error}</p>}
                      {!busy && (
                        <div className="vqa-actions">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void retry(item.id)}>Read again</button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => void remove(item)}>Delete</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
