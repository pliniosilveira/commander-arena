// The Creative Energy deck (issue 114), group C: exile and cast or play with energy. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on four seats: Amped Raptor ("Then if you cast it from your hand, exile cards from the top of your library until you exile a nonland card. You may
// cast that card by paying an amount of {E} equal to its mana value rather than paying its mana cost", CR 601.2a, 608.2c, 701.13, 608.2g, 118.9, 107.14) and Unstable Amulet ("{T}, Pay
// {E}{E}: Exile the top card of your library. You may play it until you exile another card with this artifact", CR 607.2a, 611.2a; "Whenever you cast a spell from anywhere other than your
// hand, this artifact deals 1 damage to each opponent", CR 601.2a, 120.2).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const RAPTOR = real('Amped Raptor');
const AMULET = real('Unstable Amulet');
const BEARS = 'Grizzly Bears'; // {1}{G}
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([RAPTOR, AMULET])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Amped Raptor: the energy, then the exile and the cast for energy behind "if you cast it from your hand"', () => {
    const enters = RAPTOR.card.definition.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(enters).toEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
          {
            kind: 'conditional',
            condition: { kind: 'wasCast', from: 'hand' },
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'exileUntilFound',
                  players: { kind: 'you' },
                  filter: { notTypes: ['land'] },
                },
                {
                  kind: 'castFree',
                  objects: { kind: 'moved' },
                  filter: { notTypes: ['land'] },
                  energyForMana: true,
                },
              ],
            },
          },
        ],
      },
    });
  });

  test('Unstable Amulet: the linked exile and the play permission that lasts until it exiles another card', () => {
    const activated = AMULET.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'activated',
    );
    expect(activated).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'tap' }, { kind: 'energy', count: 2 }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop', linked: true },
          { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'untilSourceExilesAnother' },
        ],
      },
    });
  });
});

describe('Amped Raptor (CR 601.2a, 608.2c, 701.13, 608.2g, 118.9, 107.14)', () => {
  const table = (hand: readonly string[] = [RAPTOR.golden.name]) =>
    scenario({ seats: 4 })
      .define(RAPTOR.card.definition)
      .seat(0)
      .library('Forest', 'Island', BEARS, ...FILLER)
      .hand(...hand)
      .battlefield('Mountain', 'Mountain', 'Island')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('cast from the hand: two energy, the lands stay exiled, and the nonland card is cast for its mana value in energy', () => {
    const g = table();
    g.act(0).cast(RAPTOR.golden.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'exile' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.energy(0, 0);
  });

  test('declined (the ruling): the card stays in exile, and the energy is kept', () => {
    const g = table();
    g.act(0).cast(RAPTOR.golden.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.energy(0, 2);
  });

  test('put onto the battlefield without being cast: only the energy', () => {
    const g = table(['SYNTHETIC Quick Drop', RAPTOR.golden.name]);
    g.act(0).cast('SYNTHETIC Quick Drop', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(RAPTOR.golden.name, 'battlefield', { seat: 0 });
    g.expect.energy(0, 2);
    g.expect.zone('Forest', 'library', { seat: 0 });
  });
});

describe('Unstable Amulet (CR 607.2a, 611.2a, 601.2a, 120.2)', () => {
  const NAME = AMULET.golden.name;
  const table = (energy: number) =>
    scenario({ seats: 4 })
      .define(AMULET.card.definition)
      .seat(0)
      .energy(energy)
      .library('Forest', BEARS, 'Island', ...FILLER)
      .hand(NAME)
      .battlefield('Mountain', 'Mountain', 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('cast from the hand: it enters with two energy and deals no damage (the spell came from the hand)', () => {
    const g = table(0);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.energy(0, 2);
    for (const seat of [1, 2, 3] as const) g.expect.life(seat, 40);
  });

  test('the exiled card can be played, and a spell cast from exile deals 1 damage to each opponent', () => {
    const g = scenario({ seats: 4 })
      .define(AMULET.card.definition)
      .seat(0)
      .energy(2)
      .library(BEARS, ...FILLER)
      .battlefield(NAME, 'Forest', 'Forest')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.energy(0, 0);
    // The ruling: all costs are paid and the normal timing applies.
    g.act(0).cast({ name: BEARS, seat: 0, zone: 'exile' }, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    for (const seat of [1, 2, 3] as const) g.expect.life(seat, 39);
    g.expect.life(0, 40);
  });

  test('exiling another card with it ends the permission to play the first (CR 611.2a)', () => {
    const g = scenario({ seats: 4 })
      .define(AMULET.card.definition)
      .seat(0)
      .energy(4)
      .library('Forest', 'Plains', 'Island', ...FILLER)
      .battlefield(NAME)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.legal(0, { playLand: { name: 'Forest', seat: 0, zone: 'exile' } });
    // Next turn of seat 0 (after the three opponents, and its draw of a Plains): the Amulet untaps and exiles the Island.
    for (let i = 0; i < 4; i += 1) g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 7 });
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.illegal(0, { playLand: { name: 'Forest', seat: 0, zone: 'exile' } });
    g.expect.legal(0, { playLand: { name: 'Island', seat: 0, zone: 'exile' } });
  });

  test('the ruling: once the Amulet has left the battlefield, the last card it exiled can still be played', () => {
    const shatter = parsed('SYNTHETIC Amulet Breaker', 'Instant', 'Destroy target artifact.', {
      manaCost: '{R}',
    });
    const g = scenario({ seats: 3 })
      .define(AMULET.card.definition)
      .define(shatter)
      .seat(0)
      .energy(2)
      .library('Forest', ...FILLER)
      .hand(shatter.name)
      .battlefield(NAME, 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.act(0).cast(shatter.name, { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.expect.legal(0, { playLand: { name: 'Forest', seat: 0, zone: 'exile' } });
  });
});
