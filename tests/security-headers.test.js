import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// public/_headers é copiado para dist/client e aplicado pela Cloudflare às páginas e assets.
function pageHeaders() {
  const lines = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').split(/\r?\n/);
  const start = lines.indexOf('/*');
  assert.notEqual(start, -1, 'regra /* ausente');
  const headers = new Map();
  for (const line of lines.slice(start + 1)) {
    if (!/^\s+\S/.test(line)) break;
    const at = line.indexOf(':');
    headers.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
  }
  return headers;
}

test('pages send CSP, frame, referrer, nosniff and permissions headers', () => {
  const headers = pageHeaders();
  const csp = Object.fromEntries(headers.get('content-security-policy').split(';').map(part => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['connect-src'], ["'self'"]);
  assert.ok(csp['style-src'].includes('https://fonts.googleapis.com'));
  assert.ok(csp['font-src'].includes('https://fonts.gstatic.com'));
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.match(headers.get('permissions-policy'), /camera=\(\)/);
});
