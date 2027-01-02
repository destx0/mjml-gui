/**
 * View kind metadata and icon mapping (leaf module: zero router/UI imports).
 */
import type { UiIconName } from '../../icons';
import type { View, ViewKind } from './model';

export interface ViewKindMeta {
  kind: ViewKind;
  label: string;
  icon: UiIconName;
}

export const VIEW_KIND_META: Record<ViewKind, ViewKindMeta> = {
  email: { kind: 'email', label: 'Email', icon: 'mail' },
  studio: { kind: 'studio', label: 'Studio', icon: 'studio' },
  library: { kind: 'library', label: 'Library', icon: 'layers' },
  compat: { kind: 'compat', label: 'Compatibility', icon: 'guide' },
  png: { kind: 'png', label: 'PNG fixer', icon: 'tImage' },
  forensics: { kind: 'forensics', label: 'Email forensics', icon: 'inspect' },
  final: { kind: 'final', label: 'Final Touch', icon: 'star' },
  review: { kind: 'review', label: 'Review', icon: 'review' },
  checker: { kind: 'checker', label: 'Email checker', icon: 'inspect' },
  send: { kind: 'send', label: 'Send test', icon: 'send' },
  releases: { kind: 'releases', label: 'Release log', icon: 'release' },
};

/** Icon for a specific view (distinguishing component files inside email projects). */
export function viewIcon(view: Pick<View, 'target'>): UiIconName {
  if (view.target.kind === 'email' && view.target.file?.kind === 'component') return 'component';
  if (view.target.kind === 'library' && view.target.file) return 'component';
  return VIEW_KIND_META[view.target.kind].icon;
}
