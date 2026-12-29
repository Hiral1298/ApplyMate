// Test double for the ApplyMate backend, used only by Playwright.
// Tests change its behaviour with POST /__mock/state and read calls with GET /__mock/requests.
import { createServer } from 'node:http';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const PORT = Number(process.env.MOCK_API_PORT ?? 3105);
const now = () => new Date().toISOString();

const baseJobs = () => [
  { id: 'job-scored', title: 'Senior Node.js Engineer', company: 'Acme Remote', location: null, locationRestrictions: [], isRemote: true, source: 'himalayas', sourceUrl: 'https://himalayas.app/jobs/acme', applyUrl: 'https://example.com/apply/acme', postedAt: now(), matchScore: 84, matchReason: 'Strong NestJS and PostgreSQL fit.', matchedSkills: ['NestJS', 'PostgreSQL'], missingSkills: ['Kafka'], eligibilityLabel: 'India OK', trustLabel: 'Check carefully', trustReasons: ['Company/domain relationship could not be confirmed'], description: '<p>Build APIs with <strong>NestJS</strong>.</p><script>window.__xss = true</script><img src=x onerror="window.__xss=true">' },
  { id: 'job-unscored', title: 'Backend Developer (TypeScript)', company: 'Careem', location: 'Dubai, United Arab Emirates', locationRestrictions: ['Dubai, United Arab Emirates'], isRemote: false, source: 'greenhouse:careem', sourceUrl: 'https://job-boards.greenhouse.io/careem/jobs/1', applyUrl: 'https://job-boards.greenhouse.io/careem/jobs/1', postedAt: now(), matchScore: null, matchReason: null, matchedSkills: [], missingSkills: [], eligibilityLabel: 'Visa by employer (UAE)', trustLabel: 'Looks genuine', trustReasons: ['Known source API'], contactEmail: 'talent@careem.example', salaryMin: 25000, salaryMax: 32000, currency: 'AED', description: '<p>Any nationality welcome.</p>' },
];


const videoQuestions = () => [
  { question: 'Which Node.js module is used to create an HTTP server?', options: ['fs', 'http', 'path', 'events'], answer: 'http', explanation: 'The built-in http module provides createServer().', answerSource: 'ai', note: null, firstSeenSec: 0, frames: 1 },
  { question: 'What does the SQL keyword DISTINCT do in a SELECT statement?', options: [], answer: 'It removes duplicate rows from the result.', explanation: 'Only unique rows are returned.', answerSource: 'ai', note: 'Local AI took longer than 120 s and was stopped.', firstSeenSec: 7, frames: 2 },
];
// Each list request moves a running recording one stage on, like the real background reader.
function advanceVideo(item) {
  if (item.status === 'queued') Object.assign(item, { status: 'reading', progressDone: 1, progressTotal: 3 });
  else if (item.status === 'reading') Object.assign(item, { status: 'answering', progressDone: 1, progressTotal: 2, frameCount: 3, questions: videoQuestions().map((q) => ({ ...q, answer: null, explanation: '', note: null })) });
  else if (item.status === 'answering') {
    if (state.videoQaMode === 'fail') Object.assign(item, { status: 'failed', error: `Ollama model 'qwen2.5vl:7b' is not installed. Run "ollama pull qwen2.5vl:7b".`, questions: [] });
    else Object.assign(item, { status: 'done', progressDone: 2, questions: videoQuestions() });
  }
}

