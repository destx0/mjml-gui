#!/usr/bin/env node
'use strict';

/**
 * Architectural health check for src/:
 * - Detects circular ES module imports
 * - Reports oversized files (> maxLines)
 *
 * Flags:
 *   --fail-cycles       Exit non-zero if any import cycles exist
 *   --max-lines <N>     Threshold for reporting large files (default: 800)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const failCycles = args.includes('--fail-cycles');
const maxLinesIdx = args.indexOf('--max-lines');
const maxLines = maxLinesIdx >= 0 ? Number(args[maxLinesIdx + 1]) || 800 : 800;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|svelte)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const files = walk(path.join(ROOT, 'src'));
const fileSet = new Set(files);
const adj = new Map(files.map((f) => [f, new Set()]));

function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.js')]) {
    if (fileSet.has(cand)) return cand;
  }
  return null;
}

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const oversized = [];

for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const lines = text.split('\n').length;
  if (lines > maxLines) oversized.push({ file: path.relative(ROOT, f), lines });
  let m;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(text))) {
    const target = resolveImport(f, m[1] || m[2]);
    if (target && target !== f) adj.get(f).add(target);
  }
}

const state = new Map();
const stack = [];
const cycles = [];
const seenCycleKeys = new Set();

function dfs(u) {
  state.set(u, 1);
  stack.push(u);
  for (const v of adj.get(u) || []) {
    if (state.get(v) === 1) {
      const cycle = stack.slice(stack.indexOf(v)).map((x) => path.relative(ROOT, x));
      const key = [...cycle].sort().join('|');
      if (!seenCycleKeys.has(key)) {
        seenCycleKeys.add(key);
        cycles.push([...cycle, cycle[0]]);
      }
    } else if (!state.get(v)) {
      dfs(v);
    }
  }
  stack.pop();
  state.set(u, 2);
}

for (const f of files) {
  if (!state.get(f)) dfs(f);
}

oversized.sort((a, b) => b.lines - a.lines);

console.log(`src/ files: ${files.length}`);
console.log(`Import cycles: ${cycles.length}`);
for (const c of cycles) console.log(`  - ${c.join(' -> ')}`);
console.log(`Files over ${maxLines} lines: ${oversized.length}`);
for (const o of oversized) console.log(`  - ${String(o.lines).padStart(4)}  ${o.file}`);

/**
 * The first load (src/app/start.ts) and everything it imports for its values:
 * the email editor isn't in it. Returns the path that leads to it, or null.
 */
function editorAtStart() {
  const start = path.join(ROOT, 'src/app/start.ts');
  const from = new Map([[start, null]]);
  const queue = [start];
  const trail = (f, last) => {
    const out = [last];
    for (let at = f; at; at = from.get(at)) out.unshift(path.relative(ROOT, at));
    return out.join(' -> ');
  };
  while (queue.length) {
    const f = queue.shift();
    const text = fs.readFileSync(f, 'utf8');
    for (const [, what, target] of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:([^;'"]*?)\s+from\s+)?['"]([^'"]+)['"]/g)) {
      // `import { type A, type B }` brings nothing in.
      const names = what && /^\{([^}]*)\}$/.exec(what.trim());
      if (names && names[1].split(',').every((n) => !n.trim() || /^type\s/.test(n.trim()))) continue;
      if (target === 'grapesjs') return trail(f, target);
      const svelte = target.endsWith('.svelte') ? path.resolve(path.dirname(f), target) : null;
      const next = svelte && fs.existsSync(svelte) ? svelte : resolveImport(f, target);
      if (next && !from.has(next)) {
        from.set(next, f);
        queue.push(next);
      }
    }
  }
  return null;
}
const early = editorAtStart();
if (early) console.log(`The email editor loads with every page: ${early}`);

if (failCycles && (cycles.length > 0 || early)) {
  process.exit(1);
}
