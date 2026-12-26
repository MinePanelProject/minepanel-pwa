#!/usr/bin/env node

// Local pre-push validation for the MinePanel PWA.
// Invoked by the tracked .githooks/pre-push through the shared repository
// dispatcher (scripts/install-git-hooks.mjs). Validates the actual outgoing
// OID(s) reported on stdin by git in a temporary detached worktree so a dirty
// checkout or HEAD != tip never gives a false result. Never pushes, never
// commits, and has no bypass switch: CI remains the authority.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCHEMA = 1;
const VALIDATION_VERSION = 1;
const LABEL = 'pwa';
const OID_PATTERN = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const ZERO_OID = /^0+$/;
const COMMAND_TIMEOUT_MS = 900_000;
const LOCK_WAIT_MS = 15_000;
const LOCK_STALE_MS = 15 * 60_000;

// Documentation-only paths. roadmap.json is deliberately NOT here: it is the
// machine-readable projection consumed by minepanel-site, so a change to it
// runs the full gate.
const DOC_FILES = new Set(['README.md', 'SPEC.md', 'ARCHITECTURE.md', 'ROADMAP.md', 'DEVELOPMENT.md', 'AGENTS.md', 'LICENSE']);
const DOC_PREFIXES = ['docs/', '.vscode/'];

const log = (message) => process.stdout.write(`[pre-push] ${message}\n`);
const fail = (message) => {
  process.stderr.write(`[pre-push] ${message}\n`);
  process.exitCode = 1;
};

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

const repoRoot = () => {
  const result = git(process.cwd(), ['rev-parse', '--show-toplevel']);
  if (result.status !== 0) throw new Error('not inside a git working tree');
  return result.stdout.trim();
};

const isDocPath = (file) => DOC_FILES.has(file) || DOC_PREFIXES.some((prefix) => file.startsWith(prefix));

export const classifyPaths = (paths) => {
  if (paths.length === 0) return { tier: 'docs', reason: 'no file changes' };
  if (paths.every(isDocPath)) return { tier: 'docs', reason: 'documentation-only changes' };
  return { tier: 'full', reason: 'code or configuration changes' };
};

export const parseAttributes = (input) => {
  const entries = [];
  for (const rawLine of input.split('\n')) {
    const line = rawLine.trim();
    if (line === '') continue;
    const fields = line.split(/\s+/);
    if (fields.length !== 4) throw new Error(`malformed pre-push input line: ${line}`);
    const [localRef, localOid, remoteRef, remoteOid] = fields;
    if (!OID_PATTERN.test(localOid) || !OID_PATTERN.test(remoteOid)) {
      throw new Error(`malformed object id in pre-push input line: ${line}`);
    }
    entries.push({ localRef, localOid, remoteRef, remoteOid });
  }
  return entries;
};

const runStep = (command, args, cwd) => {
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', NO_COLOR: '1' },
    timeout: COMMAND_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  });
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  if (result.error) {
    return { ok: false, elapsed, output: `${result.error.message}` };
  }
  if (result.status !== 0) {
    const combined = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trimEnd().split('\n');
    return { ok: false, elapsed, output: combined.slice(-40).join('\n') };
  }
  return { ok: true, elapsed, output: '' };
};

const hashFiles = (root, relativeFiles) => {
  const hash = crypto.createHash('sha256');
  for (const relative of relativeFiles) {
    hash.update(relative);
    try {
      hash.update(fs.readFileSync(path.join(root, relative)));
    } catch {
      hash.update('missing');
    }
  }
  return hash.digest('hex');
};

const toolFingerprint = () => {
  const bun = spawnSync('bun', ['--version'], { encoding: 'utf8' });
  return [os.platform(), os.arch(), process.versions.node, bun.status === 0 ? bun.stdout.trim() : 'bun-missing'].join('|');
};

const HASHED_FILES = [
  '.githooks/pre-push',
  'scripts/pre-push.mjs',
  'scripts/install-git-hooks.mjs',
  'scripts/check-docs.mjs',
  'package.json',
];

const cacheKey = (root, entry, scope) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify({ schema: SCHEMA, version: VALIDATION_VERSION, tier: entry.tier, oid: entry.oid, scope }))
    .update(hashFiles(root, HASHED_FILES))
    .update(toolFingerprint())
    .digest('hex')
    .slice(0, 32);

const readCache = (file, expected) => {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (parsed.schema !== SCHEMA || parsed.status !== 'pass') return false;
    if (parsed.oid !== expected.oid || parsed.tier !== expected.tier || parsed.key !== expected.key) return false;
    return true;
  } catch {
    return false;
  }
};

const writeCache = (file, payload) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
};

