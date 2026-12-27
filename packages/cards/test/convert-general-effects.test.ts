// General wordings of effects that were read in one narrow form only: a change of type, colour or power and toughness with any duration (CR 611.2a), "becomes a [type]
// creature" (CR 205.1a, 205.1b), numbers of extra turns (CR 500.7), "Otherwise" after a revealed card (CR 608.2c), dividing counters (CR 601.2d) and "they" or "those
// creatures" (CR 608.2c). Every card here is SYNTHETIC: a made-up name with made-up text.
import { type CardDefinition, type Effect, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  DEFAULT_RULES,
  DEFAULT_SPELL_RULES,
  fromGoldenCard,
  importCard,
  parseFaceText,
} from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const parse = (text: string) =>
  parseFaceText(
    text,
    { name: 'SYNTHETIC Card', legendary: false },
    0,
    DEFAULT_RULES,
    DEFAULT_SPELL_RULES,
    ['instant'],
    [],
  );

const flat = (effect: Effect | undefined): readonly Effect[] =>
  effect === undefined ? [] : effect.kind === 'sequence' ? effect.effects.flatMap(flat) : [effect];

/** The effects of a SYNTHETIC instant with this text, which must be read in full. */
function effects(text: string): readonly unknown[] {
  const parsed = parse(text);
  expect(parsed.unparsed).toEqual([]);
  return flat(parsed.spell?.effect);
}

const unread = (text: string) => expect(parse(text).unparsed).not.toEqual([]);

const kinds = (text: string) =>
  effects(text).map((e) => {
    const { kind, duration } = e as { kind: string; duration?: string };
    return duration === undefined ? kind : `${kind}:${duration}`;
  });

function spell(name: string, oracleText: string): CardDefinition {
  const imported = importCard(
    fromGoldenCard({
      oracleId: null,
      name,
      layout: 'normal',
      colorIdentity: [],
      edhrecRank: null,
      faces: [
        {
          name,
          manaCost: '{0}',
          typeLine: 'Instant',
          oracleText,
          power: null,
          toughness: null,
          loyalty: null,
          defense: null,
          colors: [],
        },
      ],
      source: 'SYNTHETIC',
    }),
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.unparsed).toEqual([]);
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
}

const BEARS = 'Grizzly Bears';

