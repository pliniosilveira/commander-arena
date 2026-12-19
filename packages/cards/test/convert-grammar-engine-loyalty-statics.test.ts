// Loyalty-ability triggers, conditions and statics of the Tam, the Possibility deck (issue 1144), read by the grammar with no override and played through applyAction. Every card name
// starts with "SYNTHETIC"; the wording of each line is that of the real card (golden corpus), the planeswalkers are the engine's SYNTHETIC walkers. No real card's text is claimed
// beyond that.
// Pins: CR 606.2 (loyalty abilities), 602.2 and 603.2 (a trigger on activation goes on the stack above the ability), 305.2 (additional land drops).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const WALKER = 'SYNTHETIC Loyalty Walker';

// ---- Way of the Paradox: "Whenever you activate a loyalty ability, you gain 1 life. You may play an additional land this turn." (CR 606.2, 305.2).

const PARADOX = parsed(
  'SYNTHETIC Paradox Way',
  'Legendary Enchantment',
  'Whenever you activate a loyalty ability, you gain 1 life. You may play an additional land this turn.',
  { manaCost: '{2}{G}' },
);

describe('"you gain 1 life. You may play an additional land this turn." in a trigger (CR 305.2)', () => {
  test('reads as the gain and the land drop, with no offer', () => {
    expect(PARADOX.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'you', loyalty: true },
      effect: {
        kind: 'sequence',
        effects: [{ kind: 'gainLife' }, { kind: 'additionalLandDropThisTurn', count: 1 }],
      },
    });
  });

  test('a loyalty activation gains 1 life and gives one more land this turn', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .define(PARADOX)
      .battlefield(PARADOX.name, WALKER)
      .hand('Forest', { count: 3 })
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.expect.life(0, 23);
    expect(g.state.turn.extraLandDrops).toBe(1);
    g.act(0).playLand('Forest[0]');
    g.act(0).playLand('Forest[0]');
    g.expect.illegal(0, { playLand: 'Forest[0]' });
    g.expect.invariants();
  });
});
