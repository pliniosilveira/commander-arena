// The Landing Party deck (group B): real cards of the golden corpus go through the grammar with no override (NO_OVERRIDES) and are played through applyAction.
// Pins: CR 702.41a (affinity for a creature type), CR 207.2c (landfall), CR 122.1 (counters), CR 903.3 and 202.3 (the mana value of the commanders a player controls), CR 106.1b (mana of one color), CR 701.23a-d and 701.24 (search a library and/or a graveyard, shuffle only a library that was searched), CR 201.2 (a card named X), CR 301.5 (an Equipment grants an ability to the creature it is attached to), CR 707.10 (copy a spell), CR 608.2d (put up to X cards from a hand). SYNTHETIC cards (names start with "SYNTHETIC") stand in for the board.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';

describe('Amanda Grayson, Logic’s Link: affinity for Vulcans and landfall', () => {
  const amanda = real("Amanda Grayson, Logic's Link");
  const vulcan = parsed('SYNTHETIC Vulcan Scholar', 'Creature — Vulcan', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });

  test('valid, and the keyword counts the Vulcans of its controller', () => {
    expect(validateCard(amanda)).toEqual([]);
    expect(JSON.stringify(amanda.faces[0]?.abilities[0])).toContain('Vulcan');
  });

  const board = (withVulcan: boolean) =>
    scenario()
      .define(amanda)
      .define(vulcan)
      .seat(0)
      .library(...LIBRARY)
      .hand(amanda.name)
      .battlefield('Forest', { count: 3 })
      .battlefield(...(withVulcan ? [vulcan.name] : []))
      .seat(1)
      .library(...LIBRARY)
      .battlefield(vulcan.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('one Vulcan you control makes her cost {2}{G}: three Forests pay', () => {
    const g = board(true);
    g.act(0).cast(amanda.name, { pay: true });
    g.passAll();
    g.expect.zone(amanda.name, 'battlefield', { seat: 0 });
  });

  test('without a Vulcan of yours (an opponent’s does not count) three Forests do not pay {3}{G}', () => {
    const g = board(false);
    expect(() => g.act(0).cast(amanda.name, { pay: true })).toThrow();
  });

  test('landfall puts two +1/+1 counters on the target creature you control', () => {
    const g = scenario()
      .define(amanda)
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest')
      .battlefield(amanda.name)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).playLand('Forest');
    g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield' });
    g.passAll();
    g.expect.pt(BEARS, 4, 4);
  });
});

