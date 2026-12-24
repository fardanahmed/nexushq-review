import { readdirSync } from 'node:fs';

// The build has to hold every article, also those whose date is still to come: ARTICLES_UNTIL=2100-01-01 pnpm build
export const articles = readdirSync('src/content/articles').map((file) => `/articles/${file.replace('.md', '')}/`);
export const pages = ['/', '/viewer/', '/threshold/', '/articles/', ...articles];
