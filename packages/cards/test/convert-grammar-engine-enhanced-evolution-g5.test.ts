// Enhanced Evolution (Commander 2020), group 5: Endless Sands and Otrimi, the Ever-Playful. The REAL Oracle text of the golden corpus goes through the grammar with no override and is
// played through applyAction, with three seats where an opponent matters.
// Pins: CR 607.2a (the cards a permanent exiled with its linked ability: only those, only the creature cards), CR 110.2a and 108.3 (each returns under its OWNER's control, a stolen creature
// goes back to its owner), CR 400.7 (a token that was exiled has ceased to exist; a permanent that is not a card is no creature card), CR 602.2 and 118.3 (sacrificing the land is a cost, and
// the ability still reads what the land exiled), CR 702.140a (a card "with mutate" lists a mutate cost), CR 510.2, 603.2 and 115.1 (the combat damage trigger and its target).
// The CR text of this checkout was not read for this file (the rules clone is only used to look rules up), so only rule numbers the repository's own comments already use are cited.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const LIB = Array.from({ length: 10 }, () => 'Plains');
const BEARS = 'Grizzly Bears';

describe('Endless Sands', () => {
  const sands = real('Endless Sands');
  const SPIRIT_TOKEN = 'Spirit';
  const MAKER = parsed(
    'SYNTHETIC Sands Maker',
    'Sorcery',
    'Create a 1/1 white Spirit creature token.',
    {
      manaCost: '{W}',
      colors: ['W'],
    },
  );

  /** Seat 0 controls the Desert, a Bear it owns and an Angel seat 1 owns; seat 2 is a bystander with a Bear of its own. */
  const table = () =>
    scenario({ seats: 3 })
      .define(sands)
      .seat(0)
      .library(...LIB)
      .battlefield(sands.name, { label: 'sands' })
      .battlefield('Plains', { count: 6 })
      .battlefield(BEARS, { label: 'bears0' })
      .seat(1)
      .library(...LIB)
      .battlefield('Serra Angel', { label: 'angel', controller: 0 })
      .seat(2)
      .library(...LIB)
      .battlefield(BEARS, { label: 'bears2' })
      .at('precombatMain', { active: 0 })
      .build();

  test('the real card is valid; the exile is linked and the return reads only creature cards', () => {
    expect(validateCard(sands)).toEqual([]);
    const abilities = sands.faces[0]?.abilities ?? [];
    expect(abilities[1]).toMatchObject({ effect: { kind: 'exile', linked: true } });
    expect(abilities[2]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'mana' }, { kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile', filter: { types: ['creature'] } },
        to: 'battlefield',
        controller: 'owner',
      },
    });
  });

  test('each creature card it exiled returns, a stolen one under its OWNER (CR 110.2a, 108.3)', () => {
    const g = table();
    g.act(0).activate(sands.name, { ability: 1, targets: ['bears0'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.act(0).activate(sands.name, { ability: 1, targets: ['angel'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Serra Angel', 'exile', { seat: 1 });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.act(0).activate(sands.name, { ability: 2, pay: true });
    g.passAll();
    g.expect.zone(sands.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    // The bystander's own Bear was never exiled with it.
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('the land is sacrificed as a cost, and the ability still returns what it exiled (CR 602.2, 118.3)', () => {
    const g = table();
    g.act(0).activate(sands.name, { ability: 1, targets: ['bears0'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.act(0).activate(sands.name, { ability: 2, pay: true });
    g.expect.zone(sands.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a token it exiled ceases to exist and does not come back (CR 400.7, 704.5d); the creature card does', () => {
    const g = scenario()
      .define(sands)
      .define(MAKER)
      .seat(0)
      .library(...LIB)
      .hand(MAKER.name)
      .battlefield(sands.name)
      .battlefield('Plains', { count: 7 })
      .battlefield(BEARS, { label: 'bears0' })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone(SPIRIT_TOKEN, 'battlefield', { seat: 0 });
    g.act(0).activate(sands.name, { ability: 1, targets: [SPIRIT_TOKEN], pay: true });
    g.passAll();
    g.expect.zone(SPIRIT_TOKEN, 'exile', { seat: 0, count: 0 });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.act(0).activate(sands.name, { ability: 1, targets: ['bears0'], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.act(0).activate(sands.name, { ability: 2, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIRIT_TOKEN, 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('a second Desert returns only what it exiled itself (CR 607.2a)', () => {
    const g = scenario({ seats: 3 })
      .define(sands)
      .seat(0)
      .library(...LIB)
      .battlefield(sands.name, { label: 'sandsA' })
      .battlefield(sands.name, { label: 'sandsB' })
      .battlefield('Plains', { label: 'p1' })
      .battlefield('Plains', { label: 'p2' })
      .battlefield('Plains', { label: 'p3' })
      .battlefield('Plains', { label: 'p4' })
      .battlefield('Plains', { label: 'p5' })
      .battlefield('Plains', { label: 'p6' })
      .battlefield('Plains', { label: 'p7' })
      .battlefield('Plains', { label: 'p8' })
      .battlefield(BEARS, { label: 'bearsA' })
      .battlefield('Giant Spider', { label: 'spiderB' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    // Each Desert taps for mana too, so the plains pay by hand and leave the other Desert untapped.
    g.act(0)
      .activate('sandsA', { ability: 1, targets: ['bearsA'] })
      .payManual(['p1', 'p2']);
    g.passAll();
    g.act(0)
      .activate('sandsB', { ability: 1, targets: ['spiderB'] })
      .payManual(['p3', 'p4']);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone('Giant Spider', 'exile', { seat: 0 });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.act(0).activate('sandsA', { ability: 2 }).payManual(['p1', 'p2', 'p3', 'p4']);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Giant Spider', 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Otrimi, the Ever-Playful', () => {
  const otrimi = real('Otrimi, the Ever-Playful');
  const MUTANT = real('Archipelagore');
  const HUMAN = parsed('SYNTHETIC Otrimi Human', 'Creature — Human', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });

  const table = (seats: 2 | 3) => {
    const b = scenario({ seats })
      .define(otrimi)
      .define(MUTANT)
      .define(HUMAN)
      .seat(0)
      .library(...LIB)
      .battlefield(otrimi.name)
      .graveyard(MUTANT.name, HUMAN.name, BEARS)
      .seat(1)
      .library(...LIB)
      .graveyard('Llanowar Elves');
    if (seats === 3)
      b.seat(2)
        .library(...LIB)
        .graveyard(MUTANT.name);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('the real card is valid and the trigger asks for a creature card with mutate in your graveyard', () => {
    expect(validateCard(otrimi)).toEqual([]);
    const trigger = otrimi.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      targets: [
        {
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', controller: 'you', types: ['creature'], hasMutate: true },
          },
        },
      ],
      effect: { kind: 'moveToZone', to: 'hand' },
    });
  });

  test('combat damage to a player returns a creature card with mutate from your graveyard, and only that one', () => {
    const g = table(3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(otrimi.name, { player: 2 });
    g.advanceTo('postcombatMain');
    g.expect.life(2, 34);
    g.expect.zone(MUTANT.name, 'hand', { seat: 0 });
    g.expect.zone(HUMAN.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // The mutate creature card in another player's graveyard is not yours to take.
    g.expect.zone(MUTANT.name, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('with no creature card with mutate in the graveyard the trigger has no target and does nothing', () => {
    const g = scenario()
      .define(otrimi)
      .define(HUMAN)
      .seat(0)
      .library(...LIB)
      .battlefield(otrimi.name)
      .graveyard(HUMAN.name)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(otrimi.name);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 34);
    g.expect.zone(HUMAN.name, 'graveyard', { seat: 0 });
  });
});