// Same choices as backend/src/profile/profile.ts (PROFILE_OPTIONS).
const profileOptions = {
  roles: [
    { value: 'node-backend', label: 'Backend, Node.js focus', hint: 'Backend titles, Node.js / NestJS / TypeScript roles with any title, and AI backend' },
    { value: 'backend', label: 'Backend (any language)', hint: 'Python, Java, Go, Ruby, PHP, .NET and other server-side roles' },
    { value: 'full-stack', label: 'Full-stack', hint: 'Front end and back end' },
    { value: 'frontend', label: 'Frontend', hint: 'React, Angular, Vue, web UI' },
    { value: 'mobile', label: 'Mobile', hint: 'iOS, Android, React Native, Flutter' },
    { value: 'ai-ml', label: 'AI / machine learning', hint: 'ML, LLM and data science engineering' },
    { value: 'devops', label: 'DevOps / platform', hint: 'SRE, cloud, infrastructure, platform' },
    { value: 'data', label: 'Data engineering', hint: 'Pipelines, warehouses, analytics engineering' },
  ],
  seniority: [{ value: 'junior', label: 'Junior (0–2 years)' }, { value: 'mid', label: 'Mid-level (2–5 years)' }, { value: 'senior', label: 'Senior (5+ years)' }],
  workModes: [
    { value: 'india', label: 'From India', hint: 'Remote jobs open to India, and jobs in India' },
    { value: 'visa', label: 'Abroad, with a visa', hint: 'Jobs in other countries that sponsor or may sponsor a visa' },
    { value: 'uae', label: 'UAE, with an employer visa', hint: 'Jobs in the UAE where the employer provides the visa' },
  ],
  country: { value: 'IN', label: 'India', note: 'ApplyMate supports people living in India for now.' },
};

