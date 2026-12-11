// "You may reveal the first card you draw each turn as you draw it. Whenever you reveal an instant or sorcery card this way, ..." (Inquisitor Eisenhorn).
// Pins: CR 701.20a (a reveal shows the card to all players; it is the player's choice), 121.1 (the card drawn is in the hand first; a draw that was replaced draws no card),
// 603.2 (the linked ability triggers from the reveal), 702.94a (Miracle's reveal is the same moment: one question and one reveal for a card both can reveal). The cards are
// SYNTHETIC (src/cards/fixtures/synthetic-miracle.ts).
import { describe, expect, test } from 'vitest';
import { getView, isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WATCHER = 'SYNTHETIC Reveal Watcher';
const BOLT = 'SYNTHETIC Miracle Bolt'; // {1}{R} instant, miracle {R}
const BEAST = 'SYNTHETIC Miracle Beast'; // creature, miracle {G}
const TWIN = 'SYNTHETIC Twin Draw'; // sorcery, draw two cards
const GIFT = 'SYNTHETIC Generous Gift'; // instant, target opponent draws a card
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

/** The draw step of seat 0's turn 3, `top` on top of seat 0's library, `watchers` Reveal Watchers under seat 0's control. */
function drawStep(top: string, watchers = 1, lands: (b: Builder) => Builder = (b) => b) {
  let mine = lands(scenario().seat(0).life(20));
  if (watchers > 0) mine = mine.battlefield(WATCHER, { count: watchers });
  const g = mine
    .library(top)
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('upkeep', { active: 0, turn: 3 })
    .build();
  g.passAll();
  return g;
}

const pass2 = (g: { pass(): void }) => {
  g.pass();
  g.pass();
};

describe('the offer: the first card drawn each turn, for the controller of the permanent', () => {
  test('the first card of the draw step asks its controller, with the question that names no cost', () => {
    const g = drawStep(GIFT);
    g.expect.pending('confirmOptional', 0);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('no question');
    expect(d.purpose).toBe('revealDrawn');
    expect(d.seat).toBe(0);
    expect(d.subject).toBe(g.find({ name: GIFT, zone: 'hand' })[0]?.id);
    expect(d.cost).toBeUndefined();
    g.expect.eventLog([{ kind: 'cardDrawn', seat: 0, nth: 1 }]);
    g.expect.noEvent({ kind: 'cardsRevealed' });
  });

  test('declining reveals nothing: no event, no trigger, priority in the draw step, the card stays hidden', () => {
    const g = drawStep(GIFT);
    g.act(0).decline();
    g.expect.noEvent({ kind: 'cardsRevealed' });
    g.expect.noEvent({ kind: 'drawRevealed' });
    g.expect.stack([]);
    g.expect.pending('priority', 0);
    expect(g.state.turn.step).toBe('draw');
    expect(JSON.stringify(getView(g.state, 1).seats[0]?.hand ?? null)).not.toContain(GIFT);
  });

  test('accepting reveals the card to everyone and the instant or sorcery trigger makes the token', () => {
    const g = drawStep(GIFT);
    g.act(0).accept();
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 0, names: [GIFT], from: 'hand' },
      { kind: 'drawRevealed', seat: 0 },
    ]);
    g.expect.noEvent({ kind: 'miracleRevealed' });
    g.expect.stack([`${WATCHER} (ability)`]);
    pass2(g);
    g.expect.zone('SYNTHETIC Demon', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a card that is not an instant or a sorcery is revealed and triggers nothing', () => {
    const g = drawStep('Grizzly Bears');
    g.act(0).accept();
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 0, names: ['Grizzly Bears'], from: 'hand' },
      { kind: 'drawRevealed', seat: 0 },
    ]);
    g.expect.stack([]);
    g.expect.pending('priority', 0);
  });

  test('without the permanent a card is drawn with no question', () => {
    const g = drawStep(GIFT, 0);
    g.expect.pending('priority', 0);
    g.expect.noEvent({ kind: 'cardsRevealed' });
  });

  test('only the first card drawn this turn is offered: a later draw is not', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .hand(TWIN)
      .battlefield(WATCHER)
      .battlefield('Island', { count: 2 })
      .library('Grizzly Bears')
      .library(GIFT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.passAll();
    g.act(0).decline(); // the draw step's card, the first of the turn
    g.advanceTo('precombatMain');
    g.act(0).cast(TWIN, { pay: true });
    pass2(g);
    g.expect.pending('priority', 0);
    g.expect.zone(GIFT, 'hand', { seat: 0 });
    g.expect.noEvent({ kind: 'cardsRevealed' });
    g.expect.stack([]);
  });
});

