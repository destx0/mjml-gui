import {
  addScenario,
  activeData,
  parseScenarios,
  removeScenario,
  renameScenario,
  serializeScenarios,
  setScenarioData,
} from '../../src/templating/scenarios';

describe('test-data scenarios', () => {
  test('a plain object is one Default scenario and saves back the same', () => {
    const s = parseScenarios('{"lead":{"FirstName":"Ana"}}')!;
    expect(s.list.map((x) => x.name)).toEqual(['Default']);
    expect(activeData(s)).toEqual({ lead: { FirstName: 'Ana' } });
    expect(JSON.parse(serializeScenarios(s))).toEqual({ lead: { FirstName: 'Ana' } });
  });

  test('unusable text gives null', () => {
    expect(parseScenarios('')).toBeNull();
    expect(parseScenarios('{oops')).toBeNull();
    expect(parseScenarios('[1]')).toBeNull();
    expect(parseScenarios('{"$scenarios":{}}')).toBeNull();
  });

  test('add copies the active one, rename, remove and round-trip', () => {
    let s = parseScenarios('{"tier":"Gold"}')!;
    s = addScenario(s);
    expect(s.active).toBe('Scenario');
    expect(activeData(s)).toEqual({ tier: 'Gold' });
    s = setScenarioData(s, { tier: 'Silver' });
    s = renameScenario(s, 'Scenario', 'Silver member');
    expect(renameScenario(s, 'Silver member', 'Default')).toBe(s); // taken
    const back = parseScenarios(serializeScenarios(s))!;
    expect(back.active).toBe('Silver member');
    expect(back.list.map((x) => [x.name, x.data.tier])).toEqual([
      ['Default', 'Gold'],
      ['Silver member', 'Silver'],
    ]);
    s = removeScenario(back, 'Silver member');
    expect(s.active).toBe('Default');
    expect(removeScenario(s, 'Default')).toBe(s); // the last one stays
    expect(JSON.parse(serializeScenarios(s))).toEqual({ tier: 'Gold' });
  });

  test('an unknown $active falls back to the first', () => {
    const s = parseScenarios('{"$active":"x","$scenarios":{"A":{},"B":{}}}')!;
    expect(s.active).toBe('A');
  });
});
