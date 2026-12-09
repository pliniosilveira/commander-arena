// The Raining Cats and Dogs deck, group 3: "If an opponent would draw two or more cards, instead you and that player each draw a card." (`drawSplit`, Alms Collector) and "If you
// would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance." (`tokensInstead`
// in `either` mode, Jinnie Fay). Pins: CR 614.1a (a replacement effect of a permanent), CR 121.2 (the draw of several cards is one event), CR 614.5 (an effect replaces an event once),
// CR 616.1 (the affected player orders the effects), and 3 seats (only the opponents of the controller, only the tokens of the controller). The cards are SYNTHETIC
// (src/cards/fixtures/synthetic-cats-dogs-g3.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const COLLECTOR = 'SYNTHETIC Split Collector';
const COLLECTOR_TWIN = 'SYNTHETIC Split Collector Twin';
const DEEP = 'SYNTHETIC Triple Draw'; // draw three cards
const PAIR = 'SYNTHETIC Double Draw'; // draw two cards
const STUDY = 'SYNTHETIC Quick Study'; // draw a card
const REIGN = 'SYNTHETIC Draw Reign'; // "If you would draw a card except the first one in each draw step, draw two cards instead"
const CAT_DOG = 'SYNTHETIC Cat or Dog';
const CAT_DOG_TWIN = 'SYNTHETIC Cat or Dog Twin';
const MUSTER = 'SYNTHETIC Muster Call'; // two tapped 1/1 Soldiers
const CLUE_SPELL = 'SYNTHETIC Clue Spell';
const LIB = Array.from({ length: 10 }, () => 'Plains');

const hand = (g: ScenarioGame, seat: number): number => g.state.seats[seat]?.hand.length ?? 0;
const library = (g: ScenarioGame, seat: number): number => g.state.seats[seat]?.library.length ?? 0;
const rows = (g: ScenarioGame) => {
  const d = g.state.pending;
  return d?.kind === 'chooseOption' && d.replacement !== undefined && 'draw' in d.replacement
    ? d.replacement.choices
    : [];
};

/** The plan that applies the row `option` first (every row that is not optional is in a plan, CR 616.1). */
const firstPlan = (g: ScenarioGame, option: string | undefined): string => {
  const d = g.state.pending;
  const plan =
    d?.kind === 'chooseOption' ? d.options.find((o) => o.startsWith(`plan:${option},`)) : '';
  if (plan === undefined || plan === '') throw new Error(`no plan starting with ${option}`);
  return plan;
};

describe('the cards are valid', () => {
  test.each([COLLECTOR, CAT_DOG, DEEP])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('a choice of tokens names at least two tokens, and no token of its own', () => {
    const card = syntheticCard(CAT_DOG);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const original = face.abilities[0];
    if (original?.kind !== 'replacement' || original.replacement.kind !== 'tokensInstead') {
      throw new Error('not the replacement');
    }
    const withRule = (rule: Record<string, unknown>) =>
      ({
        ...card,
        faces: [
          {
            ...face,
            abilities: [
              {
                kind: 'replacement',
                replacement: { ...original.replacement, mode: 'either', ...rule },
              },
            ],
          },
        ],
      }) as never;
    const [cat, dog] = (original.replacement as unknown as { tokens: unknown[] }).tokens;
    expect(validateCard(withRule({ tokens: [cat, dog] }))).toEqual([]);
    expect(validateCard(withRule({ tokens: [cat] }))).not.toEqual([]);
    expect(validateCard(withRule({ tokens: [cat, 'Dog'] }))).not.toEqual([]);
    expect(validateCard(withRule({ tokens: [cat, dog], token: cat }))).not.toEqual([]);
  });
});

/** Seat 1 (the opponent of seat 0, who controls the replacements) casts `spell` in its own turn. */
function opponentCasts(spell: string, mine: readonly string[], seats = 2): ScenarioGame {
  let b = scenario({ seats })
    .seat(0)
    .battlefield(...mine)
    .library(...LIB);
  b = b
    .seat(1)
    .hand(spell)
    .battlefield('Island', 'Island', 'Island')
    .library(...LIB);
  for (let s = 2; s < seats; s += 1) b = b.seat(s).library(...LIB);
  const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
  g.act(1).cast(spell, { pay: true });
  g.passAll();
  return g;
}

