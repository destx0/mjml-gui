<!-- The mahMail wordmark: italic Bodoni "mah" + Space Grotesk "Maıl" with the coral i-dot. -->
<span class="wm" aria-label="mahMail">
  <span class="mah" aria-hidden="true">mah</span><span class="mail" aria-hidden="true">Ma<span class="i">ı</span>l</span>
</span>

<style>
  .wm {
    display: inline-flex;
    align-items: baseline;
    font-size: 15.5px;
    line-height: 1;
    white-space: nowrap;
    user-select: none;
  }
  .mah {
    margin-right: 0.06em;
    color: var(--mj-fg-2);
    font: italic 600 1.15em 'Bodoni Moda', Georgia, serif;
  }
  .mail {
    color: var(--mj-fg);
    font-family: 'Space Grotesk', var(--mj-font);
    font-weight: 700;
    letter-spacing: -0.035em;
  }
  .i {
    position: relative;
    display: inline-block;
    margin-right: -0.035em;
    letter-spacing: 0;
  }
  .i::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0.745em;
    width: 0.136em;
    height: 0.136em;
    border-radius: 0.015em;
    background: var(--mj-danger);
    transform: translateX(-50%);
  }
</style>
