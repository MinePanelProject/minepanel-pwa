#!/usr/bin/env node

// Documentation integrity gate for documentation-only changes.
// Docs-only commits skip the build/test gate, so the canonical documents still
// need a real check: every inline, reference-style, angle-bracket and
// root-absolute Markdown link plus every repository path quoted in the docs
// must exist in the pushed tree, and roadmap.json must stay valid JSON so the
// published projection cannot break the public site.
//
// Scope and limits:
// - Relative links resolve against the document's directory.
// - Reference-style links ([x][r], [x][], shortcut [r]) resolve through the
//   file's `[r]: target` definitions and are checked only when the label has a
//   definition (undefined labels are literal text per CommonMark).
// - Angle-bracket targets ([x](<path with spaces>)) are unwrapped.
// - Root-absolute links (/privacy) are application routes, not repository
//   paths. This React/Vite client resolves them in src/app/router.tsx, so the
//   PWA checker skips them; minepanel-site validates /privacy against
//   src/routes because its routes are file-based.
// - Quoted repository paths (`src/foo.ts`, `src/foo.ts:12`, `src/foo.ts:12-20`)
//   are checked after stripping the `:line` suffix.
// - Fenced code blocks are skipped for link and path scanning; external
//   schemes (http:, mailto:, ...), protocol-relative and anchor-only targets
//   are not checked.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
if (ROOT.status !== 0) {
  process.stderr.write('check-docs: not inside a git working tree\n');
  process.exit(1);
}
const repoRoot = ROOT.stdout.trim();

const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (tracked.status !== 0) {
  process.stderr.write('check-docs: cannot list tracked files\n');
  process.exit(1);
}
const files = tracked.stdout.split('\0').filter(Boolean);
const fileSet = new Set(files);
const dirSet = new Set();
for (const file of files) {
  const parts = file.split('/');
  for (let index = 1; index < parts.length; index += 1) {
    dirSet.add(parts.slice(0, index).join('/'));
  }
}

const exists = (candidate) => fileSet.has(candidate) || dirSet.has(candidate);

const unwrapTarget = (raw) => (raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1).trim() : raw);

const stripTarget = (target) => {
  const withoutFragment = unwrapTarget(target).split('#')[0].split('?')[0];
  let decoded = withoutFragment;
  try {
    decoded = decodeURIComponent(withoutFragment);
  } catch {
    // keep the raw target when the percent-encoding is malformed
  }
  return decoded.replace(/\/+$/, '');
};

const stripLineSuffix = (target) => {
  const stripped = target.replace(/:\d+(?::\d+)?(?:-\d+)?$/, '');
  return stripped === '' ? target : stripped;
};

const isExternalTarget = (raw) => /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw);

const REF_DEF_PATTERN = /^\s{0,3}\[([^\]^][^\]]*)\]:\s*(<[^>\n]*>|\S+)/;
const INLINE_LINK_PATTERN = /\[[^\]]*\]\(\s*(<[^>\n]*>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
const REF_LINK_PATTERN = /\[([^\]\n]+)\]\[([^\]\n]*)\]/g;
const SHORTCUT_LINK_PATTERN = /(?<![\]!\\])\[([^\]\n]+)\](?![(\[:])/g;
const CODE_PATH_PATTERN = /`((?:src|public|scripts|tests|static|docs|\.github)\/[^`\s]+)`/g;
const FENCE_PATTERN = /^\s{0,3}(`{3,}|~{3,})/;

const normalizeLabel = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();
const stripInlineCode = (line) => line.replace(/`[^`]*`/g, '');

const errors = [];
const markdown = files.filter((file) => file.endsWith('.md'));

for (const file of markdown) {
  const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  const lines = text.split('\n');
  const definitions = new Map();
  for (const line of lines) {
    const match = REF_DEF_PATTERN.exec(line);
    if (match === null) continue;
    const label = normalizeLabel(match[1]);
    if (!definitions.has(label)) definitions.set(label, match[2]);
  }

  let fence = null;
  lines.forEach((line, index) => {
    const where = `${file}:${index + 1}`;
    const fenceMatch = FENCE_PATTERN.exec(line);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1][0];
      const length = fenceMatch[1].length;
      if (fence === null) fence = { marker, length };
      else if (fence.marker === marker && length >= fence.length && line.trim() === fenceMatch[1]) fence = null;
      return;
    }
    if (fence !== null) return;

    const linkLine = stripInlineCode(line);
    const targets = [];
    for (const match of linkLine.matchAll(INLINE_LINK_PATTERN)) targets.push(match[1]);
    for (const match of linkLine.matchAll(REF_LINK_PATTERN)) {
      const label = normalizeLabel(match[2] || match[1]);
      if (definitions.has(label)) targets.push(definitions.get(label));
    }
    for (const match of linkLine.matchAll(SHORTCUT_LINK_PATTERN)) {
      const label = normalizeLabel(match[1]);
      if (definitions.has(label)) targets.push(definitions.get(label));
    }
    for (const rawTarget of targets) {
      const raw = unwrapTarget(rawTarget);
      if (raw === '' || isExternalTarget(raw)) continue;
      if (raw.startsWith('/')) continue; // app route, see header comment
      const target = stripTarget(raw);
      if (target === '') continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), target));
      if (resolved.startsWith('..')) {
        errors.push(`${where}: link target escapes the repository: ${raw}`);
        continue;
      }
      if (!exists(resolved)) errors.push(`${where}: broken relative link: ${raw}`);
    }

    for (const match of line.matchAll(CODE_PATH_PATTERN)) {
      const raw = match[1];
      if (/[*<>{}$]|\.\.\./.test(raw)) continue;
      const target = stripLineSuffix(stripTarget(raw));
      if (target === '') continue;
      if (!exists(target)) errors.push(`${where}: referenced path does not exist: ${raw}`);
    }
  });
}

// roadmap.json is the machine-readable projection consumed by minepanel-site.
const roadmapJson = fs.readFileSync(path.join(repoRoot, 'roadmap.json'), 'utf8');
try {
  const parsed = JSON.parse(roadmapJson);
  if (!Array.isArray(parsed.phases) || parsed.phases.length === 0) {
    errors.push('roadmap.json: expected a non-empty "phases" array');
  }
  if (typeof parsed.updatedAt !== 'string' || parsed.updatedAt === '') {
    errors.push('roadmap.json: expected a non-empty "updatedAt" string');
  }
  for (const phase of Array.isArray(parsed.phases) ? parsed.phases : []) {
    if (typeof phase.id !== 'string' || phase.id === '') {
      errors.push('roadmap.json: every phase needs a string "id"');
    }
  }
} catch (error) {
  errors.push(`roadmap.json: invalid JSON (${error instanceof Error ? error.message : 'unknown error'})`);
}

if (errors.length > 0) {
  process.stderr.write(`check-docs: ${errors.length} problem(s)\n`);
  for (const error of errors) process.stderr.write(`- ${error}\n`);
  process.exit(1);
}
process.stdout.write(`check-docs: ${markdown.length} markdown file(s) and roadmap.json ok\n`);
