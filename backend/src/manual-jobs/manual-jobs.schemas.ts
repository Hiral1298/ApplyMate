import { z } from 'zod';

/** A link is stored for the user to open; it is never fetched. */
const link = z.string().trim().url().refine((value) => /^https?:\/\//i.test(value), 'Link must start with http:// or https://');

export const ExtractRequestSchema = z.object({
  text: z.string().trim().min(40, 'Paste the full job text (at least 40 characters).').max(50_000),
  link: link.optional().or(z.literal('').transform(() => undefined)),
});

/** What the local model must return. Grounding checks run after this. */
export const ExtractedJobSchema = z.object({
  title: z.string().trim().min(2).max(200),
  company: z.string().trim().min(1).max(200),
  location: z.string().trim().max(200).nullable().optional().transform((value) => value || null),
  skills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  salary: z.object({
    min: z.coerce.number().positive().nullable().optional(),
    max: z.coerce.number().positive().nullable().optional(),
    currency: z.string().trim().max(10).nullable().optional(),
    period: z.string().trim().max(20).nullable().optional(),
  }).nullable().optional(),
  recruiterEmail: z.string().trim().nullable().optional(),
});
export type ExtractedJob = z.infer<typeof ExtractedJobSchema>;

/** What the user saves after editing the preview. */
export const SaveManualJobSchema = z.object({
  text: z.string().trim().min(40).max(50_000),
  link: link.optional().or(z.literal('').transform(() => undefined)),
  title: z.string().trim().min(2, 'Title is required').max(200),
  company: z.string().trim().min(1, 'Company is required').max(200),
  location: z.string().trim().max(200).optional().nullable().transform((value) => value || null),
  skills: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  salaryMin: z.number().positive().nullable().optional(),
  salaryMax: z.number().positive().nullable().optional(),
  currency: z.string().trim().max(10).nullable().optional().transform((value) => value || null),
  salaryPeriod: z.string().trim().max(20).nullable().optional().transform((value) => value || null),
  recruiterEmail: z.string().trim().email('Recruiter email is not valid').nullable().optional().or(z.literal('').transform(() => null)),
}).refine((value) => value.salaryMin == null || value.salaryMax == null || value.salaryMin <= value.salaryMax, { message: 'Salary min must not be above max', path: ['salaryMin'] });
export type SaveManualJob = z.infer<typeof SaveManualJobSchema>;

export interface ExtractionPreview {
  title: string;
  company: string;
  location: string | null;
  skills: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  salaryPeriod: string | null;
  recruiterEmail: string | null;
  /** 'ai' = local model, 'rules' = fallback when the model is unavailable. */
  extractedBy: 'ai' | 'rules';
  /** Anything removed or uncertain, shown above the preview. */
  warnings: string[];
}
