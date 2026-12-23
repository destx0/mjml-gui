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
  /** The page it is on. */
  group: 'General' | 'Appearance' | 'Editor' | 'Studio and PNG fixer' | 'Email clients' | 'Sending and export' | 'Search and shortcuts';
  title: string;
  icon: UiIconName;
  /** Extra words a search for this section should find. */
  keywords: string;
  view: Component<{ ctx: SectionContext }>;
}
