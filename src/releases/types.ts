import type { UiIconName } from '../icons';
import type { SceneName } from '../ui/kit/scenes';

/** What a release says about itself. Text may hold `code` in backticks. */
export interface Release {
  /** As in package.json, without the "v". */
  version: string;
  /** The day it shipped, YYYY-MM-DD. */
  date: string;
  title: string;
  /** What it means for whoever uses it, in one or two sentences. */
  summary: string;
  features?: string[];
  improvements?: string[];
  fixes?: string[];
  /** From before versions were counted: every one of these called itself 1.0.8. */
  early?: true;
  /** A new major version tells its story in chapters (`majorRelease` in search.ts makes one). */
  story?: Story;
}

/** One part of a major version, with its own lines. */
export interface Chapter extends Partial<Record<Kind, string[]>> {
  title: string;
  icon: UiIconName;
  /** In one or two sentences. */
  text: string;
}

/** A drawing of how the app is put together (view/Architecture.svelte), and what it says in words. */
export interface Diagram {
  id: 'parts' | 'saves' | 'ways';
  title: string;
  text: string;
}

export interface Story {
  /** The drawing beside the headline. */
  scene: SceneName;
  diagrams: Diagram[];
  /** What the day looks like now, against how it was. */
  changes: { what: string; before: string; now: string }[];
  chapters: Chapter[];
  /** For whoever comes from the version before. */
  moving: string[];
}

/** A stretch of the history: what the app was becoming. */
export interface Era {
  id: string;
  title: string;
  summary: string;
  /** Newest first. */
  releases: Release[];
}

export type Kind = 'features' | 'improvements' | 'fixes';
