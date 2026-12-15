// "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards." (Undead Alchemist): the replacement `damageMill`.
// The cards below are SYNTHETIC (defined here). Pins: CR 614.1a (an effect that says "instead" is a replacement effect), CR 120.3 (the damage is not dealt, so
// none of its results happens: no life loss, no lifelink, no commander damage, no "deals combat damage to a player" trigger), CR 701.17a (mill: the top cards of
// the damaged player's library, as many as the damage was), CR 614.5 (a second effect of the same kind finds nothing left to replace), CR 616.1 (the damaged
// player orders the effects that apply to the event), CR 102.2 (with three seats, only the player dealt the damage mills), CR 510.2 (combat damage is dealt simultaneously).
import { describe, expect, test } from 'vitest';
import { kw, singleFace } from '../src/cards/fixtures/helpers';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const SHIELD5 = 'SYNTHETIC Shield Five';
const BOLT = 'Lightning Bolt';

/** SYNTHETIC: a 4/2 Zombie with the replacement (the shape of Undead Alchemist). */
const WARDEN = singleFace({
  name: 'SYNTHETIC Grave Warden',
  manaCost: ['3', 'U'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 4,
  toughness: 2,
  oracleText:
    'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'damageMill',
        sources: { subtypes: ['Zombie'], controller: 'you' },
        combatOnly: true,
      },
    },
  ],
});

