import { getCollection } from 'astro:content';

export const iso = (date: Date) => date.toISOString().slice(0, 10);
export const day = (date: Date) =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * Newest first. An article stays out of the build until its date, and `.github/workflows/articles.yml` builds again
 * every Tuesday. `ARTICLES_UNTIL=2100-01-01` lets the tests see the later ones, `pnpm dev` always shows them.
 */
export async function articles() {
  const until = import.meta.env.DEV ? Infinity : Date.parse(process.env.ARTICLES_UNTIL ?? '') || Date.now();
  return (await getCollection('articles', ({ data }) => data.date.getTime() <= until))
    .map((article) => ({ ...article, path: `/articles/${article.id}/` }))
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}
