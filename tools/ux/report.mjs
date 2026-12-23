/** Diaries as text to read: one run step by step, and what several runs have in common. */

const list = (items) => items.filter(Boolean).join(', ');
const times = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');

const what = (s) =>
  ({
    drop: () => `Drag ${s.block ? `**${s.block}** from Elements` : (s.from === 'selected' ? 'the selected block by its handle' : `“${s.from}”`)} ${s.at === 'on' ? 'onto' : s.at || 'after'} “${s.target}”${s.pick ? `, choose “${s.pick}”` : ''}`,
    select: () => `Select “${s.target}”`,
    text: () => `Write “${s.text}”`,
    mark: () => `Mark “${s.words}”`,
    set: () => `Set **${s.field}**${s.part ? ` (${s.part})` : ''} to ${s.value}`,
    space: () => `Drag the ${s.side} ${s.kind || 'margin'} number on the canvas to ${s.value}`,
    choose: () => `Choose “${s.option}”`,
    menu: () => `Right-click “${s.target}”: ${s.item}`,
    click: () => `Click “${s.button}”`,
    fill: () => `Type “${s.value}” in “${s.input}”`,
    key: () => `Press ${s.key}`,
    undo: () => 'Undo',
    blocked: () => `**Not possible:** ${s.wanted}`,
  })[s.do]();

const where = (p) => (!p ? '' : p.panel === 'Elements' ? `${p.group}, no. ${p.row}${p.below ? ` (${p.below}px below the edge)` : ''}` : `${p.section}${p.under ? ` › ${p.under}` : ''}, row ${p.row}${p.unfolded ? ', folded' : ''}${p.below ? ` (${p.below}px below the edge)` : ''}`);

export const total = (d) => d.steps.reduce((sum, s) => (Object.keys(s.took).forEach((k) => (sum[k] = (sum[k] || 0) + s.took[k])), sum), {});
/** One number to compare by: what the hand does. Travel is left out. */
export const effort = (d) => {
  const t = total(d);
  return t.clicks + t.drags * 2 + t.keys + t.scrolls + t.corrections;
};

export function checks(d, goal) {
  const c = d.card || {};
  return (goal.checks || []).map(({ label, name, is, min, max }) => {
    const v = c[name];
    const n = Number.parseFloat(v);
    const ok = v !== undefined && (is !== undefined ? v === is : (min === undefined || n >= min) && (max === undefined || n <= max));
    return { label, ok, value: v };
  });
}

export function diaryText(d, goal) {
  const rows = d.steps.map((s) => [
    s.n,
    what(s),
    s.why || '',
    where(s.place),
    s.failed ? `**Failed:** ${s.failed}` : s.nothing ? '**Nothing changed**' : list([...s.changes.map((c) => `${c.kind} ${c.name.replace('style:', '')}: ${c.from || 'none'} → ${c.to || 'none'}`), s.covered ? `**“${s.covered}” lay over it**` : '', s.wrong ? `**landed ${s.wrong}**` : '', s.offered?.length ? `offered: ${s.offered.join(' / ')}` : '']),
    list([times(s.took.drags, 'drag'), times(s.took.clicks, 'click'), times(s.took.keys, 'key'), times(s.took.scrolls, 'scroll'), times(s.took.corrections, 'correction')]),
  ]);
  return [
    `# ${goal.name}: ${d.who}`,
    d.about || '',
    `**${d.steps.length} steps, effort ${effort(d)}.** ${checks(d, goal).map((c) => `${c.ok ? '✓' : '✗'} ${c.label} (${c.value ?? 'missing'})`).join(' · ')}`,
    table(['#', 'Step', 'Why', 'Where it was', 'What changed', 'Took'], rows),
    '## The result',
    '```\n' + d.end + '\n```',
    '```html\n' + d.source.trim() + '\n```',
  ].filter(Boolean).join('\n\n') + '\n';
}

const count = (items, key) => {
  const by = new Map();
  items.forEach((i) => by.set(key(i), [...(by.get(key(i)) || []), i]));
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length);
};

