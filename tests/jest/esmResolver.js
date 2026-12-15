/**
 * Jest 24 predates package.json "exports". ESM-only packages (the Codsen
 * email tools) publish no "main", so resolve them through "exports".
 */
const fs = require('fs');
const path = require('path');

const pick = (cond) => {
  if (!cond) return null;
  if (typeof cond === 'string') return cond;
  if (Array.isArray(cond)) return pick(cond[0]);
  for (const key of ['require', 'node', 'default', 'import']) {
    const hit = pick(cond[key]);
    if (hit) return hit;
  }
  return null;
};
const entryOf = (exp) => (exp && typeof exp === 'object' && exp['.'] !== undefined ? pick(exp['.']) : pick(exp));

module.exports = (request, options) => {
  try {
    return options.defaultResolver(request, options);
  } catch (err) {
    const m = /^((?:@[^/]+\/)?[^./][^/]*)$/.exec(request);
    if (!m) throw err;
    let dir = options.basedir;
    for (;;) {
      const pkgDir = path.join(dir, 'node_modules', m[1]);
      const pkgFile = path.join(pkgDir, 'package.json');
      if (fs.existsSync(pkgFile)) {
        const entry = entryOf(JSON.parse(fs.readFileSync(pkgFile, 'utf8')).exports);
        if (entry) return path.resolve(pkgDir, entry);
        throw err;
      }
      const up = path.dirname(dir);
      if (up === dir) throw err;
      dir = up;
    }
  }
};
