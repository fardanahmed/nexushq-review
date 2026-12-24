import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { makeForm } from '../make-form.ts';
import { serveEngine } from './engine.ts';

test('a stack of forms becomes one table in the browser, and nothing leaves it', async ({ page, baseURL }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  const asked: string[] = [];
  page.on('request', (request) => asked.push(`${request.method()} ${request.url()}`));
  await serveEngine(page);
  await page.goto('/');

  const order = (name: string, date: string, total: string, behind = {}) => makeForm({ name, date, total }, { behind });
  const files = Object.entries({
    'ana.pdf': await order('Ana', '03/04/2026', '1.234'),
    'ben.pdf': await order('Ben', '24/03/2026', '422,96'),
    'cy.pdf': await order('Cy', '25/03/2026', '1.050,00', { total: '1.500,00' }),
    'locked.pdf': readFileSync('tests/samples/locked.pdf'),
    'photo.jpg': Buffer.from('no picture'),
    'fw9.pdf': readFileSync('tests/samples/fw9.pdf'),
  }).map(([name, bytes]) => ({ name, bytes: Buffer.from(bytes).toString('base64') }));

  const got = await page.evaluate(async (files) => {
    const at = (name: string) => import(`${location.origin}/engine/${name}.js`);
    const [{ readForms }, { toTables, toRows, tableCsv }, { xlsx }] = await Promise.all(
      ['forms', 'table', 'xlsx'].map(at),
    );
    const stack = files.map(
      ({ name, bytes }) => new File([Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0))], name),
    );
    const { forms, problems } = await readForms(stack);
    const { tables, note } = toTables(forms);
    const book = new Blob([xlsx([{ name: 'Form 1', rows: toRows(tables[0]) }])]);
    return { problems, note, csv: tableCsv(tables[0]), size: book.size, columns: tables[1].columns.length };
  }, files);

  expect(got.csv.split('\r\n').slice(1, 4)).toEqual([
    'ana.pdf,Ana,2026-04-03,1234,',
    'ben.pdf,Ben,2026-03-24,422.96,',
    'cy.pdf,Cy,2026-03-25,,"total: The field says 1.500,00, the page shows 1.050,00."',
  ]);
  expect(got.problems.map(({ file }: { file: string }) => file)).toEqual(['locked.pdf', 'photo.jpg']);
  expect(got.note).toBe('These are 2 different forms, so there are 2 tables.');
  expect(got.columns).toBe(23);
  expect(got.size).toBeGreaterThan(1000);
  expect(problems).toEqual([]);
  expect(asked.filter((one) => !one.startsWith(`GET ${baseURL}`) && !/^GET (blob|data):/.test(one))).toEqual([]);
});
