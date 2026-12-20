/**
 * Scoped styles for the full-screen Settings page (`/settings`).
 * Uses the active Omarchy theme tokens (`--mj-*`).
 */

export const CLS = 'mst';
const STYLE_ATTR = 'data-mah-settings-css';

const CSS = `
.${CLS} {
  position: fixed; inset: 0; z-index: 1000;
  display: flex; flex-direction: column;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 13px/1.45 var(--mj-font);
}
.${CLS} *, .${CLS} *::before, .${CLS} *::after { box-sizing: border-box; }

.${CLS}-top {
  height: 48px; flex: 0 0 48px;
  display: flex; align-items: center; gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--mj-line);
  background: var(--mj-bg);
}
.${CLS}-crumb {
  font-size: 13px; font-weight: 600; color: var(--mj-fg);
  display: inline-flex; align-items: center; gap: 6px;
}
.${CLS}-crumb-sep { color: var(--mj-fg-3); }
.${CLS}-search-wrap {
  position: relative; width: min(340px, 40vw); margin-left: auto;
  display: flex; align-items: center;
}
.${CLS}-search-ico {
  position: absolute; left: 10px; display: inline-flex;
  color: var(--mj-fg-3); pointer-events: none;
}
.${CLS}-search-ico svg { width: 14px; height: 14px; }
.${CLS}-search {
  width: 100%; height: 32px; padding: 0 32px 0 32px;
  border: 1px solid var(--mj-line-2); border-radius: 7px;
  background: var(--mj-input); color: var(--mj-fg);
  font: 12.5px var(--mj-font); outline: none;
}
.${CLS}-search::placeholder { color: var(--mj-fg-3); }
.${CLS}-search:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }
.${CLS}-kbd {
  position: absolute; right: 8px;
  padding: 1px 5px; border-radius: 4px;
  border: 1px solid var(--mj-line-2); background: var(--mj-bg-2);
  color: var(--mj-fg-3); font: 10px/1.3 var(--mj-mono); pointer-events: none;
}
.${CLS}-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; padding: 0; border: 0; border-radius: 7px;
  background: transparent; color: var(--mj-fg-2); cursor: pointer;
}
.${CLS}-close:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-close svg { width: 16px; height: 16px; }

.${CLS}-body {
  flex: 1; min-height: 0;
  display: grid; grid-template-columns: 236px minmax(0, 1fr);
}
@media (max-width: 780px) {
  .${CLS}-body { grid-template-columns: 1fr; }
  .${CLS}-nav { border-right: 0; border-bottom: 1px solid var(--mj-line); flex-direction: row; overflow-x: auto; padding: 8px 12px; }
}

.${CLS}-nav {
  display: flex; flex-direction: column; gap: 2px;
  padding: 14px 10px;
  border-right: 1px solid var(--mj-line);
  background: var(--mj-bg-2);
  overflow-y: auto;
}
.${CLS}-nav-group {
  padding: 10px 10px 4px;
  font-size: 10px; font-weight: 700; letter-spacing: .07em;
  text-transform: uppercase; color: var(--mj-fg-3);
}
.${CLS}-nav-btn {
  display: flex; align-items: center; gap: 9px;
  width: 100%; padding: 8px 10px; border: 0; border-radius: 7px;
  background: transparent; color: var(--mj-fg-2);
  font: 500 12.5px/1.2 var(--mj-font); text-align: left; cursor: pointer;
  white-space: nowrap;
}
.${CLS}-nav-btn svg { width: 15px; height: 15px; flex: 0 0 auto; opacity: .8; }
.${CLS}-nav-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-nav-btn[aria-current="page"] {
  background: var(--mj-accent-soft); color: var(--mj-accent); font-weight: 600;
}
.${CLS}-nav-btn[aria-current="page"] svg { opacity: 1; }
.${CLS}-nav-badge {
  margin-left: auto; font: 10.5px var(--mj-mono);
  padding: 1px 6px; border-radius: 999px;
  background: var(--mj-bg); color: var(--mj-fg-3);
}

.${CLS}-main {
  overflow-y: auto;
  padding: 26px clamp(20px, 4vw, 48px) 64px;
}
.${CLS}-container { max-width: 780px; margin: 0 auto; }

.${CLS}-sec-head { margin: 0 0 18px; }
.${CLS}-sec-title { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: -.015em; color: var(--mj-fg); }
.${CLS}-sec-desc { margin: 4px 0 0; font-size: 12.5px; color: var(--mj-fg-2); }

.${CLS}-card {
  margin-bottom: 16px;
  border: 1px solid var(--mj-line);
  border-radius: 10px;
  background: var(--mj-bg-2);
  overflow: hidden;
}
.${CLS}-card-head {
  padding: 12px 16px;
  border-bottom: 1px solid var(--mj-line);
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
}
.${CLS}-card-title { margin: 0; font-size: 13px; font-weight: 600; color: var(--mj-fg); }
.${CLS}-card-sub { margin: 2px 0 0; font-size: 11.5px; color: var(--mj-fg-3); }

.${CLS}-row {
  display: flex; align-items: center; justify-content: space-between; gap: 18px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--mj-line);
}
.${CLS}-row:last-child { border-bottom: 0; }
.${CLS}-row-stack { flex-direction: column; align-items: stretch; gap: 10px; }
.${CLS}-row-info { min-width: 0; flex: 1; }
.${CLS}-row-label { font-size: 13px; font-weight: 500; color: var(--mj-fg); }
.${CLS}-row-hint { margin-top: 2px; font-size: 11.5px; color: var(--mj-fg-3); line-height: 1.4; }
.${CLS}-row-ctrl { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }

.${CLS}-input, .${CLS}-select {
  height: 32px; padding: 0 10px;
  border: 1px solid var(--mj-line-2); border-radius: 7px;
  background: var(--mj-input); color: var(--mj-fg);
  font: 12.5px var(--mj-font); outline: none;
}
.${CLS}-input { min-width: 240px; }
.${CLS}-input-wide { width: 100%; min-width: 0; }
.${CLS}-input-num { width: 84px; min-width: 84px; text-align: right; font-family: var(--mj-mono); }
.${CLS}-input:focus, .${CLS}-select:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }
.${CLS}-input:disabled, .${CLS}-select:disabled { opacity: .55; cursor: not-allowed; }

.${CLS}-seg {
  display: inline-flex; padding: 2px; gap: 2px;
  border-radius: 7px; background: var(--mj-bg); border: 1px solid var(--mj-line);
}
.${CLS}-seg button {
  border: 0; border-radius: 5px; padding: 5px 10px;
  background: transparent; color: var(--mj-fg-2);
  font: 500 12px var(--mj-font); cursor: pointer;
}
.${CLS}-seg button:hover { color: var(--mj-fg); }
.${CLS}-seg button[aria-pressed="true"] {
  background: var(--mj-accent); color: var(--mj-on-accent, #fff); font-weight: 600;
}

.${CLS}-switch {
  position: relative; width: 38px; height: 22px; flex: 0 0 38px;
  border-radius: 999px; border: 1px solid var(--mj-line-2);
  background: var(--mj-bg); cursor: pointer; padding: 0;
  transition: background .14s, border-color .14s;
}
.${CLS}-switch::after {
  content: ''; position: absolute; top: 2px; left: 2px;
  width: 16px; height: 16px; border-radius: 50%;
  background: var(--mj-fg-2); transition: transform .14s, background .14s;
}
.${CLS}-switch[aria-checked="true"] { background: var(--mj-accent); border-color: var(--mj-accent); }
.${CLS}-switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--mj-on-accent, #fff); }

.${CLS}-btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 31px; padding: 0 12px; border-radius: 7px;
  border: 1px solid var(--mj-line-2); background: var(--mj-bg); color: var(--mj-fg);
  font: 500 12px var(--mj-font); cursor: pointer;
}
.${CLS}-btn:hover { background: var(--mj-hover); }
.${CLS}-btn:disabled { opacity: .5; cursor: not-allowed; }
.${CLS}-btn svg { width: 14px; height: 14px; }
.${CLS}-btn-primary {
  background: var(--mj-accent); border-color: var(--mj-accent);
  color: var(--mj-on-accent, #fff);
}
.${CLS}-btn-primary:hover { filter: brightness(1.07); background: var(--mj-accent); }
.${CLS}-btn-danger { color: var(--mj-danger, #e05d5d); border-color: color-mix(in srgb, var(--mj-danger, #e05d5d) 40%, var(--mj-line-2)); }
.${CLS}-btn-danger:hover { background: color-mix(in srgb, var(--mj-danger, #e05d5d) 14%, transparent); }

.${CLS}-pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 3px 9px; border-radius: 999px;
  font-size: 11px; font-weight: 600;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2); color: var(--mj-fg-2);
}
.${CLS}-pill-ok { color: var(--mj-ok, #3fb950); border-color: color-mix(in srgb, var(--mj-ok, #3fb950) 40%, var(--mj-line)); }
.${CLS}-pill-warn { color: var(--mj-warn, #d29922); border-color: color-mix(in srgb, var(--mj-warn, #d29922) 40%, var(--mj-line)); }

.${CLS}-themes-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 8px; padding: 14px 16px;
}
.${CLS}-theme-card {
  display: flex; flex-direction: column; gap: 6px;
  padding: 9px 10px; border-radius: 8px;
  border: 1px solid var(--mj-line); background: var(--mj-bg);
  color: var(--mj-fg); text-align: left; cursor: pointer;
}
.${CLS}-theme-card:hover { border-color: var(--mj-fg-3); }
.${CLS}-theme-card[aria-pressed="true"] {
  border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent);
}
.${CLS}-theme-swatches { display: flex; gap: 4px; align-items: center; }
.${CLS}-theme-dot { width: 14px; height: 14px; border-radius: 4px; border: 1px solid rgba(128,128,128,.25); }
.${CLS}-theme-name { font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-theme-meta { font-size: 10.5px; color: var(--mj-fg-3); }

.${CLS}-swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.${CLS}-swatch-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 9px; border-radius: 7px;
  border: 1px solid var(--mj-line-2); background: var(--mj-bg);
  color: var(--mj-fg-2); font: 12px var(--mj-font); cursor: pointer;
}
.${CLS}-swatch-btn[aria-pressed="true"] { border-color: var(--mj-accent); color: var(--mj-fg); box-shadow: 0 0 0 1px var(--mj-accent); }
.${CLS}-swatch-circle { width: 12px; height: 12px; border-radius: 50%; border: 1px solid rgba(128,128,128,.35); }

.${CLS}-code-preview {
  margin: 0 16px 16px; padding: 12px 14px;
  border-radius: 8px; border: 1px solid var(--mj-line);
  background: var(--mj-bg); color: var(--mj-fg);
  font-family: var(--mj-mono); overflow-x: auto;
  white-space: pre;
}

.${CLS}-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.${CLS}-chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 8px 4px 10px; border-radius: 999px;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2);
  font-size: 12px; color: var(--mj-fg);
}
.${CLS}-chip button {
  border: 0; background: none; color: var(--mj-fg-3); cursor: pointer;
  padding: 0 2px; font-size: 13px; line-height: 1;
}
.${CLS}-chip button:hover { color: var(--mj-fg); }

.${CLS}-checks {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px; padding: 14px 16px;
}
.${CLS}-check-tile {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border-radius: 7px;
  border: 1px solid var(--mj-line); background: var(--mj-bg);
  cursor: pointer; font-size: 12.5px; color: var(--mj-fg);
}
.${CLS}-check-tile:hover { border-color: var(--mj-fg-3); }
.${CLS}-check-tile input { accent-color: var(--mj-accent); margin: 0; }

.${CLS}-stats {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px; padding: 14px 16px;
}
.${CLS}-stat {
  padding: 10px 12px; border-radius: 8px;
  border: 1px solid var(--mj-line); background: var(--mj-bg);
}
.${CLS}-stat-num { font: 600 16px/1.2 var(--mj-mono); color: var(--mj-fg); }
.${CLS}-stat-lab { margin-top: 3px; font-size: 11px; color: var(--mj-fg-3); }

.${CLS}-empty {
  padding: 44px 20px; text-align: center; color: var(--mj-fg-3);
  border: 1px dashed var(--mj-line-2); border-radius: 10px;
}
`;

export function ensureSettingsCss() {
  if (typeof document === 'undefined' || document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
