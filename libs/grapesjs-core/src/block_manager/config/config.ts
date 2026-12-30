import type { ModuleConfig } from '../../abstract/Module';
import { BlockProperties } from '../model/Block';

export interface BlockManagerConfig extends ModuleConfig {
  /**
   * Default blocks.
   * @default []
   */
  blocks?: BlockProperties[];
}

const config: () => BlockManagerConfig = () => ({
  blocks: [],
});

export default config;
