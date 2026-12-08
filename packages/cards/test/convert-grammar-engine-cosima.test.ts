// Cosima, God of the Voyage (the front face of Cosima, God of the Voyage // The Omenkeel): "At the beginning of your upkeep, you may exile ~. If you do, it gains \"Whenever a land you control
// enters, if ~ is exiled, you may put a voyage counter on it. If you don't, return ~ to the battlefield with X +1/+1 counters on it and draw X cards, where X is the number of voyage counters
// on it.\"" The text is read through the grammar only (SYNTHETIC card around the real Oracle text) and played through applyAction in games of three players.
// Pins: CR 113.6b (an ability that works from exile), 603.4 (the intervening "if" is read as the event happens and again as the ability resolves), 400.7 (the card that comes back is a new
// object: X is read before it moves), 122.6 and 614.1c (it enters with the counters), 608.2c ("if you don't" after "you may"), 108.4 (a card in exile has no controller: its owner controls the ability).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const NAME = 'SYNTHETIC Voyager God';
const VOYAGER: CardDefinition = parsed(
  NAME,
  'Legendary Creature — God',
  'At the beginning of your upkeep, you may exile ~. If you do, it gains "Whenever a land you control enters, if ~ is exiled, you may put a voyage counter on it. If you don\'t, return ~ to the battlefield with X +1/+1 counters on it and draw X cards, where X is the number of voyage counters on it."',
  { manaCost: '{2}{U}', power: '2', toughness: '4', colors: ['U'] },
);
const FILLER = Array.from({ length: 14 }, () => 'Island');

describe('the parsed ability', () => {
  test('the card is valid; the exile is offered, and the card it makes gets an ability that works from exile', () => {
    expect(validateCard(VOYAGER)).toEqual([]);
    expect(VOYAGER.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'upkeep', whose: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'exile', objects: { kind: 'this' } } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: {
              kind: 'grantAbility',
              objects: { kind: 'moved' },
              duration: 'permanent',
              abilities: [
                {
                  kind: 'triggered',
                  trigger: { kind: 'landfall' },
                  interveningIf: { kind: 'thisExiled' },
                  functionsIn: 'exile',
                  effect: {
                    kind: 'sequence',
                    effects: [
                      {
                        kind: 'may',
                        effect: {
                          kind: 'addCounters',
                          objects: { kind: 'this' },
                          counter: 'voyage',
                        },
                      },
                      {
                        kind: 'conditional',
                        condition: { kind: 'not', term: { kind: 'didPrevious' } },
                        effect: {
                          kind: 'sequence',
                          effects: [
                            {
                              kind: 'moveToZone',
                              objects: { kind: 'this' },
                              to: 'battlefield',
                              controller: 'owner',
                              withCountersAmount: {
                                counter: '+1/+1',
                                amount: { kind: 'countersOn', counter: 'voyage' },
                              },
                            },
                            { kind: 'draw', count: { kind: 'countersOn', counter: 'voyage' } },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    });
  });
});

function build(seats: 2 | 3 | 4) {
  let b = scenario({ seats })
    .define(VOYAGER)
    .seat(0)
    .battlefield(VOYAGER.name)
    .hand('Forest', 'Forest', 'Forest', 'Forest')
    .library(...FILLER);
  for (let seat = 1; seat < seats; seat += 1) {
    b = b
      .seat(seat as 1 | 2 | 3)
      .hand('Mountain')
      .library(...FILLER);
  }
  const g = b.at('end', { active: seats - 1, turn: 3 }).build();
  // The upkeep of seat 0 is the next turn: the beginning of the step is an event.
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}
type Game = ReturnType<typeof build>;

/** Every player passes priority in turn: the ability on top of the stack resolves. */
function everyonePasses(g: Game): void {
  for (let i = 0; i < g.state.seats.length; i += 1) g.pass();
}

/** The upkeep trigger of seat 0 resolves and the exile is accepted. */
function exileIt(g: Game): void {
  everyonePasses(g);
  g.act(0).accept();
  g.expect.zone(NAME, 'exile', { seat: 0 });
}

/** Seat 0 plays a land in its next first main phase; the trigger of the exiled card goes on the stack. */
function land(g: Game): void {
  if ((g.state.seats[0]?.landsPlayedThisTurn ?? 0) > 0 || g.state.turn.activeSeat !== 0) {
    do {
      g.advanceTo('end');
      g.advanceTo('upkeep', { turn: 'next' });
    } while (g.state.turn.activeSeat !== 0);
  }
  g.advanceTo('precombatMain');
  g.act(0).playLand('Forest[1]');
}

/** The trigger of the exiled card resolves: `put` is the answer to "you may put a voyage counter". */
function answer(g: Game, put: boolean): void {
  everyonePasses(g);
  if (put) g.act(0).accept();
  else g.act(0).decline();
}

const exiledId = (g: Game) => {
  const [card] = g.find({ name: NAME, zone: 'exile' });
  if (card === undefined) throw new Error(`${NAME} is not in exile`);
  return card.id;
};

describe('Cosima in a game of three players (CR 113.6b, 603.4, 400.7, 122.6)', () => {
  test('declining the exile leaves the card on the battlefield and nothing else happens', () => {
    const g = build(3);
    everyonePasses(g);
    g.act(0).decline();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a land of its owner makes the exiled card trigger, and it takes a voyage counter', () => {
    const g = build(3);
    exileIt(g);
    land(g);
    g.expect.stack([`${NAME} (ability)`]);
    answer(g, true);
    g.expect.counters(exiledId(g), { voyage: 1 });
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the counter brings it back with a +1/+1 counter for each voyage counter, and draws that many cards', () => {
    const g = build(3);
    exileIt(g);
    land(g);
    answer(g, true);
    land(g);
    answer(g, true);
    g.expect.counters(exiledId(g), { voyage: 2 });
    land(g);
    const before = g.state.seats[0]?.hand.length ?? 0;
    answer(g, false);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(g.id(NAME), { '+1/+1': 2 });
    g.expect.pt(NAME, 4, 6);
    expect(g.state.seats[0]?.hand.length).toBe(before + 2);
    g.expect.invariants();
  });

  test('with no voyage counter it returns as a plain 2/4 and draws nothing', () => {
    const g = build(3);
    exileIt(g);
    land(g);
    const before = g.state.seats[0]?.hand.length ?? 0;
    answer(g, false);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.pt(NAME, 2, 4);
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });

  test('a land an opponent controls does not trigger it (CR 603.2)', () => {
    const g = build(3);
    exileIt(g);
    g.advanceTo('end');
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.act(1).playLand('Mountain');
    expect(g.state.stack).toHaveLength(0);
    g.expect.zone(NAME, 'exile', { seat: 0 });
  });

  test('the abilities given to the exiled card are gone once it is back: it exiles again only at an upkeep', () => {
    const g = build(4);
    exileIt(g);
    land(g);
    answer(g, false);
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.advanceTo('end');
    expect(g.state.stack).toHaveLength(0);
    g.expect.counters(g.id(NAME), {});
  });
});
