import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  HASHED_FILES,
  acquireLock,
  cacheKey,
  classifyPaths,
  hashFilesAtOid,
  parseAttributes,
} from './pre-push.mjs';

const prePushPath = path.resolve(import.meta.dirname, 'pre-push.mjs');
const checkDocsPath = path.resolve(import.meta.dirname, 'check-docs.mjs');
const tempDirs = [];

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  GIT_CONFIG_NOSYSTEM: '1',
};

test.after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const makeTempDir = (prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
};

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: gitEnv });

const writeFile = (file, content, mode = 0o644) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode });
  fs.chmodSync(file, mode);
};

test('parseAttributes accepts four-field hex lines and rejects malformed input', () => {
  const oid = 'a'.repeat(40);
  const zero = '0'.repeat(40);
  const entries = parseAttributes(`refs/heads/master ${oid} refs/heads/master ${zero}\n\n`);
  assert.deepEqual(entries, [
    { localRef: 'refs/heads/master', localOid: oid, remoteRef: 'refs/heads/master', remoteOid: zero },
  ]);
  assert.throws(() => parseAttributes('refs/heads/master nothex refs/heads/master 0\n'), /malformed object id/u);
  assert.throws(() => parseAttributes('one two three\n'), /malformed pre-push input line/u);
});

test('classifyPaths keeps roadmap.json in the code gate and treats an empty diff as docs', () => {
  assert.deepEqual(classifyPaths([]), { tier: 'docs', reason: 'no file changes' });
  assert.equal(classifyPaths(['README.md', 'docs/x.md']).tier, 'docs');
  assert.equal(classifyPaths(['roadmap.json']).tier, 'full');
  assert.equal(classifyPaths(['src/app.ts']).tier, 'full');
  assert.equal(classifyPaths(['README.md', 'src/app.ts']).tier, 'full');
});

test('acquireLock never steals a lock whose pid is alive, however old the file is', () => {
  const cacheRoot = makeTempDir('pwa-lock-live-');
  const lockFile = path.join(cacheRoot, 'lock.json');
  fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, startedAt: '2020-01-01T00:00:00.000Z' }));
  const old = new Date(Date.now() - 24 * 60 * 60 * 1000);
  fs.utimesSync(lockFile, old, old);

  assert.throws(
    () => acquireLock(cacheRoot, { waitMs: 400 }),
    new RegExp(`another pre-push validation holds .* \\(pid ${process.pid}\\)`),
  );
  assert.equal(JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid, process.pid);
  fs.rmSync(lockFile, { force: true });
});

test('acquireLock reclaims a lock whose pid is dead', () => {
  const cacheRoot = makeTempDir('pwa-lock-dead-');
  const deadPid = spawnSync(process.execPath, ['-e', '']).pid;
  const lockFile = path.join(cacheRoot, 'lock.json');
  fs.writeFileSync(lockFile, JSON.stringify({ pid: deadPid, startedAt: '2026-12-26T00:00:00.000Z' }));

  const acquired = acquireLock(cacheRoot, { waitMs: 500 });
  assert.equal(acquired, lockFile);
  assert.equal(JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid, process.pid);
  fs.rmSync(lockFile, { force: true });
});

test('acquireLock only reclaims a corrupt lock after the stale window', () => {
  const freshRoot = makeTempDir('pwa-lock-corrupt-fresh-');
  fs.writeFileSync(path.join(freshRoot, 'lock.json'), 'not json');
  assert.throws(
    () => acquireLock(freshRoot, { waitMs: 250, corruptStaleMs: 60_000 }),
    /another pre-push validation holds/u,
  );

  const oldRoot = makeTempDir('pwa-lock-corrupt-old-');
  const lockFile = path.join(oldRoot, 'lock.json');
  fs.writeFileSync(lockFile, 'not json');
  const old = new Date(Date.now() - 60 * 60 * 1000);
  fs.utimesSync(lockFile, old, old);
  const acquired = acquireLock(oldRoot, { waitMs: 250, corruptStaleMs: 60_000 });
  assert.equal(acquired, lockFile);
  assert.equal(JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid, process.pid);
});

