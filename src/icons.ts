/**
 * Editor UI icons: one stroke-style set (24×24, 1.8px rounded strokes,
 * `currentColor`) for the top bar, panels, device bar and trait headings.
 */
export const uiIconBodies = {
  // Devices / viewport
  mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  tablet: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M11 18h2"/>',
  desktop: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8.5 21h7M12 17v4"/>',
  width: '<path d="M3 12h18M6.5 8.5 3 12l3.5 3.5M17.5 8.5 21 12l-3.5 3.5"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  ruler: '<rect x="2.5" y="7.5" width="19" height="9" rx="1.5"/><path d="M6.5 7.5v3M10.5 7.5v4.5M14.5 7.5v3M18.5 7.5v4.5"/>',
  // Top bar actions
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>',
  import: '<path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4.5 19.5h15"/>',
  export: '<path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9M4.5 19.5h15"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  outline: '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2.6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  // Right panel views
  style: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/>',
  blocks:
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  // Trait group headings
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8" cy="12" r="2.5"/><path d="M13 10h5M13 14h3"/>',
  // Theme / misc
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  unlink: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4"/><path d="M4 4l16 16"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  // Alignment
  alignLeft: '<path d="M4 4v16M8 8h10M8 16h6"/><path d="M8 12h12" opacity=".0"/>',
  alignCenter: '<path d="M12 4v16M6 8h12M8 16h8"/>',
  alignRight: '<path d="M20 4v16M6 8h10M10 16h6"/>',
  alignJustify: '<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>',
  textLeft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  textCenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  textRight: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  vTop: '<path d="M4 4h16M9 8v10M15 8v6"/>',
  vMiddle: '<path d="M4 12h16M9 6v12M15 8v8"/>',
  vBottom: '<path d="M4 20h16M9 6v10M15 10v6"/>',
  iconLeft: '<rect x="3" y="7" width="7" height="10" rx="1.5"/><path d="M13 9h8M13 12h8M13 15h5"/>',
  iconRight: '<rect x="14" y="7" width="7" height="10" rx="1.5"/><path d="M3 9h8M3 12h8M3 15h5"/>',
  iconTop: '<rect x="8" y="3" width="8" height="7" rx="1.5"/><path d="M5 14h14M5 17.5h14M8 21h8"/>',
  // Spacing / sizing
  padH: '<path d="M4 4v16M20 4v16"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  padV: '<path d="M4 4h16M4 20h16"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  padT: '<path d="M4 4h16"/><rect x="6" y="8" width="12" height="12" rx="1" opacity=".5"/>',
  padR: '<path d="M20 4v16"/><rect x="4" y="6" width="12" height="12" rx="1" opacity=".5"/>',
  padB: '<path d="M4 20h16"/><rect x="6" y="4" width="12" height="12" rx="1" opacity=".5"/>',
  padL: '<path d="M4 4v16"/><rect x="8" y="6" width="12" height="12" rx="1" opacity=".5"/>',
  sides: '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3"/>',
  radius: '<path d="M4 20V11a7 7 0 0 1 7-7h9"/>',
  gap: '<rect x="3" y="5" width="6" height="14" rx="1.5"/><rect x="15" y="5" width="6" height="14" rx="1.5"/><path d="M11 12h2"/>',
  lineHeight: '<path d="M4 4h16M4 20h16M9 16l3-8 3 8M10 13.5h4"/>',
  letterSpacing: '<path d="M3 4v16M21 4v16M8 16l4-9 4 9M9.5 13h5"/>',
  fontSize: '<path d="M4 7V5h10v2M9 5v14M7 19h4M15 12v-1.5h6V12M18 10.5V19M17 19h2"/>',
  italic: '<path d="M10 4h8M6 20h8M14 4l-4 16"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  strike: '<path d="M5 12h14M16 6.5A4 4 0 0 0 12.5 5h-1A3.5 3.5 0 0 0 8 8.5M8 17.5a4 4 0 0 0 3.5 1.5h1a3.5 3.5 0 0 0 3.5-3.5"/>',
  caseUpper: '<path d="M3 18 7 6l4 12M4.3 14h5.4M14 18V6h3.5a3 3 0 0 1 0 6H14h4a3 3 0 0 1 0 6Z"/>',
  noneMark: '<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/>',
  // Layer types
  tSection: '<path d="M8 3v18M16 3v18M3 8h18M3 16h18"/>',
  tColumn: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M12 3.5v17"/>',
  tGroup: '<rect x="3.5" y="5" width="7" height="14" rx="1.5"/><rect x="13.5" y="5" width="7" height="14" rx="1.5"/>',
  tText: '<path d="M5 6V4.5h14V6M12 4.5v15M9.5 19.5h5"/>',
  tImage: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4 18 5-5 4 4 2.5-2.5L20 19"/>',
  tButton: '<rect x="3" y="7" width="18" height="10" rx="3"/><path d="M8 12h8"/>',
  tDivider: '<path d="M3 12h18M7 7h10M7 17h10" opacity="1"/>',
  tSpacer: '<path d="M12 3v6M12 15v6M9 6l3-3 3 3M9 18l3 3 3-3M4 12h16"/>',
  tSocial: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
  tTable: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M3.5 15h17M10 4.5v15"/>',
  tRaw: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
  tWrapper: '<rect x="2.5" y="3.5" width="19" height="17" rx="2"/><rect x="6" y="7" width="12" height="10" rx="1"/>',
  tBody: '<rect x="4" y="2.5" width="16" height="19" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  tHero: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="M7 11h10M9 14.5h6"/>',
  tNav: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  tAccordion: '<rect x="3.5" y="4" width="17" height="5" rx="1.5"/><rect x="3.5" y="11" width="17" height="9" rx="1.5"/><path d="m14.5 6 1.5 1.5L17.5 6"/>',
  tCarousel: '<rect x="6" y="5" width="12" height="14" rx="1.5"/><path d="M3 8v8M21 8v8"/>',
  tHead: '<path d="M5 4h14M5 9h14M5 14h8"/><path d="M15 17l2 2 4-4"/>',
};

export type UiIconName = keyof typeof uiIconBodies;

/** Inline SVG for a UI icon; sized by the surrounding CSS. */
export const uiIcon = (name: UiIconName, className = '') =>
  `<svg${className ? ` class="${className}"` : ''} viewBox="0 0 24 24" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${uiIconBodies[name]}</svg>`;
