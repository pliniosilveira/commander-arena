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

// ---- Kiora of Salt and Sand: "Whenever you attack, if you've activated a loyalty ability this turn, untap target attacking creature. It can't be blocked this turn." (CR 606.3, 603.4).

const KIORA_LINE =
  "Whenever you attack, if you've activated a loyalty ability this turn, untap target attacking creature. It can't be blocked this turn.";
const KIORA = parsed('SYNTHETIC Salt Kiora', 'Legendary Enchantment', KIORA_LINE, {
  manaCost: '{2}{U}',
});
const BEARS = 'Grizzly Bears';

function attackWith(activateFirst: boolean) {
  const g = scenario()
    .seat(0)
    .library(...FILLER)
    .define(KIORA)
    .battlefield(KIORA.name, WALKER, BEARS)
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0 })
    .build();
  if (activateFirst) {
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
  }
  g.advanceTo('declareAttackers');
  g.act(0).attack(`${BEARS}[0]`);
  return g;
}

describe('"if you\'ve activated a loyalty ability this turn" (CR 606.3, 603.4)', () => {
  test('reads as the intervening if of the attack trigger', () => {
    expect(KIORA.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      interveningIf: { kind: 'loyaltyAbilityActivatedThisTurn' },
    });
  });

  test('after a loyalty activation, the attacker is untapped and cannot be blocked', () => {
    const g = attackWith(true);
    g.passAll();
    g.expect.tapped(`${BEARS}[0]`, false);
    g.advanceTo('declareBlockers', { block: false });
    const blocked = g.act(1).try.declareBlockers([{ blocker: BEARS, attacker: BEARS }]);
    expect(blocked.ok).toBe(false);
    g.expect.invariants();
  });

  test('with no loyalty activation this turn it does not trigger', () => {
    const g = attackWith(false);
    g.expect.stack([]);
    g.expect.tapped(`${BEARS}[0]`, true);
    g.advanceTo('declareBlockers', { block: false });
    expect(g.act(1).try.declareBlockers([{ blocker: BEARS, attacker: BEARS }]).ok).toBe(true);
  });
});

// ---- Way of the Mind Sculptor: "Whenever you activate a loyalty ability, if you removed two or more loyalty counters to activate it, draw a card." (CR 606.4, 603.4).

const SCULPTOR = parsed(
  'SYNTHETIC Sculptor Way',
  'Legendary Enchantment',
  'Whenever you activate a loyalty ability, if you removed two or more loyalty counters to activate it, draw a card.',
  { manaCost: '{1}{U}' },
);

describe('"if you removed two or more loyalty counters to activate it" (CR 606.4, 603.4)', () => {
  test('reads as a part of the loyalty activation event', () => {
    expect(SCULPTOR.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'you', loyalty: true, loyaltyRemovedAsCost: 2 },
      effect: { kind: 'draw', count: 1 },
    });
  });

  test('a [-2] draws a card, a [+1] does not', () => {
    const build = () =>
      scenario()
        .seat(0)
        .library(...FILLER)
        .define(SCULPTOR)
        .battlefield(SCULPTOR.name, WALKER)
        .seat(1)
        .library(...FILLER)
        .battlefield(BEARS)
        .at('precombatMain', { active: 0 })
        .build();
    const minus = build();
    minus.act(0).activate(WALKER, { ability: 2, targets: [BEARS] });
    minus.passAll();
    minus.expect.handSize(0, 1);
    const plus = build();
    plus.act(0).activate(WALKER, { ability: 0 });
    plus.passAll();
    plus.expect.handSize(0, 0);
  });
});
