/** Enter and Space press the button in focus; the canvas has shortcuts on them too. */
export const ownKeys = (el: HTMLElement) => {
  const keep = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  };
  el.addEventListener('keydown', keep);
  return () => el.removeEventListener('keydown', keep);
};

/** Out of the panel, over the whole app: the panel's own edges would cut it. */
export const portal = (el: HTMLElement) => {
  document.body.appendChild(el);
  return () => el.remove();
};
