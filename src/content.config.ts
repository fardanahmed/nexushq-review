import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

export const collections = {
  articles: defineCollection({
    loader: glob({ pattern: '*.md', base: './src/content/articles' }),
    schema: z.object({
      // As much as a search engine shows of it.
      title: z.string().max(50),
      description: z.string().min(100).max(160),
      date: z.coerce.date(),
    }),
  }),
};
