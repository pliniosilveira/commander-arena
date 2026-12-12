// Blitz given to a spell by a static ability, and the reduction of blitz costs (CR 702.152a, 118.9, 601.2f, 118.7, 903.8): the two lines of Henzie "Toolbox" Torre go through the grammar (a
// card named SYNTHETIC with the wordings of the real card) and are played through applyAction, so the nodes the parser writes are what the engine runs.
import { getLegalActions, getView, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, read, readAll } from './parser-p5-helpers';

const GRANT_LINE =
  'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost. (You may choose to cast that spell for its blitz cost. If you do, it gains haste and "When this creature dies, draw a card." Sacrifice it at the beginning of the next end step.)';
const REDUCTION_LINE =
  "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game.";

const HENZIE = parsed(
  'SYNTHETIC Parsed Henzie',
  'Legendary Creature — Devil Rogue',
  `${GRANT_LINE}\n${REDUCTION_LINE}`,
  { manaCost: '{B}{R}{G}', power: '3', toughness: '3', colors: ['B', 'R', 'G'] },
);
const BEAST = parsed('SYNTHETIC Parsed Beast', 'Creature — Beast', '', {
  manaCost: '{3}{R}{R}',
  power: '5',
  toughness: '5',
  colors: ['R'],
});
const SMALL = parsed('SYNTHETIC Parsed Small', 'Creature — Beast', '', {
  manaCost: '{2}{R}',
  power: '3',
  toughness: '3',
  colors: ['R'],
});

describe('the lines read as the engine nodes', () => {
  test('the grant and the reduction are the nodes the engine fixture is written with', () => {
    const fixture = syntheticCard('SYNTHETIC Blitz Granter');
    expect(HENZIE.support).toBe('supported');
    expect(HENZIE.faces[0]?.abilities).toEqual(fixture?.faces[0]?.abilities);
  });

  test('the grant reads with another mana value, and a flat reduction', () => {
    expect(
      readAll(
        'Each creature spell you cast with mana value 6 or greater has blitz. The blitz cost is equal to its mana cost.',
        'creature',
      ).abilities,
    ).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'grantAlternativeCostToSpells',
          what: { types: ['creature'], controller: 'you', manaValue: { cmp: 'atLeast', value: 6 } },
          alt: { kind: 'blitz', manaCost: true },
        },
      },
    ]);
    expect(readAll('Blitz costs you pay cost {2} less.', 'creature').abilities).toMatchObject([
      {
        kind: 'static',
        static: { kind: 'costReduction', amount: 2, forAlternative: 'blitz' },
      },
    ]);
  });

  test('near misses are not read: another player, another quality, another cost, no second sentence', () => {
    const lines = [
      'Each creature spell you cast with mana value 4 or greater has blitz.',
      'Each creature spell your opponents cast with mana value 4 or greater has blitz. The blitz cost is equal to its mana cost.',
      'Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to {2}{R}.',
      'Each creature spell you cast with flying has blitz. The blitz cost is equal to its mana cost.',
      "Blitz costs you pay cost {1} more for each time you've cast your commander from the command zone this game.",
      "Blitz costs your opponents pay cost {1} less for each time you've cast your commander from the command zone this game.",
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
    expect(
      dropped('Each creature spell you cast with mana value 4 or greater has blitz.', 'creature')
        .reason,
    ).toBe('unrecognised');
  });
});

describe('the card, played at a table of three', () => {
  const build = (casts: number) =>
    scenario({ seats: 3 })
      .define(HENZIE)
      .define(BEAST)
      .define(SMALL)
      .seat(0)
      .library('Island', 'Island', 'Island')
      .hand(BEAST.name)
      .hand(SMALL.name)
      .battlefield(HENZIE.name)
      .battlefield('Mountain', { count: 5 })
      .commander('Grizzly Bears', { casts })
      .seat(1)
      .library('Island', 'Island', 'Island')
      .seat(2)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
  const blitz = (g: ReturnType<typeof build>, name: string) =>
    getLegalActions(g.state, 0).filter(
      (a) =>
        a.kind === 'castSpell' &&
        a.alternative === 'blitz' &&
        a.object === g.find({ name, zone: 'hand', seat: 0 })[0]?.id,
    );

  test('mana value 5 may be cast for its blitz cost and mana value 3 may not', () => {
    const g = build(0);
    expect(blitz(g, BEAST.name)).toHaveLength(1);
    expect(blitz(g, SMALL.name)).toEqual([]);
  });

  test('the creature has haste, and is sacrificed at the next end step: its controller draws', () => {
    const g = build(0);
    g.act(0).cast(BEAST.name, { alternative: 'blitz', pay: true });
    g.passAll();
    expect(getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name)?.keywords).toContain(
      'haste',
    );
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEAST.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.hand.length).toBe(hand + 1);
  });

  test('each cast of the commander takes {1} off the blitz cost', () => {
    const g = build(2);
    expect(
      getView(g.state, 0).seats[0]?.hand?.find((o) => o.name === BEAST.name)?.alternativeCosts,
    ).toEqual([{ kind: 'blitz', cost: ['1', 'R', 'R'] }]);
  });
});
