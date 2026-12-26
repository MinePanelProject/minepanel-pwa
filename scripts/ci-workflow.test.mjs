import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const workflowText = fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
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

const extractStepRun = (stepName) => {
  const lines = workflowText.split('\n');
  const nameIndex = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
  assert.notEqual(nameIndex, -1, `workflow step not found: ${stepName}`);
  let runIndex = -1;
  for (let index = nameIndex + 1; index < lines.length; index += 1) {
    if (lines[index].trim() === 'run: |') {
      runIndex = index;
      break;
    }
    if (lines[index].trim().startsWith('- name:')) break;
  }
  assert.notEqual(runIndex, -1, `run block not found for step: ${stepName}`);
  const block = [];
  for (let index = runIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '') {
      block.push('');
      continue;
    }
    const indent = line.match(/^ */u)[0].length;
    if (indent <= 8) break;
    block.push(line);
  }
  const nonEmpty = block.filter((line) => line.trim() !== '');
  const minIndent = Math.min(...nonEmpty.map((line) => line.match(/^ */u)[0].length));
  return block.map((line) => line.slice(minIndent)).join('\n').trimEnd();
};

const classifyScript = extractStepRun('Classify changed paths');
const gateScript = extractStepRun('Require at least one selected gate and every selected job to succeed');

const runScript = (script, cwd, env) => {
  const outputFile = path.join(cwd, '.github_output');
  fs.writeFileSync(outputFile, '');
  const result = spawnSync('bash', ['-e', '-c', script], {
    cwd,
    env: { ...gitEnv, GITHUB_OUTPUT: outputFile, ...env },
    encoding: 'utf8',
  });
  const outputs = {};
  for (const line of fs.readFileSync(outputFile, 'utf8').split('\n')) {
    if (line === '') continue;
    const index = line.indexOf('=');
    outputs[line.slice(0, index)] = line.slice(index + 1);
  }
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, outputs };
};

const runClassifier = (cwd, env) => {
  const result = runScript(classifyScript, cwd, {
    EVENT_NAME: 'push',
    PR_BASE: '',
    PR_HEAD: '',
    PUSH_BEFORE: '',
    PUSH_AFTER: '',
    ...env,
  });
  assert.equal(result.status, 0, result.stderr);
  return result.outputs;
};

const runGate = (env) => runScript(gateScript, makeTempDir('pwa-ci-gate-'), env);

