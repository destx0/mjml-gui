'use strict';

/**
 * Many reviews side by side: which project an email belongs to (they are shown
 * together), which agent it was, and one review in short, for lists of them.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { screenOf } = require('./problems.js');

/** Problems of one review a list of reviews gets. */
const MOST_LINES = 80;
const headOf = (dir) => {
  try {
    return /^ref: refs\/heads\/(.+)$/m.exec(fs.readFileSync(path.join(dir, 'HEAD'), 'utf8'))?.[1];
  } catch {
    return undefined;
  }
};

/** The folder an email's project is in, and the branch: a worktree is its repository's project. */
function rootOf(file) {
  const home = os.homedir();
  const dir = path.dirname(file);
  for (let at = dir; at !== path.dirname(at) && at !== home; at = path.dirname(at)) {
    const git = path.join(at, '.git');
    const stat = fs.statSync(git, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isDirectory()) return { root: at, branch: headOf(git) };
    try {
      const to = path.resolve(at, /^gitdir: (.+)$/m.exec(fs.readFileSync(git, 'utf8'))[1].trim());
      const main = /^(.+)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(to)?.[1];
      return { root: main ?? at, branch: headOf(to) };
    } catch {
      return { root: at };
    }
  }
  return { root: /^(emails|components|templates)$/i.test(path.basename(dir)) ? path.dirname(dir) : dir };
}

const AGENTS = [[/claude[-_ ]?code/i, 'Claude Code'], [/codex/i, 'Codex'], [/cursor/i, 'Cursor'], [/copilot|vscode|visual studio code/i, 'Copilot'], [/gemini/i, 'Gemini'], [/opencode/i, 'OpenCode'], [/antigravity|jetski|^agy\b/i, 'Antigravity'], [/windsurf/i, 'Windsurf'], [/claude/i, 'Claude']];
/** The program an agent runs in, from what it calls itself; undefined: it doesn't say. */
const agentName = (said) => AGENTS.find(([re]) => re.test(String(said ?? '')))?.[1];

/** A problem as a line of a list: how it stands, without its places. */
function lineOf(rv, p) {
  const { id, title, group, detail, rule, who, severity, kind, state, decision, how, note, scope, sync, verdict, change, small, broke, unread, round, updated, created, settled, by, snoozed } = p;
  const places = p.verdict && p.state !== 'new' ? (p.left?.length ? p.left : (p.before ?? p.at)) : p.at;
  return { id, title, group, detail: detail?.slice(0, 200), rule, who, severity, kind, state, decision, how, note: note?.slice(0, 200), scope, sync, verdict, change, small, broke, unread, round, updated, created, settled, by, snoozed, names: p.names.slice(0, 3), details: [], at: [], thread: p.thread.slice(-4).map((m) => ({ who: m.who, text: m.text.slice(0, 200), at: m.at, round: m.round, answer: m.answer })), on: [...new Set(places.map((a) => rv.templates[a[0]]?.name))].filter(Boolean).slice(0, 4), screens: new Set(places.map(screenOf)).size };
}
const ORDER = { new: 0, check: 0, queued: 1, sent: 2, working: 2, settled: 3 };
const orderOf = (p) => (p.snoozed ? 2.5 : ORDER[p.state]);

function briefOf(rv) {
  const over = rv.closed || rv.status === 'approved';
  const lines = over ? [] : rv.problems.filter((p) => p.how !== 'old').sort((a, b) => orderOf(a) - orderOf(b));
  return {
    id: rv.id,
    title: rv.title,
    project: rv.project,
    branch: rv.branch,
    session: rv.session,
    agent: rv.agent,
    status: rv.status,
    drawing: !!rv.drawing,
    closed: rv.closed,
    round: rv.round,
    updated: rv.updated,
    created: rv.created,
    progress: rv.progress,
    templates: rv.templates.map((t) => t.name),
    cases: new Set(rv.templates.flatMap((t) => t.cases.map((c) => c.label))).size,
    inboxes: rv.inboxes.length,
    example: rv.example,
    // From the agent, and not seen yet.
    // Of an archived one its problems aren't listed: only that something is still to come.
    left: over ? { queued: rv.problems.filter((p) => p.state === 'queued').length, agent: rv.problems.filter((p) => ['sent', 'working'].includes(p.state)).length, sent: rv.problems.filter((p) => p.state === 'sent').length } : undefined,
    news: (rv.talk ?? []).filter((m) => m.unread).length,
    // To its agent, and not read yet.
    unheard: (rv.talk ?? []).filter((m) => m.who === 'you' && !m.read).length,
    // For the timeline of the whole session.
    rounds: rv.rounds.slice(-6).map((r, i, all) => ({ ...r, n: rv.rounds.length - all.length + i + 1 })),
    talk: over ? [] : (rv.talk ?? []).slice(-12).map((m) => ({ id: m.id, who: m.who, text: m.text.slice(0, 400), at: m.at, round: m.round, tags: [], pictures: [], read: m.read, unread: m.unread })),
    problems: lines.slice(0, MOST_LINES).map((p) => lineOf(rv, p)),
  };
}

/** The same emails, and nothing decided in it yet: a newer review takes its place. */
function isReplacedBy(old, rv) {
  const files = (r) => r.templates.map((t) => t.path).sort().join('\n');
  return old.id !== rv.id && !old.closed && !old.drawing && old.status === 'reviewing' && old.round === 1 && !old.talk?.length && files(old) === files(rv) && old.problems.every((p) => p.decision === null && p.state === 'new' && !p.snoozed && !p.thread.length);
}

module.exports = { rootOf, agentName, briefOf, isReplacedBy };
