// The view names the sector of a permanent (Space sculptor, Space Beleren), so the page can show it on the card.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { assignSector } from '../src/rules/sectors';
import { scenario } from '../src/testing/index';

describe('the sector of a permanent in the view', () => {
  test('is absent until assigned, then seen by every player', () => {
    const g = scenario()
      .seat(0)
      .battlefield('SYNTHETIC Vanilla 3/3')
      .at('precombatMain', { active: 0 })
      .build();
    const id = g.state.battlefield[0];
    if (id === undefined) throw new Error('no creature');
    expect(getView(g.state, 0).battlefield[0]?.sector).toBeUndefined();
    const assigned = assignSector(g.state, id, 'beta');
    expect(getView(assigned, 0).battlefield[0]?.sector).toBe('beta');
    expect(getView(assigned, 1).battlefield[0]?.sector).toBe('beta');
  });
});