describe('a draw of a resolving spell', () => {
  /** Seat 0 casts Twin Draw in the precombat main phase with nothing drawn yet this turn. */
  function twinDraw(top: readonly string[], watchers = 1) {
    let b = scenario().seat(0).life(20).hand(TWIN).battlefield('Island', { count: 2 });
    if (watchers > 0) b = b.battlefield(WATCHER, { count: watchers });
    for (const name of top) b = b.library(name);
    const g = b
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TWIN, { pay: true });
    pass2(g);
    return g;
  }

  test('the question comes between the draws; the second card is not offered', () => {
    const g = twinDraw([GIFT, 'Grizzly Bears']);
    g.expect.pending('confirmOptional', 0);
    expect(g.state.pending?.kind === 'confirmOptional' && g.state.pending.purpose).toBe(
      'revealDrawn',
    );
    // Only the first card is in the hand so far.
    g.expect.zone(GIFT, 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
    g.act(0).accept();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.pending('priority', 0);
    // The trigger goes on the stack once the spell is done.
    g.expect.stack([`${WATCHER} (ability)`]);
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 0, names: [GIFT], from: 'hand' },
      { kind: 'drawRevealed', seat: 0 },
    ]);
  });

  test("declining a spell's reveal leaves no event and the second card is drawn with no question", () => {
    const g = twinDraw([GIFT, 'Grizzly Bears']);
    g.act(0).decline();
    g.expect.noEvent({ kind: 'cardsRevealed' });
    g.expect.noEvent({ kind: 'drawRevealed' });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.stack([]);
    g.expect.pending('priority', 0);
  });
});

describe('a card with miracle that the seat may also reveal for the permanent', () => {
  test('one question (the miracle one), one reveal, and both abilities trigger', () => {
    const g = drawStep(BOLT, 1, (b) => b.battlefield('Mountain'));
    g.expect.pending('confirmOptional', 0);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('no question');
    expect(d.purpose).toBe('miracleReveal');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['R'] }]);
    g.act(0).accept();
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 0, names: [BOLT], from: 'hand' },
      { kind: 'miracleRevealed', seat: 0 },
      { kind: 'drawRevealed', seat: 0 },
    ]);
    // Both triggered at once, so their controller orders them.
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.expect.stack([`${BOLT} (ability)`, `${WATCHER} (ability)`]);
    expect(() =>
      g.expect.eventLog([{ kind: 'cardsRevealed' }, { kind: 'cardsRevealed' }]),
    ).toThrow();
  });

  test('a miracle card that is not an instant or sorcery triggers only its miracle ability', () => {
    const g = drawStep(BEAST, 1, (b) => b.battlefield('Forest'));
    g.act(0).accept();
    g.expect.stack([`${BEAST} (ability)`]);
  });

  test('the Miracle prompt is unchanged without the permanent', () => {
    const g = drawStep(BEAST, 0, (b) => b.battlefield('Forest'));
    g.expect.pending('confirmOptional', 0);
    expect(g.state.pending?.kind === 'confirmOptional' && g.state.pending.purpose).toBe(
      'miracleReveal',
    );
    g.act(0).accept();
    g.expect.noEvent({ kind: 'drawRevealed' });
    g.expect.stack([`${BEAST} (ability)`]);
  });
});

describe('several permanents with it', () => {
  test('one question and one reveal however many; each linked ability triggers', () => {
    const g = drawStep(GIFT, 2);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    expect(() =>
      g.expect.eventLog([{ kind: 'cardsRevealed' }, { kind: 'cardsRevealed' }]),
    ).toThrow();
    expect(() => g.expect.eventLog([{ kind: 'drawRevealed' }, { kind: 'drawRevealed' }])).toThrow();
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.expect.stack([`${WATCHER} (ability)`, `${WATCHER} (ability)`]);
  });
});

describe('at a table of three or four: only the controller is asked', () => {
  test("the controller's own draw asks only them, and an opponent's draw asks nobody", () => {
    const base = (active: 0 | 1 | 2) =>
      scenario({ seats: 3 })
        .seat(0)
        .life(20)
        .battlefield(WATCHER)
        .library(GIFT)
        .library(...FILLER)
        .seat(1)
        .life(20)
        .library(GIFT)
        .library(...FILLER)
        .seat(2)
        .life(20)
        .library(GIFT)
        .library(...FILLER)
        .at('upkeep', { active, turn: 3 })
        .build();
    const mine = base(0);
    mine.passAll();
    mine.expect.pending('confirmOptional', 0);
    const theirs = base(1);
    theirs.passAll();
    theirs.expect.pending('priority', 1);
    theirs.expect.noEvent({ kind: 'cardsRevealed' });
    const third = base(2);
    third.passAll();
    third.expect.pending('priority', 2);
  });

  test("a draw on an opponent's turn is that player's first card of the turn: only they are asked", () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .life(20)
      .hand(GIFT)
      .battlefield('Island')
      .battlefield(WATCHER)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .battlefield(WATCHER)
      .library(GIFT)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .battlefield(WATCHER)
      .library(...FILLER)
      .seat(3)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    // Seat 0 is the one who drew nothing this turn yet and would be asked for its own draws, not for the card seat 1 draws.
    g.act(0).cast(GIFT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('no question');
    expect(d.seat).toBe(1);
    g.act(1).accept();
    // The Watcher of seat 1 triggers; those of seats 0 and 2 do not (the reveal is not theirs).
    g.expect.stack([`${WATCHER} (ability)`]);
    expect(getView(g.state, 0).stack[0]?.controller).toBe(1);
  });
});

describe('the engine lists the ability and the trigger', () => {
  test('both features are supported and the card validates', () => {
    expect(isFeatureSupported('static:revealFirstDraw')).toBe(true);
    expect(isFeatureSupported('trigger:revealsDrawn')).toBe(true);
    expect(validateCard(syntheticCard(WATCHER))).toEqual([]);
  });
});
