// Group E2 of the Mishra deck. SYNTHETIC cards: the Oracle text of the two cards is written here (they are not in the golden corpus yet), as cards with no override. Pins: CR 701.13 (exile),
// CR 707.12 (a copy of a card, cast), CR 608.2g (cast during resolution, free), CR 118.9 (without paying its mana cost).
import type { ChooseCardsDecision } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

/** The decision a scenario game is waiting on, which must be a choice of cards. */
function chooseCardsDecision(g: { state: { pending?: { kind: string } | null } }) {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return d as ChooseCardsDecision;
}

function synthetic(
  name: string,
  typeLine: string,
  manaCost: string,
  oracleText: string,
  stats: { power?: string; toughness?: string } = {},
) {
  const card: GoldenCard = {
    oracleId: `synthetic-${name}`,
    name,
    layout: 'normal',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power: stats.power ?? null,
        toughness: stats.toughness ?? null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'SYNTHETIC',
    acceptance: true,
  } as unknown as GoldenCard;
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
}

const CRUCIBLE_TEXT =
  'At the beginning of your end step, mill two cards, then exile a nonland card at random from your graveyard. Copy it. You may cast the copy without paying its mana cost.';

describe('SYNTHETIC Wondrous Crucible: mill two, exile a nonland card at random, cast its copy free', () => {
  const imported = synthetic('SYNTHETIC Wondrous Crucible', 'Artifact', '{3}', CRUCIBLE_TEXT);

  test('reads as supported', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });

  test('a near miss is not read: the copy is not cast, or a land may be picked', () => {
    const noCast = synthetic(
      'SYNTHETIC Crucible Two',
      'Artifact',
      '{3}',
      CRUCIBLE_TEXT.replace(' You may cast the copy without paying its mana cost.', ''),
    );
    expect(noCast.support.status).not.toBe('supported');
    const anyCard = synthetic(
      'SYNTHETIC Crucible Three',
      'Artifact',
      '{3}',
      CRUCIBLE_TEXT.replace('a nonland card', 'a card'),
    );
    expect(anyCard.support.status).not.toBe('supported');
  });

  function endStep() {
    const def = imported.definition;
    const g = scenario()
      .define(def)
      .seat(0)
      .battlefield(def.name)
      .graveyard('Island')
      .graveyard('Grizzly Bears')
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island', 'Island')
      .at('postcombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('end');
    g.passAll();
    return g;
  }

  test('at the end step: two cards are milled, the only nonland card is exiled and its copy cast free', () => {
    const g = endStep();
    const d = chooseCardsDecision(g);
    expect(d).toMatchObject({ seat: 0, purpose: 'cast', zone: 'exile' });
    expect(g.state.objects[d.legal[0] as `o${number}`]?.cardCopy).toBe(true);
    g.act(0).chooseCards(d.legal[0] as string);
    g.passAll();
    // The milled cards and the Island are in the graveyard; the card stays exiled; the copy became a creature.
    expect(g.find({ name: 'Island', zone: 'graveyard', seat: 0 }).length).toBe(3);
    expect(
      g.find({ name: 'Grizzly Bears', zone: 'exile', seat: 0 }).filter((o) => o.card !== null),
    ).toHaveLength(1);
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('the copy may be left uncast: it ceases to exist and the card stays exiled', () => {
    const g = endStep();
    g.act(0).chooseCards();
    expect(g.find({ name: 'Grizzly Bears', zone: 'exile', seat: 0 })).toHaveLength(1);
    expect(Object.values(g.state.objects).filter((o) => o.cardCopy === true)).toHaveLength(0);
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 })).toHaveLength(0);
  });

  test('a graveyard of lands only: nothing is exiled and nothing is offered', () => {
    const def = imported.definition;
    const g = scenario()
      .define(def)
      .seat(0)
      .battlefield(def.name)
      .graveyard('Island')
      .library('Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island', 'Island')
      .at('postcombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('end');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(0);
  });
});

const VAT_TEXT =
  '{1}, {T}, Sacrifice another artifact: Reveal the top eight cards of your library. Put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact\u2019s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order.';

