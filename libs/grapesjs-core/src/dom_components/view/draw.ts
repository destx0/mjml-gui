/**
 * mahMail: drawing the canvas once per change.
 *
 * A change to the email often touches several components, or one of them
 * several times (a move takes it out and puts it in). Inside `batch()` views
 * note what they have to draw instead of drawing it. At the end:
 *
 * 1. what left the email is taken off the canvas,
 * 2. lists put their elements in order: a moved component keeps its own,
 * 3. each component whose attributes changed gets them once.
 *
 * Outside a batch views draw right away. Inside one, don't measure: new
 * components have no element yet.
 */
interface DrawnList {
  takeOut(): void;
  putIn(): void;
}
interface DrawnView {
  drawAttributes(): void;
}

let depth = 0;
let lists = new Set<DrawnList>();
let views = new Set<DrawnView>();

export const isBatching = () => depth > 0;

/** Draw this list, or this view's attributes, at the end of the batch. */
export const drawListLater = (list: DrawnList) => lists.add(list);
export const drawViewLater = (view: DrawnView) => views.add(view);

/** Just drawn whole, or gone: nothing left to do for it. */
export const isDrawn = (view: DrawnView) => views.delete(view);

function flush() {
  let failed: { error: unknown } | undefined;
  const run = (fn: () => void) => {
    try {
      fn();
    } catch (error) {
      failed ||= { error };
    }
  };
  while (lists.size) {
    const now = lists;
    lists = new Set();
    now.forEach((list) => run(() => list.takeOut()));
    now.forEach((list) => run(() => list.putIn()));
  }
  // Drawing whole components above took theirs out of the set.
  while (views.size) {
    const now = views;
    views = new Set();
    now.forEach((view) => run(() => view.drawAttributes()));
  }
  if (failed) throw failed.error;
}

/** In a batch: draw what changed so far, to measure it. */
export const drawNow = () => flush();

/** Everything `fn` changes is drawn once, when it's done. */
export function batch<T>(fn: () => T): T {
  depth++;
  try {
    return fn();
  } finally {
    if (depth > 1) depth--;
    else {
      depth = 0;
      flush();
    }
  }
}
