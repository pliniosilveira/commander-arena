// "Whenever enchanted player draws a card, they lose 2 life and you gain 2 life." (Curse of Fool's Wisdom): the draw trigger `drawn` with `who: 'enchantedPlayer'`, "they" the
// engine's `triggerPlayer` (the player who drew).
// Pins: CR 303.4m (an Aura that enchants a player), CR 121.1 and 603.2c (one trigger for each card the enchanted player draws, nobody else's), CR 603.2 (a trigger of an ability whose
// source has left the battlefield still resolves: the source's last-known information is used, CR 113.7a), CR 119.3 and 704.5a (life is lost and gained as the ability resolves; a
// player is not out of the game between them), and games of three and four seats: a Curse on one seat fires only for that seat. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const CURSE = 'SYNTHETIC Draw Curse';
const DRAW = 'SYNTHETIC Quick Draw'; // {U} instant: you draw a card.
const DRAW_TWO = 'SYNTHETIC Quick Draw Two'; // {U} instant: you draw two cards.
const BREAK = 'SYNTHETIC Break Curse'; // {U} instant: destroy target enchantment.

const ENCHANT_PLAYER: Ability = {
  kind: 'keyword',
  keyword: { kind: 'enchant', filter: {}, player: true },
};

const curse = (trigger: Extract<Ability, { kind: 'triggered' }>['trigger']): CardDefinition =>
  singleFace({
    name: CURSE,
    manaCost: ['U'],
    types: ['enchantment'],
    subtypes: ['Aura', 'Curse'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'test',
    abilities: [
      ENCHANT_PLAYER,
      {
        kind: 'triggered',
        trigger,
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'loseLife', player: { kind: 'triggerPlayer' }, amount: 2 },
            { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
          ],
        },
      },
    ],
  });

const CURSE_CARD = curse({ kind: 'drawn', who: 'enchantedPlayer' });

const instant = (name: string, spell: NonNullable<CardDefinition['faces'][0]['spell']>) =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'test',
    spell,
  });

const DEFINED: readonly CardDefinition[] = [
  CURSE_CARD,
  instant(DRAW, { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } }),
  instant(DRAW_TWO, { effect: { kind: 'draw', player: { kind: 'you' }, count: 2 } }),
  instant(BREAK, {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['enchantment'] } },
      },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  }),
];

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** `seats` seats; seat 0 casts the Curse at the player `at`; every seat has the three spells and two Islands. */
const table = (seats: 2 | 3 | 4, at: 0 | 1 | 2 | 3, life = 20): ScenarioGame => {
  let b = scenario({ seats });
  for (const card of DEFINED) b = b.define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat as 0 | 1 | 2 | 3)
      .life(life)
      .library(...LIBRARY)
      .hand(...(seat === 0 ? [CURSE] : []), DRAW, DRAW_TWO, BREAK)
      .battlefield('Island', 'Island', 'Island');
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(CURSE, { targets: [{ player: at }], pay: true });
  g.passAll();
  return g;
};

const enchanted = (g: ScenarioGame): number | undefined =>
  g.state.objects[g.id(CURSE)]?.attachedToPlayer;

/** The player `seat` casts `name` once the seats before it have passed priority, and everything resolves. */
const castBy = (g: ScenarioGame, seat: 0 | 1 | 2 | 3, name: string): void => {
  for (let k = 0; k < seat; k += 1) g.act(k as 0 | 1 | 2 | 3).pass();
  g.act(seat).cast(name, { pay: true });
  g.passAll();
};