describe('SYNTHETIC Smelting Vat: reveal eight, put up to two noncreature artifacts with total mana value at most the sacrificed one\u2019s', () => {
  const imported = synthetic('SYNTHETIC Smelting Vat', 'Artifact', '{2}', VAT_TEXT);

  test('reads as supported', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });

  test('near misses are not read: any artifact, a limit on each card, the hand', () => {
    for (const text of [
      VAT_TEXT.replace('noncreature artifact', 'artifact'),
      VAT_TEXT.replace('with total mana value', 'with mana value'),
      VAT_TEXT.replace('onto the battlefield', 'into your hand'),
    ]) {
      const card = synthetic('SYNTHETIC Smelting Vat Two', 'Artifact', '{2}', text);
      expect(card.support.status).not.toBe('supported');
    }
  });

  const artifact = (name: string, cost: string, creature = false) =>
    synthetic(
      name,
      creature ? 'Artifact Creature \u2014 Golem' : 'Artifact',
      cost,
      '',
      creature ? { power: '1', toughness: '1' } : {},
    ).definition;
  const A1 = artifact('SYNTHETIC Vat Trinket One', '{1}');
  const A2 = artifact('SYNTHETIC Vat Trinket Two', '{2}');
  const A2B = artifact('SYNTHETIC Vat Trinket Two B', '{2}');
  const A3 = artifact('SYNTHETIC Vat Trinket Three', '{3}');
  const A0 = artifact('SYNTHETIC Vat Trinket Zero', '{0}');
  const CREATURE = artifact('SYNTHETIC Vat Golem', '{1}', true);

  const A9 = artifact('SYNTHETIC Vat Trinket Nine', '{9}');
  function vat(sacrifice: typeof A3) {
    const def = imported.definition;
    return scenario()
      .define(def)
      .define(A1)
      .define(A2)
      .define(A2B)
      .define(A3)
      .define(A0)
      .define(A9)
      .define(CREATURE)
      .seat(0)
      .battlefield(def.name)
      .battlefield(sacrifice.name)
      .battlefield('Plains')
      .library(
        A1.name,
        A2.name,
        A2B.name,
        CREATURE.name,
        A0.name,
        'Island',
        'Island',
        'Island',
        'Island',
      )
      .seat(1)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  /** Activates the Vat (paying) with `sacrifice` the only other artifact, and lets the ability resolve to the choice. */
  function toChoice(sacrifice: typeof A3) {
    const g = vat(sacrifice);
    g.act(0).activate('SYNTHETIC Smelting Vat', { pay: true });
    g.passAll();
    return g;
  }
  const inLibrary = (g: ReturnType<typeof vat>, name: string) =>
    g.find({ name, zone: 'library', seat: 0 }).map((o) => o.id);

  test('sacrificing a mana value 3 artifact: the choice is of the noncreature artifacts, total mana value 3, at most two', () => {
    const g = toChoice(A3);
    const d = chooseCardsDecision(g);
    expect(d).toMatchObject({ seat: 0, purpose: 'lookTake', max: 2, totalManaValue: { limit: 3 } });
    expect([...d.legal].sort()).toEqual(
      [A0, A1, A2, A2B].flatMap((c) => inLibrary(g, c.name)).sort(),
    );
    // A creature artifact and the lands are revealed but cannot be taken; the sacrificed artifact is gone.
    expect(g.find({ name: A3.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    // Two cards of total mana value 4 are refused; 1 + 2 is taken.
    expect(() => g.act(0).chooseCards(A2.name, A2B.name)).toThrow();
    g.act(0).chooseCards(A1.name, A2.name);
    expect(g.find({ name: A1.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: A2.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    // The rest of the eight revealed cards went to the bottom of the library.
    expect(g.find({ name: A2B.name, zone: 'library', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: CREATURE.name, zone: 'library', seat: 0 })).toHaveLength(1);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'library' && o.owner === 0),
    ).toHaveLength(7);
    g.expect.invariants();
  });

  test('at most two cards, even when more would fit under the total', () => {
    const g = toChoice(A9);
    const d = chooseCardsDecision(g);
    expect(d.max).toBe(2);
    expect(() => g.act(0).chooseCards(A1.name, A2.name, A2B.name)).toThrow();
  });

  test('sacrificing a mana value 0 artifact: only cards of mana value 0 fit under the total', () => {
    const g = toChoice(A0);
    const d = chooseCardsDecision(g);
    expect(d.totalManaValue?.limit).toBe(0);
    g.expect.invariants();
    expect(() => g.act(0).chooseCards(A1.name)).toThrow();
    g.act(0).chooseCards(A0.name);
    expect(g.find({ name: A0.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});
