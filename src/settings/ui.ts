/**
 * Types shared by `/settings` and its sections.
 */
import type { Component } from 'svelte';
import type { Editor } from 'grapesjs';
import type { UiIconName } from '../icons';
import type { Session } from '../workspace/session';

export type SettingsSectionId =
  | 'general'
  | 'appearance'
  | 'palette'
  | 'shortcuts'
  | 'canvas'
  | 'editor'
  | 'studio'
  | 'emulators'
  | 'png'
  | 'compatibility'
  | 'sending'
  | 'export'
  | 'storage';

export interface SectionContext {
  editor: Editor;
  session?: Session;
  close: () => void;
}

export interface SectionSpec {
  id: SettingsSectionId;
  group: 'Workspace' | 'Search and keys' | 'Editing' | 'Delivery' | 'System';
  title: string;
  icon: UiIconName;
  /** Extra words a search for this section should find. */
  keywords: string;
  view: Component<{ ctx: SectionContext }>;
}
