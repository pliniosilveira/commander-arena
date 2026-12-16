// Tanuki Transplanter, run through the engine as written: a SYNTHETIC card with the wording of the real one.
// "Whenever this creature or equipped creature attacks, add an amount of {G} equal to its power. Until end of turn, you don't lose this mana as steps and phases end."
// Pins: CR 603.2 (the trigger), CR 208.1 (the power of the creature that attacked), CR 500.5 (mana empties as steps and phases end unless an effect says otherwise).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 20 }, () => 'Forest');

const tanuki = parsed(
  'SYNTHETIC Parsed Tanuki',
  'Artifact Creature — Equipment Dog',
  "Whenever this creature or equipped creature attacks, add an amount of {G} equal to its power. Until end of turn, you don't lose this mana as steps and phases end.\nReconfigure {3}",
  { manaCost: '{3}', power: '2', toughness: '2' },
);
const ogre = parsed('SYNTHETIC Parsed Ogre 4/4', 'Creature — Ogre', '', {
  manaCost: '{3}{R}',
  power: '4',
  toughness: '4',
  colors: ['R'],
});

describe('the lowering', () => {
  test('the mana is as many {G} as the power of the creature whose attack it was, and it stays', () => {
    expect(tanuki.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'addMana',
        mana: {
          kind: 'fixed',
          mana: ['G'],
          times: { kind: 'powerOf', of: { kind: 'triggerSubject' } },
          staysUntilEndOfTurn: true,
        },
      },
    });
  });
});

describe('playing it', () => {
  test('attached to a 4/4: attacking with it adds four {G}, which stay through the steps of combat', () => {
    const g = scenario({ seats: 3 })
      .define(tanuki)
      .define(ogre)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ogre.name, { label: 'ogre' })
      .battlefield(tanuki.name, { attachedTo: 'ogre' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'ogre', target: { player: 2 } }]);
    g.passAll();
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'G')).toHaveLength(4);
    g.advanceTo('combatDamage');
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'G')).toHaveLength(4);
  });

  test('on its own, as a creature: it adds {G} equal to its own power', () => {
    const g = scenario({ seats: 3 })
      .define(tanuki)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(tanuki.name, { label: 'tanuki' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'tanuki', target: { player: 1 } }]);
    g.passAll();
    expect(g.state.seats[0]?.manaPool.filter((m) => m.color === 'G')).toHaveLength(2);
  });
});