describe('a change with no duration lasts for good (CR 611.2a)', () => {
  test.each([
    ['Target creature becomes a blue Frog.', ['setTypes:permanent', 'setColors:permanent']],
    [
      'Target creature becomes a blue Frog with base power and toughness 1/1.',
      ['setTypes:permanent', 'setColors:permanent', 'setPt:permanent'],
    ],
    ['Target creature becomes black.', ['setColors:permanent']],
    ['Target creature has base power and toughness 1/1.', ['setPt:permanent']],
    ['Target creature loses all abilities.', ['loseAllAbilities:permanent']],
    [
      'Target creature loses all abilities and becomes a Frog.',
      ['loseAllAbilities:permanent', 'setTypes:permanent'],
    ],
    [
      'Target creature loses all abilities and has base power and toughness 1/1.',
      ['loseAllAbilities:permanent', 'setPt:permanent'],
    ],
  ])('%s', (text, expected) => {
    expect(kinds(text)).toEqual(expected);
  });

  test('the game keeps the change past the end of the turn', () => {
    const card = spell(
      'SYNTHETIC Hex',
      'Target creature becomes a blue Frog with base power and toughness 1/1.',
    );
    const g = scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield(BEARS)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .build();
    g.act(0).cast(card.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('upkeep');
    g.expect.pt(BEARS, 1, 1);
    g.expect.derived(BEARS, { colors: ['U'], subtypes: ['Frog'] });
  });
});

describe('"until your next turn" (CR 611.2a, 500.1)', () => {
  test.each([
    'Target creature loses all abilities until your next turn.',
    'Until your next turn, target creature loses all abilities and has base power and toughness 1/1.',
    'Target creature becomes a blue Frog until your next turn.',
    'Until your next turn, target creature becomes a blue Frog with base power and toughness 1/1.',
    'Target creature has base power and toughness 1/1 until your next turn.',
  ])('%s', (text) => {
    for (const kind of kinds(text)) expect(kind).toMatch(/:untilYourNextTurn$/u);
  });

  test('a colour lasts through the opponent turn and ends as yours begins', () => {
    const card = spell('SYNTHETIC Dye', 'Target creature becomes blue until your next turn.');
    const g = scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .battlefield(BEARS)
      .library('Island', 'Island', 'Island')
      .seat(1)
      .library('Island', 'Island', 'Island')
      .build();
    g.act(0).cast(card.name, { targets: [BEARS], pay: true });
    g.passAll();
    // The opponent's turn, then the caster's own.
    g.advanceTo('upkeep');
    g.expect.derived(BEARS, { colors: ['U'] });
    g.advanceTo('draw');
    g.advanceTo('upkeep');
    g.expect.derived(BEARS, { colors: ['G'] });
  });
});

describe('a group (CR 611.2c)', () => {
  test.each([
    'Creatures you control become blue until end of turn.',
    'Creatures you control become 4/4 Angel creatures in addition to their other types until end of turn.',
    'Each creature loses all abilities and becomes a Frog with base power and toughness 1/1 until end of turn.',
    'All creatures lose all abilities and have base power and toughness 1/1 until end of turn.',
    'Creatures target player controls lose all abilities until end of turn.',
    'Each artifact you control becomes an artifact creature until end of turn.',
  ])('%s', (text) => {
    expect(effects(text).length).toBeGreaterThan(0);
  });

  test('with no duration a group is not read', () => {
    unread('Creatures you control become blue.');
    unread('All creatures lose all abilities.');
  });
});

describe('"becomes a [type] creature" (CR 205.1a, 205.1b)', () => {
  const types = (text: string) =>
    effects(text).filter((e) => (e as { kind: string }).kind !== 'setPt');

  test('a creature type and "creature" replaces the card types', () => {
    expect(types('Target creature becomes a Frog creature until end of turn.')).toEqual([
      expect.objectContaining({ kind: 'setTypes', subtypes: ['Frog'], types: ['creature'] }),
    ]);
    expect(kinds('Target creature becomes a green Elk creature until end of turn.')).toEqual([
      'setTypes:untilEndOfTurn',
      'setColors:untilEndOfTurn',
    ]);
  });

  test('numbers, a colour and a creature type', () => {
    expect(kinds('~ becomes a 3/3 green Elemental creature until end of turn.')).toEqual([
      'setTypes:untilEndOfTurn',
      'setColors:untilEndOfTurn',
      'setPt:untilEndOfTurn',
    ]);
    expect(kinds('Target artifact becomes a 4/4 artifact creature until end of turn.')).toEqual([
      'setTypes:untilEndOfTurn',
      'setPt:untilEndOfTurn',
    ]);
  });

  test('a "[type] artifact creature" keeps the card types and replaces the creature types', () => {
    expect(types('Target creature becomes a Golem artifact creature until end of turn.')).toEqual([
      expect.objectContaining({ kind: 'setTypes', loseCreatureTypes: true }),
      expect.objectContaining({
        kind: 'setTypes',
        subtypes: ['Golem'],
        types: ['artifact', 'creature'],
        additive: true,
      }),
    ]);
  });

  test('a land that is "still a land" is never turned into a creature that is no land', () => {
    const parsed = parse(
      'Target land becomes a 3/3 Elemental creature until end of turn. It’s still a land.',
    );
    for (const effect of flat(parsed.spell?.effect)) {
      if (effect.kind === 'setTypes') expect(effect.additive).toBe(true);
    }
  });
});

describe('extra turns (CR 500.7)', () => {
  test.each([
    ['Target player takes two extra turns after this one.', 2],
    ['Take four extra turns after this one.', 4],
  ])('%s', (text, count) => {
    expect(effects(text)).toEqual([expect.objectContaining({ kind: 'extraTurn', count })]);
  });

  test('X turns', () => {
    expect(effects('Take X extra turns after this one.')).toEqual([
      expect.objectContaining({ kind: 'extraTurn' }),
    ]);
  });

  test('a rider about the turn is still not read', () => {
    unread('Take an extra turn after this one. Skip the untap step of that turn.');
    unread('Target player takes two extra turns after this one. Skip the untap step of that turn.');
  });
});

describe('"Otherwise" after a revealed card (CR 608.2c)', () => {
  const head = 'Reveal the top card of your library. If it’s a land card, ';
  test.each([
    ['put it into your hand. Otherwise, put it into your graveyard.', 'graveyard'],
    ['put it onto the battlefield. Otherwise, put it on the bottom of your library.', 'bottom'],
    ['draw a card. Otherwise, put it on the bottom of your library.', 'bottom'],
    ['draw a card. Otherwise, put it into your graveyard.', 'graveyard'],
    ['draw a card. Otherwise, put that card into your hand.', 'hand'],
  ])('%s', (tail, otherwiseTo) => {
    expect(effects(head + tail)).toEqual([
      expect.objectContaining({ kind: 'revealTop', otherwiseTo }),
    ]);
  });

  test('a card that is not of the kind goes to the graveyard after a "draw" result', () => {
    const card = spell(
      'SYNTHETIC Glimpse',
      `${head}draw a card. Otherwise, put it into your graveyard.`,
    );
    const g = scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .library(BEARS, 'Island')
      .build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
  });
});

describe('dividing counters (CR 601.2d)', () => {
  test.each([
    'Distribute four +1/+1 counters among up to four target creatures.',
    'Distribute five +1/+1 counters among up to five target creatures.',
    'Distribute X +1/+1 counters among up to three target creatures.',
  ])('%s', (text) => {
    expect(effects(text)).toEqual([expect.objectContaining({ kind: 'distributeCounters' })]);
  });
});

describe('"they" and "those creatures" (CR 608.2c)', () => {
  test.each([
    'Untap all creatures you control. They gain vigilance until end of turn.',
    'Put a +1/+1 counter on each of up to two target creatures. Untap those creatures.',
    'Creatures you control become blue until end of turn. Those creatures gain flying until end of turn.',
    'Creatures you control have base power and toughness 4/4 until end of turn. They gain trample until end of turn.',
  ])('%s', (text) => {
    expect(effects(text).length).toBeGreaterThan(1);
  });

  test('a group the first instruction changes the description of is not named again', () => {
    unread('Untap all tapped creatures you control. They gain vigilance until end of turn.');
    unread(
      'Creatures you control with power 2 or less get +2/+2 until end of turn. They gain trample until end of turn.',
    );
  });
});

describe('"[creature type] artifact creature" of a group replaces the creature types (CR 205.1b)', () => {
  test.each([
    'Each creature you control becomes a 4/4 Golem artifact creature until end of turn.',
    'Creatures you control become 4/4 Golem artifact creatures until end of turn.',
  ])('%s', (text) => {
    expect(effects(text)).toContainEqual(
      expect.objectContaining({ kind: 'setTypes', loseCreatureTypes: true }),
    );
  });
});
