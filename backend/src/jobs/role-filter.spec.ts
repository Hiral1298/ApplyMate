import { checkTargetRole } from './role-filter.js';

// Titles below are real ones from the saved jobs (24 Dec 2026).
describe('target role filter', () => {
  it.each([
    ['Senior Node.js Engineer', ''],
    ['Backend/API Engineer, Money as a Service (Product)', ''],
    ['Backend Engineer (Junior-Mid Level)', ''],
    ['Senior Backend Developer (NestJS)', ''],
    ['TypeScript Engineer', ''],
    ['Full Stack Engineer', '<p>We use Node.js, React and PostgreSQL.</p>'],
    ['AI Software Engineer', 'Build backend services and APIs for our AI platform.'],
    ['Software Engineer - Platform', 'Our stack: Node.js, TypeScript, Express. You will write Node.js services.'],
    ['Backend Developer - Fully Remote | Upto $85/hr', ''],
    ['Senior Python Engineer – AI Agents for B2B Sales', 'Python services in production.'],
    ['Senior AI Engineer', 'Ship LLM features to production in Python.'],
  ])('keeps %s', (title, description) => {
    expect(checkTargetRole(title, description).match).toBe(true);
  });

  it.each([
    ['Brand Designer - Web', ''],
    ['Senior Product Designer', ''],
    ['Senior Manager, External Communications', ''],
    ['SMB Account Executive', ''],
    ['Deputy MLRO (AML Compliance)', ''],
    ['Senior Software Engineer II (Frontend) - Search Core', 'React and TypeScript.'],
    ['Full Stack Engineer', 'Ruby on Rails and React.'],
    ['Senior Imaging Engineer', 'Camera systems, ISP pipelines, C++.'],
    ['Principal Java Engineer - Distributed Systems, Serverless - Elasticsearch', 'Java and Elasticsearch.'],
    ['Backend Engineering Intern', ''],
    ['Software Engineer', 'Go and Kubernetes. Some TypeScript tooling.'],
    ['AI Engineer Traineeship', 'APIs'],
    ['Software Engineer Intern', 'Node.js and TypeScript, Node.js'],
    ['Kubernetes Platform Engineer', 'Terraform and Helm.'],
    ['Sales Engineer', 'AI and APIs'],
    ['Customer Success Solution Engineer', ''],
  ])('drops %s', (title, description) => {
    expect(checkTargetRole(title, description).match).toBe(false);
  });
});

// Part 1 check (24 Dec 2026): the filter must read title, description AND tags,
// and know node, node.js, nodejs, nestjs, express, typescript, backend,
// back-end, full stack, fullstack.
describe('target role filter: every listed keyword', () => {
  it.each([
    'Node Developer', 'Senior Node.js Engineer', 'NodeJS Developer', 'NestJS Developer', 'Express.js Developer',
    'Senior Node/Express Engineer', 'TypeScript Engineer', 'Backend Engineer', 'Back-end Developer', 'Back End Engineer',
  ])('keeps "%s" on the title alone', (title) => {
    expect(checkTargetRole(title).match).toBe(true);
  });

  it.each(['Full Stack Engineer', 'Fullstack Developer', 'Full-Stack Engineer'])('keeps "%s" when the post uses Node', (title) => {
    expect(checkTargetRole(title, '<p>Our API runs on Node.js.</p>').match).toBe(true);
    expect(checkTargetRole(title, '<p>Rails and React.</p>').match).toBe(false);
  });
});

describe('target role filter: tags', () => {
  it.each([
    ['Software Engineer', ['nodejs']],          // Remote OK tag
    ['Software Engineer', ['Node.js-Developer']], // Himalayas category
    ['Fullstack Developer', ['typescript']],
    ['Senior Software Engineer', ['express']],
  ])('keeps %s tagged %j', (title, tags) => {
    expect(checkTargetRole(title, 'Build product features.', tags).match).toBe(true);
  });

  it('counts a backend tag only when the post uses Node or TypeScript', () => {
    expect(checkTargetRole('Senior Engineer', 'APIs in TypeScript.', ['backend']).match).toBe(true);
    expect(checkTargetRole('Software Engineer', 'Our services run on Node.', ['Backend-Engineer']).match).toBe(true);
    // Real Himalayas jobs from 24 Dec 2026, all tagged Backend-Engineer.
    expect(checkTargetRole('Golang Engineer', 'Go microservices and gRPC.', ['Backend-Engineer']).match).toBe(false);
    expect(checkTargetRole('Senior .NET Engineer', 'C# and ASP.NET Core APIs.', ['Backend-Engineer', 'Software-Engineer']).match).toBe(false);
    expect(checkTargetRole('Elixir Language / Phoenix Engineer - Remote Job', 'Elixir and Phoenix.', ['Backend-Engineer']).match).toBe(false);
  });

  it.each([
    ['Senior Product Designer', ['nodejs']],     // tags never make a non-engineering title a target
    ['Sales Engineer', ['backend']],
    ['Frontend Engineer', ['typescript']],
    ['Software Engineer', ['golang', 'kubernetes']],
  ])('drops %s tagged %j', (title, tags) => {
    expect(checkTargetRole(title, 'Build product features.', tags).match).toBe(false);
  });
});

describe('target role filter: titles that were wrongly dropped', () => {
  it('keeps a Tech Lead whose post asks for Node.js (real Arbeitnow title)', () => {
    expect(checkTargetRole('Tech Lead – Terminal.exe', 'Node.js and TypeScript services. Node.js in production.').match).toBe(true);
  });

  it('keeps SDE titles when the post asks for Node (real HighLevel title)', () => {
    expect(checkTargetRole('Sr.SDE - Users', 'TypeScript, Node.js, NestJS, Express.js').match).toBe(true);
    expect(checkTargetRole('Software Development Engineer III (Backend) - Contacts').match).toBe(true);
  });

  it('counts "Node" with a capital N but not "node" as in a graph node', () => {
    expect(checkTargetRole('Software Engineer', 'We use Node and TypeScript.').match).toBe(true);
    expect(checkTargetRole('Software Engineer', 'Each node in the graph; some TypeScript.').match).toBe(false);
  });

  it('still drops managers and Express as a company name', () => {
    expect(checkTargetRole('Engineering Manager', 'Node.js, Node.js').match).toBe(false);
    expect(checkTargetRole('American Express - Data Analyst').match).toBe(false);
  });
});

// Real Himalayas titles from the 24 Dec 2026 refresh: "Audio Engineer ... AI Trainer"
// was saved as an "AI role with backend/API work".
describe('target role filter: AI training gigs', () => {
  it.each([
    'Audio Engineer - Fully Remote - AI Trainer',
    'AI Evaluator - Senior Music Producers & Audio Engineers (7+ Years)',
    'TypeScript Expert - AI Trainer',
    'Node.js Engineer - AI Tutor (Contract)',
  ])('drops %s', (title) => {
    expect(checkTargetRole(title, 'Review model output in production. APIs, services.').match).toBe(false);
  });

  it('names the gig rule as the reason', () => {
    expect(checkTargetRole('Audio Engineer - Fully Remote - AI Trainer', 'production APIs')).toEqual({ match: false, reason: 'AI training or rating gig' });
  });

  it('keeps real AI engineering roles', () => {
    expect(checkTargetRole('AI Applications Engineer', 'Build backend services and APIs.').match).toBe(true);
    expect(checkTargetRole('Senior Backend Engineer, Evaluation Platform').match).toBe(true);
  });
});
