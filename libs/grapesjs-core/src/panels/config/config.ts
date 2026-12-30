import { PanelProperties } from '../model/Panel';

interface ButtonProps {
  id?: string;
  active?: boolean;
  label?: string;
  togglable?: boolean;
  className?: string;
  command?: string | (() => any);
  context?: string;
  attributes?: Record<string, any>;
}

interface PanelProps extends Omit<PanelProperties, 'id' | 'buttons'> {
  id?: string;
  buttons?: ButtonProps[];
}

export interface PanelsConfig {
  stylePrefix?: string;

  /**
   * Default panels.
   */
  defaults?: PanelProps[];
}

const config: () => PanelsConfig = () => ({
  stylePrefix: 'pn-',
  // mahMail: empty; the app fills them (`src/panels.ts`).
  defaults: [
    { id: 'commands', buttons: [] },
    { id: 'options', buttons: [] },
  ],
});

export default config;
