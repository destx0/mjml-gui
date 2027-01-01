/** What stands in for a page while it loads, and fetching it before it is asked for. */
import { canWarm, warm } from '../../src/core/warm';
import { coverPage } from '../../src/ui/pageCover';

const frame = () => new Promise((r) => setTimeout(r, 40));

describe('page cover', () => {
  it('covers at once, draws its outline a frame later, and leaves nothing behind', async () => {
    const cover = coverPage('releases', { label: 'the release log', onClose: () => {} });
    expect(document.querySelectorAll('.page-overlay.mj-cover')).toHaveLength(1);
    expect(cover.el.getAttribute('aria-busy')).toBe('true');
    await frame();
    expect(cover.el.querySelector('header')).toBeTruthy();
    cover.remove();
    expect(document.querySelector('.page-overlay')).toBeNull();
  });

  it('draws nothing when the page is there before the frame', async () => {
    const cover = coverPage('png', { onClose: () => {} });
    cover.remove();
    await frame();
    expect(cover.el.childElementCount).toBe(0);
  });
});

describe('warm', () => {
  it('fetches once, and again after a failure', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(1);
    canWarm('png', load);
    await warm('png');
    await warm('png');
    await warm('png');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
