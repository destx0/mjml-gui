'use strict';

/**
 * Work for the hidden browser, a few at a time: a picture somebody looks at
 * goes before the measuring of hundreds of screens. Never all of its pages,
 * so an agent's own question is answered meanwhile.
 */
function createQueue(most) {
  const waiting = [[], []];
  let busy = 0;
  let peak = 0;
  const next = () => {
    while (busy < most) {
      const job = waiting[0].pop() ?? waiting[1].shift();
      if (!job) return;
      if (job.left?.()) {
        job.ok(null);
        continue;
      }
      peak = Math.max(peak, ++busy);
      Promise.resolve()
        .then(job.run)
        .then(job.ok, job.no)
        .finally(() => {
          busy--;
          next();
        });
    }
  };
  return {
    /** `soon`: for somebody who looks; `left`: they don't any more. The newest of those goes first. */
    add: (run, { soon = false, left } = {}) =>
      new Promise((ok, no) => {
        waiting[soon ? 0 : 1].push({ run, left, ok, no });
        next();
      }),
    stats: () => ({ busy, peak, waiting: waiting[0].length + waiting[1].length }),
  };
}

module.exports = { createQueue };