const createRepo = () => {
  const dir = makeTempDir('pwa-ci-workflow-');
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: gitEnv }).trim();
  git('init', '-q', '-b', 'master');
  const commit = (files, message, { allowEmpty = false } = {}) => {
    for (const [file, content] of Object.entries(files)) {
      const target = path.join(dir, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
    git('add', '-A');
    git('commit', '-q', ...(allowEmpty ? ['--allow-empty'] : []), '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const base = commit({ 'README.md': 'base\n' }, 'base');
  return { dir, commit, base };
};

test('workflow keeps PINNED actions, read-only permissions and PR-only cancellation', () => {
  assert.doesNotMatch(workflowText, /pull_request_target/u);
  assert.doesNotMatch(workflowText, /paths-ignore/u);
  assert.match(workflowText, /permissions:\n  contents: read\n/u);
  assert.match(workflowText, /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/u);
  assert.doesNotMatch(workflowText, /cancel-in-progress:\s*true/u);
  for (const line of workflowText.split('\n')) {
    if (!line.trim().startsWith('uses:')) continue;
    assert.match(line.trim(), /^uses: [^@\s]+@[0-9a-f]{40}\b/u, `unpinned action: ${line.trim()}`);
  }
  assert.match(workflowText, /if: always\(\)/u);
  assert.match(workflowText, /needs\.changes\.outputs\.docs == 'true'/u);
  assert.match(workflowText, /needs\.changes\.outputs\.code == 'true'/u);
  assert.equal(workflowText.split('run: bun run test:scripts').length - 1, 2, 'gate script tests run in docs and test jobs');
  assert.ok(workflowText.includes('run: bun run check:docs'));
});

test('classifier falls back to the full code gate on an empty diff or unknown base', () => {
  const repo = createRepo();
  const docsOnly = repo.commit({ 'docs/guide.md': 'docs\n' }, 'docs');
  const codeOnly = repo.commit({ 'src/app.ts': 'export {};\n' }, 'code');
  const mixed = repo.commit({ 'README.md': 'readme\n', 'src/app.ts': 'export const x = 1;\n' }, 'mixed');
  const roadmap = repo.commit({ 'roadmap.json': '{}\n' }, 'roadmap');
  const empty = repo.commit({}, 'empty', { allowEmpty: true });

  const pr = (base, head) =>
    runClassifier(repo.dir, { EVENT_NAME: 'pull_request', PR_BASE: base, PR_HEAD: head });
  const push = (before, after) => runClassifier(repo.dir, { EVENT_NAME: 'push', PUSH_BEFORE: before, PUSH_AFTER: after });

  assert.deepEqual(pr(repo.base, docsOnly), { code: 'false', docs: 'true' });
  assert.deepEqual(pr(docsOnly, codeOnly), { code: 'true', docs: 'false' });
  assert.deepEqual(pr(codeOnly, mixed), { code: 'true', docs: 'true' });
  assert.deepEqual(pr(mixed, roadmap), { code: 'true', docs: 'false' });
  assert.deepEqual(push(repo.base, docsOnly), { code: 'false', docs: 'true' });
  assert.deepEqual(push(docsOnly, codeOnly), { code: 'true', docs: 'false' });

  // P2-1: an empty diff must never leave every job skipped.
  assert.deepEqual(pr(empty, empty), { code: 'true', docs: 'false' });
  assert.deepEqual(push(codeOnly, codeOnly), { code: 'true', docs: 'false' });
  // Unknown/missing base falls back conservatively to both gates.
  assert.deepEqual(pr('0'.repeat(40), docsOnly), { code: 'true', docs: 'true' });
  assert.deepEqual(push('0'.repeat(40), docsOnly), { code: 'true', docs: 'true' });
});

test('gate rejects a run where every job was skipped', () => {
  const result = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'false',
    DOCS_SELECTED: 'false',
    DOCS: 'skipped',
    TEST: 'skipped',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no gate was selected/u);
});

test('gate accepts each selected tier and rejects failed, skipped or spurious jobs', () => {
  const okDocs = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'false',
    DOCS_SELECTED: 'true',
    DOCS: 'success',
    TEST: 'skipped',
  });
  assert.equal(okDocs.status, 0, okDocs.stderr);

  const okCode = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'true',
    DOCS_SELECTED: 'false',
    DOCS: 'skipped',
    TEST: 'success',
  });
  assert.equal(okCode.status, 0, okCode.stderr);

  const okBoth = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'true',
    DOCS_SELECTED: 'true',
    DOCS: 'success',
    TEST: 'success',
  });
  assert.equal(okBoth.status, 0, okBoth.stderr);

  const failed = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'true',
    DOCS_SELECTED: 'false',
    DOCS: 'skipped',
    TEST: 'failure',
  });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /test job was selected but did not succeed: failure/u);

  const skippedSelected = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'false',
    DOCS_SELECTED: 'true',
    DOCS: 'skipped',
    TEST: 'skipped',
  });
  assert.equal(skippedSelected.status, 1);
  assert.match(skippedSelected.stderr, /docs job was selected but did not succeed: skipped/u);

  const spurious = runGate({
    CHANGES: 'success',
    CODE_SELECTED: 'true',
    DOCS_SELECTED: 'false',
    DOCS: 'success',
    TEST: 'success',
  });
  assert.equal(spurious.status, 1);
  assert.match(spurious.stderr, /docs job was not selected but reported: success/u);

  const changesFailed = runGate({
    CHANGES: 'failure',
    CODE_SELECTED: 'true',
    DOCS_SELECTED: 'true',
    DOCS: 'skipped',
    TEST: 'skipped',
  });
  assert.equal(changesFailed.status, 1);
  assert.match(changesFailed.stderr, /changes job did not succeed/u);
});
