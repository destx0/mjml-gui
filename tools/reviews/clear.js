'use strict';

/**
 * Deleting, when the user asks an agent for it: single problems, the history,
 * whole reviews, or everything; and starting again from the files. The emails
 * themselves are never touched. What goes is kept aside for a week
 * (store.stash), so that the last deletion can be undone.
 */
const text = (v, most = 200) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const WHAT = ['problems', 'history', 'reviews', 'everything', 'undo'];
/** So long for screens that are still being drawn. */
const PATIENCE = 60_000;

/** Approved, archived, or replaced by a newer one, and nothing in it is still to be done. */
const isPast = (rv) => (!!rv.closed || rv.status === 'approved') && !rv.problems.some((p) => ['queued', 'sent', 'working'].includes(p.state));

/** `o`: what tools/reviews/index.js lends. */
function createClear({ store, Refused, get, roundOf, rounds, changed, forget, settledDown, create, linkOf, all }) {
  /** Out of the review: a later round doesn't look for an agent's any more, and doesn't bring mahMail's back. */
  function without(rv, gone) {
    const findings = new Set(gone.map((p) => p.finding).filter((i) => i !== undefined));
    rv.problems = rv.problems.filter((p) => !gone.includes(p));
    for (const i of findings) rv.findings[i].off = true;
    // One that was settled may be news again some day.
    const keys = gone.filter((p) => p.who === 'mahmail' && !p.change && p.state !== 'settled').map((p) => p.key);
    if (keys.length) rv.dropped = [...new Set([...(rv.dropped ?? []), ...keys])];
    if (findings.size) {
      const round = roundOf(rv, rv.round);
      for (const u of Object.values(round?.units ?? {})) {
        if (u.asked) u.asked = u.asked.filter((a) => !findings.has(a.i));
        for (const s of u.screens ?? []) s.asked = s.asked.filter((a) => !findings.has(a.i));
      }
      if (round) store.saveRound(rv.id, rv.round, round);
    }
    if (rv.status === 'sent' && !rv.problems.some((p) => ['sent', 'working'].includes(p.state))) rv.status = 'reviewing';
    changed(rv, true, true);
  }

  /** What `create` was given for it. */
  const again = (rv) => ({
    templates: rv.templates.map((t) => ({ path: t.path, cases: t.cases.map(({ label, ...c }) => ({ name: label, ...c })) })),
    clients: rv.clients,
    title: rv.title,
    project: rv.project,
    session: rv.session,
    who: rv.agent,
    auto: rv.auto,
  });

  return async function clear(args, base) {
    const what = text(args.what).toLowerCase();
    if (!WHAT.includes(what)) throw new Refused(`Say "what" to delete: ${WHAT.map((w) => `"${w}"`).join(', ')}.`);
    if (what === 'undo') {
      const back = store.unstash();
      if (!back) throw new Refused('There is nothing to bring back: nothing was deleted in the last week, or it was undone already.');
      back.forEach((id) => forget(id));
      return { restored: back.map((id) => ({ review: id, title: get(id).title, url: linkOf(get(id), base) })), next: 'These are as they were before the last deletion. What was decided in them since then is gone; reviews made since then stay.' };
    }

    const project = text(args.project, 60);
    const named = list(args.review).map((id) => get(String(id)));
    if (args.restart && !['reviews', 'everything'].includes(what)) throw new Refused('"restart" goes with "reviews" or "everything".');
    if (what === 'reviews' && !named.length) throw new Refused('Say which: "review": an id, or a list of them. For all of them: "what": "everything".');
    if (what === 'everything' && named.length) throw new Refused('"everything" is every review there is. For only these: "what": "reviews".');
    const inReach = named.length ? named : all().filter((rv) => !project || rv.project === project);
    if (project && !inReach.length) throw new Refused(`There is no review in a project "${project}". Projects: ${[...new Set(all().map((rv) => rv.project))].map((p) => `"${p}"`).join(', ') || 'none'}.`);

    /* Single problems. */
    if (what === 'problems') {
      if (named.length !== 1 || !list(args.ids).length) throw new Refused('Say which: "review" and "ids", such as ["P3", "P7"].');
      const [rv] = named;
      await settledDown([rv], PATIENCE);
      const gone = list(args.ids).map((id) => {
        const p = rv.problems.find((q) => q.id === String(id).toUpperCase());
        if (!p) throw new Refused(`No problem "${id}" in this review. Nothing was deleted.`);
        return p;
      });
      store.stash([rv.id]);
      without(rv, gone);
      return { deleted: { problems: gone.map((p) => ({ id: p.id, title: p.title })) }, left: rv.problems.length, next: UNDO };
    }

    const past = inReach.filter(isPast);
    const whole = what === 'history' ? past : inReach;
    const some = what === 'history' ? inReach.filter((rv) => !past.includes(rv) && rv.problems.some((p) => p.state === 'settled')) : [];
    if (!whole.length && !some.length) return { deleted: 'nothing', next: what === 'history' ? 'There is no history: nothing is settled, approved or archived.' : 'There are no reviews.' };
    await settledDown([...whole, ...some], PATIENCE);

    // Only what was open starts again; and only if its files can still be read: else nothing is deleted.
    const fresh = args.restart ? whole.filter((rv) => !rv.example && (named.length || (!rv.closed && rv.status !== 'approved'))).map(again) : [];
    const missing = [...new Set(fresh.flatMap((f) => f.templates.flatMap((t) => [t.path, ...t.cases.flatMap((c) => [c.data, c.derived])])).filter((file) => file && !store.isFile(file)))];
    if (missing.length) throw new Refused(`Can't start again: ${missing.slice(0, 5).join(', ')} ${missing.length === 1 ? "isn't" : "aren't"} there any more. Nothing was deleted. Without "restart" it can be.`);

    store.stash([...whole, ...some].map((rv) => rv.id));
    let settled = 0;
    for (const rv of some) {
      const gone = rv.problems.filter((p) => p.state === 'settled');
      settled += gone.length;
      without(rv, gone);
    }
    for (const rv of whole) {
      rv.gone = true;
      forget(rv.id);
      store.remove(rv.id);
    }
    // All over again: what was called fine is asked again too.
    if (args.restart || what === 'everything') {
      const fine = store.fine();
      for (const rv of whole) for (const t of rv.templates) delete fine[t.path];
      store.saveFine(fine);
    }
    for (const key of [...rounds.keys()]) if (whole.some((rv) => key.startsWith(`${rv.id}/`))) rounds.delete(key);
    const made = await Promise.all(fresh.map(async (f) => {
      try {
        const { rv } = await create(f, base);
        return { review: rv.id, title: rv.title, url: linkOf(rv, base), status: rv.drawing ? 'drawing' : rv.status };
      } catch (err) {
        return { title: f.title, error: err.message };
      }
    }));
    return {
      deleted: { ...(whole.length ? { reviews: whole.map((rv) => rv.title) } : {}), ...(settled ? { settled_problems: settled } : {}) },
      ...(made.length ? { started_again: made } : {}),
      next: `${made.length ? 'The ids are new: use these from now on. mahMail looks for its own findings again; yours have to be added again (email_review_tasks) where they still hold. ' : ''}${UNDO}`,
    };
  };
}
const UNDO = 'Tell the user what is gone, and that it can be brought back for a week (email_review_clear with "what": "undo"). The email files were not touched.';

const SPEC = (session) => ({
  name: 'email_review_clear',
  title: 'Delete problems or reviews, or start again',
  description:
    'Deletes from the user’s review session. Only when the user asks for it in their own words, and no more than they asked for. "problems": the "ids" of one review. "history": what is over, that is settled problems, and reviews that were approved or archived; what is open or sent stays. "reviews": whole ones. "everything": all reviews. With "restart": true the open ones begin again from their files as they are now: same emails, test cases and inboxes, round 1, nothing decided. "undo" brings back what the last call deleted. The email files are never touched.',
  props: {
    what: { type: 'string', enum: WHAT },
    review: { type: ['string', 'array'], items: { type: 'string' }, description: 'The review, or for "reviews" and "history" several. "history" without it is the whole session.' },
    ids: { type: 'array', items: { type: 'string' }, description: 'For "problems": ["P3", "P7"].' },
    project: { type: 'string', description: 'For "history" and "everything": only the reviews of this project.' },
    restart: { type: 'boolean', description: 'Begin again after deleting. Default false.' },
    session,
  },
  required: ['what'],
  writes: true,
});

module.exports = { createClear, CLEAR_SPEC: SPEC };
