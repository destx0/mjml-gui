/**
 * Registry of all `/settings` sections. Those of one `group` share a page.
 */
import type { SectionContext, SectionSpec, SettingsSectionId } from './ui';
import Appearance from './view/sections/Appearance.svelte';
import Canvas from './view/sections/Canvas.svelte';
import Compatibility from './view/sections/Compatibility.svelte';
import Emulators from './view/sections/Emulators.svelte';
import EditorSection from './view/sections/Editor.svelte';
import Export from './view/sections/Export.svelte';
import General from './view/sections/General.svelte';
import Palette from './view/sections/Palette.svelte';
import Png from './view/sections/Png.svelte';
import Sending from './view/sections/Sending.svelte';
import Shortcuts from './view/sections/Shortcuts.svelte';
import Storage from './view/sections/Storage.svelte';
import Studio from './view/sections/Studio.svelte';

export type { SectionContext, SectionSpec, SettingsSectionId };

export const SETTINGS_SECTIONS: SectionSpec[] = [
  { id: 'general', group: 'General', title: 'General', icon: 'settings', keywords: 'startup home author git vscode updates version install dates messages', view: General },
  { id: 'storage', group: 'General', title: 'Storage and reset', icon: 'folder', keywords: 'localstorage backup export import json clear factory', view: Storage },
  { id: 'appearance', group: 'Appearance', title: 'Appearance', icon: 'palette', keywords: 'theme dark light color colour desk background font contrast motion', view: Appearance },
  { id: 'canvas', group: 'Editor', title: 'Email editor', icon: 'layers', keywords: 'canvas blocks panels undo paste new email outlines', view: Canvas },
  { id: 'editor', group: 'Editor', title: 'Code editor', icon: 'code', keywords: 'monaco font size tab wrap minimap line numbers whitespace ligatures', view: EditorSection },
  { id: 'studio', group: 'Studio and PNG fixer', title: 'Studio', icon: 'compare', keywords: 'preview sync autosave prefetch gmail clip tools minify', view: Studio },
  { id: 'png', group: 'Studio and PNG fixer', title: 'PNG fixer', icon: 'tImage', keywords: 'image size canvas', view: Png },
  { id: 'emulators', group: 'Email clients', title: 'Emulators', icon: 'desktop', keywords: 'email client inbox preview outlook word worker gmail apple mail yahoo aol order reorder hide show', view: Emulators },
  { id: 'compatibility', group: 'Email clients', title: 'Compatibility', icon: 'mail', keywords: 'caniemail outlook gmail apple mail yahoo samsung inboxes diagnostics warnings errors', view: Compatibility },
  { id: 'sending', group: 'Sending and export', title: 'Sending', icon: 'send', keywords: 'resend api key sender from recipients test email', view: Sending },
  { id: 'export', group: 'Sending and export', title: 'Export', icon: 'export', keywords: 'html minify readable cid images fonts eml subject from zip batch', view: Export },
  { id: 'palette', group: 'Search and shortcuts', title: 'Search and commands', icon: 'search', keywords: 'command palette quick open find', view: Palette },
  { id: 'shortcuts', group: 'Search and shortcuts', title: 'Keyboard shortcuts', icon: 'keyboard', keywords: 'keys bindings hotkeys', view: Shortcuts },
];

export const isSettingsSection = (id: unknown): id is SettingsSectionId => SETTINGS_SECTIONS.some((s) => s.id === id);
