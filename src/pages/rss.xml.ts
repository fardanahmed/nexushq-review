import type { APIRoute } from 'astro';
import { articles } from '../lib/articles.ts';

const safe = (text: string) => text.replace(/[<>&]/g, (c) => `&#${c.charCodeAt(0)};`);

export const GET: APIRoute = async ({ site }) => {
  const items = (await articles()).map(({ path, data }) => {
    const link = new URL(path, site).href;
    return `
    <item>
      <title>${safe(data.title)}</title>
      <link>${link}</link>
      <guid>${link}</guid>
      <pubDate>${data.date.toUTCString()}</pubDate>
      <description>${safe(data.description)}</description>
    </item>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>NexusHQ articles</title>
    <link>${site}</link>
    <description>Letting people check what software has read.</description>
    <language>en</language>
    <atom:link href="${new URL('/rss.xml', site)}" rel="self" type="application/rss+xml" />${items.join('')}
  </channel>
</rss>
`);
};
