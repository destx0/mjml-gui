/**
 * Metadata for all `/settings` sections (no Svelte view imports so router,
 * command wrapper, and palette don't pull Settings views into the main bundle).
 */
import type { SectionSpec, SettingsSectionId } from './ui';

export type { SettingsSectionId };
export type SectionMeta = Omit<SectionSpec, 'view'>;

export const SETTINGS_SECTION_META: SectionMeta[] = [
  { id: 'general', group: 'General', title: 'General', icon: 'settings', keywords: 'startup home author git vscode updates version install dates messages' },
  { id: 'storage', group: 'General', title: 'Storage and reset', icon: 'folder', keywords: 'localstorage backup export import json clear factory' },
  { id: 'appearance', group: 'Appearance', title: 'Appearance', icon: 'palette', keywords: 'theme dark light color colour desk background font contrast motion' },
  { id: 'canvas', group: 'Editor', title: 'Email editor', icon: 'layers', keywords: 'canvas blocks panels undo paste new email outlines' },
  { id: 'editor', group: 'Editor', title: 'Code editor', icon: 'code', keywords: 'monaco font size tab wrap minimap line numbers whitespace ligatures' },
  { id: 'studio', group: 'Studio and PNG fixer', title: 'Studio', icon: 'studio', keywords: 'preview sync autosave prefetch gmail clip tools minify' },
  { id: 'png', group: 'Studio and PNG fixer', title: 'PNG fixer', icon: 'tImage', keywords: 'image size canvas' },
  { id: 'emulators', group: 'Email clients', title: 'Emulators', icon: 'desktop', keywords: 'email client inbox preview outlook word worker gmail apple mail yahoo aol order reorder hide show' },
  { id: 'compatibility', group: 'Email clients', title: 'Compatibility', icon: 'guide', keywords: 'caniemail outlook gmail apple mail yahoo samsung inboxes diagnostics warnings errors' },
  { id: 'sending', group: 'Sending and export', title: 'Sending', icon: 'send', keywords: 'resend api key sender from recipients test email' },
  { id: 'export', group: 'Sending and export', title: 'Export', icon: 'export', keywords: 'html minify readable cid images fonts eml subject from zip batch' },
  { id: 'palette', group: 'Search and shortcuts', title: 'Search and commands', icon: 'search', keywords: 'command palette quick open find' },
  { id: 'shortcuts', group: 'Search and shortcuts', title: 'Keyboard shortcuts', icon: 'keyboard', keywords: 'keys bindings hotkeys' },
];

export const isSettingsSection = (id: unknown): id is SettingsSectionId => SETTINGS_SECTION_META.some((s) => s.id === id);
