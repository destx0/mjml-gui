/** Test data: what the email reads and nobody gave a value shows a sample, and is never saved as one. */
import { createDataTree } from '../../src/templating/dataTree';
import { velocity } from '../../src/templating/velocity';
import { type TestData, createTestData } from '../../src/testData/controller';
import { isSample, ownValues } from '../../src/testData/samples';

function setup(values: Record<string, unknown>, source = '') {
  const data: TestData = { key: 'k', cases: [{ name: 'Default', values }], active: 0, derived: '', source };
  const none = () => undefined;
  const c = createTestData({
    language: velocity,
    read: () => data,
    template: () => '<p>$lead.FirstName $lead.Country #if($isVip)x#end</p>#foreach($i in $items)$i.name#end',
    pick: none, add: none, addAll: none, rename: none, remove: none, setDerived: none, importXml: none,
    exportEml: async () => undefined,
    setValues: (now) => (data.cases = [{ name: 'Default', values: now }]),
  });
  c.refresh();
  return { c, saved: () => data.cases[0].values };
}

test('samples fill what is missing; nothing is asked for or saved', () => {
  const { c, saved } = setup({});
  expect(c.state.filled).toMatchObject({ lead: { FirstName: 'Ana', Country: 'US' }, isVip: true });
  expect(c.state.missing).toEqual([]);
  expect(saved()).toEqual({});
  c.dispose();
});

test('only what is written is kept', () => {
  const { c, saved } = setup({ city: 'Rome' });
  const now = structuredClone(c.state.filled) as any;
  now.lead.FirstName = 'Bo';
  now.isVip = false;
  c.actions.setValues(now);
  expect(saved()).toEqual({ city: 'Rome', lead: { FirstName: 'Bo' }, isVip: false });
  expect(c.state.filled).toMatchObject({ lead: { FirstName: 'Bo', Country: 'US' } });
  expect(isSample(saved(), ['lead', 'Country'])).toBe(true);
  expect(isSample(saved(), ['lead', 'FirstName'])).toBe(false);
  // Emptied on purpose is a value; taken out is a sample again.
  c.actions.setValues({ ...now, city: '' });
  expect(saved()).toMatchObject({ city: '' });
  c.actions.setValues({ isVip: false, items: now.items });
  expect(saved()).toEqual({ isVip: false });
  c.dispose();
});

test('a list in which something was written is kept whole', () => {
  const filled = { items: [{ name: 'Name' }, { name: 'Name 2' }] };
  expect(ownValues({ items: [{ name: 'Shoes' }, { name: 'Name 2' }] }, {}, filled)).toEqual({ items: [{ name: 'Shoes' }, { name: 'Name 2' }] });
  expect(ownValues({ items: [{ id: 1, name: 'Name' }] }, { items: [{ id: 1 }] }, { items: [{ id: 1, name: 'Name' }] })).toEqual({ items: [{ id: 1 }] });
});

test('cases from an XML keep saying what they lack', () => {
  const { c } = setup({ isVip: 'true' }, 'letters.xml');
  expect(c.state.filled).toEqual({ isVip: 'true' });
  expect(c.state.missing).toContain('lead.Country');
  c.dispose();
});

test('the tree shows a sample as a placeholder until something is typed', () => {
  let own: Record<string, unknown> = {};
  const tree = createDataTree({ onChange: (d) => (own = d), sample: (p) => isSample(own, p) });
  document.body.replaceChildren(tree.el);
  tree.set({ name: 'Ana' }, true);
  const input = tree.el.querySelector('input')!;
  expect([input.value, input.placeholder]).toEqual(['', 'Ana']);
  input.value = 'Bo';
  input.dispatchEvent(new Event('input'));
  expect(own).toEqual({ name: 'Bo' });
  expect(tree.el.querySelector('.is-sample')).toBeNull();
});
