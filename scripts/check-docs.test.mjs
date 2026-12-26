import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const checker = path.resolve(import.meta.dirname, 'check-docs.mjs');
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

const writeFiles = (dir, files) => {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
};

const BASE_FILES = {
  'package.json': JSON.stringify({
    scripts: {
      build: 'vite build',
      'check:docs': 'node scripts/check-docs.mjs',
      'test:scripts': 'node --test scripts/*.test.mjs',
    },
  }),
  'roadmap.json': JSON.stringify({ updatedAt: '2026-12-26T00:00:00Z', phases: [{ id: 'phase-1' }] }),
  'src/app.ts': 'export const app = true;\n',
  'docs/guide.md': '# Guide\n',
  'docs/my guide.md': '# Spaced\n',
  'README.md': '# PWA\n\nSee [the guide](./docs/guide.md) and `src/app.ts`.\n',
};

const createRepo = (files = {}) => {
  const dir = makeTempDir('pwa-check-docs-');
  git(dir, 'init', '-q', '-b', 'master');
  writeFiles(dir, { ...BASE_FILES, ...files });
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'fixture');
  return dir;
};

const runChecker = (cwd) => spawnSync(process.execPath, [checker], { cwd, encoding: 'utf8', env: gitEnv });

test('clean documentation fixture passes', () => {
  const dir = createRepo();
  const result = runChecker(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /markdown file\(s\) and roadmap\.json ok/u);
});

test('inline relative links are resolved and escaping targets are rejected', () => {
  const broken = createRepo({ 'README.md': '# PWA\n\n[missing](./docs/missing.md)\n' });
  const brokenResult = runChecker(broken);
  assert.equal(brokenResult.status, 1);
  assert.match(brokenResult.stderr, /README\.md:3: broken relative link: \.\/docs\/missing\.md/u);

  const escaping = createRepo({ 'README.md': '# PWA\n\n[outside](../../outside.md)\n' });
  const escapingResult = runChecker(escaping);
  assert.equal(escapingResult.status, 1);
  assert.match(escapingResult.stderr, /link target escapes the repository: \.\.\/\.\.\/outside\.md/u);
});

test('angle-bracket link targets are unwrapped and validated', () => {
  const ok = createRepo({
    'README.md': '# PWA\n\n[guide](<docs/my guide.md>)\n\n[titled](<docs/guide.md> "Guide")\n',
  });
  const okResult = runChecker(ok);
  assert.equal(okResult.status, 0, okResult.stderr);

  const broken = createRepo({ 'README.md': '# PWA\n\n[missing](<docs/missing file.md>)\n' });
  const brokenResult = runChecker(broken);
  assert.equal(brokenResult.status, 1);
  assert.match(brokenResult.stderr, /broken relative link: docs\/missing file\.md/u);
});

test('reference-style links resolve through definitions; undefined labels stay literal', () => {
  const ok = createRepo({
    'README.md': [
      '# PWA',
      '',
      'Full [text][guide], collapsed [guide][], shortcut [guide], spaced [s][space].',
      'Undefined [x][nope] and [y][] are literal text.',
      '',
      '[guide]: ./docs/guide.md',
      '[space]: <docs/my guide.md> "Spaced"',
      '',
    ].join('\n'),
  });
  const okResult = runChecker(ok);
  assert.equal(okResult.status, 0, okResult.stderr);

  const broken = createRepo({
    'README.md': [
      '# PWA',
      '',
      'Broken [text][bad].',
      '',
      '[bad]: ./docs/nope.md',
      '',
    ].join('\n'),
  });
  const brokenResult = runChecker(broken);
  assert.equal(brokenResult.status, 1);
  assert.match(brokenResult.stderr, /README\.md:3: broken relative link: \.\/docs\/nope\.md/u);
});

test('root-absolute links are documented as skipped app routes', () => {
  const dir = createRepo({ 'README.md': '# PWA\n\n[privacy](/privacy) and [app](/panel/overview)\n' });
  const result = runChecker(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('backticked repository paths with :line suffixes are validated', () => {
  const ok = createRepo({
    'README.md': '# PWA\n\n`src/app.ts:12`, `src/app.ts:12-20`, `src/app.ts:3:4`, `docs/guide.md#intro`.\n',
  });
  const okResult = runChecker(ok);
  assert.equal(okResult.status, 0, okResult.stderr);

  const broken = createRepo({ 'README.md': '# PWA\n\n`src/missing.ts:12`\n' });
  const brokenResult = runChecker(broken);
  assert.equal(brokenResult.status, 1);
  assert.match(brokenResult.stderr, /referenced path does not exist: src\/missing\.ts:12/u);
});

test('fenced code blocks and inline code are skipped for link and path scanning', () => {
  const dir = createRepo({
    'README.md': [
      '# PWA',
      '',
      'Inline code `[x](./missing.md)` is not a link.',
      '',
      '```md',
      '[x](./missing.md)',
      '`src/missing.ts`',
      '```',
      '',
    ].join('\n'),
  });
  const result = runChecker(dir);
  assert.equal(result.status, 0, result.stderr);
});

test('roadmap.json stays structurally valid', () => {
  const invalid = createRepo({ 'roadmap.json': '{"updatedAt": "2026-12-26", "phases": [' });
  const invalidResult = runChecker(invalid);
  assert.equal(invalidResult.status, 1);
  assert.match(invalidResult.stderr, /roadmap\.json: invalid JSON/u);

  const empty = createRepo({ 'roadmap.json': JSON.stringify({ updatedAt: '2026-12-26', phases: [] }) });
  assert.equal(runChecker(empty).status, 1);

  const missingId = createRepo({ 'roadmap.json': JSON.stringify({ updatedAt: '2026-12-26', phases: [{ title: 'x' }] }) });
  const missingIdResult = runChecker(missingId);
  assert.equal(missingIdResult.status, 1);
  assert.match(missingIdResult.stderr, /every phase needs a string "id"/u);

  const missingUpdatedAt = createRepo({ 'roadmap.json': JSON.stringify({ updatedAt: '', phases: [{ id: 'p' }] }) });
  const missingUpdatedAtResult = runChecker(missingUpdatedAt);
  assert.equal(missingUpdatedAtResult.status, 1);
  assert.match(missingUpdatedAtResult.stderr, /non-empty "updatedAt"/u);
});

test('checker refuses to run outside a git working tree', () => {
  const dir = makeTempDir('pwa-check-docs-nogit-');
  const result = spawnSync(process.execPath, [checker], { cwd: dir, encoding: 'utf8', env: gitEnv });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not inside a git working tree/u);
});
