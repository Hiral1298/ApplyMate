/** Skills recognised in job posts and resumes. Each name lists the spellings that count. */
export const KNOWN_SKILLS: Record<string, string[]> = {
  'Node.js': ['node.js', 'nodejs', 'node js'],
  TypeScript: ['typescript'],
  JavaScript: ['javascript'],
  NestJS: ['nestjs', 'nest.js', 'nest'],
  Express: ['express.js', 'expressjs', 'express'],
  GraphQL: ['graphql'],
  'REST APIs': ['rest api', 'rest apis', 'restful'],
  Microservices: ['microservices', 'microservice'],
  PostgreSQL: ['postgresql', 'postgres'],
  MySQL: ['mysql'],
  MongoDB: ['mongodb', 'mongo'],
  Redis: ['redis'],
  Kafka: ['kafka'],
  RabbitMQ: ['rabbitmq'],
  Docker: ['docker'],
  Kubernetes: ['kubernetes', 'k8s'],
  AWS: ['aws', 'amazon web services'],
  GCP: ['gcp', 'google cloud'],
  Azure: ['azure'],
  'CI/CD': ['ci/cd', 'ci cd'],
  Python: ['python'],
  Go: ['golang'],
  Java: ['java'],
  Prisma: ['prisma'],
  TypeORM: ['typeorm'],
  Elasticsearch: ['elasticsearch'],
  Terraform: ['terraform'],
  'System design': ['system design'],
  Payments: ['payments', 'payment processing'],
  LLMs: ['llm', 'llms', 'large language model'],
  'Firebase': ['firebase'],
};

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const patterns = Object.entries(KNOWN_SKILLS).map(([name, spellings]) => ({
  name,
  // "java" must not match "javascript"; "nest" must not match "nested".
  pattern: new RegExp(`(?:^|[^a-z0-9])(?:${spellings.map(escape).join('|')})(?![a-z0-9])`, 'i'),
}));

export function skillsIn(text: string): string[] {
  return patterns.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}
