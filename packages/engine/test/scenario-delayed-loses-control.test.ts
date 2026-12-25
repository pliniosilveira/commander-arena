// "When you lose control of the creature, tap it." (Ray of Command): the effect `delayedLosesControl`, a delayed triggered ability about one permanent that triggers the first time it
// passes from the controller of the ability. Pins (checked with `pnpm rule`): CR 603.7, 603.7c, 613.1b. Cards are SYNTHETIC, written as AST.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const T1 = [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }] as const;
const spell = (name: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: '',
    spell: { targets: [...T1], effect },
  });
const GAIN: Effect = {
  kind: 'gainControl',
  objects: { kind: 'target', id: 't1' },
  duration: 'permanent',
};
const BORROW = spell('SYNTHETIC Borrow', {
  kind: 'sequence',
  effects: [
    GAIN,
    {
      kind: 'delayedLosesControl',
      objects: { kind: 'target', id: 't1' },
      effect: { kind: 'tap', objects: { kind: 'triggerSubject' } },
    },
  ],
});
const SEIZE = spell('SYNTHETIC Seize', GAIN);

test('the cards are valid', () => {
  expect(validateCard(BORROW)).toEqual([]);
});

describe('delayedLosesControl', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(BORROW)
      .define(SEIZE)
      .seat(0)
      .hand(BORROW.name)
      .battlefield('Island')
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .hand(SEIZE.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('gaining control does not tap; losing it to a third player does', () => {
    const g = game();
    g.act(0).cast(BORROW.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.tapped('Grizzly Bears', false);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(SEIZE.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.tapped('Grizzly Bears', true);
  });
});
