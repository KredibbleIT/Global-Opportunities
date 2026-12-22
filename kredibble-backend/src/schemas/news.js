import { z } from 'zod';

export const newsAdminQuerySchema = z.object({
  query: z.object({
    source: z.enum(['insight_ghana', 'african_journal', 'kredibble']).optional(),
    hidden: z.enum(['true', 'false']).optional(),
    q: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
  params: z.any(),
  body: z.any(),
});

export const newsModerateSchema = z.object({
  body: z.object({
    hidden: z.boolean(),
  }).strict(),
  query: z.any(),
  params: z.any(),
});

// An article the desk writes itself. Links are web addresses only, so the app never opens anything else.
const webLink = z.string().trim().max(2000).regex(/^(https?:\/\/[^\s"'<>]+)?$/i, 'The link must start with https:// or http://.');
const pictureLink = z.string().trim().max(2000).regex(/^(https?:\/\/[^\s"'<>]+)?$/i, 'The picture must be a web address.');
const articleFields = {
  title: z.string().trim().min(1, 'Enter a title.').max(300, 'Keep the title to 300 characters or fewer.'),
  summary: z.string().trim().max(2000, 'Keep the summary to 2000 characters or fewer.'),
  content: z.string().trim().min(1, 'Write the article.').max(20000, 'Keep the article to 20000 characters or fewer.'),
  link: webLink,
  imageUrl: pictureLink,
  publishedAt: z.coerce.date(),
  hidden: z.boolean(),
};

export const newsArticleCreateSchema = z.object({
  body: z.object({
    title: articleFields.title,
    content: articleFields.content,
    summary: articleFields.summary.default(''),
    link: articleFields.link.default(''),
    imageUrl: articleFields.imageUrl.default(''),
    publishedAt: articleFields.publishedAt.optional(),
    hidden: articleFields.hidden.default(false),
  }).strict(),
  query: z.any(),
  params: z.any(),
});

export const newsArticleUpdateSchema = z.object({
  body: z.object({
    title: articleFields.title.optional(),
    content: articleFields.content.optional(),
    summary: articleFields.summary.optional(),
    link: articleFields.link.optional(),
    imageUrl: articleFields.imageUrl.optional(),
    publishedAt: articleFields.publishedAt.optional(),
    hidden: articleFields.hidden.optional(),
  }).strict().refine((body) => Object.keys(body).length > 0, 'Change at least one thing.'),
  query: z.any(),
  params: z.any(),
});
