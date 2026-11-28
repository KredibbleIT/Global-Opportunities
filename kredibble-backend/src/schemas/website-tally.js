import { z } from 'zod';
import { opportunityTypes } from '../models/Platform.js';

/** GOD-T85: one batch of the copy from the website. `exclude` names listings that failed earlier in the same run. */
export const websiteCopySchema = z.object({
  body: z.object({
    limit: z.number().int().min(1).max(25).optional(),
    exclude: z.array(z.string().regex(/^\d{1,12}$/, 'Each id must be a website post id')).max(500).optional(),
  }).strict(),
  query: z.any(),
  params: z.any(),
});

export const taxonomyUpsertSchema = z.object({
  body: z.object({
    websiteCategory: z.string().trim().min(1).max(120),
    // Null clears the mapping back to "awaiting curation".
    appCategory: z.enum(opportunityTypes).nullable().optional(),
    note: z.string().trim().max(500).optional(),
  }).strict(),
  query: z.any(),
  params: z.any(),
});
