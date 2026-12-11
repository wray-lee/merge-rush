import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentType, createStaticServer, resolveRequestPath } from '../scripts/serve.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('request paths stay inside the project root', () => {
  assert.equal(resolveRequestPath('/', root), path.join(root, 'index.html'));
  assert.equal(resolveRequestPath('/src/main.js?x=1', root), path.join(root, 'src', 'main.js'));
  assert.equal(resolveRequestPath('/src/../style.css', root), path.join(root, 'style.css'));
  for (const url of ['/../secret', '/%2e%2e/secret', '/..%2fsecret', '/..%5csecret', '/%00', '/%zz']) {
    assert.equal(resolveRequestPath(url, root), null, url);
  }
  assert.equal(resolveRequestPath(`/../${path.basename(root)}-sibling/secret`, root), null);
});

test('all supported file types have the correct content type', () => {
  for (const [file, type] of [
    ['index.html', 'text/html'], ['style.css', 'text/css'], ['main.js', 'text/javascript'],
    ['serve.mjs', 'text/javascript'], ['package.json', 'application/json'],
    ['icon.svg', 'image/svg+xml'], ['image.png', 'image/png'], ['unknown', 'application/octet-stream'],
  ]) assert.equal(contentType(file).split(';')[0], type);
});

test('server delivers files with their content types and rejects traversal', async (t) => {
  const server = createStaticServer(root);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const get = (url) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: url }, (response) => {
      response.resume();
      response.on('end', () => resolve(response));
    }).on('error', reject);
  });
  for (const [url, type] of [
    ['/', 'text/html'], ['/style.css', 'text/css'], ['/src/main.js', 'text/javascript'],
    ['/scripts/serve.mjs', 'text/javascript'], ['/package.json', 'application/json'],
  ]) {
    const response = await get(url);
    assert.equal(response.statusCode, 200, url);
    assert.match(response.headers['content-type'], new RegExp(`^${type}`), url);
  }
  for (const url of ['/../secret', '/%2e%2e/secret', '/..%2fsecret', '/..%5csecret']) {
    assert.equal((await get(url)).statusCode, 403, url);
  }
  assert.equal((await get('/missing-file')).statusCode, 404);
});