describe('an opponent would draw two or more cards (CR 614.1a, 121.2)', () => {
  test('without the replacement: three cards for the opponent (the baseline)', () => {
    const g = opponentCasts(DEEP, []);
    expect([hand(g, 0), hand(g, 1)]).toEqual([0, 3]);
  });

  test('a draw of three becomes one card each for the controller and for that player', () => {
    const g = opponentCasts(DEEP, [COLLECTOR]);
    expect([hand(g, 0), hand(g, 1)]).toEqual([1, 1]);
    expect([library(g, 0), library(g, 1)]).toEqual([9, 9]);
    expect(g.events.filter((e) => e.kind === 'drawSplit')).toEqual([
      { kind: 'drawSplit', seat: 1, source: g.id(COLLECTOR) },
    ]);
    g.expect.invariants();
  });

  test('a draw of two is replaced as well', () => {
    const g = opponentCasts(PAIR, [COLLECTOR]);
    expect([hand(g, 0), hand(g, 1)]).toEqual([1, 1]);
  });

  test('a draw of one card is not: the replacement names two or more', () => {
    const g = opponentCasts(STUDY, [COLLECTOR]);
    expect([hand(g, 0), hand(g, 1)]).toEqual([0, 1]);
  });

  test('the controller’s own draws are not replaced', () => {
    const g = scenario()
      .seat(0)
      .hand(DEEP)
      .battlefield('Island', COLLECTOR)
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DEEP, { pay: true });
    g.passAll();
    expect([hand(g, 0), hand(g, 1)]).toEqual([3, 0]);
  });

  test('two of one controller apply once (CR 614.5): the same result in either order, nothing is asked', () => {
    const g = opponentCasts(DEEP, [COLLECTOR, COLLECTOR_TWIN]);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect([hand(g, 0), hand(g, 1)]).toEqual([1, 1]);
  });

  test('with "draw two instead" on the drawing player: the order is theirs (CR 616.1)', () => {
    const g = scenario()
      .seat(0)
      .battlefield(COLLECTOR)
      .library(...LIB)
      .seat(1)
      .hand(PAIR)
      .battlefield('Island', 'Island', 'Island', REIGN)
      .library(...LIB)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(PAIR, { pay: true });
    g.passAll();
    expect(rows(g).map((r) => r.kind)).toEqual(['drawInstead', 'drawSplit']);
    const split = rows(g).find((r) => r.kind === 'drawSplit');
    g.act(1).chooseOption(firstPlan(g, split?.option));
    // The split replaced the event; "draw two instead" did not (CR 614.5), so it replaces the one card the player draws in its place: 1 for the controller, 2 for the player.
    expect([hand(g, 0), hand(g, 1)]).toEqual([1, 2]);
  });

  test('with three seats: only the opponents of the controller, and the controllers differ: the player chooses who gets the card', () => {
    const build = () => {
      const g = scenario({ seats: 3 })
        .seat(0)
        .battlefield(COLLECTOR)
        .library(...LIB)
        .seat(1)
        .hand(DEEP)
        .battlefield('Island', 'Island', 'Island')
        .library(...LIB)
        .seat(2)
        .battlefield(COLLECTOR_TWIN)
        .library(...LIB)
        .at('precombatMain', { active: 1, turn: 3 })
        .build();
      g.act(1).cast(DEEP, { pay: true });
      g.passAll();
      return g;
    };
    const g = build();
    expect(rows(g).map((r) => r.kind)).toEqual(['drawSplit', 'drawSplit']);
    const two = rows(g).find((r) => r.object === g.id(COLLECTOR_TWIN));
    g.act(1).chooseOption(firstPlan(g, two?.option));
    // The Collector of seat 2 applied once: seat 2 and seat 1 draw a card each, seat 0 none.
    expect([hand(g, 0), hand(g, 1), hand(g, 2)]).toEqual([0, 1, 1]);
  });

  test('with three seats a Collector does not replace the draws of its controller’s opponents only: every other player is an opponent', () => {
    const g = opponentCasts(DEEP, [COLLECTOR], 3);
    expect([hand(g, 0), hand(g, 1), hand(g, 2)]).toEqual([1, 1, 0]);
  });
});

const count = (g: ScenarioGame, name: string, seat = 0): number =>
  g.state.battlefield.filter((id) => {
    const o = g.state.objects[id];
    return o?.token?.characteristics.name === name && o.controller === seat;
  }).length;

function castTokens(spell: string, mine: readonly string[], seats = 2): ScenarioGame {
  let b = scenario({ seats })
    .seat(0)
    .hand(spell)
    .battlefield('Plains', 'Mountain', ...mine);
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library(...LIB);
  const g = b.build();
  g.act(0).cast(spell, { pay: true });
  g.passAll();
  return g;
}

