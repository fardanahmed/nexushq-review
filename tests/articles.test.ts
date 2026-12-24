import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

test('before the date of the first article nothing leads to articles, not even an empty list', () => {
  // In the project: the build moves its files, and it cannot move them to another drive.
  const out = mkdtempSync('node_modules/.early-');
  try {
    execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', out], {
      env: { ...process.env, ARTICLES_UNTIL: '2026-01-01' },
      stdio: 'pipe',
    });
    assert.ok(existsSync(join(out, 'index.html')));
    assert.ok(!existsSync(join(out, 'articles')));
    for (const file of globSync(['**/*.html', 'sitemap*.xml'], { cwd: out }))
      assert.ok(!/\/articles\/|rss\.xml/.test(readFileSync(join(out, file), 'utf8')), file);
  } finally {
    rmSync(out, { recursive: true });
  }
});
