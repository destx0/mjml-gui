/**
 * mahMail: `Parent.extend({ … })`, for plugins that define types as plain
 * objects. The result is a native class, so it can extend ours.
 */
export function extendClass(this: any, protoProps?: any, staticProps?: any) {
  const parent = this;
  const own = protoProps && Object.prototype.hasOwnProperty.call(protoProps, 'constructor') ? protoProps.constructor : undefined;
  // A definition with its own `constructor` calls the parent's itself, if it wants to.
  const child: any = own || class extends parent {};
  if (own) {
    Object.setPrototypeOf(child, parent);
    child.prototype = Object.create(parent.prototype, { constructor: { value: child, writable: true, configurable: true } });
  }
  for (const [target, props] of [
    [child.prototype, protoProps],
    [child, staticProps],
  ]) {
    for (const key of Object.keys(props || {})) {
      Object.defineProperty(target, key, { value: props[key], writable: true, enumerable: true, configurable: true });
    }
  }
  child.__super__ = parent.prototype;
  return child;
}
