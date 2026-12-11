import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function insideRoot(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export function resolveRequestPath(url, root = projectRoot) {
  let pathname;
  try { pathname = decodeURIComponent(url.split('?')[0]); }
  catch { return null; }
  if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')) return null;
  const file = path.resolve(root, pathname === '/' ? 'index.html' : pathname.slice(1));
  return insideRoot(root, file) ? file : null;
}

export function contentType(file) {
  return contentTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

export function createStaticServer(root = projectRoot) {
  return http.createServer(async (request, response) => {
    const file = resolveRequestPath(request.url, root);
    if (!file) { response.writeHead(403); response.end(); return; }
    try {
      const [realRoot, realFile] = await Promise.all([realpath(root), realpath(file)]);
      if (!insideRoot(realRoot, realFile)) { response.writeHead(403); response.end(); return; }
      const data = await readFile(realFile);
      response.writeHead(200, { 'content-type': contentType(file) });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createStaticServer().listen(8765, '127.0.0.1', () => console.log('http://127.0.0.1:8765'));
}