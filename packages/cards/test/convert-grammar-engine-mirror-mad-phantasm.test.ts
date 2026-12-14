// Mirror-Mad Phantasm (issue 1012), run as written: "{1}{U}: ~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~
// is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard." (CR 701.24, 701.20, 400.7, 108.3, 110.2a, 404.1). The card is
// SYNTHETIC here: its name starts with "SYNTHETIC" and the wording is that of the real card, taken from the card data of the issue.
import type { GameState, ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  "{1}{U}: ~'s owner shuffles it into their library. If that player does, they reveal cards from the top of that library until a card named ~ is revealed. The player puts that card onto the battlefield and all other cards revealed this way into their graveyard.";

const PHANTASM = parsed('SYNTHETIC Mad Phantasm', 'Creature — Spirit', TEXT, {
  manaCost: '{3}{U}{U}',
  colors: ['U'],
  power: '5',
  toughness: '1',
});

describe('Mirror-Mad Phantasm: the grammar', () => {
  test('is supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Mad Phantasm',
        typeLine: 'Creature — Spirit',
        oracleText: TEXT.replaceAll('~', 'SYNTHETIC Mad Phantasm'),
        manaCost: '{3}{U}{U}',
        power: '5',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('supported');
  });
});

const COPIER = parsed(
  'SYNTHETIC Mad Copier',
  'Sorcery',
  "Create a token that's a copy of target creature.",
  { manaCost: '{1}{U}', colors: ['U'] },
);

const nameOf = (state: GameState, id: ObjectId): string => {
  const card = state.objects[id]?.card;
  const instance = card === null || card === undefined ? undefined : state.cards[card];
  return instance === undefined ? '?' : (state.definitions[instance.definition]?.name ?? '?');
};

/** The names of the cards in the library and in the graveyard of a seat, as they are now. */
function zoneNames(state: GameState, seat: number) {
  const names = (ids: readonly ObjectId[]) => ids.map((id) => nameOf(state, id)).sort();
  const s = state.seats[seat];
  return { library: names(s?.library ?? []), graveyard: names(s?.graveyard ?? []) };
}

describe('Mirror-Mad Phantasm: shuffles itself away and comes back from the library', () => {
  test('the library is revealed until a card of its name; it enters, the cards above it go to the graveyard', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(PHANTASM)
      .battlefield(PHANTASM.name, 'Island', 'Island')
      .library('Plains', 'Grizzly Bears', 'Giant Spider', 'Mountain')
      .seat(1)
      .life(20)
      .library('Forest')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(PHANTASM.name, { pay: true });
    g.passAll();
    g.expect.zone(PHANTASM.name, 'battlefield', { seat: 0 });
    const { library, graveyard } = zoneNames(g.state, 0);
    // Every card above the Phantasm in the shuffled library was revealed and put into the graveyard (CR 701.20, 404.1); those below it stay.
    expect(library.length + graveyard.length).toBe(4);
    expect(graveyard.includes(PHANTASM.name)).toBe(false);
    expect(library.includes(PHANTASM.name)).toBe(false);
    // The other players' libraries are untouched (the library of the owner is the one revealed).
    expect(zoneNames(g.state, 1).library).toEqual(['Forest']);
    g.expect.invariants();
  });

  test('a creature you control but do not own: its owner shuffles it, reveals their library and gets it back under their control', () => {
    // The Phantasm is seat 0's, stolen by seat 1.
    const stolen = scenario()
      .seat(0)
      .life(20)
      .define(PHANTASM)
      .battlefield(PHANTASM.name, { controller: 1 })
      .library('Plains', 'Grizzly Bears')
      .seat(1)
      .life(20)
      .battlefield('Island', 'Island')
      .library('Forest', 'Forest', 'Forest')
      .at('precombatMain', { active: 1, turn: 1 })
      .build();
    stolen.act(1).activate(PHANTASM.name, { pay: true });
    stolen.passAll();
    // The card of the owner's library, not the controller's, was revealed and it returns under the owner's control (CR 108.3, 110.2a).
    stolen.expect.zone(PHANTASM.name, 'battlefield', { seat: 0 });
    const owner = zoneNames(stolen.state, 0);
    expect(owner.library.length + owner.graveyard.length).toBe(2);
    expect(zoneNames(stolen.state, 1)).toEqual({
      library: ['Forest', 'Forest', 'Forest'],
      graveyard: [],
    });
    stolen.expect.invariants();
  });

  test('with three opponents at the table only the owner library is revealed', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(PHANTASM)
      .battlefield(PHANTASM.name, 'Island', 'Island')
      .library('Plains', 'Mountain')
      .seat(1)
      .life(20)
      .library('Forest', 'Forest')
      .seat(2)
      .life(20)
      .library('Swamp', 'Swamp')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(PHANTASM.name, { pay: true });
    g.passAll();
    g.expect.zone(PHANTASM.name, 'battlefield', { seat: 0 });
    expect(zoneNames(g.state, 1)).toEqual({ library: ['Forest', 'Forest'], graveyard: [] });
    expect(zoneNames(g.state, 2)).toEqual({ library: ['Swamp', 'Swamp'], graveyard: [] });
    g.expect.invariants();
  });

  test('a token copy ceases to exist in the library; no card has the name, so the whole library goes to the graveyard', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(PHANTASM)
      .define(COPIER)
      .hand(COPIER.name)
      .battlefield(PHANTASM.name, 'Island', 'Island', 'Island', 'Island')
      .library('Plains', 'Mountain', 'Giant Spider')
      .seat(1)
      .life(20)
      .library('Forest')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(COPIER.name, { targets: [PHANTASM.name], pay: true });
    g.passAll();
    // The token has no card; it is the second permanent with the name.
    expect(
      Object.values(g.state.objects).filter(
        (o) => o.zone === 'battlefield' && o.card === null && o.owner === 0,
      ),
    ).toHaveLength(1);
    g.act(0).activate({ name: PHANTASM.name, zone: 'battlefield', nth: 1 }, { pay: true });
    g.passAll();
    expect(zoneNames(g.state, 0).library).toEqual([]);
    expect(zoneNames(g.state, 0).graveyard).toEqual([
      'Giant Spider',
      'Mountain',
      'Plains',
      COPIER.name,
    ]);
    g.expect.invariants();
  });

  test('nothing is shuffled or revealed when it left the battlefield before the ability resolved', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(PHANTASM)
      .battlefield(PHANTASM.name, 'Island', 'Island')
      .library('Plains', 'Mountain')
      .seat(1)
      .life(20)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Forest')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(PHANTASM.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [PHANTASM.name], pay: true });
    g.passAll();
    // The creature died; the ability found nothing to shuffle, so "if that player does" is false and no card is revealed (CR 608.2b, 701.24).
    g.expect.zone(PHANTASM.name, 'graveyard', { seat: 0 });
    expect(zoneNames(g.state, 0).library).toEqual(['Mountain', 'Plains']);
    g.expect.invariants();
  });
});
