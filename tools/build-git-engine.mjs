/**
 * Writes tools/daemon/git/engine.cjs: the app's Git code (src/workspace/gitRepo.ts)
 * with isomorphic-git, as one file for the server, which has no node_modules on
 * the PCs the app is copied to. Made by the build, the dev server and the tests;
 * only when what goes into it changed.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ENGINE = path.join(ROOT, 'tools', 'daemon', 'git', 'engine.cjs');

/** What the file was made from: paths and their hash, in its first line. */
const STAMP = '// made from ';
const hashOf = (files) => files.reduce((h, f) => h.update(fs.readFileSync(path.join(ROOT, f))), createHash('sha256')).digest('hex').slice(0, 20);
function isFresh() {
  try {
    const first = fs.readFileSync(ENGINE, 'utf8').split('\n', 1)[0];
    const { files, hash } = JSON.parse(first.slice(STAMP.length));
    return first.startsWith(STAMP) && hashOf(files) === hash;
  } catch {
    return false;
  }
}

export async function buildGitEngine() {
  if (isFresh()) return false;
  const used = [];
  const build = await rolldown({
    input: path.join(ROOT, 'src', 'workspace', 'gitEngine.ts'),
    platform: 'node',
    logLevel: 'silent',
    plugins: [{ name: 'used', load: (id) => void (path.isAbsolute(id) && !id.includes('\0') && used.push(path.relative(ROOT, id))) }],
  });
  const { output } = await build.generate({ format: 'cjs', minify: true, codeSplitting: false });
  await build.close();
  const files = ['package-lock.json', 'tools/build-git-engine.mjs', ...used.filter((f) => !f.includes('node_modules')).sort()].map((f) => f.split(path.sep).join('/'));
  const temp = `${ENGINE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${STAMP}${JSON.stringify({ files, hash: hashOf(files) })}\n${output[0].code}`);
  fs.renameSync(temp, ENGINE);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await buildGitEngine()) ? `${path.relative(ROOT, ENGINE)}: ${Math.round(fs.statSync(ENGINE).size / 1024)} KB` : 'up to date');
