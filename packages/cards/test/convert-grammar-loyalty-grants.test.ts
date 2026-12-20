// Loyalty abilities given to planeswalkers, loyalty abilities that add mana, and the permission to activate loyalty abilities at instant speed (the Tam, the Possibility
// deck, issue 1144: Way of the Pyromancer, Chandra, Chill of Compliance, Sanctum Lurker, Kiora of Salt and Sand, Jace's Machinations). All cards are SYNTHETIC; their
// wordings are those of the real cards. Played through applyAction.
// Pins: CR 605.1a (a loyalty ability is never a mana ability), 606.3 (loyalty timing and one activation a turn for each permanent), 613.1f (an ability given by a
// static ability), 106.6 (a restriction on what mana can be spent on).
import {
  type CardDefinition,
  getLegalActions,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const valid = (def: CardDefinition): CardDefinition => {
  expect(validateCard(def), def.name).toEqual([]);
  return def;
};

/** A planeswalker with one loyalty ability of its own, so a granted one is ability 1. */
const walker = (name: string, subtype: string): CardDefinition =>
  valid(
    parsed(name, `Legendary Planeswalker — ${subtype}`, '+1: You gain 1 life.', {
      manaCost: '{2}',
      loyalty: '3',
    }),
  );

const WALKER = walker('SYNTHETIC Pyre Walker', 'Chandra');
const OTHER_WALKER = walker('SYNTHETIC Other Walker', 'Chandra');
const PYROMANCY = valid(
  parsed(
    'SYNTHETIC Way of Pyromancy',
    'Legendary Enchantment',
    'Planeswalkers you control have "[+1]: Add {R}."',
    {
      manaCost: '{1}{R}',
    },
  ),
);
const CHANDRA = valid(
  parsed(
    'SYNTHETIC Chill Walker',
    'Legendary Planeswalker — Chandra',
    '+1: Add {U}. Spend this mana only to cast a noncreature spell.',
    { manaCost: '{3}{U}', loyalty: '4' },
  ),
);
const ONE_DROP = valid(
  parsed('SYNTHETIC Clockwork Mite', 'Artifact Creature — Construct', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  }),
);
const LURKER = valid(
  parsed(
    'SYNTHETIC Sanctum Prowler',
    'Creature — Horror',
    'Planeswalkers you control have "[+2]: This planeswalker deals 1 damage to each opponent and you gain 1 life."',
    { manaCost: '{3}{U}', power: '2', toughness: '2' },
  ),
);
const KIORA = valid(
  parsed(
    'SYNTHETIC Tide Noble',
    'Legendary Creature — Merfolk Noble',
    'Planeswalkers you control have "[−8]: Create an 8/8 blue Leviathan creature token with hexproof."',
    { manaCost: '{2}{U}', power: '2', toughness: '2' },
  ),
);
const MACHINATIONS = valid(
  parsed(
    'SYNTHETIC Jace Scheme',
    'Instant',
    "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant.",
    { manaCost: '{U}' },
  ),
);
const JACE = walker('SYNTHETIC Mind Walker', 'Jace');
const BOLT = 'Lightning Bolt';
const SOL_RING = 'Sol Ring';

const DEFS = [
  WALKER,
  OTHER_WALKER,
  PYROMANCY,
  CHANDRA,
  ONE_DROP,
  LURKER,
  KIORA,
  MACHINATIONS,
  JACE,
];

/** A scenario that knows the SYNTHETIC cards of this file. */
const table = (seats = 2) => {
  let b = scenario({ seats });
  for (const def of DEFS) b = b.define(def);
  return b;
};

