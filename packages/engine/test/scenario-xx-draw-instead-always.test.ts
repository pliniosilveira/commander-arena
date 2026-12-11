// "If you would draw a card, draw two cards instead." (Thought Reflection) and "Max speed — If you would draw a card, draw two cards instead." (Vnwxt, Verbose Host): the replacement
// `drawInstead` with no exception, and with the `while` of max speed.
// Pins: CR 614.1a (a replacement effect of a permanent), CR 614.11a (the draws made instead are completed before the sequence goes on), CR 504.1 (the draw step: with no exception its draw is
// replaced too), CR 903.9b (a commander on top of the library is asked about each draw it is in), CR 702.178a and 702.179e (Max speed: the ability works only while the speed is 4).
// Cards are SYNTHETIC (inline here; "SYNTHETIC Quick Study" is the instant of src/cards/fixtures/synthetic-hashaton-g3.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const STUDY = 'SYNTHETIC Quick Study'; // instant: draw a card
const COMMANDER = 'Isamaru, Hound of Konda';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const holder = (name: string, text: string, ability: Ability): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: text,
    abilities: [ability],
  });

const ALWAYS = holder(
  'SYNTHETIC Echo Reflection',
  'If you would draw a card, draw two cards instead.',
  {
    kind: 'replacement',
    replacement: { kind: 'drawInstead', count: 2 },
  },
);
const MAX_SPEED = holder(
  'SYNTHETIC Speed Reflection',
  'Max speed — If you would draw a card, draw two cards instead.',
  {
    kind: 'replacement',
    replacement: {
      kind: 'drawInstead',
      count: 2,
      while: { kind: 'maxSpeed', player: { kind: 'you' } },
    },
  },
);

const handSize = (g: ScenarioGame, seat: 0 | 1 = 0): number =>
  g.state.seats[seat]?.hand.length ?? 0;
const replaced = (g: ScenarioGame): number =>
  g.events.filter((e) => e.kind === 'drawReplaced').length;

/** Seat 0 at the upkeep of turn 3, `holder` on the battlefield, with speed `speed` (none when null); the draw step comes next. */
function toDrawStep(
  card: CardDefinition,
  speed: number | null,
  library: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario> = (b) =>
    b.library(...FILLER),
): ScenarioGame {
  const b = scenario().define(card).seat(0).life(20).battlefield(card.name);
  const withSpeed = speed === null ? b : b.speed(speed);
  const g = library(withSpeed)
    .seat(1)
    .library(...FILLER)
    .at('upkeep', { active: 0, turn: 3 })
    .build();
  g.passAll();
  return g;
}

function main(card: CardDefinition, speed: number | null): ScenarioGame {
  const b = scenario()
    .define(card)
    .seat(0)
    .hand(STUDY)
    .battlefield('Island', 'Island', 'Island')
    .battlefield(card.name);
  return (speed === null ? b : b.speed(speed))
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('the cards are valid', () => {
  test.each([ALWAYS, MAX_SPEED])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('the exception, when present, is true; the while is a plain condition of the controller', () => {
    const face = (rule: Record<string, unknown>): CardDefinition =>
      holder('SYNTHETIC Bad', 'x', {
        kind: 'replacement',
        replacement: { kind: 'drawInstead', count: 2, ...rule },
      } as never);
    expect(validateCard(face({ exceptFirstInDrawStep: false }))).not.toEqual([]);
    expect(validateCard(face({ count: 1 }))).not.toEqual([]);
    expect(
      validateCard(face({ while: { kind: 'maxSpeed', player: { kind: 'eachOpponent' } } })),
    ).not.toEqual([]);
    expect(
      validateCard(face({ while: { kind: 'thisMatches', filter: { types: ['land'] } } })),
    ).not.toEqual([]);
  });
});

describe('a draw by an effect', () => {
  test('is replaced by two draws', () => {
    const g = main(ALWAYS, null);
    g.act(0).cast(STUDY, { pay: true });
    g.passAll();
    expect(handSize(g)).toBe(2);
    expect(replaced(g)).toBe(1);
  });

  test('Max speed: replaced at speed 4 only', () => {
    const fast = main(MAX_SPEED, 4);
    fast.act(0).cast(STUDY, { pay: true });
    fast.passAll();
    expect(handSize(fast)).toBe(2);
    expect(replaced(fast)).toBe(1);

    const slow = main(MAX_SPEED, 3);
    slow.act(0).cast(STUDY, { pay: true });
    slow.passAll();
    expect(handSize(slow)).toBe(1);
    expect(replaced(slow)).toBe(0);

    const none = main(MAX_SPEED, null);
    none.act(0).cast(STUDY, { pay: true });
    none.passAll();
    expect(handSize(none)).toBe(1);
  });
});

describe('the draw step (CR 504.1): with no exception its own draw is replaced', () => {
  test('two cards in the draw step, with the event', () => {
    const g = toDrawStep(ALWAYS, null);
    expect(g.state.turn.step).toBe('draw');
    expect(handSize(g)).toBe(2);
    expect(replaced(g)).toBe(1);
    expect(g.events.filter((e) => e.kind === 'cardDrawn')).toHaveLength(2);
  });

  test('Max speed: two cards at speed 4, one below it', () => {
    expect(handSize(toDrawStep(MAX_SPEED, 4))).toBe(2);
    expect(handSize(toDrawStep(MAX_SPEED, 3))).toBe(1);
    expect(handSize(toDrawStep(MAX_SPEED, null))).toBe(1);
  });

  test("the opponent's draw step is not replaced by my permanent", () => {
    const g = scenario()
      .define(ALWAYS)
      .seat(0)
      .battlefield(ALWAYS.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 1, turn: 2 })
      .build();
    g.passAll();
    expect(handSize(g, 1)).toBe(1);
    expect(replaced(g)).toBe(0);
  });

  test('a commander on top of the library is asked about, and the rest of the draws go on (CR 903.9b)', () => {
    const g = toDrawStep(ALWAYS, null, (b) =>
      b.library(COMMANDER, { commander: true }).library(...FILLER),
    );
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(COMMANDER, 'command', { seat: 0 });
    // The second of the two draws was made after the answer, and the step went on to priority.
    expect(handSize(g)).toBe(1);
    expect(g.state.pending?.kind).not.toBe('commanderZone');
    expect(g.state.turn.drawStepLeft).toBeUndefined();
    expect(replaced(g)).toBe(1);
  });

  test('the next draw step is not affected by what the last one kept', () => {
    const g = toDrawStep(ALWAYS, null);
    expect(handSize(g)).toBe(2);
    g.advanceTo('draw', { turn: 'next' });
    g.advanceTo('draw', { turn: 'next' });
    expect(handSize(g)).toBe(4);
  });
});
