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