export function summaryText(diaries, goal) {
  const steps = diaries.flatMap((d) => d.steps.map((s) => ({ ...s, who: d.who })));
  // Spacing changed on the canvas is a property as well, one the panel doesn't have.
  const sets = steps.filter((s) => ['set', 'space'].includes(s.do) && !s.failed).map((s) => (s.do === 'set' ? s : { ...s, field: `${s.kind || 'margin'} ${s.side}` }));
  const kindOf = (s) => s.changes[0]?.kind || '';
  const people = (all) => new Set(all.map((s) => s.who)).size;
  // How far a property is: each row down counts, a fold or a scroll more.
  const MISSING = 15;
  const far = (p) => p.row + (p.unfolded ? 5 : 0) + (p.below ? 3 : 0);
  const pairs = diaries.flatMap((d) => {
    const own = d.steps.filter((s) => s.do === 'set' && !s.failed);
    return own.slice(1).flatMap((s, i) => (own[i].field !== s.field ? [{ pair: `${own[i].field} → ${s.field}`, who: d.who }] : []));
  });
  const drops = steps.filter((s) => s.do === 'drop' && s.block);
  const seen = diaries[0].elements;
  const at = (view, label) => {
    const e = seen[view]?.find((x) => x.label.toLowerCase() === label.toLowerCase());
    return e ? `${e.group ? `${e.group} ${e.place}` : `on the shelf, no. ${e.order}`}${e.below ? `, ${e.below}px below` : ''}` : 'behind its group';
  };
  const marks = diaries.map((d) => checks(d, goal));
  return [
    `# ${goal.name}: every way compared`,
    goal.about,
    table(['', ...diaries.map((d) => d.who)], [
      ['Steps', ...diaries.map((d) => d.steps.length)],
      ['Effort', ...diaries.map(effort)],
      ['Properties set', ...diaries.map((d) => d.steps.filter((s) => ['set', 'space'].includes(s.do)).length)],
      ['Undone, failed, no effect or in the way', ...diaries.map((d) => d.steps.filter((s) => s.do === 'undo' || s.failed || s.nothing || s.wrong || s.covered).length)],
      ['Corrections while dragging', ...diaries.map((d) => total(d).corrections)],
      ...goal.checks.map((c, i) => [c.label, ...marks.map((m) => `${m[i].ok ? '✓' : '✗'} ${m[i].value ?? 'missing'}`)]),
      ['Built as', ...diaries.map((d) => d.card?.shape || '')],
    ]),
    '## Properties, by how often and how far\n\nReach: the row’s number in its section, +5 when folded away, +3 when below the edge of a 13-inch screen; 15 when the panel doesn’t have it.',
    table(['Element', 'Property', 'Times', 'Ways', 'Default', 'Set to', 'Where', 'Times × reach'], count(sets, (s) => `${kindOf(s)}|${s.field}`).map(([, all]) => [kindOf(all[0]), all[0].field, all.length, people(all), [...new Set(all.map((s) => s.was || 'none'))].join('; '), [...new Set(all.map((s) => s.value))].join('; '), where(all[0].place) || '**Not in the panel**, only on the canvas', all.reduce((n, s) => n + (s.place ? far(s.place) : MISSING), 0)]).sort((a, b) => b[7] - a[7])),
    '## Properties set right after each other',
    pairs.length ? table(['Pair', 'Times', 'Ways'], count(pairs, (p) => p.pair).map(([pair, all]) => [pair, all.length, people(all)])) : 'None.',
    '## Elements used, and where they are in each view',
    table(['Element', 'Times', 'Ways', 'Compact', 'Pictures', 'Shelf'], count(drops, (s) => s.block).map(([name, all]) => [name, all.length, people(all), at('Compact', name), at('Pictures', name), at('Shelf', name)])),
    '## What went wrong or wasn’t possible',
    steps.filter((s) => s.failed || s.nothing || s.wrong || s.covered || s.took.corrections || s.do === 'blocked' || s.do === 'undo').map((s) => `- **${s.who}, step ${s.n}:** ${what(s)}${s.failed ? `. ${s.failed}` : s.nothing && s.do !== 'blocked' ? '. Nothing changed' : s.covered ? `. “${s.covered}” lay over it` : s.wrong ? `. Landed ${s.wrong}` : s.took.corrections ? `. Right after ${s.took.corrections} correction${s.took.corrections > 1 ? 's' : ''}` : ''}${s.why ? ` (${s.why})` : ''}`).join('\n') || 'Nothing.',
  ].join('\n\n') + '\n';
}
