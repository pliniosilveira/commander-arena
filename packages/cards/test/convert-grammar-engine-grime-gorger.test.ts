// Grime Gorger: "Whenever this creature attacks, exile up to one card of each card type from defending player's graveyard. Put a +1/+1 counter on this creature for each card exiled
// this way." The REAL Oracle text (the golden corpus) goes through the grammar with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 205.2a
// (card types; a supertype or a subtype is no card type), CR 608.2d (the controller chooses as the ability resolves, nothing is targeted), CR 508.5 (the defending player is the one the
// creature attacks, with three and four seats too), CR 608.2c ("for each card exiled this way" counts the cards the exile moved), CR 122.1 (+1/+1 counters).
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  getLegalActions,
  type ObjectId,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';

import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, read } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const GORGER = real('Grime Gorger');
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '');
const GOLEM = parsed('SYNTHETIC Golem', 'Artifact Creature — Golem', '', {
  power: '2',
  toughness: '2',
});
const AURA_ISH = parsed('SYNTHETIC Banner', 'Enchantment', '');
const RITUAL = parsed('SYNTHETIC Ritual', 'Sorcery', 'You gain 3 life.');
const LEGEND = parsed('SYNTHETIC Legend', 'Legendary Creature — Elf Warrior', '', {
  power: '1',
  toughness: '1',
});
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 8 }, () => 'Island');
const COUNTER = '+1/+1';

const CARDS = [TRINKET, GOLEM, AURA_ISH, RITUAL, LEGEND];

type Yard = readonly (readonly [string, string])[];

/** Two seats: seat 0 attacks seat 1, whose graveyard is `yard` ([card, label] pairs). */
const duel = (yard: Yard) => {
  let b = scenario();
  for (const c of CARDS) b = b.define(c);
  let s = b
    .define(GORGER)
    .seat(0)
    .library(...FILLER)
    .battlefield(GORGER.name)
    .seat(1)
    .library(...FILLER);
  for (const [name, label] of yard) s = s.graveyard(name, { label });
  const g = s.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: GORGER.name }]);
  g.passAll();
  return g;
};

const offered = (g: ReturnType<typeof duel>): readonly ObjectId[] => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error('expected the choice of cards');
  return d.legal;
};

describe('Grime Gorger: the lowering', () => {
  test('the card is valid', () => {
    expect(validateCard(GORGER)).toEqual([]);
  });

  test('a move into exile of cards of the defending player’s graveyard, one per card type, then counters for the cards moved', () => {
    const trigger = GORGER.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'graveyard', controller: 'you' },
            anyNumber: true,
            optional: true,
            onePerCardType: true,
            fromGraveyardOf: { kind: 'defendingPlayer' },
          },
          to: 'exile',
        },
        {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: COUNTER,
          count: { kind: 'movedCount' },
        },
      ],
    });
  });
});