/** SYNTHETIC: a vanilla 3/3 Zombie. */
const GHOUL = singleFace({
  name: 'SYNTHETIC Plain Ghoul',
  manaCost: ['2', 'B'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 3,
  toughness: 3,
  oracleText: '',
  abilities: [],
});

/** SYNTHETIC: a 3/3 Zombie with lifelink and "Whenever this creature deals combat damage to a player, draw a card." */
const LEECH = singleFace({
  name: 'SYNTHETIC Zombie Leech',
  manaCost: ['2', 'B'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 3,
  toughness: 3,
  oracleText: 'Lifelink\nWhenever this creature deals combat damage to a player, draw a card.',
  abilities: [
    kw('lifelink'),
    {
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

/** SYNTHETIC: a 5/5 non-Zombie (a Beast) that the opponent controls, to block. */
const WALL = singleFace({
  name: 'SYNTHETIC Stone Beast',
  manaCost: ['4', 'G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 5,
  oracleText: '',
  abilities: [],
});

/** SYNTHETIC: a 1/1 Zombie with "{T}: This creature deals 2 damage to target player." (damage that is not combat damage). */
const PINGER = singleFace({
  name: 'SYNTHETIC Zombie Pinger',
  manaCost: ['1', 'B'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 1,
  oracleText: '{T}: This creature deals 2 damage to target player.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't1' } },
    },
  ],
});

const CARDS = [WARDEN, GHOUL, LEECH, WALL, PINGER];

/** A scenario with the four SYNTHETIC cards defined. */
const game = (seats?: number) => {
  const base = seats === undefined ? scenario() : scenario({ seats });
  return CARDS.reduce((b, card) => b.define(card), base);
};

describe('the card is valid', () => {
  test("the Warden passes validation, and a replacement that is not the controller's own does not", () => {
    expect(validateCard(WARDEN)).toEqual([]);
    const bad = singleFace({
      name: 'SYNTHETIC Bad Warden',
      manaCost: ['3', 'U'],
      types: ['creature'],
      subtypes: ['Zombie'],
      colors: ['U'],
      colorIdentity: ['U'],
      power: 4,
      toughness: 2,
      oracleText: '',
      abilities: [
        {
          kind: 'replacement',
          replacement: { kind: 'damageMill', sources: { subtypes: ['Zombie'] }, combatOnly: true },
        },
      ],
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
  test('the real fixtures still resolve', () => {
    expect(syntheticCard(SHIELD5).name).toBe(SHIELD5);
  });
});

function twoSeats(board: readonly string[], theirs: readonly string[] = []) {
  let s = game()
    .seat(0)
    .battlefield(...board)
    .library(...FILLER)
    .seat(1);
  if (theirs.length > 0) s = s.battlefield(...theirs);
  return s
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('combat damage of a Zombie you control to a player', () => {
  test('the Warden itself attacks: the defender mills 4, loses no life, and no damage is dealt', () => {
    const g = twoSeats([WARDEN.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([WARDEN.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.librarySize(1, 16);
    expect(g.state.seats[1]?.graveyard.length).toBe(4);
    g.expect.librarySize(0, 20);
    expect(g.state.seats[0]?.graveyard.length).toBe(0);
    expect(g.events.some((e) => e.kind === 'damageDealt')).toBe(false);
    expect(g.events.filter((e) => e.kind === 'damageMilled')).toMatchObject([
      { seat: 1, amount: 4, combat: true },
    ]);
  });

  test('another Zombie of the controller is replaced too, "that many" being its power', () => {
    const g = twoSeats([WARDEN.name, GHOUL.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([GHOUL.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.librarySize(1, 17);
  });

  test('a creature that is not a Zombie deals its damage as usual', () => {
    const g = twoSeats([WARDEN.name, BEARS]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
    g.expect.librarySize(1, 20);
  });

  test('without the Warden a Zombie deals its damage', () => {
    const g = twoSeats([GHOUL.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([GHOUL.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
    g.expect.librarySize(1, 20);
  });

  test('a Zombie an opponent controls is not replaced by the controller\'s Warden ("you control")', () => {
    const g = game()
      .seat(0)
      .battlefield(WARDEN.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(GHOUL.name)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([GHOUL.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 37);
    g.expect.librarySize(0, 20);
  });

  test('no damage is dealt: no lifelink and no "deals combat damage to a player" trigger; commander damage is not recorded', () => {
    const g = game()
      .seat(0)
      .battlefield(WARDEN.name)
      .battlefield(LEECH.name, { commander: true })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([LEECH.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.expect.librarySize(1, 17);
    g.expect.librarySize(0, 20); // no card was drawn by the trigger
    expect(Object.keys(g.state.commanderDamage)).toEqual([]);
    expect(g.state.turnLog.combatDamaged).toEqual([]);
  });

  test('a blocked Zombie deals its damage to the blocker, which is not replaced (only damage to a player is)', () => {
    const g = twoSeats([WARDEN.name, GHOUL.name], [WALL.name]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([GHOUL.name]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: GHOUL.name }]);
    g.advanceTo('endOfCombat');
    g.expect.damage(WALL.name, 3);
    g.expect.librarySize(1, 20);
    g.expect.life(1, 40);
  });

  test('two Wardens replace the damage once (CR 614.5): the player mills 4, not 8', () => {
    const g = twoSeats([WARDEN.name, `${WARDEN.name}`]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([`${WARDEN.name}[0]`]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.librarySize(1, 16);
  });

  test('a library with fewer cards than the damage is milled out and the player does not lose (CR 701.17a, 121.4)', () => {
    const g = game()
      .seat(0)
      .battlefield(WARDEN.name)
      .library(...FILLER)
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([WARDEN.name]);
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 0);
    expect(g.state.seats[1]?.graveyard.length).toBe(2);
    g.expect.life(1, 40);
    expect(g.state.seats[1]?.hasLost).not.toBe(true);
  });

  test('noncombat damage dealt by a Zombie is not replaced (the effect says "combat damage")', () => {
    const g = twoSeats([WARDEN.name, PINGER.name]);
    g.act(0).activate(PINGER.name, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.librarySize(1, 20);
  });

  test('damage that is not combat damage is not replaced', () => {
    const g = game()
      .seat(0)
      .battlefield(WARDEN.name, 'Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.librarySize(1, 20);
  });
});

describe('with three seats', () => {
  function threeSeats() {
    return game(3)
      .seat(0)
      .battlefield(WARDEN.name, GHOUL.name, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('each defender mills as many cards as the damage its attacker would have dealt; the third player is untouched', () => {
    const g = threeSeats();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: WARDEN.name, target: { player: 1 } },
      { attacker: GHOUL.name, target: { player: 2 } },
    ]);
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 16);
    g.expect.librarySize(2, 17);
    g.expect.librarySize(0, 20);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });

  test('the attacker that is not a Zombie deals its damage to the player it attacks, while the other mills its victim', () => {
    const g = threeSeats();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: GHOUL.name, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 17);
    g.expect.life(1, 40);
    g.expect.librarySize(2, 20);
    g.expect.life(2, 38);
  });

  test('a Zombie controlled by a third player is not replaced by the Warden of the first', () => {
    const g = game(3)
      .seat(0)
      .battlefield(WARDEN.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .battlefield(GHOUL.name)
      .library(...FILLER)
      .at('precombatMain', { active: 2 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(2).attack([GHOUL.name], { player: 1 });
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
    g.expect.librarySize(1, 20);
  });
});

describe('the order of the effects that change the damage (CR 616.1)', () => {
  /** Seat 1 has cast a "prevent the next 5 damage" shield on itself; seat 0 attacks it with the Ghoul (3) and a Warden. */
  function shielded() {
    const g = game()
      .seat(0)
      .battlefield(WARDEN.name, GHOUL.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Plains', 'Plains')
      .hand(SHIELD5)
      .library(...FILLER)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(`${SHIELD5}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    return g;
  }

  test('a shield and the mill: the damaged player is asked, and the answer decides what is milled', () => {
    const g = shielded();
    g.advanceTo('declareAttackers');
    g.act(0).attack([GHOUL.name]);
    g.advanceTo('declareBlockers', { block: false });
    g.passAll();
    const d = chooseOptionDecision(g);
    expect(d.purpose).toBe('replacement');
    expect(d.seat).toBe(1); // CR 616.1: the damaged player chooses
    expect(d.replacement?.choices.map((c) => c.kind)).toEqual(['prevent', 'mill']);
    const mill = d.replacement?.choices.find((c) => c.kind === 'mill');
    expect(mill?.outcome).toMatchObject({ amount: 0, milled: 3 });
    g.act(1).chooseOption(mill?.option ?? '');
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 17);
    g.expect.life(1, 40);
  });

  test('the shield first prevents the damage, and nothing is milled', () => {
    const g = shielded();
    g.advanceTo('declareAttackers');
    g.act(0).attack([GHOUL.name]);
    g.advanceTo('declareBlockers', { block: false });
    g.passAll();
    const d = chooseOptionDecision(g);
    const shield = d.replacement?.choices.find((c) => c.kind === 'prevent');
    g.act(1).chooseOption(shield?.option ?? '');
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 20);
    g.expect.life(1, 40);
  });
});
