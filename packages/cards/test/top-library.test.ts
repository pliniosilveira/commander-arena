// Demonic Consultation, Tainted Pact, Agadeem's Awakening // Agadeem, the Undercrypt and Tibalt's Trickery: the REAL Oracle texts (golden.jsonl) go through the grammar with no
// override and are played through applyAction. Pins: CR 201.4, 401.4, 701.13, 701.20a (the reveal until the chosen name), CR 201.2 and 608.2d (the loop of Tainted Pact), CR 601.2b-c, 202.3 and 608.2b and the
// rulings of Agadeem's Awakening (X is announced first; one target of each mana value up to X).
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId, PendingDecision } from '@commander-arena/engine';
import { applyAction, legalActionsForDecision, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const CONSULT = real('Demonic Consultation');
const PACT = real('Tainted Pact');
const AWAKENING = real("Agadeem's Awakening // Agadeem, the Undercrypt");
const TRICKERY = real("Tibalt's Trickery");

const names = (g: ScenarioGame, ids: readonly ObjectId[]): string[] =>
  ids.map((id) => {
    const held = g.state.objects[id]?.card;
    const card = held === undefined || held === null ? undefined : g.state.cards[held];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });
const zone = (g: ScenarioGame, seat: number, z: 'library' | 'hand' | 'graveyard'): string[] =>
  names(g, g.state.seats[seat]?.[z] ?? []);
const exiled = (g: ScenarioGame): string[] => names(g, g.state.exile);

describe('Demonic Consultation', () => {
  const SIX = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];
  const game = (...rest: string[]) =>
    scenario({ seats: 3 })
      .define(CONSULT)
      .seat(0)
      .battlefield('Swamp')
      .hand(CONSULT.name)
      .library(...SIX, ...rest)
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();
  const castAndName = (g: ScenarioGame, name: string) => {
    g.act(0).cast(CONSULT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption(name);
  };

  test('exiles six, reveals until the named card, takes it and exiles the rest revealed', () => {
    const g = game('Mountain', 'Forest', 'Island', 'Grizzly Bears');
    castAndName(g, 'Island');
    expect(zone(g, 0, 'hand')).toEqual(['Island']);
    expect(exiled(g)).toEqual([...SIX, 'Mountain', 'Forest']);
    expect(zone(g, 0, 'library')).toEqual(['Grizzly Bears']);
  });

  test('a name that is not found exiles the whole library', () => {
    const g = game('Mountain', 'Forest');
    castAndName(g, 'Black Lotus');
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(zone(g, 0, 'library')).toEqual([]);
    expect(exiled(g)).toHaveLength(8);
    expect(g.state.seats[1]?.library).toHaveLength(1);
  });

  test('the named card among the top six is exiled with them', () => {
    const g = game('Forest');
    castAndName(g, 'Plains');
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(exiled(g)).toHaveLength(7);
  });
});

describe('Tainted Pact', () => {
  const game = (...library: string[]) => {
    const g = scenario({ seats: 3 })
      .define(PACT)
      .seat(0)
      .battlefield('Swamp', 'Swamp')
      .hand(PACT.name)
      .library(...library)
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .build();
    g.act(0).cast(PACT.name, { pay: true });
    g.passAll();
    return g;
  };

  test('declining exiles the next card; accepting takes it and ends the loop', () => {
    const g = game('Plains', 'Island', 'Forest', 'Mountain');
    g.act(0).decline();
    g.act(0).accept();
    expect(zone(g, 0, 'hand')).toEqual(['Island']);
    expect(exiled(g)).toEqual(['Plains']);
    expect(zone(g, 0, 'library')).toEqual(['Forest', 'Mountain']);
  });

  test('a second card with a name already exiled ends it, and nothing is taken', () => {
    const g = game('Plains', 'Island', 'Plains', 'Mountain');
    g.act(0).decline();
    g.act(0).decline();
    expect(zone(g, 0, 'hand')).toEqual([]);
    expect(exiled(g)).toEqual(['Plains', 'Island', 'Plains']);
    expect(zone(g, 0, 'library')).toEqual(['Mountain']);
  });

  test('an empty library ends it, and nobody loses for that', () => {
    const g = game('Plains');
    g.act(0).decline();
    expect(exiled(g)).toEqual(['Plains']);
    expect(g.state.seats[0]?.hasLost).toBe(false);
    expect(g.state.resolution).toBeNull();
  });
});

const creature = (name: string, mana: number): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: [String(mana)],
      supertypes: [],
      types: ['creature'],
      subtypes: [],
      colors: [],
      power: 1,
      toughness: 1,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});
