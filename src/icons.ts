/**
 * Barrel facade for mahMail's unified offline icon registry (`src/icons/`).
 * Keeps all existing imports (`uiIcon`, `iconBody`, `UiIconName`)
 * valid while exposing the 10 switchable icon packs (`ICON_PACKS`).
 */
export {
  DEFAULT_ICON_PACK,
  ICON_PACKS,
  ICON_PACK_KEY,
  UI_ICON_NAMES,
  applyIconPack,
  currentIconPack,
  drawnPack,
  getIconPackInfo,
  iconBody,
  isIconPackId,
  isUiIconName,
  loadIconPack,
  onIconPackChange,
  onIconPackLoad,
  packSvgAttrs,
  readIconPack,
  refreshDomIcons,
  uiIcon,
  type IconPackId,
  type IconPackInfo,
  type PackSvgAttrs,
  type UiIconName,
} from './icons/packs';
