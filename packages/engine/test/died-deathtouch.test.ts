// The `died` event says when deathtouch was at work (CR 702.2b, Deathtouch; CR 704.5h), so the page can show that death apart.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const VIPER = 'SYNTHETIC Infect Viper'; // 1/1 infect deathtouch
const THREE = 'SYNTHETIC Vanilla 3/3';

describe('the died event of a deathtouch death', () => {
  test('only the creature dealt damage by the deathtouch source is marked', () => {
    const g = scenario()
      .seat(0)
      .battlefield(VIPER)
      .library('Island', { count: 3 })
      .seat(1)
      .battlefield(THREE)
      .library('Island', { count: 3 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(VIPER);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: THREE, attacker: VIPER }]);
    g.passAll();
    const died = g.events.flatMap((e) => (e.kind === 'died' ? [e.deathtouch ?? false] : []));
    expect(died.sort()).toEqual([false, true]);
  });
});
