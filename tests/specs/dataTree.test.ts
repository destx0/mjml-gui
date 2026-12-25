import { convert, createDataTree, isImageUrl, missingPaths, normPath, typeOf, usedPathSet } from '../../src/templating/dataTree';

describe('data tree helpers', () => {
  test('types and conversions', () => {
    expect([typeOf('a'), typeOf(1), typeOf(true), typeOf(null), typeOf({}), typeOf([])]).toEqual(['string', 'number', 'boolean', 'null', 'object', 'array']);
    expect(convert('42.5', 'number')).toBe(42.5);
    expect(convert('nope', 'number')).toBe(0);
    expect(convert('off', 'boolean')).toBe(false);
    expect(convert(3, 'string')).toBe('3');
    expect(convert('x', 'array')).toEqual(['x']);
    expect(convert([{ a: 1 }], 'object')).toEqual({ a: 1 });
    expect(convert(null, 'string')).toBe('');
  });

  test('paths, used and missing variables', () => {
    expect(normPath(['items', 0, 'name'])).toBe('items[].name');
    expect(normPath(['lead', 'First Name'])).toBe('lead.First Name');
    const used = usedPathSet(['items[].name', 'lead.First Name']);
    expect(Array.from(used).sort()).toEqual(['items', 'items[]', 'items[].name', 'lead', 'lead.First Name']);
    const data = { lead: { 'First Name': 'Ana' }, items: [{ name: 'Shoes' }], orders: [] };
    expect(missingPaths(['lead.First Name', 'lead.City', 'items[].name', 'items[].url', 'orders[].total', 'promo'], data)).toEqual(['lead.City', 'items[].url', 'promo']);
    expect(missingPaths(['orders.size', 'lead.First Name.length', 'lead.City.length'], data)).toEqual(['lead.City.length']);
  });

  test('image urls', () => {
    expect(isImageUrl('https://x.com/a.png?w=2')).toBe(true);
    expect(isImageUrl('https://example.com/img/120x120.png')).toBe(true);
    expect(isImageUrl('https://example.com/page')).toBe(false);
  });
});

describe('data tree', () => {
  const setup = (data: any, vars = ['lead.FirstName', 'items[].name']) => {
    const changes: any[] = [];
    const tree = createDataTree({ onChange: (d) => changes.push(d), used: () => usedPathSet(vars) });
    document.body.textContent = '';
    document.body.append(tree.el);
    tree.set(data, true);
    const row = (path: any[]) => tree.el.querySelector(`[data-path='${JSON.stringify(path)}']`) as HTMLElement;
    return { tree, changes, row };
  };

  test('renders groups open, edits values inline', () => {
    const { tree, changes, row } = setup({ lead: { FirstName: 'Ana', Gold: true, Points: 3 }, extra: 'x' });
    expect(row(['lead', 'FirstName'])).toBeTruthy();
    const input = row(['lead', 'FirstName']).querySelector('input') as HTMLInputElement;
    input.value = 'Bea';
    input.dispatchEvent(new Event('input'));
    expect(changes.pop()).toEqual({ lead: { FirstName: 'Bea', Gold: true, Points: 3 }, extra: 'x' });
    (row(['lead', 'Gold']).querySelector('[role=switch]') as HTMLElement).click();
    expect(tree.get().lead.Gold).toBe(false);
    const num = row(['lead', 'Points']).querySelector('input') as HTMLInputElement;
    num.value = '7';
    num.dispatchEvent(new Event('input'));
    expect(tree.get().lead.Points).toBe(7);
    num.value = 'abc';
    num.dispatchEvent(new Event('input'));
    expect(tree.get().lead.Points).toBe(7);
    // Unused keys are dimmed; used ones aren't.
    expect(row(['extra']).classList.contains('is-unused')).toBe(true);
    expect(row(['lead', 'FirstName']).classList.contains('is-unused')).toBe(false);
  });

  test('add item copies the last one; rename keeps order', () => {
    const { tree, row } = setup({ items: [{ name: 'Shoes', price: 9 }], b: 1, c: 2 });
    const addItem = Array.from(tree.el.querySelectorAll('button')).find((b) => b.textContent === '+ item') as HTMLButtonElement;
    addItem.click();
    expect(tree.get().items).toEqual([{ name: 'Shoes', price: 9 }, { name: 'Shoes', price: 9 }]);
    expect(row(['items', 1, 'name'])).toBeTruthy();
    const key = row(['b']).querySelector('.mjdt-key') as HTMLElement;
    key.dispatchEvent(new MouseEvent('dblclick'));
    const input = row(['c']).parentElement!.querySelector('.mjdt-key-in') as HTMLInputElement;
    input.value = 'renamed';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(Object.keys(tree.get())).toEqual(['items', 'renamed', 'c']);
  });

  test('type menu converts a value', () => {
    const { tree, row } = setup({ n: '5' });
    (row(['n']).querySelector('.mjdt-badge') as HTMLElement).click();
    const number = Array.from(document.querySelectorAll('.mjws-menu [role^="menuitem"]')).find((b) => b.textContent!.trim() === 'Number') as HTMLButtonElement;
    number.click();
    expect(tree.get()).toEqual({ n: 5 });
  });
});
