/**
 * Barrel facade for mahMail's unified offline icon registry (`src/icons/`).
 * Keeps all existing imports (`uiIcon`, `iconBody`, `uiIconBodies`, `UiIconName`)
 * valid while exposing the 9 switchable icon packs (`ICON_PACKS`).
 */
export { DUOTONE as uiIconBodies, DUOTONE_TONES } from './icons/duotone';
export {
  DEFAULT_ICON_PACK,
  ICON_PACKS,
  ICON_PACK_KEY,
  UI_ICON_NAMES,
  applyIconPack,
  currentIconPack,
  getIconPackInfo,
  iconBody,
  isIconPackId,
  isUiIconName,
  onIconPackChange,
  packSvgAttrs,
  readIconPack,
  refreshDomIcons,
  uiIcon,
  type IconPackId,
  type IconPackInfo,
  type PackSvgAttrs,
  type UiIconName,
} from './icons/packs';
