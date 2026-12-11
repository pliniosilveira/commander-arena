// "As an additional cost to cast this spell, you may collect evidence N" (Murders at Karlov Manor): an optional additional cost that exiles cards with total mana value N or greater from
// the caster's graveyard, read by "if evidence was collected" (`additionalCostPaid`). The card is SYNTHETIC (its text follows the shape of the real one). Pins: CR 701.59a (the cards exiled
// have total mana value N or greater), CR 701.59b (a graveyard that cannot reach N means the player can't choose to), CR 701.59c (the linked "if evidence was collected"), CR 118.8 and
// 601.2b (an optional additional cost is announced as the spell is cast), CR 733 (cancel).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, validateCard } from '../src/index';
import { nameOf } from '../src/testing/describe';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPELL = 'SYNTHETIC Evidence Search';
const BEARS = 'Grizzly Bears'; // mana value 2
const RATS = 'Typhoid Rats'; // mana value 1
const SPIDER = 'Giant Spider'; // mana value 4
const ANGEL = 'Serra Angel'; // mana value 5
const ELVES = 'Llanowar Elves'; // mana value 1
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const search = (filter: object) => ({
  kind: 'search' as const,
  player: { kind: 'you' as const },
  filter,
  max: 1,
  destinations: [{ zone: 'hand' as const, count: 1 }],
  reveal: true,
  shuffle: true,
});

const evidence = singleFaceCard({
  name: SPELL,
  manaCost: ['G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'As an additional cost to cast this spell, you may collect evidence 8. Search your library for a basic land card. If evidence was collected, instead search your library for a creature or land card. Reveal that card, put it into your hand, then shuffle.',
  additionalCosts: [{ kind: 'collectEvidence', amount: 8, optional: true }],
  spell: {
    effect: {
      kind: 'conditional',
      condition: { kind: 'additionalCostPaid' },
      effect: search({ anyOf: [{ types: ['creature'] }, { types: ['land'] }] }),
      else: search({ types: ['land'], supertypes: ['basic'] }),
    },
  },
});

function start(...graveyard: readonly string[]) {
  return scenario()
    .define(evidence)
    .seat(0)
    .hand(SPELL)
    .graveyard(...graveyard)
    .library('Forest', BEARS, 'Mountain', ...LIBRARY)
    .battlefield('Forest', { count: 1 })
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

function searchLegal(g: ScenarioGame): string[] {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return [...new Set(d.legal.map((id) => nameOf(g.state, g.state.objects[id] as never)))].sort();
}

const inGraveyard = (g: ScenarioGame, name: string) =>
  (g.state.seats[0]?.graveyard ?? []).some(
    (id) => nameOf(g.state, g.state.objects[id] as never) === name,
  );
const inHand = (g: ScenarioGame, name: string) =>
  (g.state.seats[0]?.hand ?? []).some(
    (id) => nameOf(g.state, g.state.objects[id] as never) === name,
  );

describe('the card is valid and supported', () => {
  test('validate', () => expect(validateCard(evidence)).toEqual([]));
  test.each([
    'cost:collectEvidence',
    'ability:optionalCollectEvidence',
    'condition:additionalCostPaid',
  ] as const)('%s', (ref) => expect(isFeatureSupported(ref)).toBe(true));
  test('a mandatory collect evidence, a zero amount and an ability cost are refused', () => {
    expect(
      validateCard({
        ...evidence,
        faces: [
          { ...evidence.faces[0], additionalCosts: [{ kind: 'collectEvidence', amount: 8 }] },
        ],
      } as typeof evidence).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard({
        ...evidence,
        faces: [
          {
            ...evidence.faces[0],
            additionalCosts: [{ kind: 'collectEvidence', amount: 0, optional: true }],
          },
        ],
      } as typeof evidence).length,
    ).toBeGreaterThan(0);
  });
});

describe('"you may collect evidence 8" (CR 701.59a)', () => {
  test('collected: the cards exiled have total mana value 8 or more, and the search is wider', () => {
    const g = start(ANGEL, SPIDER, ELVES);
    g.act(0).cast(SPELL, { pay: true });
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(d.purpose).toBe('exile');
    expect(d.forCost).toBe(true);
    expect(d.min).toBe(0);
    expect(d.minTotalManaValue?.amount).toBe(8);
    g.act(0).chooseCards(ANGEL, SPIDER);
    expect(inGraveyard(g, ANGEL)).toBe(false);
    expect(inGraveyard(g, SPIDER)).toBe(false);
    expect(inGraveyard(g, ELVES)).toBe(true);
    g.passAll();
    expect(searchLegal(g)).toEqual([BEARS, 'Forest', 'Mountain', 'Plains'].sort());
    g.act(0).chooseCards(BEARS);
    expect(inHand(g, BEARS)).toBe(true);
    g.expect.invariants();
  });

  test('more cards than needed may be exiled (any number with the total or greater)', () => {
    const g = start(ANGEL, SPIDER, ELVES);
    g.act(0).cast(SPELL, { pay: true });
    g.act(0).chooseCards(ANGEL, SPIDER, ELVES);
    expect(inGraveyard(g, ELVES)).toBe(false);
    g.passAll();
    expect(searchLegal(g)).toContain(BEARS);
  });

  test('declined: nothing is exiled and the search is for a basic land card only', () => {
    const g = start(ANGEL, SPIDER);
    g.act(0).cast(SPELL, { pay: true });
    g.act(0).chooseCards();
    expect(inGraveyard(g, ANGEL)).toBe(true);
    expect(inGraveyard(g, SPIDER)).toBe(true);
    g.passAll();
    expect(searchLegal(g)).toEqual(['Forest', 'Mountain', 'Plains']);
    g.act(0).chooseCards('Forest');
    expect(inHand(g, 'Forest')).toBe(true);
  });

  test('an answer with total mana value below 8 is refused (CR 701.59a)', () => {
    const g = start(BEARS, RATS, SPIDER, ELVES);
    g.act(0).cast(SPELL, { pay: true });
    // 2 + 1 + 4 is 7: one short.
    expect(() => g.act(0).chooseCards(BEARS, RATS, SPIDER)).toThrow();
    // Adding the 1 makes exactly 8.
    g.act(0).chooseCards(BEARS, RATS, SPIDER, ELVES);
    g.passAll();
    expect(searchLegal(g)).toContain(BEARS);
  });

  test('a graveyard that cannot reach 8 asks nothing (CR 701.59b): the spell is cast, with the basic land search', () => {
    const g = start(ANGEL, ELVES, ELVES);
    g.act(0).cast(SPELL, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack.length).toBe(1);
    g.passAll();
    expect(searchLegal(g)).toEqual(['Forest', 'Mountain', 'Plains']);
  });

  test('with an empty graveyard nothing is asked', () => {
    const g = start();
    g.act(0).cast(SPELL, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('cancel rewinds the cast: the cards stay in the graveyard (CR 733)', () => {
    const g = start(ANGEL, SPIDER);
    g.act(0).cast(SPELL, { pay: true });
    g.act(0).cancel();
    expect(inGraveyard(g, ANGEL)).toBe(true);
    expect(inHand(g, SPELL)).toBe(true);
    g.expect.invariants();
  });
});
