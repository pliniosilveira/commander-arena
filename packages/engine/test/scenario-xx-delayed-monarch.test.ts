// Fight for the Throne and Okoye, Mighty and Adored (Wakanda Forever deck), the delayed abilities: "When the creature an opponent controls dies this turn, if you control your commander,
// you become the monarch." and "Whenever that creature attacks the monarch this turn, it gains double strike and trample until end of turn.", in a three-player game.
// Pins: CR 603.7 and 603.7c (a delayed ability is about the object the spell chose, made as the spell resolves, and ends with the turn: CR 514.2), CR 603.4 (the intervening "if" is read as
// the creature dies), CR 903.3 (a commander is a card its owner designated), CR 725.1 (the monarch), CR 508.1b (attacks a player, not a planeswalker) and CR 603.2c (each attack triggers once).
// Cards: the SYNTHETIC cards of this file and the real Grizzly Bears, Healer's Hawk, Serra Angel, Giant Spider, Llanowar Elves.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const FIGHT = 'SYNTHETIC Fight for a Crown';
const ESCORT = 'SYNTHETIC Royal Escort';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

// "Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls. When the creature an opponent controls dies this turn, if you control your
// commander, you become the monarch."
const fight = singleFaceCard({
  name: FIGHT,
  manaCost: ['1', 'G'],
  types: ['instant'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Put a +1/+1 counter on target creature you control. Then it fights target creature an opponent controls. When the creature an opponent controls dies this turn, if you control your commander, you become the monarch.',
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
      {
        id: 't2',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1', count: 1 },
        {
          kind: 'fight',
          fighters: { kind: 'target', id: 't1' },
          against: { kind: 'target', id: 't2' },
        },
        {
          kind: 'delayedDies',
          objects: { kind: 'target', id: 't2' },
          interveningIf: { kind: 'controlCommander', yours: true },
          effect: { kind: 'becomeMonarch', player: { kind: 'you' } },
        },
      ],
    },
  },
});

// "Put a +1/+1 counter on target creature. Whenever that creature attacks the monarch this turn, it gains double strike and trample until end of turn."
const escort = singleFaceCard({
  name: ESCORT,
  manaCost: ['G'],
  types: ['instant'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Put a +1/+1 counter on target creature. Whenever that creature attacks the monarch this turn, it gains double strike and trample until end of turn.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1', count: 1 },
        {
          kind: 'delayedAttacksPlayerWith',
          objects: { kind: 'target', id: 't1' },
          designation: 'monarch',
          effect: {
            kind: 'sequence',
            effects: [
              {
                kind: 'grantKeyword',
                objects: { kind: 'triggerSubject' },
                keyword: { kind: 'doubleStrike' },
                duration: 'untilEndOfTurn',
              },
              {
                kind: 'grantKeyword',
                objects: { kind: 'triggerSubject' },
                keyword: { kind: 'trample' },
                duration: 'untilEndOfTurn',
              },
            ],
          },
        },
      ],
    },
  },
});

describe('the cards are valid', () => {
  test.each([fight, escort])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a delayedDies without targets and without an intervening "if" is valid when its effect names no target (Kelsien)', () => {
    const face = fight.faces[0];
    if (face === undefined || face.spell === null || face.spell === undefined) {
      throw new Error('no spell');
    }
    const effects = face.spell.effect?.kind === 'sequence' ? face.spell.effect.effects : [];
    const delayed = effects[2];
    if (delayed?.kind !== 'delayedDies') throw new Error('no delayedDies');
    const bare = {
      ...fight,
      faces: [
        {
          ...face,
          spell: {
            ...face.spell,
            effect: {
              kind: 'sequence',
              effects: [
                effects[0],
                effects[1],
                { kind: 'delayedDies', objects: delayed.objects, effect: delayed.effect },
              ],
            },
          },
        },
      ],
    } as never;
    expect(validateCard(bare)).toEqual([]);
  });
});

