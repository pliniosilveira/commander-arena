// A triggered ability that an effect gives for good to a card in exile and that works there (CR 113.6b, 613.1f, 400.7): the voyage of Cosima, God of the Voyage, written as an AST around
// a SYNTHETIC card. "At the beginning of your upkeep, you may exile this. If you do, it gains \"Whenever a land you control enters, if this card is exiled, you may put a voyage counter on it.
// If you don't, return this card to the battlefield with X +1/+1 counters on it and draw X cards, where X is the number of voyage counters on it.\""
// Pins: CR 603.4 (the intervening "if" is read as the event happens and again as the ability resolves), 400.7 (the returned card is a new object: X is read before it moves), 122.6 and
// 614.1c (it enters with the counters), 608.2c ("if you don't" after "you may"), 108.4 (a card in exile has no controller: its owner controls the ability).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const NAME = 'SYNTHETIC Voyager';

const inner: Ability = {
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
          count: 1,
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
                amount: {
                  kind: 'countersOn',
                  of: { kind: 'this' },
                  counter: 'voyage',
                },
              },
            },
            {
              kind: 'draw',
              player: { kind: 'you' },
              count: {
                kind: 'countersOn',
                of: { kind: 'this' },
                counter: 'voyage',
              },
            },
          ],
        },
      },
    ],
  },
};

const VOYAGER: CardDefinition = singleFace({
  name: NAME,
  manaCost: ['2', 'U'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 4,
  oracleText: 'SYNTHETIC: see the comment of this test.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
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
              abilities: [inner],
              duration: 'permanent',
            },
          },
        ],
      },
    },
  ],
});

const FILLER = Array.from({ length: 12 }, () => 'Island');

function build(seats: 2 | 3 | 4) {
  let b = scenario({ seats })
    .define(VOYAGER)
    .seat(0)
    .battlefield(VOYAGER.name)
    .hand('Forest', 'Forest', 'Forest', 'Forest')
    .library(...FILLER);
  for (let seat = 1; seat < seats; seat += 1)
    b = b
      .seat(seat as 1 | 2 | 3)
      .hand('Mountain')
      .library(...FILLER);
  const g = b.at('end', { active: seats - 1, turn: 3 }).build();
  // The upkeep of seat 0 is the next turn: the beginning of the step is an event, so the trigger is found.
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

describe('the card is valid', () => {
  test('no validation issue', () => {
    expect(validateCard(VOYAGER).map((i) => `${i.path}: ${i.message}`)).toEqual([]);
  });
});

const exiledCard = (g: ReturnType<typeof build>) => {
  const [card] = g.find({ name: NAME, zone: 'exile' });
  if (card === undefined) throw new Error(`${NAME} is not in exile`);
  return card;
};

/** Seat 0's upkeep: the exile is offered and accepted. */
function exileIt(g: ReturnType<typeof build>): void {
  g.pass();
  g.pass();
  g.pass();
  g.act(0).accept();
  g.expect.zone(NAME, 'exile', { seat: 0 });
}

/** Seat 0 plays a land in its first main phase (the next one that comes) and the trigger (if any) goes on the stack. */
function land(g: ReturnType<typeof build>, _nth?: number): void {
  if ((g.state.seats[0]?.landsPlayedThisTurn ?? 0) > 0 || g.state.turn.activeSeat !== 0) {
    do {
      g.advanceTo('end');
      g.advanceTo('upkeep', { turn: 'next' });
    } while (g.state.turn.activeSeat !== 0);
  }
  g.advanceTo('precombatMain');
  g.act(0).playLand('Forest[1]');
}

describe('validation of "if ~ is exiled"', () => {
  const withInner = (ability: Ability): CardDefinition =>
    singleFace({
      name: 'SYNTHETIC Voyager Bad',
      manaCost: ['2'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'SYNTHETIC.',
      abilities: [ability],
    });
  const issues = (card: CardDefinition) => validateCard(card).map((i) => i.message);

  test('the condition needs an ability that works from exile', () => {
    const { functionsIn: _gone, ...onBattlefield } = inner as Extract<
      Ability,
      { kind: 'triggered' }
    >;
    expect(issues(withInner(onBattlefield as Ability)).join('\n')).toContain(
      "thisExiled needs functionsIn: 'exile'",
    );
  });

  test('an ability that works from exile watches other permanents, not its own card', () => {
    const own: Ability = {
      ...(inner as Extract<Ability, { kind: 'triggered' }>),
      trigger: { kind: 'dies', what: { kind: 'this' } },
    } as Ability;
    expect(issues(withInner(own)).join('\n')).toContain('works from exile');
  });
});

describe('a card in exile with a given trigger (CR 113.6b, 400.7)', () => {
  test('a land entering makes the exiled card trigger, and "you may" puts a voyage counter on it', () => {
    const g = build(3);
    exileIt(g);
    land(g, 1);
    g.expect.stack([`${NAME} (ability)`]);
    g.pass();
    g.pass();
    g.pass();
    g.act(0).accept();
    g.expect.counters(exiledCard(g).id, { voyage: 1 });
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('declining puts the card back with a +1/+1 counter for each voyage counter and draws that many cards (X read before the zone change)', () => {
    const g = build(3);
    exileIt(g);
    land(g, 1);
    g.pass();
    g.pass();
    g.pass();
    g.act(0).accept();
    land(g, 2);
    g.pass();
    g.pass();
    g.pass();
    g.act(0).accept();
    g.expect.counters(exiledCard(g).id, { voyage: 2 });
    land(g, 3);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.pass();
    g.pass();
    g.pass();
    g.act(0).decline();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(g.id(NAME), { '+1/+1': 2 });
    g.expect.pt(NAME, 4, 6);
    // Two voyage counters: two cards were drawn after the card came back.
    expect(g.state.seats[0]?.hand.length).toBe(before + 2);
    g.expect.invariants();
  });

  test('a land an opponent controls entering does not trigger it (CR 603.2: "a land you control")', () => {
    const g = build(3);
    exileIt(g);
    g.advanceTo('end');
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.act(1).playLand('Mountain');
    expect(g.state.stack).toHaveLength(0);
    g.expect.zone(NAME, 'exile', { seat: 0 });
  });

  test('the trigger works only while the card is exiled: once it is back, the condition is false and the old ability is gone (CR 400.7)', () => {
    const g = build(3);
    exileIt(g);
    land(g, 1);
    g.pass();
    g.pass();
    g.pass();
    g.act(0).decline();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(g.id(NAME), {});
    // No further trigger: the new object has none of the given abilities.
    g.advanceTo('end');
    expect(g.state.stack).toHaveLength(0);
  });
});