describe('Way of the Pyromancer: Planeswalkers you control have "[+1]: Add {R}."', () => {
  test('the grant is a loyalty ability whose mana is an effect, not a mana ability (CR 605.1a)', () => {
    const [ability] = PYROMANCY.faces[0]?.abilities ?? [];
    expect(ability).toEqual({
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'filter', filter: { types: ['planeswalker'], controller: 'you' } },
        ability: {
          kind: 'activated',
          cost: [{ kind: 'loyalty', change: 1 }],
          effect: { kind: 'addMana', mana: { kind: 'fixed', mana: ['R'] } },
        },
      },
    });
  });

  test('it uses the stack: the loyalty is paid, the mana arrives when it resolves', () => {
    const g = table().seat(0).battlefield(PYROMANCY.name, WALKER.name).build();
    g.act(0).activate(WALKER.name, { ability: 1 });
    g.expect.counters(WALKER.name, { loyalty: 4 });
    g.expect.stack([`${WALKER.name} (ability)`]);
    g.expect.pool(0, '');
    g.passAll();
    g.expect.pool(0, 'R');
  });

  test('one loyalty ability of the permanent a turn, its own or the granted one (CR 606.3)', () => {
    const g = table().seat(0).battlefield(PYROMANCY.name, WALKER.name).build();
    g.act(0).activate(WALKER.name, { ability: 1 });
    g.passAll();
    expect(g.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
    expect(g.act(0).try.activate(WALKER.name, { ability: 0 }).ok).toBe(false);
    const h = table().seat(0).battlefield(PYROMANCY.name, WALKER.name).build();
    h.act(0).activate(WALKER.name, { ability: 0 });
    h.passAll();
    expect(h.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
  });

  test('loyalty timing: not with a spell on the stack, not on an opponent turn, not in combat (CR 606.3)', () => {
    const g = table()
      .seat(0)
      .battlefield(PYROMANCY.name, WALKER.name, 'Mountain')
      .hand(BOLT)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    expect(g.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
    const o = table()
      .seat(0)
      .battlefield(PYROMANCY.name, WALKER.name)
      .at('precombatMain', { active: 1 })
      .build();
    expect(o.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
    const c = table()
      .seat(0)
      .battlefield(PYROMANCY.name, WALKER.name)
      .at('beginningOfCombat', { active: 0 })
      .build();
    expect(c.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
  });

  test('only planeswalkers its controller controls have it, at a table of three', () => {
    const g = table(3)
      .seat(0)
      .battlefield(PYROMANCY.name)
      .seat(1)
      .battlefield(OTHER_WALKER.name)
      .seat(2)
      .build();
    // The opponent's walker has its own ability only: no ability #1 to activate.
    expect(() => g.act(1).try.activate(OTHER_WALKER.name, { ability: 1 })).toThrow(
      'no activated ability #1',
    );
    expect(
      getLegalActions(g.state, 1).some((a) => a.kind === 'activate' && a.abilityIndex === 1),
    ).toBe(false);
  });
});

describe('Chandra, Chill of Compliance: +1: Add {U}. Spend this mana only to cast a noncreature spell.', () => {
  test('the mana of the loyalty ability carries the restriction (CR 106.6, 605.1a)', () => {
    const [ability] = CHANDRA.faces[0]?.abilities ?? [];
    expect(ability).toEqual({
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: {
        kind: 'addMana',
        mana: { kind: 'fixed', mana: ['U'], spendOnly: { notTypes: ['creature'] } },
      },
    });
  });

  test('the mana arrives as the ability resolves and pays for a noncreature spell', () => {
    const g = table().seat(0).battlefield(CHANDRA.name).hand(SOL_RING).build();
    g.act(0).activate(CHANDRA.name, { ability: 0 });
    g.expect.pool(0, '');
    g.passAll();
    g.expect.pool(0, 'U');
    g.act(0).cast(SOL_RING, { pay: true });
    g.passAll();
    g.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    g.expect.pool(0, '');
  });

  test('it does not pay for a creature spell', () => {
    const g = table().seat(0).battlefield(CHANDRA.name).hand(ONE_DROP.name).build();
    g.act(0).activate(CHANDRA.name, { ability: 0 });
    g.passAll();
    g.expect.pool(0, 'U');
    g.expect.illegal(0, { cast: ONE_DROP.name });
  });
});

describe('Sanctum Lurker: Planeswalkers you control have "[+2]: This planeswalker deals 1 damage to each opponent and you gain 1 life."', () => {
  test('"this planeswalker" is the permanent that has the ability: it deals the damage to each opponent', () => {
    const g = table(3).seat(0).battlefield(LURKER.name, WALKER.name).build();
    g.act(0).activate(WALKER.name, { ability: 1 });
    g.expect.counters(WALKER.name, { loyalty: 5 });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.life(0, 41);
    const walker = g.id(WALKER.name);
    g.expect.eventLog([
      { kind: 'damageDealt', source: walker, amount: 1, to: { kind: 'player', seat: 1 } },
    ]);
    g.expect.eventLog([
      { kind: 'damageDealt', source: walker, amount: 1, to: { kind: 'player', seat: 2 } },
    ]);
  });

  test('with Kiora as well, the walker has both granted abilities, and still one activation a turn (CR 606.3)', () => {
    const g = table().seat(0).battlefield(LURKER.name, KIORA.name, WALKER.name).build();
    g.act(0).activate(WALKER.name, { ability: 1 });
    g.passAll();
    for (const ability of [0, 1, 2]) {
      expect(g.act(0).try.activate(WALKER.name, { ability }).ok).toBe(false);
    }
  });
});

describe('Kiora of Salt and Sand: Planeswalkers you control have "[−8]: Create an 8/8 blue Leviathan creature token with hexproof."', () => {
  test('a walker with eight loyalty pays it all and makes the Leviathan', () => {
    const g = table()
      .seat(0)
      .battlefield(KIORA.name)
      .battlefield(WALKER.name, { counters: { loyalty: 8 } })
      .build();
    g.act(0).activate(WALKER.name, { ability: 1 });
    g.passAll();
    g.expect.zone(WALKER.name, 'graveyard', { seat: 0 });
    const leviathan = getView(g.state, 0).battlefield.find((o) => o.name === 'Leviathan');
    expect(leviathan?.isToken).toBe(true);
    expect([leviathan?.power, leviathan?.toughness]).toEqual([8, 8]);
  });

  test('a walker with less than eight loyalty cannot activate it (CR 606.6)', () => {
    const g = table().seat(0).battlefield(KIORA.name, WALKER.name).build();
    expect(g.act(0).try.activate(WALKER.name, { ability: 1 }).ok).toBe(false);
  });
});

describe("Jace's Machinations: loyalty abilities of Jace planeswalkers at instant speed until end of turn", () => {
  test('the line is the engine\'s grantInstantSpeedLoyalty for "you" and its Jace planeswalkers (CR 606.3)', () => {
    expect(MACHINATIONS.faces[0]?.spell?.effect).toEqual({
      kind: 'grantInstantSpeedLoyalty',
      player: { kind: 'you' },
      planeswalkers: { types: ['planeswalker'], subtypes: ['Jace'], controller: 'you' },
      duration: 'untilEndOfTurn',
    });
  });

  test("on an opponent's turn, with a spell on the stack, a Jace walker's ability is activated; another walker's is not", () => {
    const g = table()
      .seat(0)
      .battlefield(JACE.name, WALKER.name, 'Island')
      .hand(MACHINATIONS.name)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(0).cast(MACHINATIONS.name, { pay: true });
    // Both pass: the instant resolves, the Bolt waits; the active player passes again.
    g.act(0).pass();
    g.act(1).pass();
    g.expect.stack([BOLT]);
    g.act(1).pass();
    expect(g.act(0).try.activate(WALKER.name, { ability: 0 }).ok).toBe(false);
    g.act(0).activate(JACE.name, { ability: 0 });
    g.expect.counters(JACE.name, { loyalty: 4 });
    g.expect.stack([`${JACE.name} (ability)`, BOLT]);
  });
});
