// Sanwell, Avenger Ace: "As long as an artifact creature you control is attacking, prevent all damage that would be dealt to Sanwell." and "Whenever Sanwell becomes tapped, exile the top
// six cards of your library. You may cast a Vehicle or artifact creature spell from among them. Then put the rest on the bottom of your library in a random order." (CR 615.1, 506.4,
// 603.2, 608.2g, 601.2, 401.4). The wording is the real one under a SYNTHETIC name.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SANWELL = parsed(
  'SYNTHETIC Sanwell',
  'Legendary Creature — Human Pilot',
  'As long as an artifact creature you control is attacking, prevent all damage that would be dealt to ~.\nWhenever ~ becomes tapped, exile the top six cards of your library. You may cast a Vehicle or artifact creature spell from among them. Then put the rest on the bottom of your library in a random order.',
  { manaCost: '{1}{W}', power: '3', toughness: '1', colors: ['W'] },
);
const CLOCKWORK = parsed('SYNTHETIC Clockwork', 'Artifact Creature — Construct', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const SKIFF = parsed('SYNTHETIC Skiff', 'Artifact — Vehicle', 'Crew 1', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });

describe('the parsed card', () => {
  test('is valid and both abilities are read', () => {
    expect(SANWELL.faces[0]?.abilities.length).toBe(2);
    expect(validateCard(SANWELL)).toEqual([]);
  });
});

describe('prevent all damage dealt to it while an artifact creature you control is attacking (CR 615.1, 506.4)', () => {
  const game = (attackers: readonly string[], seats = 2) => {
    let b = scenario({ seats })
      .define(SANWELL)
      .define(CLOCKWORK)
      .seat(0)
      .battlefield(SANWELL.name, { label: 'sanwell' })
      .battlefield(CLOCKWORK.name, { label: 'clock' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Plains', { count: 8 });
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2 | 3)
        .battlefield(CLOCKWORK.name, { label: `theirs${s}` })
        .library('Plains', { count: 8 });
    }
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(attackers, { player: 1 });
    return g;
  };
  const bolt = (g: ReturnType<typeof game>) => {
    g.act(0).cast('Lightning Bolt', { targets: ['sanwell'], pay: true });
    g.passAll();
  };

  test('with an artifact creature attacking, the damage is prevented', () => {
    const g = game(['clock']);
    bolt(g);
    g.expect.damage('sanwell', 0);
    g.expect.zone(SANWELL.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with only a creature that is not an artifact attacking, Sanwell is dealt damage and dies', () => {
    const g = game(['bears']);
    bolt(g);
    g.expect.zone(SANWELL.name, 'graveyard', { seat: 0 });
  });

  test('with nothing attacking, Sanwell dies to damage', () => {
    const g = scenario()
      .define(SANWELL)
      .define(CLOCKWORK)
      .seat(0)
      .battlefield(SANWELL.name)
      .battlefield(CLOCKWORK.name)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Plains', { count: 8 })
      .seat(1)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [SANWELL.name], pay: true });
    g.passAll();
    g.expect.zone(SANWELL.name, 'graveyard', { seat: 0 });
  });

  test("an opponent's attacking artifact creature does not count (three seats)", () => {
    const g = scenario({ seats: 3 })
      .define(SANWELL)
      .define(CLOCKWORK)
      .seat(0)
      .battlefield(SANWELL.name, { label: 'sanwell' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Plains', { count: 8 })
      .seat(1)
      .battlefield(CLOCKWORK.name, { label: 'theirs' })
      .library('Plains', { count: 8 })
      .seat(2)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(['theirs'], { player: 2 });
    g.pass(1);
    g.pass(2);
    g.act(0).cast('Lightning Bolt', { targets: ['sanwell'], pay: true });
    g.passAll();
    g.expect.zone(SANWELL.name, 'graveyard', { seat: 0 });
  });
});

describe('whenever it becomes tapped: exile six, cast an artifact creature or Vehicle, the rest to the bottom (CR 603.2, 608.2g, 401.4)', () => {
  const FILLER = ['Island', 'Swamp', 'Forest', 'Mountain', 'Plains', 'Island', 'Swamp'] as const;
  const board = (...top: readonly string[]) =>
    scenario()
      .define(SANWELL)
      .define(CLOCKWORK)
      .define(SKIFF)
      .define(TRINKET)
      .seat(0)
      .battlefield(SANWELL.name, { label: 'sanwell' })
      .battlefield('Plains', 'Plains')
      .library(...top, ...FILLER)
      .seat(1)
      .library('Plains', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const attack = (g: ReturnType<typeof board>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['sanwell'], { player: 1 });
    g.passAll();
  };

  test('an artifact creature among the six is cast for its mana cost and the rest go to the bottom', () => {
    const g = board(CLOCKWORK.name, 'Grizzly Bears', 'Island', 'Island', 'Island', 'Island');
    const before = g.state.seats[0]?.library.length ?? 0;
    const seventh = g.state.seats[0]?.library[6];
    attack(g);
    g.act(0).chooseCards(CLOCKWORK.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(CLOCKWORK.name, 'battlefield', { seat: 0 });
    const seat = g.state.seats[0];
    // Six cards were exiled, one was cast: five are back, at the bottom, so the library is one smaller.
    expect(seat?.library.length).toBe(before - 1);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(0);
    // The seventh card of the library is now on top.
    expect(seat?.library[0]).toBe(seventh);
    g.expect.invariants();
  });

  test('a Vehicle is offered too; a plain artifact is not', () => {
    const g = board(TRINKET.name, SKIFF.name, 'Island', 'Island', 'Island', 'Island');
    attack(g);
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    const [skiff] = g.find({ name: SKIFF.name, zone: 'exile' });
    expect(decision.legal).toEqual([skiff?.id]);
  });

  test('declining casts nothing and still puts all six on the bottom', () => {
    const g = board(CLOCKWORK.name, 'Grizzly Bears', 'Island', 'Island', 'Island', 'Island');
    const before = g.state.seats[0]?.library.length ?? 0;
    attack(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.noObject(CLOCKWORK.name, { zone: 'battlefield' });
    expect(g.state.seats[0]?.library.length).toBe(before);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(0);
  });

  test('with no artifact creature or Vehicle among the six nothing is asked and all go to the bottom', () => {
    const g = board('Grizzly Bears', TRINKET.name, 'Island', 'Island', 'Island', 'Island');
    const before = g.state.seats[0]?.library.length ?? 0;
    attack(g);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(g.state.seats[0]?.library.length).toBe(before);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(0);
  });
});
