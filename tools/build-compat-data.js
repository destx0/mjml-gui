#!/usr/bin/env node
/**
 * Build the email-compatibility dataset the app bundles
 * (`src/compat/caniemail-data.json`) from caniemail data.
 *
 *   node tools/build-compat-data.js [path/to/caniemail-skill/data]
 *
 * Input: `features.json` + `clients.json` as produced by the caniemail
 * skill's `scripts/build_data.py` (parsed from github.com/hteumeuleu/caniemail).
 * Only the latest tested version per client/platform is kept (plus the
 * first one when support changed), which is what verdicts use.
 *
 * Data: Can I email (caniemail.com) by Rémi Parmentier and contributors, MIT.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.resolve(process.argv[2] || path.resolve(ROOT, '../caniemail/caniemail/data'));
const OUT = path.resolve(ROOT, 'src/compat/caniemail-data.json');

const features = JSON.parse(fs.readFileSync(path.join(SRC, 'features.json'), 'utf8'));
const clients = JSON.parse(fs.readFileSync(path.join(SRC, 'clients.json'), 'utf8'));

const code = (v) => String(v).trim().split(/\s+/)[0] || 'u';

const out = {
  source: 'https://www.caniemail.com (github.com/hteumeuleu/caniemail, MIT)',
  built: new Date().toISOString().slice(0, 10),
  families: Object.fromEntries(
    Object.entries(clients.families).map(([k, f]) => [k, { name: f.name, order: f.display_order, platforms: f.platforms }]),
  ),
  platforms: clients.nicenames.platform,
  features: Object.values(features)
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((f) => {
      const support = {};
      for (const [fam, plats] of Object.entries(f.stats || {})) {
        for (const [plat, versions] of Object.entries(plats || {})) {
          const vers = Object.keys(versions);
          if (!vers.length) continue;
          const last = vers[vers.length - 1];
          const entry = [last, String(versions[last]).trim()];
          // Support changed over time: keep where it started.
          if (vers.length > 1 && code(versions[vers[0]]) !== code(versions[last])) entry.push(vers[0], String(versions[vers[0]]).trim());
          (support[fam] = support[fam] || {})[plat] = entry;
        }
      }
      const feature = { slug: f.slug, title: f.title, category: f.category, support };
      if (f.description) feature.description = f.description;
      if (f.keywords?.length) feature.keywords = f.keywords.filter(Boolean);
      if (f.notes) feature.notes = f.notes;
      if (f.notes_by_num && Object.keys(f.notes_by_num).length) feature.notesByNum = f.notes_by_num;
      if (f.links && Object.keys(f.links).length) feature.links = f.links;
      if (f.last_test_date) feature.tested = f.last_test_date;
      if (f.body && f.body.trim()) feature.body = f.body.trim();
      return feature;
    }),
};

fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`${out.features.length} features, ${Object.keys(out.families).length} client families → ${path.relative(ROOT, OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
