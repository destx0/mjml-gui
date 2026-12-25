/**
 * Registry of all `/settings` sections. Those of one `group` share a page.
 */
import type { Component } from 'svelte';
import { SETTINGS_SECTION_META, isSettingsSection } from './sectionMeta';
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
export { isSettingsSection };

const VIEWS: Record<SettingsSectionId, Component<{ ctx: SectionContext }>> = {
  general: General,
  storage: Storage,
  appearance: Appearance,
  canvas: Canvas,
  editor: EditorSection,
  studio: Studio,
  png: Png,
  emulators: Emulators,
  compatibility: Compatibility,
  sending: Sending,
  export: Export,
  palette: Palette,
  shortcuts: Shortcuts,
};

export const SETTINGS_SECTIONS: SectionSpec[] = SETTINGS_SECTION_META.map((m) => ({ ...m, view: VIEWS[m.id] }));
