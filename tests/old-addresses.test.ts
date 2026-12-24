import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// www.nexushq.tech used to be a booking page for tutors, now called Till Paid. Whoever has a link to one of its pages has to arrive there.
// Checks vercel.json. With LIVE=https://www.nexushq.tech it asks the real server as well.
const NEW = 'https://till-paid.vercel.app';
// The desk may want these four names itself, so browsers must not remember them for ever.
const forNow = ['/about/', '/contact/', '/privacy/', '/terms/'];
const forGood = [
  // The rest of its sitemap on 25 December 2026, without the home page.
  '/booking-page-without-stripe/',
  '/calendly-alternative/',
  '/guides/jazzcash-easypaisa-online-classes/',
  '/guides/monthly-tuition-fees/',
  '/guides/teaching-students-abroad/',
  '/guides/whatsapp-messages-for-tutors/',
  '/signup/',
  '/try/',
  '/tuition-fee-receipt/',
  // Never in the sitemap: the app, the pages people send to each other, and a file a guide offers.
  '/app/',
  '/forgot/',
  '/login/',
  '/start/',
  '/book/demo-tutor/',
  '/booking/a-Secret_1/',
  '/tuition-fee-record.csv',
];

type Rule = { source: string; destination: string; permanent: boolean };
const rules: Rule[] = JSON.parse(readFileSync('vercel.json', 'utf8')).redirects ?? [];
const matches = ({ source }: Rule, path: string) =>
  new RegExp(`^${source.replaceAll('.', '\\.').replace(/:\w+/g, '([^/]+)')}$`).exec(path);

for (const path of [...forNow, ...forGood])
  test(`${path} leads to the same page at the new address`, async () => {
    const found = rules.filter((rule) => matches(rule, path));
    assert.equal(found.length, 1, 'one rule');
    const [rule] = found as [Rule];
    assert.equal(rule.destination.replace(/:\w+/, matches(rule, path)![1] ?? ''), NEW + path);
    assert.equal(rule.permanent, forGood.includes(path));

    if (!process.env.LIVE) return;
    const { status, headers } = await fetch(`${process.env.LIVE}${path}?a=1`, { redirect: 'manual' });
    assert.deepEqual([status, headers.get('location')], [rule.permanent ? 308 : 307, `${NEW}${path}?a=1`]);
  });

test('no page of the desk is sent away', () => {
  const own = globSync('src/pages/**/*.astro').map((file) =>
    `/${file.replaceAll('\\', '/').slice('src/pages/'.length, -'.astro'.length)}/`.replace('/index/', '/'),
  );
  assert.ok(own.includes('/') && own.includes('/viewer/'));
  assert.deepEqual(
    own.filter((path) => rules.some((rule) => matches(rule, path))),
    [],
  );
});
