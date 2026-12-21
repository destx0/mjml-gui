/**
 * Registry of all `/settings` sections.
 */
import type { SectionContext, SectionSpec, SettingsSectionId } from './ui';
import Appearance from './view/sections/Appearance.svelte';
import Compatibility from './view/sections/Compatibility.svelte';
import EditorSection from './view/sections/Editor.svelte';
import Export from './view/sections/Export.svelte';
import General from './view/sections/General.svelte';
import Sending from './view/sections/Sending.svelte';
import Storage from './view/sections/Storage.svelte';
import Studio from './view/sections/Studio.svelte';

export type { SectionContext, SectionSpec, SettingsSectionId };

export const SETTINGS_SECTIONS: SectionSpec[] = [
  { id: 'general', group: 'Workspace', title: 'General', icon: 'settings', keywords: 'general startup home author git vscode updates version install', view: General },
  { id: 'appearance', group: 'Workspace', title: 'Appearance', icon: 'palette', keywords: 'appearance theme dark light color colour palette desk background guides', view: Appearance },
  { id: 'editor', group: 'Editing', title: 'Code editor', icon: 'code', keywords: 'code editor monaco font size tab wrap minimap line numbers whitespace ligatures', view: EditorSection },
  { id: 'studio', group: 'Editing', title: 'Studio', icon: 'compare', keywords: 'studio preview outlook word worker sync autosave prefetch gmail clip tools minify', view: Studio },
  { id: 'compatibility', group: 'Delivery', title: 'Compatibility', icon: 'mail', keywords: 'compatibility caniemail outlook gmail apple mail yahoo samsung inboxes diagnostics warnings errors', view: Compatibility },
  { id: 'sending', group: 'Delivery', title: 'Sending', icon: 'send', keywords: 'sending resend api key sender from recipients test email', view: Sending },
  { id: 'export', group: 'Delivery', title: 'Export', icon: 'export', keywords: 'export html minify readable cid images fonts eml subject from zip batch', view: Export },
  { id: 'storage', group: 'System', title: 'Storage and reset', icon: 'layers', keywords: 'storage localstorage backup export import json reset clear factory', view: Storage },
];

export const isSettingsSection = (id: unknown): id is SettingsSectionId => SETTINGS_SECTIONS.some((s) => s.id === id);