describe('the card is valid and the feature is supported', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('the feature', () => {
    expect(isFeatureSupported('trigger:drawEnchantedPlayer')).toBe(true);
  });

  test('the draw trigger of the enchanted player needs an Aura that enchants a player', () => {
    const plain = singleFace({
      name: 'SYNTHETIC Plain Aura',
      manaCost: ['U'],
      types: ['enchantment'],
      subtypes: ['Aura'],
      colors: ['U'],
      colorIdentity: ['U'],
      oracleText: 'test',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
        {
          kind: 'triggered',
          trigger: { kind: 'drawn', who: 'enchantedPlayer' },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    });
    expect(validateCard(plain).length).toBeGreaterThan(0);
    const noAura = singleFace({
      name: 'SYNTHETIC Plain Enchantment',
      manaCost: ['U'],
      types: ['enchantment'],
      colors: ['U'],
      colorIdentity: ['U'],
      oracleText: 'test',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'drawn', who: 'enchantedPlayer' },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ],
    });
    expect(validateCard(noAura).length).toBeGreaterThan(0);
  });

  test('the count of a draw (nth) goes with it, and a bad player is refused', () => {
    expect(validateCard(curse({ kind: 'drawn', who: 'enchantedPlayer', nth: 2 }))).toEqual([]);
    expect(
      validateCard(curse({ kind: 'drawn', who: 'somebody' as unknown as 'you' })).length,
    ).toBeGreaterThan(0);
  });
});

describe('"whenever enchanted player draws a card, they lose 2 life and you gain 2 life" (CR 303.4m, 121.1, 603.2)', () => {
  test('the Curse enters enchanting the player it targeted', () => {
    expect(enchanted(table(3, 1))).toBe(1);
  });

  test('the enchanted player draws a card: they lose 2 and the controller gains 2', () => {
    const g = table(3, 1);
    castBy(g, 1, DRAW);
    g.expect.life(1, 18);
    g.expect.life(0, 22);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  test('one trigger for each card drawn', () => {
    const g = table(3, 1);
    castBy(g, 1, DRAW_TWO);
    g.expect.life(1, 16);
    g.expect.life(0, 24);
    g.expect.life(2, 20);
  });

  test('a draw of the controller or of another opponent does nothing (three and four seats)', () => {
    for (const seats of [3, 4] as const) {
      const g = table(seats, 1);
      castBy(g, 0, DRAW);
      castBy(g, 2, DRAW);
      g.expect.life(0, 20);
      g.expect.life(1, 20);
      g.expect.life(2, 20);
      if (seats === 4) g.expect.life(3, 20);
      castBy(g, 1, DRAW);
      g.expect.life(1, 18);
      g.expect.life(0, 22);
      g.expect.life(2, 20);
      if (seats === 4) g.expect.life(3, 20);
      g.expect.invariants();
    }
  });

  test('a Curse on the third seat fires only for that seat', () => {
    const g = table(3, 2);
    castBy(g, 1, DRAW);
    g.expect.life(1, 20);
    g.expect.life(0, 20);
    castBy(g, 2, DRAW);
    g.expect.life(2, 18);
    g.expect.life(0, 22);
    g.expect.invariants();
  });

  test('the Curse on its own controller: they lose 2 then gain 2, and are not out of the game between them', () => {
    const g = table(2, 0, 2);
    castBy(g, 0, DRAW);
    g.expect.life(0, 2);
    expect(g.state.seats[0]?.hasLost).toBeFalsy();
    g.expect.invariants();
  });

  test('the trigger still resolves when the Curse has left the battlefield before it does (CR 113.7a)', () => {
    const g = table(3, 1);
    g.act(0).pass();
    g.act(1).cast(DRAW, { pay: true });
    for (let k = 0; k < 3; k += 1) g.pass();
    // The card is drawn and the trigger is on the stack; the active player has priority.
    expect(g.state.stack).toHaveLength(1);
    expect(g.deciding).toBe(0);
    g.act(0).cast(BREAK, { targets: [CURSE], pay: true });
    g.passAll();
    expect(g.state.objects[g.id(CURSE)]?.zone).toBe('graveyard');
    g.expect.life(1, 18);
    g.expect.life(0, 22);
    g.expect.invariants();
  });

  test('a Curse that was destroyed triggers for nobody', () => {
    const g = table(3, 1);
    g.act(0).cast(BREAK, { targets: [CURSE], pay: true });
    g.passAll();
    castBy(g, 1, DRAW);
    g.expect.life(1, 20);
    g.expect.life(0, 20);
  });
});
