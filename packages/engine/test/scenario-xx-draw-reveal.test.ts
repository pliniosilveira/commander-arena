// "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your
// hand and put all other cards revealed this way on the bottom of your library in any order." (Abundance): the replacement `drawRevealUntil`, on all three ways the engine draws: the
// draw step, the instruction `draw` of a resolving spell, and the draw that goes on after the questions are declined.
// Pins: CR 614.1a (an optional replacement of a permanent), CR 616.1 (the player chooses the order of several replacements of one draw: dredge, a second one, Notion Thief's, a
// "draw two instead"), CR 614.5 (an effect applies once to a draw), CR 121.1 (a replaced draw is not a draw: nothing that triggers on drawing triggers), CR 121.2 (a draw of several
// cards is replaced one card at a time), CR 701.20 (reveal), CR 401.4 (the cards go to the bottom in the order the owner chooses), CR 704.5b (an empty library loses only to a draw
// that happens), 3 and 4 players. Cards are SYNTHETIC (src/cards/fixtures/synthetic-draw-reveal.ts and others).
import { describe, expect, test } from 'vitest';
import { type ObjectId, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const OPEN = 'SYNTHETIC Open Hand';
const THIEF = 'SYNTHETIC Draw Thief';
const DEEP = 'SYNTHETIC Deep Memory';
const DRAW_REIGN = 'SYNTHETIC Draw Reign';
const STUDY = 'SYNTHETIC Quick Study'; // instant: draw a card
const TWIN = 'SYNTHETIC Twin Draw'; // sorcery: draw two cards
const WATCHER = 'SYNTHETIC Draw Watcher'; // whenever you draw a card, you gain 1 life
const CAREFUL = 'SYNTHETIC Careful Study'; // a nonland card with a name of its own
const FILLER = Array.from({ length: 10 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;

const nameOf = (g: ScenarioGame, id: ObjectId): string | undefined => {
  const card = g.state.objects[id]?.card;
  const instance = card == null ? undefined : g.state.cards[card];
  return instance === undefined ? undefined : g.state.definitions[instance.definition]?.name;
};
const handNames = (g: ScenarioGame, seat = 0): (string | undefined)[] =>
  (g.state.seats[seat]?.hand ?? []).map((id) => nameOf(g, id));
const libraryNames = (g: ScenarioGame, seat = 0): (string | undefined)[] =>
  (g.state.seats[seat]?.library ?? []).map((id) => nameOf(g, id));
const drawn = (g: ScenarioGame): number => g.events.filter((e) => e.kind === 'cardDrawn').length;
const pendingKind = (g: ScenarioGame): string | undefined => g.state.pending?.kind;
const pendingPurpose = (g: ScenarioGame): unknown =>
  g.state.pending !== null && 'purpose' in g.state.pending ? g.state.pending.purpose : undefined;

/** Seat 0 in the precombat main phase of turn 3 with `mine` on the battlefield, the instants in hand and `library` on top of its library (top first). */
function main(
  hand: readonly string[],
  mine: readonly string[],
  library: readonly string[],
  configure: (b: Builder) => Builder = (b) => b,
): ScenarioGame {
  const b: Builder = scenario()
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .battlefield(...mine);
  for (const name of library) b.library(name);
  const withSeat1 = configure(b.seat(1).library(...FILLER));
  return withSeat1.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Casts Quick Study and lets it resolve, so that its draw is asked about. */
function drawByEffect(g: ScenarioGame, spell = STUDY): void {
  g.act(0).cast(spell, { pay: true });
  g.passAll();
}

describe('the card is valid', () => {
  test(OPEN, () => {
    expect(validateCard(syntheticCard(OPEN))).toEqual([]);
  });
});

describe('a draw by a resolving spell (the instruction draw)', () => {
  test('accepting, nonland: the cards are revealed until a nonland card, which goes to the hand; the others go to the bottom in the order chosen', () => {
    const g = main([STUDY], [OPEN], ['Plains', 'Island', CAREFUL, 'Forest', ...FILLER]);
    drawByEffect(g);
    expect(pendingKind(g)).toBe('confirmOptional');
    expect(pendingPurpose(g)).toBe('drawReveal');
    g.act(0).accept();
    expect(pendingKind(g)).toBe('chooseOption');
    expect(pendingPurpose(g)).toBe('drawRevealKind');
    g.act(0).chooseOption('nonland');
    // Two cards were revealed and not taken: the owner chooses their order (CR 401.4).
    expect(pendingKind(g)).toBe('arrangeCards');
    g.act(0).arrange({
      top: [],
      other: [
        { name: 'Island', zone: 'library', seat: 0 },
        { name: 'Plains', zone: 'library', seat: 0, nth: 0 },
      ],
    });
    expect(handNames(g)).toEqual([CAREFUL]);
    const library = libraryNames(g);
    expect(library.slice(0, 11)).toEqual(['Forest', ...FILLER]);
    expect(library.slice(-2)).toEqual(['Island', 'Plains']);
    expect(drawn(g)).toBe(0);
    const revealed = g.events.find((e) => e.kind === 'cardsRevealed');
    expect(revealed).toMatchObject({
      seat: 0,
      from: 'library',
      names: ['Plains', 'Island', CAREFUL],
    });
    g.expect.invariants();
  });

  test('land: the first card is a land, so it alone is revealed, goes to the hand and nothing is asked about the bottom', () => {
    const g = main([STUDY], [OPEN], ['Forest', CAREFUL, ...FILLER]);
    drawByEffect(g);
    g.act(0).accept();
    g.act(0).chooseOption('land');
    expect(pendingKind(g)).toBe('priority');
    expect(handNames(g)).toEqual(['Forest']);
    expect(libraryNames(g)[0]).toBe(CAREFUL);
    expect(drawn(g)).toBe(0);
    g.expect.librarySize(0, 11);
  });

  test('declining draws the top card as usual', () => {
    const g = main([STUDY], [OPEN], [CAREFUL, ...FILLER]);
    drawByEffect(g);
    g.act(0).decline();
    expect(handNames(g)).toEqual([CAREFUL]);
    expect(drawn(g)).toBe(1);
  });

  test('a replaced draw is not a draw: "whenever you draw a card" does not trigger, and the cards drawn this turn do not change', () => {
    const replaced = main([STUDY], [OPEN, WATCHER], [CAREFUL, ...FILLER]);
    drawByEffect(replaced);
    replaced.act(0).accept();
    replaced.act(0).chooseOption('nonland');
    replaced.passAll();
    expect(replaced.state.seats[0]?.life).toBe(20);
    expect(replaced.state.seats[0]?.cardsDrawnThisTurn).toBe(0);
    // The same game with the draw made: the trigger does gain the life.
    const normal = main([STUDY], [OPEN, WATCHER], [CAREFUL, ...FILLER]);
    drawByEffect(normal);
    normal.act(0).decline();
    normal.passAll();
    expect(normal.state.seats[0]?.life).toBe(21);
    expect(normal.state.seats[0]?.cardsDrawnThisTurn).toBe(1);
  });

  test('an empty library: the replacement may be used and the player does not lose; declining draws from it and loses', () => {
    const replaced = main([STUDY], [OPEN], []);
    // The library of seat 0 has only the cards the scenario put there: none.
    drawByEffect(replaced);
    expect(pendingPurpose(replaced)).toBe('drawReveal');
    replaced.act(0).accept();
    replaced.act(0).chooseOption('land');
    replaced.passAll();
    expect(replaced.state.seats[0]?.hasLost).toBe(false);
    expect(replaced.events.some((e) => e.kind === 'drewFromEmptyLibrary')).toBe(false);
    const declined = main([STUDY], [OPEN], []);
    drawByEffect(declined);
    declined.act(0).decline();
    expect(declined.events.some((e) => e.kind === 'drewFromEmptyLibrary')).toBe(true);
    expect(declined.state.seats[0]?.hasLost).toBe(true);
  });

  test('no card of the kind chosen: the whole library is revealed and goes back in the order the owner chooses', () => {
    const g = main([STUDY], [OPEN], ['Plains', 'Island', 'Forest']);
    drawByEffect(g);
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    expect(pendingKind(g)).toBe('arrangeCards');
    g.act(0).arrange({
      top: [],
      other: [
        { name: 'Forest', zone: 'library', seat: 0 },
        { name: 'Plains', zone: 'library', seat: 0, nth: 0 },
        { name: 'Island', zone: 'library', seat: 0 },
      ],
    });
    expect(handNames(g)).toEqual([]);
    expect(libraryNames(g)).toEqual(['Forest', 'Plains', 'Island']);
    expect(g.state.seats[0]?.hasLost).toBe(false);
  });

  test('a draw of several cards is replaced one card at a time: each card is asked about', () => {
    const g = main([TWIN], [OPEN], [CAREFUL, 'Forest', 'Island', ...FILLER]);
    drawByEffect(g, TWIN);
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    // The first card was replaced (Quick Study's card revealed first); the second is asked about too.
    expect(pendingPurpose(g)).toBe('drawReveal');
    g.act(0).decline();
    expect(drawn(g)).toBe(1);
    expect(handNames(g).sort()).toEqual([CAREFUL, 'Forest'].sort());
  });
});

describe('the draw step (CR 504.1)', () => {
  const toDrawStep = (library: readonly string[], mine: readonly string[] = [OPEN]) => {
    const b: Builder = scenario()
      .seat(0)
      .life(20)
      .battlefield('Island', ...mine);
    for (const name of library) b.library(name);
    const g = b
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    return g;
  };

  test('the question comes before the card is drawn; accepting reveals instead of drawing, then priority', () => {
    const g = toDrawStep(['Plains', 'Island', CAREFUL, 'Forest', ...FILLER]);
    expect(g.state.turn.step).toBe('draw');
    expect(pendingPurpose(g)).toBe('drawReveal');
    expect(handNames(g)).toEqual([]);
    g.act(0).accept();
    g.act(0).chooseOption('nonland');
    expect(pendingKind(g)).toBe('arrangeCards');
    g.act(0).arrange({
      top: [],
      other: [
        { name: 'Island', zone: 'library', seat: 0 },
        { name: 'Plains', zone: 'library', seat: 0, nth: 0 },
      ],
    });
    expect(pendingKind(g)).toBe('priority');
    expect(g.state.turn.step).toBe('draw');
    expect(handNames(g)).toEqual([CAREFUL]);
    expect(drawn(g)).toBe(0);
    expect(libraryNames(g).at(-1)).toBe('Plains');
    g.expect.invariants();
  });

  test('declining draws the first card of the step', () => {
    const g = toDrawStep([CAREFUL, ...FILLER]);
    g.act(0).decline();
    expect(handNames(g)).toEqual([CAREFUL]);
    expect(drawn(g)).toBe(1);
    expect(pendingKind(g)).toBe('priority');
  });

  test('the draw step of a player with an empty library: the replacement keeps them in the game', () => {
    const g = toDrawStep([]);
    g.act(0).accept();
    g.act(0).chooseOption('land');
    expect(g.state.seats[0]?.hasLost).toBe(false);
    expect(g.state.turn.step).toBe('draw');
  });
});

describe('several replacements of one draw: the player chooses (CR 616.1)', () => {
  test('dredge and the revealing replacement: either can be the one applied', () => {
    const viaOpen = main([STUDY], [OPEN], [CAREFUL, 'Forest', ...FILLER], (b) =>
      b.seat(0).graveyard(DEEP),
    );
    drawByEffect(viaOpen);
    expect(pendingPurpose(viaOpen)).toBe('dredge');
    viaOpen.act(0).decline();
    expect(pendingPurpose(viaOpen)).toBe('drawReveal');
    viaOpen.act(0).accept();
    viaOpen.act(0).chooseOption('land');
    expect(handNames(viaOpen)).toEqual(['Forest']);
    // The dredge card is still in the graveyard: nothing was milled.
    viaOpen.expect.zone(DEEP, 'graveyard', { seat: 0 });

    const viaDredge = main([STUDY], [OPEN], [CAREFUL, 'Forest', ...FILLER], (b) =>
      b.seat(0).graveyard(DEEP),
    );
    drawByEffect(viaDredge);
    viaDredge.act(0).accept();
    // Dredge replaced the draw: the revealing replacement is not asked about.
    expect(pendingKind(viaDredge)).toBe('priority');
    expect(handNames(viaDredge)).toEqual([DEEP]);
    expect(viaDredge.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
  });

  test('two of them: accepting the first ends the draw, declining it asks about the second', () => {
    const first = main([STUDY], [OPEN, OPEN], [CAREFUL, 'Forest', ...FILLER]);
    drawByEffect(first);
    first.act(0).accept();
    first.act(0).chooseOption('land');
    expect(pendingKind(first)).toBe('priority');
    expect(handNames(first)).toEqual(['Forest']);

    const second = main([STUDY], [OPEN, OPEN], [CAREFUL, 'Forest', ...FILLER]);
    drawByEffect(second);
    second.act(0).decline();
    expect(pendingPurpose(second)).toBe('drawReveal');
    second.act(0).accept();
    second.act(0).chooseOption('nonland');
    expect(handNames(second)).toEqual([CAREFUL]);
  });

  test("the effect of Notion Thief's kind: used first, the draw is replaced and the opponent's replacement never applies; declined, it applies and the thief's controller draws", () => {
    const configure = (b: Builder): Builder => b.seat(1).battlefield(THIEF);
    const used = main([STUDY], [OPEN], [CAREFUL, ...FILLER], configure);
    drawByEffect(used);
    used.act(0).accept();
    used.act(0).chooseOption('nonland');
    expect(handNames(used)).toEqual([CAREFUL]);
    expect(handNames(used, 1)).toEqual([]);
    expect(used.events.some((e) => e.kind === 'drawSkipped')).toBe(false);

    const declined = main([STUDY], [OPEN], [CAREFUL, ...FILLER], configure);
    drawByEffect(declined);
    declined.act(0).decline();
    expect(handNames(declined)).toEqual([]);
    expect(handNames(declined, 1)).toEqual(['Plains']);
    expect(declined.events.some((e) => e.kind === 'drawSkipped')).toBe(true);
  });

  test('"draw two cards instead": used on the draw it replaces it, declined it makes two draws and each of them is asked about', () => {
    const used = main([STUDY], [OPEN, DRAW_REIGN], [CAREFUL, 'Forest', ...FILLER]);
    drawByEffect(used);
    used.act(0).accept();
    used.act(0).chooseOption('nonland');
    expect(handNames(used)).toEqual([CAREFUL]);
    used.expect.noEvent({ kind: 'drawReplaced' });

    const declined = main([STUDY], [OPEN, DRAW_REIGN], [CAREFUL, 'Forest', ...FILLER]);
    drawByEffect(declined);
    declined.act(0).decline();
    // The draw became two draws: the first is asked about again (the second was never asked: its question comes when it is made).
    expect(pendingPurpose(declined)).toBe('drawReveal');
    declined.act(0).accept();
    declined.act(0).chooseOption('land');
    expect(pendingPurpose(declined)).toBe('drawReveal');
    declined.act(0).decline();
    expect(drawn(declined)).toBe(1);
    expect(handNames(declined).sort()).toEqual(['Forest', 'Plains'].sort());
  });
});

describe('with three and four players', () => {
  test('three players: the question goes to the player who would draw, not to the others', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .battlefield(OPEN)
      .seat(1)
      .library(...FILLER)
      .battlefield(OPEN)
      .seat(2)
      .hand(STUDY)
      .battlefield('Island')
      .library('Plains', CAREFUL, 'Forest', ...FILLER)
      .at('precombatMain', { active: 2, turn: 3 })
      .build();
    g.act(2).cast(STUDY, { pay: true });
    g.passAll();
    // Seat 2 draws and has no replacement of its own: the Open Hands of seats 0 and 1 are not theirs to use.
    expect(handNames(g, 2)).toEqual(['Plains']);
    expect(drawn(g)).toBe(1);
  });

  test('three players: the replacement of the player who draws is used by that player, and the other libraries do not move', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .battlefield(OPEN)
      .seat(2)
      .hand(STUDY)
      .battlefield('Island', OPEN)
      .library('Plains', CAREFUL, 'Forest', ...FILLER)
      .at('precombatMain', { active: 2, turn: 3 })
      .build();
    g.act(2).cast(STUDY, { pay: true });
    g.passAll();
    expect(g.deciding).toBe(2);
    expect(pendingPurpose(g)).toBe('drawReveal');
    g.act(2).accept();
    g.act(2).chooseOption('nonland');
    // One card was revealed and not taken: it has no order to choose and goes to the bottom by itself (CR 401.4).
    expect(handNames(g, 2)).toEqual([CAREFUL]);
    expect(libraryNames(g, 2).at(-1)).toBe('Plains');
    expect(g.state.seats[0]?.library.length).toBe(FILLER.length);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
  });

  test("four players: a thief's replacement of another opponent applies to the draw only when the replacement is declined", () => {
    const build = (): ScenarioGame =>
      scenario({ seats: 4 })
        .seat(0)
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .battlefield(THIEF)
        .seat(2)
        .library(...FILLER)
        .seat(3)
        .hand(STUDY)
        .battlefield('Island', OPEN)
        .library(CAREFUL, 'Forest', ...FILLER)
        .at('precombatMain', { active: 3, turn: 3 })
        .build();
    const used = build();
    used.act(3).cast(STUDY, { pay: true });
    used.passAll();
    used.act(3).accept();
    used.act(3).chooseOption('nonland');
    expect(handNames(used, 3)).toEqual([CAREFUL]);
    expect(handNames(used, 1)).toEqual([]);
    const declined = build();
    declined.act(3).cast(STUDY, { pay: true });
    declined.passAll();
    declined.act(3).decline();
    expect(handNames(declined, 3)).toEqual([]);
    expect(handNames(declined, 1)).toEqual(['Plains']);
    expect(handNames(declined, 0)).toEqual([]);
    expect(handNames(declined, 2)).toEqual([]);
  });
});