const choices = (g: ScenarioGame) => {
  const d = g.state.pending;
  return d?.kind === 'chooseOption' && d.replacement?.tokens !== undefined
    ? d.replacement.choices
    : [];
};
const answer = (g: ScenarioGame, startsWith: string): void => {
  const pick = choices(g).find((c) => c.text.startsWith(startsWith));
  if (pick === undefined) throw new Error(`no answer starting "${startsWith}"`);
  g.act(0).chooseOption(pick.option);
  g.passAll();
};

describe('you may instead create that many Cats or that many Dogs (CR 614.1a, 616.1)', () => {
  test('the question offers declining, the Cat and the Dog, with the tokens each would make', () => {
    const g = castTokens(MUSTER, [CAT_DOG]);
    expect(choices(g).map((c) => [c.text, c.outcome.total])).toEqual([
      [`Don't replace the tokens`, 2],
      ['Create that many 2/2 Cat tokens instead', 2],
      ['Create that many 3/1 Dog tokens instead', 2],
    ]);
  });

  test('the Cat: two Cats with haste replace the two Soldiers (tapped is not carried over)', () => {
    const g = castTokens(MUSTER, [CAT_DOG]);
    answer(g, 'Create that many 2/2 Cat');
    expect([count(g, 'Cat'), count(g, 'Dog'), count(g, 'Soldier')]).toEqual([2, 0, 0]);
    for (const id of g.state.battlefield) {
      const o = g.state.objects[id];
      if (o?.token) expect(o.tapped).toBe(false);
    }
    g.expect.derived(
      { name: 'Cat', zone: 'battlefield', nth: 0 },
      { colors: ['G'], keywords: ['haste'] },
    );
    g.expect.pt({ name: 'Cat', zone: 'battlefield', nth: 0 }, 2, 2);
    g.expect.invariants();
  });

  test('the Dog: that many 3/1 Dogs with vigilance', () => {
    const g = castTokens(MUSTER, [CAT_DOG]);
    answer(g, 'Create that many 3/1 Dog');
    expect([count(g, 'Cat'), count(g, 'Dog'), count(g, 'Soldier')]).toEqual([0, 2, 0]);
    g.expect.derived({ name: 'Dog', zone: 'battlefield', nth: 0 }, { keywords: ['vigilance'] });
    g.expect.pt({ name: 'Dog', zone: 'battlefield', nth: 0 }, 3, 1);
  });

  test('declining: the tokens as the spell described them (the two tapped Soldiers)', () => {
    const g = castTokens(MUSTER, [CAT_DOG]);
    answer(g, "Don't replace");
    expect([count(g, 'Cat'), count(g, 'Dog'), count(g, 'Soldier')]).toEqual([0, 0, 2]);
  });

  test('a Clue is a token too: one Cat in its place', () => {
    const g = castTokens(CLUE_SPELL, [CAT_DOG]);
    answer(g, 'Create that many 2/2 Cat');
    expect([count(g, 'Cat'), count(g, 'Clue')]).toEqual([1, 0]);
  });

  test('two of them apply once each (CR 614.5): the second replaces the tokens the first made, and is asked after the first', () => {
    const g = castTokens(MUSTER, [CAT_DOG, CAT_DOG_TWIN]);
    expect(choices(g)).toHaveLength(6);
    answer(g, 'Create that many 2/2 Cat');
    // The first effect is used up; the other still applies to the Cats.
    expect(choices(g)).toHaveLength(3);
    answer(g, 'Create that many 3/1 Dog');
    expect([count(g, 'Cat'), count(g, 'Dog')]).toEqual([0, 2]);
  });

  test("an opponent's does not apply to my tokens", () => {
    const g = scenario()
      .seat(0)
      .hand(CLUE_SPELL)
      .battlefield('Plains', 'Mountain')
      .seat(1)
      .battlefield(CAT_DOG)
      .library(...LIB)
      .build();
    g.act(0).cast(CLUE_SPELL, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect([count(g, 'Clue'), count(g, 'Cat')]).toEqual([1, 0]);
  });

  test('with three seats: the replacement of seat 2 applies to its own tokens only', () => {
    const g = castTokens(CLUE_SPELL, [], 3);
    expect(count(g, 'Clue')).toBe(1);
    const h = scenario({ seats: 3 })
      .seat(0)
      .hand(CLUE_SPELL)
      .battlefield('Plains', 'Mountain')
      .seat(1)
      .library(...LIB)
      .seat(2)
      .battlefield(CAT_DOG)
      .library(...LIB)
      .build();
    h.act(0).cast(CLUE_SPELL, { pay: true });
    h.passAll();
    expect([count(h, 'Clue'), count(h, 'Cat', 2)]).toEqual([1, 0]);
  });
});
