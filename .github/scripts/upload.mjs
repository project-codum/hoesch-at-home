import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const env = process.env;
const site = env.PREVIEW_SITE;
const pr = env.GITHUB_EVENT_NAME === 'pull_request';
const number = /^refs\/pull\/(\d+)\/merge$/.exec(env.GITHUB_REF)?.[1];
assert.match(site, /^[a-z][a-z0-9-]*$/);
assert.equal(
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  env.GITHUB_SHA,
);
assert.ok(
  pr
    ? number
    : env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/' + env.PREVIEW_BRANCH,
);
const origin = 'https://vp-' + site + '-' + (pr ? 'pr' : 'main') + '.vibeperform.workers.dev';
const root = await fs.realpath(process.argv[2] || 'dist');
assert.ok(root.startsWith(process.cwd() + path.sep));
const files = {};
const chunks = [];
let total = 0;
async function pack(dir) {
  for (const f of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, f.name);
    if (f.isSymbolicLink()) throw Error('Symlinks not allowed');
    if (
      f.name.startsWith('.') ||
      /\.(pem|key|env|map|sql|sqlite)$/i.test(f.name) ||
      ['_worker.js', '_headers', '_redirects', '_routes.json'].includes(f.name)
    )
      continue;
    if (f.isDirectory()) {
      await pack(file);
      continue;
    }
    assert.ok(f.isFile());
    const bytes = await fs.readFile(file);
    files['/' + path.relative(root, file)] = [total, bytes.length];
    chunks.push(bytes);
    total += bytes.length;
    assert.ok(total <= 480 * 1024 * 1024);
  }
}
await pack(root);
assert.ok(files['/index.html']);
const adr = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
adr.searchParams.set('audience', origin);
let jwt,
  deadline = 0;
async function put(name, body) {
  if (Date.now() > deadline) {
    const res = await fetch(adr, {
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
    });
    if (!res.ok) throw Error('GitHub OIDC ' + res.status);
    jwt = (await res.json()).value;
    deadline = Date.now() + 150000;
  }
  const res = await fetch(origin + '/_upload/' + name, {
    method: 'PUT',
    body,
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + jwt },
  });
  if (!res.ok) throw Error('Preview ' + name + ' HTTP ' + res.status);
  if (name === 'commit') assert.equal((await res.json()).sha, env.GITHUB_SHA);
}
await put('begin', '');
const data = Buffer.concat(chunks);
const size = 1024 * 1024;
for (let n = 0; n * size < total; n += 4) {
  const batch = [];
  for (let i = n; i < n + 4 && i * size < total; i++)
    batch.push(put(i, data.subarray(i * size, (i + 1) * size)));
  await Promise.all(batch);
}
await put('commit', JSON.stringify({ files, total }));
const link = origin + (pr ? '/_review/' + number : '/');
for (const p of ['/', '/_version', '/index.html'])
  assert.equal((await fetch(origin + p, { redirect: 'manual' })).status, 401);
await fs.appendFile(
  env.GITHUB_STEP_SUMMARY,
  '[Geschützte Vorschau](' +
    link +
    ') für ' +
    env.GITHUB_SHA +
    ' · ' +
    Object.keys(files).length +
    ' Dateien\n',
);
console.log('Protected preview', link, env.GITHUB_SHA);
