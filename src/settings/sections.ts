/**
 * Registry of all `/settings` sections.
 */
import { compatibilitySection, exportSection, sendingSection } from './sections/delivery';
import { editorSection, studioSection } from './sections/editing';
import { storageSection } from './sections/system';
import { appearanceSection, generalSection } from './sections/workspace';
import { SectionContext, SectionSpec, SettingsSectionId, sectionIcon } from './ui';

export { sectionIcon };
export type { SectionContext, SectionSpec, SettingsSectionId };

export const SETTINGS_SECTIONS: SectionSpec[] = [
  {
    id: 'general',
    group: 'Workspace',
    title: 'General',
    description: 'Startup page, commit author identity, VS Code integration, and updates.',
    icon: 'settings',
    keywords: 'general startup home author git vscode updates version',
    render: generalSection,
  },
  {
    id: 'appearance',
    group: 'Workspace',
    title: 'Appearance',
    description: 'Omarchy color themes, canvas desk pattern & tint, and visual guides.',
    icon: 'palette',
    keywords: 'appearance theme dark light color palette desk background guides',
    render: appearanceSection,
  },
  {
    id: 'editor',
    group: 'Editing',
    title: 'Code Editor',
    description: 'Live Monaco preferences for Studio and the .mah Code Dock.',
    icon: 'code',
    keywords: 'code editor monaco font size tab wrap minimap line numbers whitespace ligatures',
    render: editorSection,
  },
  {
    id: 'studio',
    group: 'Editing',
    title: 'Studio & Previews',
    description: 'Classic Outlook engine, render worker, folder sync, and default HTML tools.',
    icon: 'compare',
    keywords: 'studio preview outlook word worker sync autosave prefetch gmail clip tools minify',
    render: studioSection,
  },
  {
    id: 'compatibility',
    group: 'Delivery',
    title: 'Compatibility',
    description: 'Target inbox families and diagnostic severity for Can I Email checks.',
    icon: 'mail',
    keywords: 'compatibility caniemail outlook gmail apple mail yahoo diagnostics warnings errors',
    render: compatibilitySection,
  },
  {
    id: 'sending',
    group: 'Delivery',
    title: 'Sending & Recipients',
    description: 'Resend API server config and remembered test email recipients.',
    icon: 'send',
    keywords: 'sending resend api key sender from recipients test email',
    render: sendingSection,
  },
  {
    id: 'export',
    group: 'Delivery',
    title: 'Export & EML',
    description: 'Compiled HTML formatting, CID image naming, web font embedding, and EML defaults.',
    icon: 'export',
    keywords: 'export html minify readable cid images fonts eml subject from zip batch',
    render: exportSection,
  },
  {
    id: 'storage',
    group: 'System',
    title: 'Storage & Reset',
    description: 'Inspect browser storage, export/import preference backups, or reset defaults.',
    icon: 'layers',
    keywords: 'storage localstorage backup export import json reset clear factory',
    render: storageSection,
  },
];

export const isSettingsSection = (id: unknown): id is SettingsSectionId =>
  SETTINGS_SECTIONS.some((s) => s.id === id);
