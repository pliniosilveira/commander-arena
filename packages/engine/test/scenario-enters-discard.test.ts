// "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard." (Mox Diamond
// shape, CR 614.1a, 614.12, 701.9, 400.3): the controller chooses before the permanent is on the battlefield. Pins: a land card discarded lets it enter (and is a discard: the event, the
// graveyard), choosing none puts it into its owner's graveyard, with no land in the hand nothing is asked and it goes to the graveyard, a nonland card is not a choice, and a permanent
// put onto the battlefield by an effect asks too. Cards: SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const MOX = 'SYNTHETIC Discard Mox';
const mox = (types: CardDefinition['faces'][number]['types'] = ['artifact']): CardDefinition =>
  singleFace({
    name: MOX,
    manaCost: ['0'],
    types,
    colors: [],
    colorIdentity: [],
    oracleText:
      "If this artifact would enter, you may discard a land card instead. If you do, put this artifact onto the battlefield. If you don't, put it into its owner's graveyard.",
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersDiscard', filter: { types: ['land'] } },
      },
    ],
  });

// "Return target artifact card from your graveyard to the battlefield." style effect: a permanent that an effect puts onto the battlefield asks as well.
const RAISE = 'SYNTHETIC Mox Raise';
const raise = singleFace({
  name: RAISE,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Put target card from your graveyard onto the battlefield.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } } }],
    effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'battlefield' },
  },
});

const table = (hand: readonly string[]) =>
  scenario({ seats: 2 })
    .define(mox())
    .define(raise)
    .seat(0)
    .hand(MOX, ...hand)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the card is valid', () => {
  test('a permanent that is not a land', () => {
    expect(validateCard(mox()).map((i) => i.message)).toEqual([]);
    expect(validateCard(mox(['land'])).length).toBeGreaterThan(0);
  });
  test('the filter names no zone, controller or owner', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad Mox',
      manaCost: ['0'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'x',
      abilities: [
        {
          kind: 'replacement',
          replacement: { kind: 'asEntersDiscard', filter: { types: ['land'], zone: 'hand' } },
        },
      ],
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('you may discard a land card instead (CR 614.12, 701.9)', () => {
  test('discarding a land lets the artifact enter', () => {
    const g = table(['Forest', 'Island']);
    g.act(0).cast(MOX, { pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.purpose).toBe('entersDiscard');
    expect(d.min).toBe(0);
    expect(d.max).toBe(1);
    expect(d.legal).toHaveLength(2);
    g.act(0).chooseCards({ name: 'Forest', zone: 'hand', seat: 0 });
    g.expect.zone(MOX, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('choosing none puts it into its owner graveyard and discards nothing', () => {
    const g = table(['Forest']);
    g.act(0).cast(MOX, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(MOX, 'graveyard', { seat: 0 });
    g.expect.zone('Forest', 'hand', { seat: 0 });
  });

  test('with no land card to discard nothing is asked and it goes to the graveyard', () => {
    const g = table(['Grizzly Bears']);
    g.act(0).cast(MOX, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(MOX, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('a card that is not a land is not a choice', () => {
    const g = table(['Forest', 'Grizzly Bears']);
    g.act(0).cast(MOX, { pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).legal).toEqual([g.id({ name: 'Forest', zone: 'hand' })]);
  });

  test('a permanent put onto the battlefield by an effect asks too', () => {
    const g = scenario({ seats: 2 })
      .define(mox())
      .define(raise)
      .seat(0)
      .hand(RAISE, 'Forest')
      .graveyard(MOX)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RAISE, { targets: [{ name: MOX, zone: 'graveyard' }], pay: true });
    g.passAll();
    expect(chooseCardsDecision(g).purpose).toBe('entersDiscard');
    g.act(0).chooseCards('Forest');
    g.expect.zone(MOX, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });
});
