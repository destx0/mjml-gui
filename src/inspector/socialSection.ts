/**
 * Social link settings: which network, and whether the icon links straight
 * to the profile (`facebook-noshare`, the default) or is a share button
 * (`facebook`: MJML wraps the link in the network's share URL).
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding } from './binding';
import type { Option } from './fields';

/** Networks MJML knows (Google+ is gone). */
export const SOCIAL_NETWORKS: Option[] = [
  { value: 'facebook', label: 'Facebook' },
  { value: 'x', label: 'X' },
  { value: 'twitter', label: 'Twitter' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'pinterest', label: 'Pinterest' },
  { value: 'snapchat', label: 'Snapchat' },
  { value: 'tumblr', label: 'Tumblr' },
  { value: 'vimeo', label: 'Vimeo' },
  { value: 'github', label: 'GitHub' },
  { value: 'medium', label: 'Medium' },
  { value: 'soundcloud', label: 'SoundCloud' },
  { value: 'dribbble', label: 'Dribbble' },
  { value: 'xing', label: 'Xing' },
  { value: 'web', label: 'Website' },
];

/** `facebook-noshare` → `{ network: 'facebook', share: false }`. */
export function parseSocialName(name: unknown): { network: string; share: boolean } {
  const raw = String(name || '').trim();
  const m = /^(.*?)-noshare$/.exec(raw);
  return m ? { network: m[1], share: false } : { network: raw, share: !!raw && raw !== 'custom' };
}

export const socialName = (network: string, share: boolean) => (!network || network === 'custom' ? network : share ? network : `${network}-noshare`);

/**
 * A binding over `name` exposing `network` and `share` ('share' | 'direct'),
 * so the regular select and segmented fields edit it.
 */
export function socialBinding(editor: Editor, cmp: Component, base: Binding): Binding {
  const read = (attr: string) => {
    const { network, share } = parseSocialName(cmp.getAttributes().name);
    return attr === 'network' ? network : share ? 'share' : 'direct';
  };
  const write = (attrs: Record<string, string>) => {
    const cur = parseSocialName(cmp.getAttributes().name);
    const network = attrs.network ?? cur.network;
    const share = attrs.share !== undefined ? attrs.share === 'share' : cur.share;
    cmp.addAttributes({ name: socialName(network, share) });
  };
  return {
    ...base,
    get: (attr) => ({ value: read(attr), inherited: false, overridden: false, baseOnly: true }),
    base: read,
    set: (attrs) => write(attrs),
    reset: () => undefined,
    canOverride: () => false,
    commit: (attrs) => write(attrs),
  };
}
