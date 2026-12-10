import grapesJSMJML from '../../src';

/** The plugin in mobile-first mode (emails written before desktop-first became the default). */
export const mobileFirstMjml = (editor: any) => (grapesJSMJML as any)(editor, { responsive: { mode: 'mobile-first' } });
