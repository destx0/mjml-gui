/**
 * `<mj-component ref="Pricing card"/>` — an instance of a library component.
 *
 * The instance is opaque on the canvas (its content comes from the library,
 * expanded at compile time), so editing the component once updates every
 * email using it. Double-click asks the app to open the main component;
 * `mjml-component-detach` turns an instance into normal, editable MJML.
 */
import type { Component, Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { COMPONENT_TAG, expandComponents, getLibraryContext, onLibraryContext } from '../library/context';
import { componentsToQuery, isComponentType } from './utils';
import { type as typeBody } from './Body';
import { type as typeWrapper } from './Wrapper';
import { type as typeColumn } from './Column';
import { type as typeHero } from './Hero';
import { layoutParent } from '../templating/logic';

export const type = COMPONENT_TAG;
export const cmdDetach = 'mjml-component-detach';
export const evEditComponent = 'mjml:component:edit';

export const refOf = (cmp: Component) => String(cmp.getAttributes().ref || '');
export const levelOf = (cmp: Component, editor?: Editor) =>
  getLibraryContext(editor ?? cmp.em?.getEditor?.()).components?.[refOf(cmp)]?.level ?? 'content';
export const isInstance = (cmp?: Component | null) => cmp?.get('type') === type;

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  const dropTargets = (cmp: Component) =>
    levelOf(cmp, editor) === 'section' ? componentsToQuery([typeBody, typeWrapper]) : componentsToQuery([typeColumn, typeHero, 'mj-icon-card', 'mah-row']);

  editor.Components.addType(type, {
    isComponent: isComponentType(type),
    model: {
      ...coreMjmlModel,
      defaults: {
        name: 'Component',
        tagName: type,
        droppable: false,
        editable: false,
        highlightable: true,
        // Per-instance overrides: they go on the component's top-level
        // elements when it expands (`width` is a section's max width).
        stylable: ['width', 'background-color', 'padding'],
        traits: [],
        'style-default': {},
      },
      init(this: any) {
        coreMjmlModel.init?.call(this);
        this.syncInstance();
        this.on('change:attributes:ref', this.syncInstance);
      },
      syncInstance(this: any) {
        const ref = refOf(this);
        this.set({ name: ref || 'Component', draggable: dropTargets(this) });
      },
    },

    view: {
      ...coreMjmlView,
      // Section-level instances render like sections, content-level like rows.
      tagName(this: any) {
        return levelOf(this.model, editor) === 'section' ? 'div' : 'tr';
      },
      attributes(this: any) {
        return {
          style: levelOf(this.model, editor) === 'section' ? 'pointer-events: all;' : 'pointer-events: all; display: table; width: 100%',
        };
      },
      events: {
        dblclick: 'onOpen',
      },

      init(this: any) {
        coreMjmlView.init.call(this);
        this.level = levelOf(this.model, editor);
      },

      onOpen(this: any, ev: Event) {
        ev.stopPropagation();
        editor.trigger(evEditComponent, { ref: refOf(this.model), component: this.model });
      },

      getMjmlTemplate(this: any) {
        if (this.level !== 'section') return { start: '<mjml><mj-body><mj-column>', end: '</mj-column></mj-body></mjml>' };
        // A section-level instance compiles in its body (or wrapper), at the
        // email's width, like a section.
        const parent = layoutParent(this.model);
        const parentView = parent?.view as any;
        const parentTag = parent?.get('tagName');
        if (parentView?.getInnerMjmlTemplate && parentTag === typeWrapper) {
          const outer = parentView.getMjmlTemplate();
          const wrapper = coreMjmlView.getInnerMjmlTemplate.call(parentView);
          return { start: `${outer.start}${wrapper.start}`, end: `${wrapper.end}${outer.end}` };
        }
        if (parent && parentTag === typeBody) {
          // The body's own tag and attributes (its width) from the model.
          const body = coreMjmlView.getInnerMjmlTemplate.call({ model: parent });
          return { start: `<mjml>${body.start}`, end: `${body.end}</mjml>` };
        }
        return { start: '<mjml><mj-body>', end: '</mj-body></mjml>' };
      },

      /** The instance with its own attributes: the overrides apply on the canvas too. */
      getInnerMjmlTemplate(this: any) {
        return coreMjmlView.getInnerMjmlTemplate.call(this);
      },

      getTemplateFromEl(this: any, sandboxEl: HTMLElement) {
        if (!getLibraryContext(editor).components?.[refOf(this.model)]) {
          const msg = `Missing component “${refOf(this.model)}”`;
          const box = `<div style="padding:16px;font:13px sans-serif;color:#b00;background:#fff4f4;border:1px dashed #e88">${msg}</div>`;
          return this.level === 'section' ? box : `<td>${box}</td>`;
        }
        if (this.level === 'section') {
          const parentView = layoutParent(this.model)?.view as any;
          if (layoutParent(this.model)?.get('tagName') === typeWrapper && parentView?.getChildrenSelector) {
            const cell = (sandboxEl.firstChild as HTMLElement)?.querySelector?.(parentView.getChildrenSelector());
            if (cell) return cell.innerHTML;
          }
          return (sandboxEl.firstChild as HTMLElement)?.innerHTML || '';
        }
        // Every row of the column, inside one cell of this instance's row.
        const tbody = sandboxEl.querySelector('[class*="mj-column"] tbody, td > table tbody');
        const rows = tbody?.innerHTML || '';
        return `<td style="padding:0"><table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%"><tbody>${rows}</tbody></table></td>`;
      },

      getChildrenContainer(this: any) {
        return this.el;
      },

      // No children or text content: keep the compiled markup render() put in.
      updateContent() {},

      renderStyle(this: any) {
        this.el.style.cssText = levelOf(this.model, editor) === 'section' ? 'pointer-events: all;' : 'pointer-events: all; display: table; width: 100%';
        this.checkVisibility?.();
      },
    },
  });

  // Library changed (component edited elsewhere): re-render instances.
  // A level change needs a new element, so those are re-created.
  const off = onLibraryContext(() => {
    let wrapper: Component | undefined;
    try {
      wrapper = editor.getWrapper();
    } catch {
      return; // editor torn down
    }
    wrapper?.onAll((cmp) => {
      if (!isInstance(cmp)) return;
      (cmp as any).syncInstance?.();
      const view = cmp.view as any;
      if (!view) return;
      if (view.level !== levelOf(cmp, editor)) {
        const parent = cmp.parent();
        const at = cmp.index();
        const json = cmp.toJSON();
        parent && (cmp.remove({ temporary: true } as any), parent.components().add(json, { at }));
      } else view.rerender();
    });
  }, editor);
  editor.on('destroy', () => off());

  editor.Commands.add(cmdDetach, {
    run(ed, _sender, opts: { component?: Component } = {}) {
      const cmp = opts.component || (ed.getSelected() as Component | undefined);
      if (!cmp || !isInstance(cmp)) return;
      const parent = cmp.parent();
      if (!parent) return;
      const at = cmp.index();
      const mjml = expandComponents(cmp.toHTML(), undefined, 0, ed);
      const added = parent.components().add(mjml as any, { at });
      cmp.remove();
      const first = Array.isArray(added) ? added[0] : added;
      first && ed.select(first);
      return added;
    },
  });
};