test('cache key hashes hook and checker files from the pushed OID tree, not the working tree', () => {
  const root = makeTempDir('pwa-cache-key-');
  git(root, 'init', '-q', '-b', 'master');
  writeFile(path.join(root, 'package.json'), '{"name":"fixture"}\n');
  writeFile(path.join(root, 'scripts', 'check-docs.mjs'), '// checker v1\n');
  writeFile(path.join(root, 'scripts', 'pre-push.mjs'), '// pre-push v1\n');
  writeFile(path.join(root, 'scripts', 'install-git-hooks.mjs'), '// installer v1\n');
  writeFile(path.join(root, '.githooks', 'pre-push'), '#!/usr/bin/env bash\nexit 0\n', 0o755);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'v1');
  const oid1 = git(root, 'rev-parse', 'HEAD').trim();

  writeFile(path.join(root, 'scripts', 'check-docs.mjs'), '// checker v2\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'v2');
  const oid2 = git(root, 'rev-parse', 'HEAD').trim();

  const hash1 = hashFilesAtOid(root, oid1, HASHED_FILES);
  const hash2 = hashFilesAtOid(root, oid2, HASHED_FILES);
  assert.notEqual(hash1, hash2, 'a different checker blob changes the tree hash');

  const key1 = cacheKey(root, { oid: oid1, tier: 'full' }, 'code');
  assert.equal(cacheKey(root, { oid: oid1, tier: 'full' }, 'code'), key1, 'key is stable for the same OID');
  assert.notEqual(cacheKey(root, { oid: oid2, tier: 'full' }, 'code'), key1, 'a new OID changes the key');
  assert.notEqual(cacheKey(root, { oid: oid1, tier: 'docs' }, 'docs'), key1, 'tier/scope change the key');

  // Uncommitted working-tree edits must not leak into the key for a pushed OID.
  writeFile(path.join(root, 'scripts', 'check-docs.mjs'), '// checker WORKING TREE\n');
  assert.equal(hashFilesAtOid(root, oid1, HASHED_FILES), hash1);
  assert.equal(cacheKey(root, { oid: oid1, tier: 'full' }, 'code'), key1);
});

const fixtureRepo = ({ includeChecker = true } = {}) => {
  const root = makeTempDir('pwa-prepush-');
  git(root, 'init', '-q', '-b', 'master');
  writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ scripts: { build: 'echo build', 'check:docs': 'node scripts/check-docs.mjs' } }),
  );
  writeFile(path.join(root, 'roadmap.json'), JSON.stringify({ updatedAt: '2026-12-26', phases: [{ id: 'p1' }] }));
  writeFile(path.join(root, 'README.md'), '# Fixture\n');
  writeFile(path.join(root, '.githooks', 'pre-push'), '#!/usr/bin/env bash\nexit 0\n', 0o755);
  if (includeChecker) writeFile(path.join(root, 'scripts', 'check-docs.mjs'), fs.readFileSync(checkDocsPath));
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'base');
  const base = git(root, 'rev-parse', 'HEAD').trim();
  writeFile(path.join(root, 'README.md'), '# Fixture\n\nDocs-only change.\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'docs');
  const tip = git(root, 'rev-parse', 'HEAD').trim();
  return { root, base, tip };
};

test('docs-only push runs the pushed tree checker, records the docs tier and hits the cache', () => {
  const repo = fixtureRepo();
  const cache = makeTempDir('pwa-prepush-cache-');
  const input = `refs/heads/master ${repo.tip} refs/heads/master ${repo.base}\n`;
  const env = { ...gitEnv, XDG_CACHE_HOME: cache };

  const first = spawnSync(process.execPath, [prePushPath], { cwd: repo.root, input, encoding: 'utf8', env });
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /docs gate passed/u);
  assert.match(first.stdout, /check:docs ok/u);

  const cacheFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else cacheFiles.push(full);
    }
  };
  walk(cache);
  const entryFile = cacheFiles.find((file) => file.endsWith('.json'));
  assert.ok(entryFile, 'docs tier cache entry written');
  const entry = JSON.parse(fs.readFileSync(entryFile, 'utf8'));
  assert.equal(entry.tier, 'docs');
  assert.equal(entry.status, 'pass');
  assert.equal(entry.oid, repo.tip);

  const second = spawnSync(process.execPath, [prePushPath], { cwd: repo.root, input, encoding: 'utf8', env });
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /cache hit/u);

  assert.equal(git(repo.root, 'worktree', 'list').trim().split('\n').length, 1, 'temporary worktree removed');
});

test('push of a tree without the tracked checker fails closed instead of skipping validation', () => {
  const repo = fixtureRepo({ includeChecker: false });
  const cache = makeTempDir('pwa-prepush-cache-');
  const input = `refs/heads/master ${repo.tip} refs/heads/master ${repo.base}\n`;
  const result = spawnSync(process.execPath, [prePushPath], {
    cwd: repo.root,
    input,
    encoding: 'utf8',
    env: { ...gitEnv, XDG_CACHE_HOME: cache },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /lacks scripts\/check-docs\.mjs/u);
});
