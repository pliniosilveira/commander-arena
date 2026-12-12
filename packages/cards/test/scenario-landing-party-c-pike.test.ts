// Landing Party deck, group C: Fleet Captain Christopher Pike, read from the golden corpus through the grammar with no override and played with the scenario DSL.
// Pins: CR 115.1 and 601.2c / 602.2b ("two other target creatures": exactly two targets), CR 115.3 (the same object can't be chosen twice for one "target"),
// CR 109.1 and 115.1 ("other": Pike is not a legal target of its own ability). Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const PIKE = real('Fleet Captain Christopher Pike');
const BEARS = 'Grizzly Bears';

const build = () =>
  scenario({ seats: 3 })
    .define(PIKE)
    .seat(0)
    .battlefield(PIKE.name)
    .battlefield('Plains', { label: 'plains a' })
    .battlefield('Plains', { label: 'plains b' })
    .battlefield(BEARS, { label: 'my bear', tapped: true })
    .seat(1)
    .battlefield(BEARS, { label: 'bear one', tapped: true })
    .seat(2)
    .battlefield(BEARS, { label: 'bear two' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Fleet Captain Christopher Pike', () => {
  test('Yes: untaps two other target creatures, of any controller', () => {
    const g = build();
    g.act(0).activate(PIKE.name, { ability: 0, targets: ['bear one', 'my bear'], pay: true });
    g.passAll();
    g.expect.tapped('bear one', false);
    g.expect.tapped('my bear', false);
  });

  test('No: taps two other target creatures, tapped or not', () => {
    const g = build();
    g.act(0).activate(PIKE.name, { ability: 1, targets: ['bear one', 'bear two'], pay: true });
    g.passAll();
    g.expect.tapped('bear one', true);
    g.expect.tapped('bear two', true);
  });

  test('one target is not enough, and Pike itself is not a target ("other")', () => {
    const g = build();
    g.act(0).activate(PIKE.name, { ability: 1 });
    g.expect.pending('targets', 0);
  });
});
