export interface UndoManagerConfig {
  /**
   * Maximum number of undo items.
   * @default 500
   */
  maximumStackLength?: number;
  /**
   * Track component selection.
   * mahMail: off (upstream: on). Each click was an undo step, and clicking after an undo dropped the redo history.
   * @default false
   */
  trackSelection?: boolean;
}

const config: () => UndoManagerConfig = () => ({
  maximumStackLength: 500,
  trackSelection: false,
});

export default config;