const ZERO = creature('SYNTHETIC Zero', 0);
const ONE = creature('SYNTHETIC One', 1);
const TWO = creature('SYNTHETIC Two', 2);
const FOUR = creature('SYNTHETIC Four', 4);

describe("Agadeem's Awakening", () => {
  const GRAVE = [ZERO.name, ONE.name, TWO.name, TWO.name, FOUR.name];
  const game = () => {
    const g = scenario({ seats: 3 })
      .define(AWAKENING)
      .define(ZERO)
      .define(ONE)
      .define(TWO)
      .define(FOUR)
      .seat(0)
      .battlefield(...Array.from({ length: 8 }, () => 'Swamp'))
      .hand(AWAKENING.name)
      .graveyard(...GRAVE, 'Lightning Bolt')
      .seat(1)
      .graveyard(TWO.name)
      .seat(2)
      .build();
    return g;
  };
  const ask = (x: number) => {
    const g = game();
    g.act(0).cast(AWAKENING.name).x(x);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    const spec = d.specs[0];
    if (spec === undefined) throw new Error('no slot');
    const pick = (ids: readonly ObjectId[]) => ({
      kind: 'chooseTargets' as const,
      targets: spec.legal.filter((t) => t.kind === 'object' && ids.includes(t.id)),
    });
    const ids = spec.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : []));
    return { g, d, spec, ids, pick };
  };

  test('only its own creature cards with mana value X or less, at most one of each value', () => {
    const { g, spec, ids } = ask(3);
    expect(names(g, ids)).toEqual([ZERO.name, ONE.name, TWO.name, TWO.name]);
    expect(spec.max).toBe(3);
  });

  test('two cards of one mana value are refused and never listed', () => {
    const { g, d, ids, pick } = ask(3);
    const bears = ids.filter((id) => names(g, [id])[0] === TWO.name);
    expect(applyAction(g.state, 0, pick(bears)).ok).toBe(false);
    const listed = legalActionsForDecision(d).filter((a) => a.kind === 'chooseTargets');
    expect(listed.length).toBeGreaterThan(1);
    for (const action of listed) expect(applyAction(g.state, 0, action).ok).toBe(true);
  });

  test('the chosen cards return together under the control of the caster', () => {
    const { g, ids, pick } = ask(4);
    const chosen = ids.filter((_, i) => i !== 3);
    g.choose(0, pick(chosen));
    const payment = legalActionsForDecision(g.state.pending as PendingDecision).find(
      (a) => a.kind !== 'cancel',
    );
    if (payment === undefined) throw new Error('no payment');
    g.choose(0, payment);
    g.passAll();
    const mine = g.state.battlefield.filter((id) => g.state.objects[id]?.owner === 0);
    expect(
      names(g, mine)
        .filter((n) => n !== 'Swamp')
        .sort(),
    ).toEqual([ZERO.name, ONE.name, TWO.name, FOUR.name].sort());
    expect(zone(g, 0, 'graveyard')).toContain(TWO.name);
  });

  test('with X 0 only a card of mana value 0', () => {
    const { g, ids } = ask(0);
    expect(names(g, ids)).toEqual([ZERO.name]);
  });

  test('the land face enters tapped unless its controller pays 3 life', () => {
    const g = game();
    g.act(0).playLand(AWAKENING.name, { face: 1 });
    g.act(0).accept();
    expect(g.state.seats[0]?.life).toBe(37);
  });
});

