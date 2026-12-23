/** Test data from XML, changed in place (Studio), and as cases of a project's email. */
import { parseDataXml } from '../../src/testData/dataSet';
import { duplicateCase, editCase, freeCaseName, newCaseXml, removeCase, renameCase } from '../../src/testData/xmlEdit';

const JOB = `<?xml version="1.0"?>
<!-- <letter> in a comment -->
<job channel="Email">
  <dataSet>
    <letter transactionId="T1" type='A'>
      <fundVal>20,000.00</fundVal>
      <note><![CDATA[a <b> & c]]></note>
      <empty/>
      <address><postCode>N1</postCode><line>One</line><line>Two</line></address>
      <adhocData><value>Yes</value><key>cond_1</key></adhocData>
      <adhocData><value>5</value><key>dotted.key</key></adhocData>
    </letter>
    <letter transactionId="T2" type='B'>
      <fundVal>5</fundVal>
    </letter>
  </dataSet>
</job>
`;
const cases = (xml: string) => parseDataXml(xml, 'job.xml').cases;
const edit = (xml: string, i: number, change: (v: any) => void) => {
  const was = cases(xml)[i].values;
  const now = JSON.parse(JSON.stringify(was));
  change(now);
  return editCase(xml, i, was, now);
};

describe('changing the XML in place', () => {
  test('nothing changed: the same text', () => {
    expect(edit(JOB, 0, () => {})).toBe(JOB);
  });

  test('a value goes back where it was read from; the rest of the file stays', () => {
    expect(edit(JOB, 0, (v) => (v.fundVal = '1 < 2'))).toBe(JOB.replace('20,000.00', '1 &lt; 2'));
    expect(edit(JOB, 1, (v) => (v.fundVal = 7))).toBe(JOB.replace('<fundVal>5<', '<fundVal>7<'));
    expect(edit(JOB, 0, (v) => (v.type = 'C"'))).toBe(JOB.replace("type='A'", 'type="C&quot;"'));
    expect(edit(JOB, 0, (v) => (v.empty = 'x'))).toBe(JOB.replace('<empty/>', '<empty>x</empty>'));
    expect(edit(JOB, 0, (v) => (v.note = 'plain'))).toBe(JOB.replace('<![CDATA[a <b> & c]]>', 'plain'));
    expect(edit(JOB, 0, (v) => (v.cond_1 = 'No'))).toBe(JOB.replace('<value>Yes<', '<value>No<'));
    expect(edit(JOB, 0, (v) => (v.adhocData['dotted.key'] = '6'))).toBe(JOB.replace('<value>5<', '<value>6<'));
    expect(edit(JOB, 0, (v) => (v.address.postCode = 'N2'))).toBe(JOB.replace('N1', 'N2'));
    expect(edit(JOB, 0, (v) => (v.address.line[1] = '2'))).toBe(JOB.replace('Two', '2'));
    expect(edit(JOB, 1, (v) => (v.channel = 'Post'))).toBe(JOB.replace('"Email"', '"Post"'));
  });

  test('keys are added, renamed and removed', () => {
    const added = edit(JOB, 1, (v) => Object.assign(v, { plan: 'Gold', 'a b': '1', extra: { x: '1' } }));
    expect(added).toContain('      <fundVal>5</fundVal>\n      <plan>Gold</plan>\n');
    expect(cases(added)[1].values).toMatchObject({ plan: 'Gold', 'a b': '1', extra: { x: '1' }, fundVal: '5' });
    const list = edit(JOB, 0, (v) => v.address.line.push('Three'));
    expect(cases(list)[0].values.address).toMatchObject({ line: ['One', 'Two', 'Three'] });
    const gone = edit(JOB, 0, (v) => delete v.fundVal);
    expect(gone).toBe(JOB.replace('\n      <fundVal>20,000.00</fundVal>', ''));
    expect(edit(JOB, 0, (v) => delete v.type)).toBe(JOB.replace(" type='A'", ''));
  });

  test('cases are copied, renamed and removed', () => {
    const two = duplicateCase(JOB, 1, 'T3');
    expect(cases(two).map((c) => c.label)).toEqual(['T1', 'T2', 'T3']);
    expect(cases(two)[2].values.fundVal).toBe('5');
    expect(removeCase(two, 2)).toBe(JOB);
    expect(cases(renameCase(JOB, 0, 'First')).map((c) => c.label)).toEqual(['First', 'T2']);
  });

  test('a file written by hand: values come back as they are, whatever their type', () => {
    const values = { firstName: 'Ana', isGold: false, total: 3, none: null, nothing: {}, empty: [], orders: [{ total: 3 }], tags: ['a', 'b'], name: 'x', 'a.b': '1 < 2', address: { city: 'Lisbon' } };
    const one = newCaseXml('Case 1', values);
    expect(cases(one)).toEqual([{ label: 'Case 1', title: '', values }]);
    const more = { ...values, orders: [{ total: 3 }, { total: 4 }], total: 5 };
    expect(cases(editCase(one, 0, values, more))[0].values).toEqual(more);
    const two = duplicateCase(one, 0, 'Case 2');
    expect(cases(editCase(two, 1, values, more)).map((c) => c.values)).toEqual([values, more]);
    expect(editCase(two, 1, values, values)).toBe(two);
    expect(cases(newCaseXml('Bare', {}))).toEqual([{ label: 'Bare', title: '', values: {} }]);
  });

  test('a new case beside records from elsewhere has its own values, not the job’s', () => {
    const three = duplicateCase(JOB, 1, 'T3');
    const { values } = cases(three)[2];
    const now = cases(editCase(three, 2, values, { ...values, channel: 'Post' }, true));
    expect(now.map((c) => c.values.channel)).toEqual(['Email', 'Email', 'Post']);
  });

  test('cases written by hand: one, two, one again', () => {
    const plain = newCaseXml('Case 1', { firstName: 'Ana', address: { city: 'Lisbon' } });
    expect(cases(plain)).toMatchObject([{ label: 'Case 1', values: { firstName: 'Ana', address: { city: 'Lisbon' } } }]);
    const two = duplicateCase(plain, 0, 'Case 2');
    expect(cases(two).map((c) => c.label)).toEqual(['Case 1', 'Case 2']);
    expect(cases(removeCase(two, 0)).map((c) => c.label)).toEqual(['Case 2']);
    expect(freeCaseName(cases(two))).toBe('Case 3');
    expect(freeCaseName(cases(two), 'Gold')).toBe('Gold');
    expect(freeCaseName([{ label: 'Gold' }], 'Gold')).toBe('Gold 2');
  });
});
