// "Reveal cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed
// cards into their graveyard." (Curse of Unbinding): `revealUntil` with `put: 'battlefield'` and `rest: 'graveyard'`, in the step trigger of the player an Aura enchants.
// Pins: CR 701.20a (reveal until: every card revealed is shown), CR 110.2a and 108.4a (the card found enters under the control of the effect's controller, owned by the player whose
// library it came from), CR 404.1 and 400.7 (the other cards go to their owner's graveyard, in the order revealed), CR 303.4m and 603.2b ("enchanted player's upkeep": the turn of the
// player the Aura is attached to, nobody else's), CR 603.2b ("that player" is the active player of the step). The Aura is SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CURSE = 'SYNTHETIC Curse of Unbinding';
const BEARS = 'Grizzly Bears';

// "Enchant player / At the beginning of enchanted player's upkeep, that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the
// battlefield under your control. That player puts the rest of the revealed cards into their graveyard."
const curse = singleFaceCard({
  name: CURSE,
  manaCost: ['6', 'U'],
  types: ['enchantment'],
  subtypes: ['Aura', 'Curse'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "Enchant player\nAt the beginning of enchanted player's upkeep, that player reveals cards from the top of their library until they reveal a creature card. Put that card onto the battlefield under your control. That player puts the rest of the revealed cards into their graveyard.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: {}, player: true } },
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'upkeep', whose: 'enchantedPlayer' },
      effect: {
        kind: 'revealUntil',
        filter: { types: ['creature'], card: true },
        from: { kind: 'triggerPlayer' },
        put: 'battlefield',
        rest: 'graveyard',
      },
    },
  ],
});

/** Seat 0 controls the Curse on seat 1, whose library holds `library` (top first); seat 2 is a third player. */
const game = (library: readonly string[]): ScenarioGame => {
  const g = scenario({ seats: 3 })
    .define(curse)
    .seat(0)
    .library('Plains', 'Plains', 'Plains')
    .hand(CURSE)
    .battlefield('Island', { count: 7 })
    .seat(1)
    .library(...library)
    .seat(2)
    .library('Forest', 'Swamp')
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(CURSE, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  expect(g.state.objects[g.id(CURSE)]?.attachedToPlayer).toBe(1);
  return g;
};

/** Up to and through seat 1's upkeep trigger. */
const throughUpkeepOfSeat1 = (g: ScenarioGame): void => {
  g.advanceTo('upkeep', { turn: g.state.turn.number + 1 });
  g.passAll();
};

describe('the card is valid', () => {
  test('revealUntil that puts the card found onto the battlefield and the rest into the graveyard', () => {
    expect(validateCard(curse)).toEqual([]);
  });

  test('the rest goes to the graveyard only with a card found put somewhere that is not "none"', () => {
    const face = curse.faces[0];
    if (face === undefined) throw new Error('no face');
    const trigger = face.abilities[1];
    if (trigger?.kind !== 'triggered' || trigger.effect.kind !== 'revealUntil') {
      throw new Error('unexpected card');
    }
    const withPut = (put: 'none' | 'hand') =>
      ({
        ...curse,
        faces: [
          {
            ...face,
            abilities: [
              face.abilities[0],
              { ...trigger, effect: { ...trigger.effect, put, rest: 'graveyard' } },
            ],
          },
        ],
      }) as typeof curse;
    expect(validateCard(withPut('hand'))).toEqual([]);
    expect(validateCard(withPut('none')).length).toBeGreaterThan(0);
  });
});

describe('"At the beginning of enchanted player\'s upkeep" (CR 303.4m, 603.2b)', () => {
  test('the first creature card is put onto the battlefield under the Curse controller; the cards before it go to the graveyard of their owner', () => {
    const g = game(['Plains', 'Island', BEARS, 'Swamp']);
    throughUpkeepOfSeat1(g);
    // It came from seat 1's library and is seat 0's now (CR 110.2a): seat 1 still owns it.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.objects[g.id(BEARS)]?.owner).toBe(1);
    g.expect.zone('Plains', 'graveyard', { seat: 1 });
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    // The card after the creature was never revealed: it stays on top of the library.
    g.expect.zone('Swamp', 'library', { seat: 1 });
    expect(g.state.seats[1]?.library).toHaveLength(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(2);
    g.expect.invariants();
  });

  test('every card revealed is public', () => {
    const g = game(['Plains', BEARS]);
    throughUpkeepOfSeat1(g);
    const revealed = g.events.filter((e) => e.kind === 'cardsRevealed');
    expect(revealed).toHaveLength(1);
    expect(revealed[0]?.kind === 'cardsRevealed' ? revealed[0].cards.length : 0).toBe(2);
  });

  test('a library without a creature card is revealed to its end and all of it goes to the graveyard', () => {
    const g = game(['Plains', 'Island', 'Swamp']);
    throughUpkeepOfSeat1(g);
    expect(g.state.seats[1]?.library).toHaveLength(0);
    expect(g.state.seats[1]?.graveyard).toHaveLength(3);
    g.expect.life(1, 40);
  });

  test('a creature card on top is found with nothing to put into the graveyard', () => {
    const g = game([BEARS, 'Plains']);
    throughUpkeepOfSeat1(g);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
  });

  test("it triggers once for the enchanted player's upkeep, not for the Curse controller's or another opponent's", () => {
    const g = game(['Plains', 'Island', BEARS, 'Swamp', 'Forest', 'Forest']);
    // Seat 1's upkeep, then seat 2's, then seat 0's own: only the first reveals.
    g.advanceTo('upkeep', { turn: g.state.turn.number + 3 });
    g.passAll();
    expect(g.state.turn.activeSeat).toBe(0);
    expect(g.events.filter((e) => e.kind === 'cardsRevealed')).toHaveLength(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(2);
    // The other seats' libraries were not touched: seat 2 only drew its card of the turn.
    expect(g.state.seats[2]?.library).toHaveLength(1);
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
  });
});