const acquireLock = (cacheRoot) => {
  const lockFile = path.join(cacheRoot, 'lock.json');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx', 0o600);
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
      fs.closeSync(fd);
      return lockFile;
    } catch {
      try {
        const stat = fs.statSync(lockFile);
        const held = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
        const alive = typeof held.pid === 'number' && (() => {
          try {
            process.kill(held.pid, 0);
            return true;
          } catch {
            return false;
          }
        })();
        if (!alive || Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
          fs.rmSync(lockFile, { force: true });
          continue;
        }
      } catch {
        // lock disappeared or is unreadable: retry acquisition
      }
      if (Date.now() > deadline) throw new Error(`another pre-push validation holds ${lockFile}`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
};

const releaseLock = (lockFile) => {
  if (lockFile) fs.rmSync(lockFile, { force: true });
};

const FULL_STEPS = (docsScript) => [
  ['bun install --frozen-lockfile', 'bun', ['install', '--frozen-lockfile', '--no-progress']],
  ['check:docs', process.execPath, [docsScript]],
  ['typecheck', 'bun', ['run', 'typecheck']],
  ['lint', 'bun', ['run', 'lint']],
  ['test', 'bun', ['run', 'test']],
  ['build', 'bun', ['run', 'build']],
];

const DOCS_STEPS = (docsScript) => [['check:docs', process.execPath, [docsScript]]];

const runSteps = (root, steps) => {
  for (const [name, command, args] of steps) {
    const result = runStep(command, args, root);
    if (!result.ok) {
      log(`${name} FAILED (${result.elapsed}s)`);
      if (result.output !== '') process.stderr.write(`${result.output}\n`);
      return false;
    }
    log(`${name} ok (${result.elapsed}s)`);
  }
  return true;
};

const main = () => {
  const input = fs.readFileSync(0, 'utf8');
  const entries = parseAttributes(input);
  if (entries.length === 0) {
    log('no refs reported; nothing to validate');
    return;
  }

  const checks = [];
  for (const entry of entries) {
    if (ZERO_OID.test(entry.localOid)) {
      log(`deletion of ${entry.remoteRef}: nothing to validate`);
      continue;
    }
    let tier = 'full';
    let reason = 'conservative fallback';
    if (entries.length > 1) {
      reason = 'multiple refs pushed together';
    } else if (entry.localRef.startsWith('refs/tags/')) {
      reason = 'tag push';
    } else if (ZERO_OID.test(entry.remoteOid)) {
      reason = 'new branch';
    } else {
      const baseOk = git(process.cwd(), ['cat-file', '-e', `${entry.remoteOid}^{commit}`]).status === 0;
      const headOk = git(process.cwd(), ['cat-file', '-e', `${entry.localOid}^{commit}`]).status === 0;
      if (!baseOk || !headOk) {
        reason = 'unknown base or tip object';
      } else {
        const diff = git(process.cwd(), ['diff', '--name-only', '--no-renames', entry.remoteOid, entry.localOid]);
        if (diff.status !== 0) {
          reason = 'diff failed';
        } else {
          const paths = diff.stdout.split('\n').map((line) => line.trim()).filter(Boolean);
          const classified = classifyPaths(paths);
          tier = classified.tier;
          reason = classified.reason;
        }
      }
    }
    checks.push({ oid: entry.localOid, ref: entry.localRef, tier, reason });
  }

  if (checks.length === 0) {
    log('nothing to validate');
    return;
  }

  const root = repoRoot();
  const commonDirResult = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const commonDir = commonDirResult.status === 0 ? commonDirResult.stdout.trim() : path.join(root, '.git');
  const repoKey = crypto.createHash('sha256').update(commonDir).digest('hex').slice(0, 16);
  const cacheBase = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  const cacheRoot = path.join(cacheBase, 'minepanel-pre-push', `${LABEL}-${repoKey}`);
  const lockFile = acquireLock(cacheRoot);
  const tempDirs = [];
  try {
    for (const check of checks) {
      const scope = check.tier === 'docs' ? 'docs' : 'code';
      const key = cacheKey(root, { ...check, oid: check.oid }, scope);
      const cacheFile = path.join(cacheRoot, 'cache', check.tier, `${check.oid}-${key}.json`);
      if (readCache(cacheFile, { ...check, key })) {
        log(`${check.ref} ${check.oid.slice(0, 12)} ${check.tier} gate: cache hit`);
        continue;
      }
      log(`${check.ref} ${check.oid.slice(0, 12)} ${check.tier} gate (${check.reason})`);
      const tmp = path.join(cacheRoot, 'tmp', `${check.oid.slice(0, 12)}-${crypto.randomBytes(4).toString('hex')}`);
      tempDirs.push(tmp);
      const added = git(root, ['worktree', 'add', '--detach', tmp, check.oid]);
      if (added.status !== 0) {
        fail(`cannot materialise ${check.oid} in a temporary worktree:\n${added.stderr.trim()}`);
        return;
      }
      fs.mkdirSync(path.join(cacheRoot, 'cache', check.tier), { recursive: true });
      const docsScript = path.join(root, 'scripts', 'check-docs.mjs');
      const steps = check.tier === 'docs' ? DOCS_STEPS(docsScript) : FULL_STEPS(docsScript);
      if (check.tier === 'full') log('parity (Playwright) is not part of the local hook: it needs network access to live roadmap URLs; see DEVELOPMENT.md');
      const ok = runSteps(tmp, steps);
      if (!ok) {
        fail(`${check.ref} validation failed; nothing cached`);
        return;
      }
      writeCache(cacheFile, {
        schema: SCHEMA,
        validation: VALIDATION_VERSION,
        label: LABEL,
        oid: check.oid,
        tier: check.tier,
        key,
        status: 'pass',
        tool: toolFingerprint(),
        recordedAt: new Date().toISOString(),
      });
      log(`${check.ref} ${check.tier} gate passed`);
    }
  } finally {
    for (const tmp of tempDirs) {
      git(root, ['worktree', 'remove', '--force', tmp]);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    git(root, ['worktree', 'prune']);
    releaseLock(lockFile);
  }
};

const isMain = () => {
  if (process.argv[1] === undefined) return false;
  try {
    const self = fs.realpathSync(fileURLToPath(import.meta.url));
    const invoked = fs.realpathSync(path.resolve(process.argv[1]));
    return self === invoked;
  } catch {
    return false;
  }
};

if (isMain()) {
  try {
    main();
  } catch (error) {
    process.exitCode = 1;
    process.stderr.write(`[pre-push] ${error instanceof Error ? error.message : 'unknown error'}\n`);
  }
}