describe('Grime Gorger: played', () => {
  test('one card of each type present is exiled and a counter comes for each (CR 205.2a, 608.2c)', () => {
    const g = duel([
      [BEARS, 'creature'],
      [BOLT, 'instant'],
      [TRINKET.name, 'artifact'],
      [RITUAL.name, 'sorcery'],
      [AURA_ISH.name, 'enchantment'],
      ['Island', 'land'],
    ]);
    g.act(0).chooseCards('creature', 'instant', 'artifact', 'sorcery', 'enchantment', 'land');
    for (const label of ['creature', 'instant', 'artifact', 'sorcery', 'enchantment', 'land']) {
      expect(g.object(label).zone, label).toBe('exile');
    }
    g.expect.counters(GORGER.name, { [COUNTER]: 6 });
    g.expect.invariants();
  });

  test('with several cards of one type, only one of them can be exiled (up to one of each type)', () => {
    const g = duel([
      [BEARS, 'bears1'],
      [BEARS, 'bears2'],
      [BOLT, 'bolt'],
    ]);
    // Two creature cards together are not a legal answer: the engine refuses it.
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the choice of cards');
    expect(d.min).toBe(0);
    expect(() => g.act(0).chooseCards('bears1', 'bears2')).toThrow();
    g.act(0).chooseCards('bears2', 'bolt');
    expect(g.object('bears2').zone).toBe('exile');
    expect(g.object('bolt').zone).toBe('exile');
    expect(g.object('bears1').zone).toBe('graveyard');
    g.expect.counters(GORGER.name, { [COUNTER]: 2 });
  });

  test('the legal actions list sets with no card type twice', () => {
    const g = duel([
      [BEARS, 'bears1'],
      [BEARS, 'bears2'],
      [BOLT, 'bolt'],
    ]);
    const actions = getLegalActions(g.state, 0).filter((a) => a.kind === 'chooseCards');
    expect(actions.length).toBeGreaterThan(1);
    for (const a of actions) {
      if (a.kind !== 'chooseCards') continue;
      const labels = ['bears1', 'bears2'].filter((l) => a.objects.includes(g.object(l).id));
      expect(labels.length).toBeLessThanOrEqual(1);
    }
    expect(actions.some((a) => a.kind === 'chooseCards' && a.objects.length === 2)).toBe(true);
  });

  test('an artifact creature card uses up both the artifact and the creature type, and counts once (CR 205.2a)', () => {
    const g = duel([
      [GOLEM.name, 'golem'],
      [TRINKET.name, 'trinket'],
      [BEARS, 'bears'],
      [BOLT, 'bolt'],
    ]);
    expect(offered(g)).toHaveLength(4);
    // The Golem is an artifact and a creature: it cannot be exiled with another artifact or creature card.
    expect(() => g.act(0).chooseCards('golem', 'trinket')).toThrow();
    expect(() => g.act(0).chooseCards('golem', 'bears')).toThrow();
    g.act(0).chooseCards('golem', 'bolt');
    expect(g.object('golem').zone).toBe('exile');
    expect(g.object('bolt').zone).toBe('exile');
    expect(g.object('trinket').zone).toBe('graveyard');
    g.expect.counters(GORGER.name, { [COUNTER]: 2 });
  });

  test('a supertype or a subtype is no card type: a legendary creature card is only a creature card', () => {
    const g = duel([
      [LEGEND.name, 'legend'],
      [BEARS, 'bears'],
    ]);
    expect(() => g.act(0).chooseCards('legend', 'bears')).toThrow();
    g.act(0).chooseCards('legend');
    g.expect.counters(GORGER.name, { [COUNTER]: 1 });
  });

  test('choosing nothing exiles nothing and puts no counter', () => {
    const g = duel([[BEARS, 'bears']]);
    g.act(0).chooseCards();
    expect(g.object('bears').zone).toBe('graveyard');
    g.expect.counters(GORGER.name, {});
  });

  test('an empty graveyard asks nothing and gives no counter', () => {
    const g = duel([]);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.counters(GORGER.name, {});
    g.expect.invariants();
  });
});

describe('Grime Gorger: the defending player’s graveyard only (CR 508.5)', () => {
  const table = (seats: 3 | 4, attacked: number) => {
    let b = scenario({ seats });
    for (const c of CARDS) b = b.define(c);
    let s = b
      .define(GORGER)
      .seat(0)
      .library(...FILLER)
      .battlefield(GORGER.name)
      .graveyard(BEARS, { label: 'mine' });
    for (let seat = 1; seat < seats; seat += 1) {
      s = s
        .seat(seat)
        .library(...FILLER)
        .graveyard(BEARS, { label: `bears${seat}` })
        .graveyard(BOLT, { label: `bolt${seat}` });
    }
    const g = s.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: GORGER.name, target: { player: attacked } }]);
    g.passAll();
    return g;
  };

  test.each([
    [3, 2],
    [4, 2],
    [4, 3],
    [4, 1],
  ] as const)(
    '%i seats, seat 0 attacks seat %i: only that graveyard is offered',
    (seats, attacked) => {
      const g = table(seats, attacked);
      expect([...offered(g)].sort()).toEqual(
        [g.object(`bears${attacked}`).id, g.object(`bolt${attacked}`).id].sort(),
      );
      g.act(0).chooseCards({ name: BEARS, seat: attacked }, { name: BOLT, seat: attacked });
      g.expect.counters(GORGER.name, { [COUNTER]: 2 });
      for (let seat = 1; seat < seats; seat += 1) {
        const zone = seat === attacked ? 'exile' : 'graveyard';
        expect(g.object(`bears${seat}`).zone).toBe(zone);
        expect(g.object(`bolt${seat}`).zone).toBe(zone);
      }
      expect(g.object('mine').zone).toBe('graveyard');
      g.expect.invariants();
    },
  );
});

describe('near misses are not read (never guessed)', () => {
  test.each([
    "Whenever this creature attacks, exile one card of each card type from defending player's graveyard. Put a +1/+1 counter on this creature for each card exiled this way.",
    'Whenever this creature attacks, exile up to one card of each card type from your graveyard. Put a +1/+1 counter on this creature for each card exiled this way.',
    "Whenever this creature attacks, exile up to one card of each color from defending player's graveyard. Put a +1/+1 counter on this creature for each card exiled this way.",
    "Whenever this creature dies, exile up to one card of each card type from defending player's graveyard. Put a +1/+1 counter on this creature for each card exiled this way.",
    'Whenever this creature attacks, put a +1/+1 counter on this creature for each card exiled this way.',
    'Whenever this creature attacks, draw a card. Put a +1/+1 counter on this creature for each card exiled this way.',
  ])('%s', (line) => {
    expect(read(line, 'creature').unparsed).not.toEqual([]);
    expect(dropped(line, 'creature')).toBeDefined();
  });
});