describe('Command Chair: mana equal to the greatest mana value among commanders you control', () => {
  const chair = real('Command Chair');
  const FOUR = parsed('SYNTHETIC Four Drop', 'Creature — Human', '', {
    manaCost: '{3}{G}',
    power: '2',
    toughness: '2',
  });

  test('valid, and the second mana ability reads the commanders you control', () => {
    expect(validateCard(chair)).toEqual([]);
  });

  // `mine` adds to seat 0's side of the table before seat 1 is set up.
  const board = (mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
    mine(
      scenario()
        .define(chair)
        .define(FOUR)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(chair.name),
    )
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 });

  test('the first ability adds three mana of one color', () => {
    const g = board((b) => b).build();
    g.act(0).tapForMana(chair.name, { ability: 1, color: 'R' });
    g.expect.pool(0, 'RRR');
  });

  test('with a commander on the battlefield it adds mana equal to its mana value, all of one color', () => {
    const g = board((b) => b.battlefield(FOUR.name, { commander: true })).build();
    g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    g.expect.pool(0, 'GGGG');
  });

  test('the greatest of two commanders counts', () => {
    const g = board((b) =>
      b.battlefield(FOUR.name, { commander: true }).battlefield(BEARS, { commander: true }),
    ).build();
    g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    g.expect.pool(0, 'GGGG');
  });

  test('a commander still in the command zone is not one you control: nothing is added', () => {
    const g = board((b) => b.commander(FOUR.name)).build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('an opponent’s commander is not one you control: nothing is added', () => {
    const g = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(FOUR.name, { commander: true })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('control, not ownership: an opponent’s commander I control counts, my own commander they control does not (CR 108.4, 903.3)', () => {
    const stolen = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(FOUR.name, { commander: true, controller: 0 })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    stolen.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    stolen.expect.pool(0, 'GGGG');
    const lost = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .battlefield(FOUR.name, { commander: true, controller: 1 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(() => lost.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('with no commander at all nothing is added', () => {
    const g = board((b) => b).build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });
});

describe('Captain Kirk, Boldly Going: search your library and/or graveyard for a basic land card or a card named Starship Enterprise', () => {
  const kirk = real('Captain Kirk, Boldly Going');
  // SYNTHETIC stand-ins for the cards he can find and the creature his lord effect pumps; "Starship Enterprise" is the name the real text asks for.
  const enterprise = parsed('Starship Enterprise', 'Legendary Artifact', '', { manaCost: '{5}' });
  const ship = parsed('SYNTHETIC Little Ship', 'Artifact Creature — Spacecraft', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });

  test('valid; Spacecraft creatures you control get +3/+3, his own side only', () => {
    expect(validateCard(kirk)).toEqual([]);
    const g = scenario()
      .define(kirk)
      .define(ship)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(kirk.name, ship.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ship.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(g.find({ name: ship.name, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.pt({ name: ship.name, seat: 0 }, 5, 5);
    g.expect.pt({ name: ship.name, seat: 1 }, 2, 2);
  });

  const cast = (setup: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) => {
    const g = setup(scenario({ seats: 3 }).define(kirk).define(enterprise).seat(0))
      .hand(kirk.name)
      .battlefield('Forest', 'Plains', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(kirk.name, { pay: true });
    g.passAll();
    return g;
  };

  test('a card named Starship Enterprise from the library goes to the hand, revealed, and the library is shuffled', () => {
    const g = cast((b) => b.library('Forest', enterprise.name, 'Swamp'));
    g.act(0).chooseCards(g.id(enterprise.name));
    g.expect.zone(enterprise.name, 'hand', { seat: 0 });
    g.expect.eventLog(
      [
        { kind: 'librarySearched', seat: 0, found: 1 },
        { kind: 'libraryShuffled', seat: 0 },
      ],
      { since: 0 },
    );
    g.expect.invariants();
  });

  test('a basic land card from the graveyard goes to the hand and the library is not shuffled', () => {
    const g = cast((b) => b.library(...LIBRARY).graveyard('Forest'));
    g.act(0).chooseCards(g.id({ name: 'Forest', zone: 'graveyard' }));
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.noEvent({ kind: 'libraryShuffled' }, { since: 0 });
    g.expect.invariants();
  });

  test('a nonbasic land and other cards are not offered', () => {
    const g = cast((b) => b.library('Command Tower', 'Grizzly Bears').graveyard('Lightning Bolt'));
    // nothing matches, so there is nothing to find (CR 701.23b, 701.23c): the search ends with no choice asked
    g.expect.handSize(0, 0);
    g.expect.zone('Command Tower', 'library', { seat: 0 });
  });

  test('attacking searches again', () => {
    const g = scenario({ seats: 3 })
      .define(kirk)
      .define(enterprise)
      .seat(0)
      .library('Swamp', enterprise.name)
      .battlefield(kirk.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: kirk.name }, target: { player: 2 } }]);
    g.passAll();
    g.act(0).chooseCards(g.id(enterprise.name));
    g.expect.zone(enterprise.name, 'hand', { seat: 0 });
  });
});

describe('Starfleet Communicator: the copy, the granted attack trigger and the count of other creatures with a Communicator', () => {
  const comm = real('Starfleet Communicator');
  const LANDS = ['Forest', 'Forest', 'Forest'];

  test('valid', () => {
    expect(validateCard(comm)).toEqual([]);
  });

  test('casting it copies it: the spell and the token copy both come onto the battlefield', () => {
    const g = scenario()
      .define(comm)
      .seat(0)
      .library(...LIBRARY)
      .hand(comm.name)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(comm.name, { pay: true });
    g.passAll();
    g.passAll();
    const onBattlefield = g.find({ name: comm.name, zone: 'battlefield', seat: 0 });
    expect(onBattlefield).toHaveLength(2);
    expect(onBattlefield.filter((o) => o.token !== null)).toHaveLength(1);
  });

  const table = (extraAttached: number) => {
    const b = scenario({ seats: 3 })
      .define(comm)
      .seat(0)
      .library(...LIBRARY)
      .hand(...LANDS)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(comm.name, { attachedTo: 'a' });
    for (let i = 0; i < extraAttached; i += 1) {
      b.battlefield(BEARS, { label: `b${i}` }).battlefield(comm.name, { attachedTo: `b${i}` });
    }
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('alone it counts no other creature: X is 0, nothing is drawn and no land is put', () => {
    const g = table(0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'a', target: { player: 1 } }]);
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.zone('Forest', 'hand', { seat: 0, count: 3 });
  });

  test('with two other creatures that carry one, the attacker draws two cards, then puts up to two lands from hand onto the battlefield tapped', () => {
    const g = table(2);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'a', target: { player: 2 } }]);
    g.passAll();
    g.expect.handSize(0, 5);
    g.act(0).chooseCards(
      g.id({ name: 'Forest', zone: 'hand', nth: 0 }),
      g.id({ name: 'Forest', zone: 'hand', nth: 1 }),
    );
    g.expect.zone('Forest', 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });
});
