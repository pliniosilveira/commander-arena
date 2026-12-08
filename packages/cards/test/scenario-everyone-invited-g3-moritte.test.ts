// Everyone's Invited deck (issue 142), group G3: Moritte of the Frost, read from the golden corpus through the grammar with no override and played with the scenario DSL (3 seats).
// Pins: CR 614.12 and 707.2 (it enters as a copy of a permanent you control, with the copiable values, no counters), CR 707.9b (the exceptions are part of the copiable values),
// CR 205.4a (legendary and snow in addition to its other types), CR 122.6 (two additional +1/+1 counters, only if the copy is a creature), CR 702.73a (changeling).
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const MORITTE = real('Moritte of the Frost');
const KAZUUL = real('Kazuul, Tyrant of the Cliffs');
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('Moritte of the Frost', () => {
  const build = (copy: string) =>
    scenario({ seats: 3 })
      .define(MORITTE)
      .define(KAZUUL)
      .seat(0)
      .library(...LIBRARY)
      .hand(MORITTE.name)
      .battlefield(copy)
      .battlefield('Island', 'Island', 'Island', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a copy of a creature: legendary and snow too, two +1/+1 counters, changeling', () => {
    const g = build(KAZUUL.name);
    g.act(0).cast(MORITTE.name, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(`${KAZUUL.name}[0]`);
    g.passAll();
    g.expect.derived(`${KAZUUL.name}[1]`, {
      supertypes: ['legendary', 'snow'],
      types: ['creature'],
      keywords: ['changeling'],
    });
    g.expect.counters(`${KAZUUL.name}[1]`, { '+1/+1': 2 });
  });

  test('a copy of a land: legendary and snow, no counters and no creature types', () => {
    const g = build('Swamp');
    g.act(0).cast(MORITTE.name, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('Swamp[0]');
    g.passAll();
    g.expect.derived('Swamp[1]', {
      supertypes: ['basic', 'legendary', 'snow'],
      types: ['land'],
      keywords: [],
    });
    g.expect.counters('Swamp[1]', {});
  });
});
