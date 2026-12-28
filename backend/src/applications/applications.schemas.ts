import { z } from 'zod';
import { APPLICATION_STATUSES } from './applications.logic.js';

export const StatusSchema = z.object({ status: z.enum(APPLICATION_STATUSES) });

export const UpdateApplicationSchema = z.object({
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Not a real date')
    .nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
}).refine((value) => value.followUpDate !== undefined || value.notes !== undefined, 'Nothing to update');
