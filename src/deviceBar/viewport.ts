/** What the canvas shows right now, for the parts of the bar to read: they are drawn again when it changes. */
import type { Editor } from 'grapesjs';
import { evCanvasFit, getCanvasScale, getCurrentCanvasWidth, getFitScale } from '../canvasResize';
import { evClientFindings, evClientPreview, getClientPreview } from '../clientPreview';
import { onPicturesOff, picturesOff } from '../clientPreview/pictures';
import { evDarkChange, getDarkSettings, isDarkPreview } from '../darkMode';
import { getMahOverrides } from '../mah/editor/responsive';
import { getResponsive } from '../responsive';
import { evResponsiveUpdate } from '../responsive/props';
import { fromStore } from '../ui/kit/store';

const EVENTS = `device:select device:update ${evCanvasFit} ${evResponsiveUpdate} ${evClientPreview} ${evClientFindings} ${evDarkChange} component:toggled canvas:frame:load frame:updated`;

const read = (editor: Editor) => {
  const responsive = getResponsive(editor);
  const selected = editor.getSelected();
  return {
    tier: responsive.getTier(),
    breakpoints: responsive.getBreakpoints(),
    mode: responsive.getMode(),
    /** Devices the selected block has settings of its own for. */
    overrides: selected ? getMahOverrides(editor, selected) : {},
    width: getCurrentCanvasWidth(editor),
    /** 1 = actual size. */
    scale: getCanvasScale(editor),
    fit: getFitScale(editor),
    /** The inbox drawn over the canvas. */
    client: getClientPreview(editor),
    dark: isDarkPreview(editor),
    noPictures: picturesOff(),
    scheme: getDarkSettings(editor)?.scheme,
  };
};

export const viewportOf = (editor: Editor) =>
  fromStore(
    () => read(editor),
    (tell) => {
      editor.on(EVENTS, tell);
      window.addEventListener('resize', tell);
      const offPictures = onPicturesOff(tell);
      return () => {
        offPictures();
        editor.off(EVENTS, tell);
        window.removeEventListener('resize', tell);
      };
    },
  );
