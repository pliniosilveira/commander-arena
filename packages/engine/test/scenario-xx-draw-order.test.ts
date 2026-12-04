// CR 616.1: the replacement effects of one draw, optional or not, are ordered by the player who would draw, in one list (the decision `chooseOption` of purpose `replacement` with
// `replacement.draw`; the answer is `plan:` and the keys of the rows applied, in order). Pins: the list only when the order or the switch of an optional one can change the result
// (CR 616.1), the first row of the plan applied and the rows it ends not reached (CR 614.5), the events a replacement makes checked again with a question of their own (CR 616.1,
// 614.5), an empty library (CR 704.5b), the commander of CR 903.9b for the card dredge and a revealing replacement put into the hand, and 3 and 4 seats (CR 101.4: only the player
// who would draw is asked). Cards are SYNTHETIC (src/cards/fixtures/synthetic-draw-reveal.ts, synthetic-hashaton-g3.ts, synthetic-niv-draw.ts).
import { describe, expect, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';

const OPEN = 'SYNTHETIC Open Hand';
const THIEF = 'SYNTHETIC Draw Thief';
const DEEP = 'SYNTHETIC Deep Memory';
const REIGN = 'SYNTHETIC Draw Reign'; // "If you would draw a card except the first one in each draw step, draw two cards instead"
const VETO = 'SYNTHETIC Draw Veto'; // "If you would draw a card, skip that draw instead"
const STUDY = 'SYNTHETIC Quick Study';
const CAREFUL = 'SYNTHETIC Careful Study';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;

const nameOf = (g: ScenarioGame, id: number | string): string | undefined => {
  const card = g.state.objects[id as never]?.card;
  const instance = card == null ? undefined : g.state.cards[card];
  return instance === undefined ? undefined : g.state.definitions[instance.definition]?.name;
};
const handNames = (g: ScenarioGame, seat = 0): (string | undefined)[] =>
  (g.state.seats[seat]?.hand ?? []).map((id) => nameOf(g, id));
const pendingPurpose = (g: ScenarioGame): unknown =>
  g.state.pending !== null && 'purpose' in g.state.pending ? g.state.pending.purpose : undefined;
const rowsOf = (g: ScenarioGame) => {
  const d = g.state.pending;
  return d?.kind === 'chooseOption' && d.replacement !== undefined && 'draw' in d.replacement
    ? d.replacement.choices
    : [];
};
const asked = (g: ScenarioGame): boolean => pendingPurpose(g) === 'replacement';
const plan = (g: ScenarioGame, ...kinds: string[]): string =>
  `plan:${kinds.map((k) => rowsOf(g).find((c) => c.kind === k)?.option ?? k).join(',')}`;

function main(
  seats: number,
  mine: readonly string[],
  library: readonly string[],
  configure: (b: Builder) => Builder = (b) => b,
  graveyard: readonly string[] = [],
): ScenarioGame {
  let b: Builder = scenario({ seats });
  b = b
    .seat(0)
    .hand(STUDY)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .battlefield(...mine);
  for (const name of library) b.library(name);
  for (const name of graveyard) b.graveyard(name);
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library(...FILLER);
  return configure(b).at('precombatMain', { active: 0, turn: 3 }).build();
}
const draw = (g: ScenarioGame): void => {
  g.act(0).cast(STUDY, { pay: true });
  g.passAll();
};

describe('mandatory replacements: asked only when the order can change the result', () => {
  test('a Notion Thief and "draw two instead": the order changes who draws, so the list is asked; each order gives its result', () => {
    const build = () =>
      main(2, [REIGN], ['Forest', CAREFUL, ...FILLER], (b) => b.seat(1).battlefield(THIEF));
    const thiefFirst = build();
    draw(thiefFirst);
    expect(asked(thiefFirst)).toBe(true);
    expect(rowsOf(thiefFirst).map((r) => [r.kind, r.optional])).toEqual([
      ['drawInstead', false],
      ['drawRedirect', false],
    ]);
    thiefFirst.act(0).chooseOption(plan(thiefFirst, 'drawRedirect', 'drawInstead'));
    // The thief skipped the draw and its controller drew: "draw two instead" never applied to the draw that no longer existed.
    expect(handNames(thiefFirst)).toEqual([]);
    expect(handNames(thiefFirst, 1)).toEqual(['Plains']);

    const insteadFirst = build();
    draw(insteadFirst);
    insteadFirst.act(0).chooseOption(plan(insteadFirst, 'drawInstead', 'drawRedirect'));
    // Two draws, and the thief replaced each of them (a new event each, one row: nothing to ask).
    expect(asked(insteadFirst)).toBe(false);
    expect(handNames(insteadFirst)).toEqual([]);
    expect(handNames(insteadFirst, 1)).toEqual(['Plains', 'Plains']);
  });

  test('two Notion Thieves of one controller: the same result in either order, so nothing is asked', () => {
    const g = main(2, [], [CAREFUL, ...FILLER], (b) => b.seat(1).battlefield(THIEF, THIEF));
    draw(g);
    expect(asked(g)).toBe(false);
    expect(handNames(g)).toEqual([]);
    expect(handNames(g, 1)).toEqual(['Plains']);
  });

  test('two Notion Thieves of different controllers: asked; the one chosen replaces the draw and the other replaces the draw that results', () => {
    const build = () =>
      main(3, [], [CAREFUL, ...FILLER], (b) =>
        b.seat(1).battlefield(THIEF).seat(2).battlefield(THIEF),
      );
    const g = build();
    draw(g);
    expect(asked(g)).toBe(true);
    const rows = rowsOf(g);
    expect(rows.map((r) => r.outcome.by).sort()).toEqual([1, 2]);
    // The thief of seat 2 first: seat 2 would skip nothing, it draws; that draw is replaced by the thief of seat 1 (seat 2 is its opponent), so seat 1 draws.
    const two = rows.find((r) => r.outcome.by === 2);
    g.act(0).chooseOption(
      `plan:${rows
        .map((r) => r.option)
        .sort((a) => (a === two?.option ? -1 : 1))
        .join(',')}`,
    );
    expect(asked(g)).toBe(false);
    expect(handNames(g, 2)).toEqual([]);
    expect(handNames(g, 1)).toEqual(['Plains']);
    expect(handNames(g)).toEqual([]);
  });

  test('a new event is asked again only when the order can still change the result: "draw two instead" next to two thieves of different controllers', () => {
    const g = main(3, [REIGN], [CAREFUL, 'Forest', ...FILLER], (b) =>
      b.seat(1).battlefield(THIEF).seat(2).battlefield(THIEF),
    );
    draw(g);
    expect(
      rowsOf(g)
        .map((r) => r.kind)
        .sort(),
    ).toEqual(['drawInstead', 'drawRedirect', 'drawRedirect']);
    g.act(0).chooseOption(
      `plan:${rowsOf(g)
        .map((r) => r.option)
        .join(',')}`,
    );
    // Two new draws, each with two thieves that lead to different draws: asked again, and for the second draw too.
    expect(asked(g)).toBe(true);
    expect(rowsOf(g).map((r) => r.kind)).toEqual(['drawRedirect', 'drawRedirect']);
    g.act(0).chooseOption(
      g.state.pending?.kind === 'chooseOption' ? (g.state.pending.options[0] ?? '') : '',
    );
    expect(asked(g)).toBe(true);
  });

  test('a skipped draw and a Notion Thief: skipping the draw gives nothing, the thief gives its controller a card; "draw two instead" next to the skip is the same as the skip', () => {
    const build = () => main(2, [VETO], [CAREFUL, ...FILLER], (b) => b.seat(1).battlefield(THIEF));
    const skip = build();
    draw(skip);
    expect(rowsOf(skip).map((r) => r.kind)).toEqual(['drawSkip', 'drawRedirect']);
    skip.act(0).chooseOption(plan(skip, 'drawSkip', 'drawRedirect'));
    expect(handNames(skip)).toEqual([]);
    expect(handNames(skip, 1)).toEqual([]);
    const thief = build();
    draw(thief);
    thief.act(0).chooseOption(plan(thief, 'drawRedirect', 'drawSkip'));
    expect(handNames(thief, 1)).toEqual(['Plains']);
    // "Draw two instead" and the skip lead to the same: nothing drawn.
    const same = main(1 + 1, [VETO, REIGN], [CAREFUL, ...FILLER]);
    draw(same);
    expect(asked(same)).toBe(false);
    expect(handNames(same)).toEqual([]);
  });

  test('a plan that leaves out a replacement that is not optional is refused', () => {
    const g = main(2, [REIGN], ['Forest', CAREFUL, ...FILLER], (b) => b.seat(1).battlefield(THIEF));
    draw(g);
    const only = rowsOf(g)[0]?.option;
    expect(() => g.act(0).chooseOption(`plan:${only}`)).toThrow();
  });

  test('an empty library: "draw two instead" with one card left loses the game on its second draw; the order that avoids it is the other', () => {
    const build = () => main(2, [REIGN, OPEN], ['Forest']);
    const loses = build();
    draw(loses);
    const question = loses.state.pending;
    expect(
      question?.kind === 'chooseOption' &&
        question.replacement !== undefined &&
        'draw' in question.replacement
        ? question.replacement.draw.library
        : -1,
    ).toBe(1);
    loses.act(0).chooseOption(plan(loses, 'drawInstead', 'drawReveal'));
    // Two draws: each is asked about the revealing replacement (one optional row), and both are declined; the second finds no card.
    loses.act(0).decline();
    loses.act(0).decline();
    expect(handNames(loses)).toEqual(['Forest']);
    expect(loses.state.seats[0]?.hasLost).toBe(true);
    const saved = build();
    draw(saved);
    saved.act(0).chooseOption(plan(saved, 'drawReveal', 'drawInstead'));
    saved.act(0).chooseOption('land');
    expect(handNames(saved)).toEqual(['Forest']);
    expect(saved.state.seats[0]?.hasLost).toBe(false);
  });
});

describe('optional replacements in the list', () => {
  test('the list is asked for an optional replacement beside a mandatory one; switching it off leaves the mandatory one', () => {
    const g = main(2, [OPEN], [CAREFUL, ...FILLER], (b) => b.seat(1).battlefield(THIEF));
    draw(g);
    expect(rowsOf(g).map((r) => [r.kind, r.optional])).toEqual([
      ['drawReveal', true],
      ['drawRedirect', false],
    ]);
    // Not reached: the reveal ends the event, so the thief below it never applies.
    expect(rowsOf(g).map((r) => r.outcome.ends)).toEqual([true, true]);
    g.act(0).chooseOption(plan(g, 'drawRedirect'));
    expect(handNames(g, 1)).toEqual(['Plains']);
  });

  test('dredge and a revealing replacement in the draw step: one list, and either can go first', () => {
    const build = () => {
      const b: Builder = scenario().seat(0).battlefield('Island', OPEN).graveyard(DEEP);
      b.library(CAREFUL);
      for (const name of FILLER) b.library(name);
      return b
        .seat(1)
        .library(...FILLER)
        .at('upkeep', { active: 0, turn: 3 })
        .build();
    };
    const g = build();
    g.passAll();
    expect(g.state.turn.step).toBe('draw');
    expect(asked(g)).toBe(true);
    g.act(0).chooseOption(plan(g, 'dredge', 'drawReveal'));
    expect(handNames(g)).toEqual([DEEP]);
    const h = build();
    h.passAll();
    h.act(0).chooseOption(plan(h, 'drawReveal', 'dredge'));
    h.act(0).chooseOption('nonland');
    expect(handNames(h)).toEqual([CAREFUL]);
    const none = build();
    none.passAll();
    none.act(0).chooseOption('plan:');
    expect(handNames(none)).toEqual([CAREFUL]);
  });
});

describe('the commander replacement of the card put into the hand (CR 903.9b)', () => {
  const COMMANDER = 'SYNTHETIC Careful Study';
  const library = (b: Builder, ...rest: string[]) => {
    b.library(COMMANDER, { commander: true });
    for (const name of rest) b.library(name);
  };

  test('a commander an Abundance-like replacement finds in the library: its owner is asked, and either answer works', () => {
    const build = () => {
      let b: Builder = scenario().seat(0).hand(STUDY).battlefield('Island', 'Island', OPEN);
      library(b, ...FILLER);
      b = b.seat(1).library(...FILLER);
      return b.at('precombatMain', { active: 0, turn: 3 }).build();
    };
    const toHand = build();
    draw(toHand);
    toHand.act(0).accept();
    toHand.act(0).chooseOption('nonland');
    toHand.expect.pending('commanderZone', 0);
    toHand.act(0).declineCommandZone();
    expect(handNames(toHand)).toEqual([COMMANDER]);
    const toCommand = build();
    draw(toCommand);
    toCommand.act(0).accept();
    toCommand.act(0).chooseOption('nonland');
    toCommand.expect.pending('commanderZone', 0);
    toCommand.act(0).sendToCommandZone();
    toCommand.expect.zone(COMMANDER, 'command', { seat: 0 });
    expect(handNames(toCommand)).toEqual([]);
    expect(toCommand.state.pending?.kind).toBe('priority');
  });

  test('a card that is not a commander is not asked', () => {
    const g = main(2, [OPEN], [CAREFUL, ...FILLER]);
    draw(g);
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    expect(g.state.pending?.kind).toBe('priority');
    expect(handNames(g)).toEqual([CAREFUL]);
  });

  test('a commander in the graveyard with dredge: asked after the choice, and the cards are milled either way', () => {
    const build = () => {
      const b: Builder = scenario().seat(0).hand(STUDY).battlefield('Island', 'Island');
      b.graveyard(DEEP, { commander: true });
      for (const name of FILLER) b.library(name);
      return b
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
    };
    const toCommand = build();
    draw(toCommand);
    toCommand.act(0).accept();
    toCommand.expect.pending('commanderZone', 0);
    toCommand.act(0).sendToCommandZone();
    toCommand.expect.zone(DEEP, 'command', { seat: 0 });
    expect(toCommand.state.seats[0]?.library.length).toBe(8);
    const toHand = build();
    draw(toHand);
    toHand.act(0).accept();
    toHand.act(0).declineCommandZone();
    expect(handNames(toHand)).toEqual([DEEP]);
    expect(toHand.state.seats[0]?.library.length).toBe(8);
  });

  test('in the draw step: a commander dredged or revealed asks the owner and the step goes on', () => {
    const b: Builder = scenario().seat(0).battlefield('Island', OPEN);
    library(b, ...FILLER);
    const g = b
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(COMMANDER, 'command', { seat: 0 });
    expect(g.state.turn.step).toBe('draw');
    expect(g.state.pending?.kind).toBe('priority');
  });
});