let state;
function reset() {
  state = { jobs: baseJobs(), todayEmpty: false, jobsStatus: 200, ollama: 'ready', running: false, scoreDelayMs: 0, scoreMode: 'ok', resume: { id: 'r1', fileName: 'resume.pdf', text: 'Node.js NestJS PostgreSQL', updatedAt: now() }, uploadMode: 'ok', extractMode: 'ai', savedJobs: [], applications: [], videoQa: [], videoQaMode: 'ok', refreshDelayMs: 0, jobsDelayMs: 0, compressLikeVercel: false, compressAlways: false, auth: { mode: 'google', configured: true, authenticated: true, email: 'owner@example.com', onboarded: true }, profile: { roles: ['node-backend'], seniority: 'senior', workModes: ['india', 'visa', 'uae'], country: 'IN' }, accountDeleted: false };
  requests.length = 0;
}
const requests = [];
reset();

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
function send(res, status, body) {
  const json = JSON.stringify(body);
  // Like Vercel in front of the real backend (I-055): compress when the caller accepts it.
  const accepts = String(res.acceptEncoding ?? '');
  // compressAlways: a server that compresses even when asked for identity.
  if (state?.compressAlways || (state?.compressLikeVercel && /\b(br|gzip)\b/.test(accepts))) {
    const br = state?.compressAlways || /\bbr\b/.test(accepts);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Encoding': br ? 'br' : 'gzip', ...cors });
    return res.end(br ? brotliCompressSync(json) : gzipSync(json));
  }
  res.writeHead(status, { 'Content-Type': 'application/json', ...cors });
  res.end(json);
}
async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  res.acceptEncoding = url.pathname.startsWith('/__mock') ? '' : req.headers['accept-encoding'];
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const body = await readBody(req);
  if (!url.pathname.startsWith('/__mock')) requests.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), size: body.length, contentType: req.headers['content-type'] ?? '' });

  if (url.pathname === '/__mock/reset') { reset(); return send(res, 200, { ok: true }); }
  if (url.pathname === '/__mock/state') { Object.assign(state, JSON.parse(body.toString() || '{}')); return send(res, 200, state); }
  if (url.pathname === '/__mock/requests') return send(res, 200, requests);

  // Sign-in, like backend/src/auth: /auth/* always answers; everything else is 401 when signed out.
  if (req.method === 'GET' && url.pathname === '/auth/me') return send(res, 200, state.auth.mode === 'off' ? { ...state.auth, authenticated: true, email: null } : { ...state.auth, email: state.auth.authenticated ? state.auth.email : null });
  if (req.method === 'POST' && url.pathname === '/auth/logout') { state.auth = { ...state.auth, authenticated: false }; res.writeHead(204, cors); return res.end(); }
  if (req.method === 'GET' && url.pathname === '/auth/google') {
    // Stands in for the round trip to Google: signs in and goes back to ?next.
    const next = url.searchParams.get('next') ?? '/';
    if (!state.auth.configured) { res.writeHead(302, { Location: '/login?error=not_configured' }); return res.end(); }
    state.auth = { ...state.auth, authenticated: true };
    res.writeHead(302, { Location: next.startsWith('/') && !next.startsWith('//') ? next : '/' });
    return res.end();
  }
  if (state.auth.mode === 'google' && !state.auth.authenticated) return send(res, 401, { message: 'Sign in to use ApplyMate.', statusCode: 401 });
  // Profile (backend/src/profile) and account deletion (backend/src/users/account.*).
  if (req.method === 'GET' && url.pathname === '/profile') return send(res, 200, { ...state.profile, onboarded: state.auth.onboarded !== false, options: profileOptions });
  if (req.method === 'PUT' && url.pathname === '/profile') {
    const input = JSON.parse(body.toString() || '{}');
    const errors = [];
    if (!Array.isArray(input.roles) || input.roles.length === 0) errors.push('Choose at least one role.');
    if (!Array.isArray(input.workModes) || input.workModes.length === 0) errors.push('Choose at least one place to work.');
    if (!['junior', 'mid', 'senior'].includes(input.seniority)) errors.push('Choose your experience level.');
    if (errors.length) return send(res, 400, { message: errors, error: 'Bad Request', statusCode: 400 });
    state.profile = { ...state.profile, roles: input.roles, seniority: input.seniority, workModes: input.workModes };
    state.auth = { ...state.auth, onboarded: true };
    return send(res, 200, { ...state.profile, onboarded: true, options: profileOptions });
  }
  if (req.method === 'DELETE' && url.pathname === '/account') {
    const input = JSON.parse(body.toString() || '{}');
    if (String(input.confirm ?? '').trim().toLowerCase() !== String(state.auth.email).toLowerCase()) return send(res, 400, { message: 'Type your email address to confirm.', statusCode: 400 });
    state.accountDeleted = true;
    state.auth = { ...state.auth, authenticated: false };
    return send(res, 200, { deleted: true });
  }

  if (req.method === 'GET' && url.pathname === '/jobs') {
    if (state.jobsDelayMs) await new Promise((resolve) => setTimeout(resolve, state.jobsDelayMs));
    if (state.jobsStatus !== 200) return send(res, state.jobsStatus, { message: 'boom' });
    const date = url.searchParams.get('date');
    const data = date === 'today' && state.todayEmpty ? [] : state.jobs;
    return send(res, 200, { data, meta: { page: 1, limit: 50, total: data.length } });
  }
  if (req.method === 'POST' && url.pathname === '/jobs/score-top20') {
    // Serverless: a saved plan the page works through with /jobs/score-step (D-043).
    if (state.runMode === 'serverless') { state.plan = { titles: ['Senior Node.js Engineer', 'Backend Engineer'], next: 0, completed: 0 }; state.scoreSteps = 0; return send(res, 201, { queued: 2, skippedAlreadyQueued: 0, ranking: 'embedding' }); }
    state.running = true; return send(res, 201, { queued: 2, skippedAlreadyQueued: 0 });
  }
  if (req.method === 'POST' && url.pathname === '/jobs/score-step') {
    const plan = state.plan;
    if (plan && plan.next < plan.titles.length) { plan.next += 1; plan.completed += 1; state.scoreSteps = (state.scoreSteps ?? 0) + 1; }
    const running = Boolean(plan && plan.next < plan.titles.length);
    return send(res, 201, { running, queued: plan ? plan.titles.length - plan.next : 0, completed: plan?.completed ?? 0, failed: 0, current: running ? plan.titles[plan.next] : null, lastError: null, scored: 'x' });
  }
  const scoreMatch = url.pathname.match(/^\/jobs\/([^/]+)\/score$/);
  if (req.method === 'POST' && scoreMatch) {
    await new Promise((resolve) => setTimeout(resolve, state.scoreDelayMs));
    if (state.scoreMode === 'ollama_down') return send(res, 201, { status: 'unclear', errorCode: 'ollama_down', reason: 'Ollama is not running at http://127.0.0.1:11434. Start it with "ollama serve".' });
    // state.scoreResults[jobId] (optional) answers for one job; the default is the same for every job.
    const preset = state.scoreResults?.[decodeURIComponent(scoreMatch[1])];
    if (preset) return send(res, 201, { status: 'ok', ...preset });
    return send(res, 201, { status: 'ok', score: 77, reason: 'Good backend overlap.', matchedSkills: ['TypeScript'], missingSkills: ['Go'] });
  }
  const jobMatch = url.pathname.match(/^\/jobs\/([^/]+)$/);
  if (req.method === 'GET' && jobMatch) {
    const job = state.jobs.find((item) => item.id === decodeURIComponent(jobMatch[1]));
    return job ? send(res, 200, job) : send(res, 404, { message: 'Job not found' });
  }
  if (req.method === 'GET' && url.pathname === '/ai/status') {
    const ollama = state.ollama === 'down' ? 'Ollama is not running at http://127.0.0.1:11434' : state.ollama === 'missing' ? 'Missing Ollama model(s): qwen3:8b' : 'Ollama is ready.';
    const running = state.running;
    if (running) state.running = false; // the next poll sees the run finished
    if (state.runMode === 'serverless') {
      const plan = state.plan;
      const planRunning = Boolean(plan && plan.next < plan.titles.length);
      return send(res, 200, { steps: true, running: planRunning, queued: plan ? plan.titles.length - plan.next : 0, completed: plan?.completed ?? 0, failed: 0, current: planRunning ? plan.titles[plan.next] : null, lastError: null, ollama, aiCallsToday: state.aiCallsToday ?? 0, aiDailyLimit: state.aiDailyLimit ?? 0 });
    }
    return send(res, 200, { running, queued: running ? 1 : 0, completed: running ? 1 : 2, failed: 0, current: running ? 'Senior Node.js Engineer' : null, lastError: null, ollama, aiCallsToday: state.aiCallsToday ?? 0, aiDailyLimit: state.aiDailyLimit ?? 0 });
  }
  // Refresh as steps (D-043). state.pass: { done, total } or null; state.passDue starts one on "if-due".
  if (req.method === 'GET' && url.pathname === '/sources/refresh/status') {
    const pass = state.pass;
    return send(res, 200, { runId: pass ? 'run-1' : null, done: pass?.done ?? 0, total: pass?.total ?? 0, finished: !pass || pass.done >= pass.total, startedAt: null, finishedAt: null, runMode: state.runMode ?? 'server' });
  }
  if (req.method === 'POST' && url.pathname === '/sources/refresh/step') {
    const start = url.searchParams.get('start');
    const open = state.pass && state.pass.done < state.pass.total;
    if (!open && (start === 'always' || (start === 'if-due' && state.passDue))) { state.pass = { done: 0, total: 4 }; state.passDue = false; }
    const pass = state.pass;
    if (!pass || pass.done >= pass.total) return send(res, 201, { ran: null, runId: pass ? 'run-1' : null, done: pass?.done ?? 0, total: pass?.total ?? 0, finished: true, runMode: state.runMode ?? 'server' });
    if (state.stepDelayMs) await new Promise((resolve) => setTimeout(resolve, state.stepDelayMs));
    pass.done += 1;
    state.stepsRun = (state.stepsRun ?? 0) + 1;
    return send(res, 201, { ran: `part-${pass.done}`, runId: 'run-1', done: pass.done, total: pass.total, finished: pass.done >= pass.total, runMode: state.runMode ?? 'server' });
  }
  if (req.method === 'GET' && url.pathname === '/sources/refresh/result') {
    return send(res, 200, { sources: { himalayas: { new: 2, updated: 1, failed: 0 } } });
  }
  if (req.method === 'POST' && url.pathname === '/sources/refresh') {
    if (state.refreshDelayMs) await new Promise((resolve) => setTimeout(resolve, state.refreshDelayMs));
    return send(res, 201, { sources: { himalayas: { new: 3, updated: 5, failed: 0 }, greenhouse: { new: 0, updated: 1, failed: 1, errors: ['Missing Co: HTTP 404'] } } });
  }
  if (req.method === 'GET' && url.pathname === '/resume') return state.resume ? send(res, 200, state.resume) : send(res, 200, null);
  if (req.method === 'POST' && url.pathname === '/resume') {
    if (state.uploadMode === 'too_big') return send(res, 413, { message: 'File too large' });
    if (state.uploadMode === 'bad') return send(res, 400, { message: 'This file is not a valid PDF file' });
    state.resume = { id: 'r2', fileName: 'new-resume.pdf', text: 'Uploaded resume text', updatedAt: now() };
    return send(res, 201, state.uploadMode === 'scanned' ? { ...state.resume, text: '', warning: 'No text could be read from this file. If it is a scanned PDF, paste the text below and save.' } : state.resume);
  }
  if (req.method === 'POST' && url.pathname === '/resume/read') {
    const { fileName, text } = JSON.parse(body.toString() || '{}');
    if (!text?.trim()) return send(res, 400, { message: 'No text was read from the file.' });
    state.resume = { id: 'r3', fileName, text, updatedAt: now() };
    return send(res, 201, state.resume);
  }
  if (req.method === 'POST' && url.pathname === '/resume/text') {
    const { text } = JSON.parse(body.toString() || '{}');
    if (!text?.trim()) return send(res, 400, { message: 'Resume text is required' });
    state.resume = { ...state.resume, text };
    return send(res, 201, state.resume);
  }
  if (req.method === 'POST' && url.pathname === '/manual-jobs/extract') {
    const { text = '', link } = JSON.parse(body.toString() || '{}');
    if (text.trim().length < 40) return send(res, 400, { message: ['text: Paste the full job text (at least 40 characters).'] });
    const email = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? null;
    return send(res, 201, {
      title: text.split('\n')[0].trim(), company: 'Acme Fintech Pvt Ltd', location: 'Ahmedabad, India', skills: ['Node.js', 'NestJS'],
      salaryMin: 2500000, salaryMax: 3500000, currency: 'INR', salaryPeriod: 'year', recruiterEmail: email,
      extractedBy: state.extractMode, warnings: state.extractMode === 'rules' ? ['Local AI was not available (Ollama is not running). Fields were read with simple rules; please check them.'] : [], link: link || undefined,
    });
  }
  if (req.method === 'POST' && url.pathname === '/manual-jobs') {
    const input = JSON.parse(body.toString() || '{}');
    const errors = [];
    if (!input.title?.trim()) errors.push('title: Title is required');
    if (input.recruiterEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.recruiterEmail)) errors.push('recruiterEmail: Recruiter email is not valid');
    if (errors.length) return send(res, 400, { message: errors });
    const job = { ...baseJobs()[0], id: `manual-${state.savedJobs.length + 1}`, source: 'manual', kind: 'POST', title: input.title, company: input.company, location: input.location, isRemote: false, locationRestrictions: [input.location].filter(Boolean), applyUrl: input.link ?? '', sourceUrl: input.link ?? '', recruiterEmail: input.recruiterEmail || null, skills: input.skills, matchScore: null, eligibilityLabel: 'India OK', trustLabel: 'Check carefully', description: '<p>pasted</p>' };
    state.savedJobs.push(input);
    state.jobs.push(job);
    return send(res, 201, { job, matchQueued: true });
  }
  // Application tracker: same ordering rules as the backend (overdue first).
  const today = new Date().toISOString().slice(0, 10);
  const followUp = (app) => (!app.followUpDate || ['offer', 'rejected'].includes(app.status) ? 'none' : app.followUpDate < today ? 'overdue' : app.followUpDate === today ? 'today' : 'upcoming');
  const rank = { overdue: 0, today: 1, upcoming: 2, none: 3 };
  const view = (app) => ({ ...app, followUp: followUp(app), job: state.jobs.find((job) => job.id === app.jobId) });
  const findJob = (id) => state.jobs.find((job) => job.id === id);
  if (req.method === 'GET' && url.pathname === '/applications') {
    return send(res, 200, state.applications.map(view).sort((a, b) => rank[a.followUp] - rank[b.followUp] || (a.followUpDate ?? '').localeCompare(b.followUpDate ?? '')));
  }
  if (req.method === 'GET' && url.pathname === '/applications/stats') {
    const appliedThisWeek = state.applications.filter((app) => app.appliedAt && app.appliedAt >= (state.weekStart ?? '1970')).length;
    return send(res, 200, { appliedThisWeek, weekStart: state.weekStart ?? null, byStatus: {}, overdue: state.applications.map(view).filter((app) => app.followUp === 'overdue').length });
  }
  const statusMatch = url.pathname.match(/^\/applications\/([^/]+)\/status$/);
  if (req.method === 'PUT' && statusMatch) {
    const jobId = decodeURIComponent(statusMatch[1]);
    const { status } = JSON.parse(body.toString() || '{}');
    if (!['saved', 'applied', 'replied', 'interview', 'offer', 'rejected'].includes(status)) return send(res, 400, { message: ['status: Invalid option'] });
    if (!findJob(jobId)) return send(res, 404, { message: 'Job not found' });
    let app = state.applications.find((item) => item.jobId === jobId);
    if (!app) { app = { id: `app-${state.applications.length + 1}`, jobId, status: 'saved', appliedAt: null, followUpDate: null, notes: null }; state.applications.push(app); }
    app.status = status;
    app.appliedAt = status === 'saved' ? null : app.appliedAt ?? now();
    if (status === 'applied' && !app.followUpDate) app.followUpDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    findJob(jobId).applicationStatus = status;
    return send(res, 200, view(app));
  }
  const appMatch = url.pathname.match(/^\/applications\/([^/]+)$/);
  if (req.method === 'PATCH' && appMatch) {
    const app = state.applications.find((item) => item.jobId === decodeURIComponent(appMatch[1]));
    if (!app) return send(res, 404, { message: 'Job not found' });
    const input = JSON.parse(body.toString() || '{}');
    if ('followUpDate' in input) app.followUpDate = input.followUpDate;
    if ('notes' in input) app.notes = input.notes?.trim() || null;
    return send(res, 200, view(app));
  }
  const draftMatch = url.pathname.match(/^\/jobs\/([^/]+)\/email-draft$/);
  if (req.method === 'POST' && draftMatch) {
    const job = findJob(decodeURIComponent(draftMatch[1]));
    if (!job?.contactEmail) return send(res, 400, { message: 'This job has no recruiter email, so there is no one to write to.' });
    return send(res, 201, {
      to: job.contactEmail, subject: `Application for ${job.title} at ${job.company} – Asha Mehta`,
      body: `Hi Hiring team,\n\nI would like to apply for the ${job.title} role at ${job.company}.\n\nFrom my resume:\n- Built payment services in Node.js\n\nNotice period: [notice period]\nExpected salary: [expected salary]\n\nBest regards,\nAsha Mehta`,
      wordCount: 40, blanks: ['[notice period]', '[expected salary]'], generatedBy: 'ai', warnings: ['Left out a sentence that is not in your resume: "Led a team of 20"'], facts: {},
    });
  }
  if (req.method === 'GET' && url.pathname === '/video-qa') {
    state.videoQa.filter((entry) => !entry.browser).forEach(advanceVideo);
    return send(res, 200, state.videoQa);
  }
  if (req.method === 'POST' && url.pathname === '/video-qa') {
    if (state.videoQaMode === 'reject') return send(res, 400, { statusCode: 400, message: 'This file is not a video ApplyMate can read. Use an MP4, MOV, WebM or MKV screen recording.' });
    const fileName = (body.toString('latin1').match(/filename="([^"]+)"/) ?? [])[1] ?? 'recording.mp4';
    const item = { id: `vqa-${state.videoQa.length + 1}`, fileName, sizeBytes: body.length, durationSec: 9.07, status: 'queued', progressDone: 0, progressTotal: 0, frameCount: 0, error: null, questions: [], createdAt: now() };
    state.videoQa.unshift(item);
    return send(res, 201, item);
  }
  // Read in the browser (serverless, D-044): frames one per request, then one answer per request.
  if (req.method === 'POST' && url.pathname === '/video-qa/browser') {
    const input = JSON.parse(body.toString() || '{}');
    const item = { id: `vqa-${state.videoQa.length + 1}`, fileName: input.fileName, sizeBytes: input.sizeBytes, durationSec: input.durationSec, status: 'reading', progressDone: 0, progressTotal: input.frameCount, frameCount: input.frameCount, error: null, questions: [], createdAt: now(), browser: true };
    state.videoQa.unshift(item);
    state.framesSeen = [];
    return send(res, 201, item);
  }
  const vqaStep = url.pathname.match(/^\/video-qa\/([^/]+)\/(frame|frames-done|answer-step)$/);
  if (req.method === 'POST' && vqaStep) {
    const item = state.videoQa.find((entry) => entry.id === vqaStep[1]);
    if (!item) return send(res, 404, { message: 'Recording not found' });
    const input = JSON.parse(body.toString() || '{}');
    if (vqaStep[2] === 'frame') {
      state.framesSeen.push({ seconds: input.seconds, imageLength: input.image.length, jpeg: input.image.startsWith('/9j/'), bodyBytes: body.length });
      item.progressDone += 1;
      return send(res, 201, { questions: [{ question: 'Which colour is the screen?', options: ['red', 'blue'], seconds: input.seconds }], unreadable: false });
    }
    if (vqaStep[2] === 'frames-done') {
      const first = input.found[0];
      item.questions = first ? [{ question: first.question, options: first.options, answer: null, explanation: '', answerSource: 'ai', note: null, firstSeenSec: first.seconds, frames: input.found.length }] : [];
      Object.assign(item, { status: item.questions.length ? 'answering' : 'done', progressDone: 0, progressTotal: item.questions.length });
      return send(res, 201, item);
    }
    const question = item.questions[item.progressDone];
    if (question) Object.assign(question, { answer: 'blue', explanation: 'The screen turns blue at 2 s.' });
    item.progressDone += 1;
    if (item.progressDone >= item.progressTotal) item.status = 'done';
    return send(res, 201, item);
  }
  const vqaRetry = url.pathname.match(/^\/video-qa\/([^/]+)\/retry$/);
  if (req.method === 'POST' && vqaRetry) {
    const item = state.videoQa.find((entry) => entry.id === vqaRetry[1]);
    if (!item) return send(res, 404, { message: 'Recording not found' });
    state.videoQaMode = 'ok';
    Object.assign(item, { status: 'queued', error: null, progressDone: 0, progressTotal: 0, questions: [] });
    return send(res, 201, item);
  }
  const vqaItem = url.pathname.match(/^\/video-qa\/([^/]+)$/);
  if (req.method === 'DELETE' && vqaItem) {
    const before = state.videoQa.length;
    state.videoQa = state.videoQa.filter((entry) => entry.id !== vqaItem[1]);
    return before === state.videoQa.length ? send(res, 404, { message: 'Recording not found' }) : send(res, 200, { deleted: true });
  }
  if (url.pathname === '/__mock/saved') return send(res, 200, state.savedJobs);
  send(res, 404, { message: 'Not found' });
}).listen(PORT, () => console.log(`mock api on ${PORT}`));