const BOLT: CardDefinition = {
  ...creature('SYNTHETIC Zap', 1),
  faces: creature('SYNTHETIC Zap', 1).faces.map((f) => ({
    ...f,
    types: ['instant'],
    power: null,
    toughness: null,
    spell: { targets: [], effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  })),
};
const UNCOUNTERABLE = { name: 'SYNTHETIC Stubborn Insight' };

describe("Tibalt's Trickery", () => {
  // Seat 1 casts a spell, seat 0 answers it. The library of seat 1: three cards the random mill (1 to 3) may take, then a land, a card of the same name and the one that may be cast.
  const game = (seed: number, spell: { readonly name: string }, library: string[]) => {
    const g = scenario({ seats: 3 })
      .seed(seed)
      .define(TRICKERY)
      .define(BOLT)
      .define(ONE)
      .seat(0)
      .battlefield('Mountain', 'Mountain')
      .hand(TRICKERY.name)
      .seat(1)
      .battlefield('Mountain', 'Forest')
      .hand(spell.name)
      .library(...library)
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(spell.name, { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    const target = g.state.stack[0];
    if (target === undefined) throw new Error('nothing to counter');
    g.act(0).cast(TRICKERY.name).targets([target]);
    const d = g.state.pending;
    if (d?.kind === 'payMana') {
      const payment = legalActionsForDecision(d).find((a) => a.kind !== 'cancel');
      if (payment !== undefined) g.choose(0, payment);
    }
    g.passAll();
    return g;
  };
  const LIBRARY = ['Forest', 'Forest', 'Forest', 'Island', BOLT.name, ONE.name, 'Swamp'];
  const chosen = (g: ScenarioGame): number => {
    const e = g.events.find((ev) => ev.kind === 'optionChosen' && ev.purpose === 'randomNumber');
    return e?.kind === 'optionChosen' ? Number(e.option) : 0;
  };

  test('counters, mills at random, and only the first other-named nonland card is offered', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = game(seed, BOLT, LIBRARY);
      const n = chosen(g);
      seen.add(n);
      const d = g.state.pending;
      if (d?.kind !== 'chooseCards') throw new Error(`expected a cast offer, got ${d?.kind}`);
      expect(d.seat).toBe(1);
      expect(zone(g, 1, 'graveyard')).toEqual([BOLT.name, ...LIBRARY.slice(0, n)]);
      expect(names(g, d.legal)).toEqual([ONE.name]);
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  test('that player casts it and puts the other exiled cards on the bottom', () => {
    const g = game(3, BOLT, LIBRARY);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a cast offer');
    g.choose(1, { kind: 'chooseCards', objects: [...d.legal] });
    g.passAll();
    expect(names(g, g.state.battlefield)).toContain(ONE.name);
    expect(exiled(g)).toEqual([]);
    expect(zone(g, 1, 'library')).toHaveLength(LIBRARY.length - chosen(g) - 1);
  });

  test('declining puts every exiled card on the bottom', () => {
    const g = game(3, BOLT, LIBRARY);
    g.choose(1, { kind: 'chooseCards', objects: [] });
    expect(exiled(g)).toEqual([]);
    expect(zone(g, 1, 'library')).toHaveLength(LIBRARY.length - chosen(g));
  });

  test('a spell that cannot be countered stays, the rest still happens', () => {
    const g = game(5, UNCOUNTERABLE, LIBRARY);
    expect(chosen(g)).toBeGreaterThan(0);
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(g.state.stack.length).toBeGreaterThan(0);
  });

  test('with no other nonland card the whole library is exiled and comes back', () => {
    const g = game(2, BOLT, ['Forest', 'Forest', 'Forest', BOLT.name, BOLT.name]);
    expect(g.state.pending?.kind).toBe('priority');
    expect(exiled(g)).toEqual([]);
    expect(zone(g, 1, 'library')).toHaveLength(5 - chosen(g));
  });
});