const fightTable = (
  opts: { readonly commander?: boolean; readonly big?: boolean; readonly monarch?: number } = {},
): ScenarioGame =>
  scenario({ seats: 3 })
    .seat(0)
    .define(fight)
    .library(...LIBRARY)
    .hand(FIGHT)
    .battlefield('Forest', 'Forest')
    .battlefield(BEARS, { label: 'mine' })
    .battlefield(SPIDER, { label: 'commander', commander: opts.commander === true })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(opts.big === true ? ANGEL : HAWK, { label: 'theirs' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(HAWK, { label: 'other' })
    .at('precombatMain', {
      active: 0,
      ...(opts.monarch === undefined ? {} : { monarch: opts.monarch }),
    })
    .build();

describe('"When the creature an opponent controls dies this turn, if you control your commander, you become the monarch." (CR 603.7, 603.4)', () => {
  test('the creature dies and you control your commander: you become the monarch', () => {
    const g = fightTable({ commander: true });
    g.act(0).cast(FIGHT, { targets: ['mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.zone(HAWK, 'graveyard', { seat: 1 });
    g.expect.monarch(0);
    g.expect.invariants();
  });

  test('no commander of yours is on the battlefield: nobody becomes the monarch', () => {
    const g = fightTable({ commander: false });
    g.act(0).cast(FIGHT, { targets: ['mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.zone(HAWK, 'graveyard', { seat: 1 });
    g.expect.monarch(null);
  });

  test('the creature survives the fight: nothing happens (and the delayed ability waits for the end of the turn)', () => {
    const g = fightTable({ commander: true, big: true });
    g.act(0).cast(FIGHT, { targets: ['mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 1 });
    g.expect.monarch(null);
    expect(g.state.delayedTriggers.length).toBe(1);
    g.advanceTo('cleanup');
    expect(g.state.delayedTriggers.length).toBe(0);
  });

  test('the monarch before is replaced: the player who was monarch is not any more', () => {
    const g = fightTable({ commander: true, monarch: 2 });
    g.act(0).cast(FIGHT, { targets: ['mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.monarch(0);
  });

  test('the creature of the third player is chosen as well as the first', () => {
    const g = fightTable({ commander: true });
    g.act(0).cast(FIGHT, { targets: ['mine', 'other'], pay: true });
    g.passAll();
    g.expect.zone(HAWK, 'graveyard', { seat: 2 });
    g.expect.monarch(0);
  });
});

const escortTable = (monarch: number | null, attackerSeat = 0): ScenarioGame =>
  scenario({ seats: 3 })
    .seat(0)
    .define(escort)
    .library(...LIBRARY)
    .hand(ESCORT)
    .battlefield('Forest')
    .battlefield(BEARS, { label: 'runner' })
    .battlefield(SPIDER, { label: 'other runner' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(ANGEL)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(WALKER, 'Island')
    .battlefield(HAWK)
    .at('precombatMain', {
      active: attackerSeat,
      ...(monarch === null ? {} : { monarch }),
    })
    .build();

describe('"Whenever that creature attacks the monarch this turn, it gains double strike and trample" (CR 603.7, 508.1b)', () => {
  test('the creature attacks the monarch: it gains double strike and trample', () => {
    const g = escortTable(1);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'runner', target: { player: 1 } }]);
    g.passAll();
    g.expect.derived('runner', { keywords: ['doubleStrike', 'trample'] });
    g.expect.invariants();
  });

  test('it attacks a player who is not the monarch: nothing', () => {
    const g = escortTable(1);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'runner', target: { player: 2 } }]);
    g.expect.stack([]);
  });

  test("an attack on the monarch's planeswalker is not an attack on the monarch (CR 508.6)", () => {
    const g = escortTable(2);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'runner', target: WALKER }]);
    g.expect.stack([]);
  });

  test('another creature of yours that attacks the monarch gets nothing: it is about the one chosen', () => {
    const g = escortTable(1);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'other runner', target: { player: 1 } }]);
    g.expect.stack([]);
  });

  test('the delayed ability is made as the spell resolves and ends with the turn (CR 514.2)', () => {
    const g = escortTable(1);
    expect(g.state.delayedTriggers.length).toBe(0);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    expect(g.state.delayedTriggers.length).toBe(1);
    g.advanceTo('cleanup');
    expect(g.state.delayedTriggers.length).toBe(0);
  });

  test('with no monarch it does nothing', () => {
    const g = escortTable(null);
    g.act(0).cast(ESCORT, { targets: ['runner'], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'runner', target: { player: 1 } }]);
    g.expect.stack([]);
  });
});
