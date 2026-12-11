import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));

function rootAbsoluteUrls(source) {
  return source.match(/["'`]\/(?!["'`\s])[^"'`\s<>)]*|\b(?:src|href)\s*=\s*\/[^\s>]+|url\(\s*\/[^\s)]+/gi) ?? [];
}

async function filesIn(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map((entry) => {
    const name = path.join(dir, entry.name);
    return entry.isDirectory() ? filesIn(name) : [name];
  }));
  return files.flat();
}

test('root-absolute URL detection catches HTML, CSS and JavaScript references', () => {
  for (const source of [
    '<script src="/src/main.js"></script>',
    '<link href=/style.css>',
    "import '/src/main.js';",
    'fetch(`/api/data`)',
    'background: url(/image.png)',
  ]) assert.notDeepEqual(rootAbsoluteUrls(source), [], source);
  for (const source of ['src="src/main.js"', "import './game.js'", "case '/':"]) {
    assert.deepEqual(rootAbsoluteUrls(source), [], source);
  }
});

test('browser files use sub-path-safe URLs', async () => {
  const files = [path.join(root, 'index.html'), path.join(root, 'style.css'), ...await filesIn(path.join(root, 'src'))];
  for (const file of files) {
    const matches = rootAbsoluteUrls(await readFile(file, 'utf8'));
    assert.deepEqual(matches, [], `${path.relative(root, file)} contains root-absolute URLs: ${matches.join(', ')}`);
  }
});