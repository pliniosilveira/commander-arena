// A morph or megamorph cost with an {X} (CR 702.37a, 702.37b, 702.37e, 107.3; Bane of the Living: "Morph {X}{B}{B}. When this creature is turned face up, all creatures get -X/-X until
// end of turn."): X is announced as the special action turns the permanent face up (a `chooseX` of purpose `turnFaceUp`, up to what the player can pay), the cost is paid with that X as
// generic mana, and the trigger reads the X the permanent remembers (`turnedUpX`). An effect that turns it up pays no cost, so X is 0; a manifested card is turned up for its mana cost.
// The CR text was not available: nothing here cites a rule beyond what the code already does. Cards are SYNTHETIC (src/cards/fixtures/synthetic-morph-x.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const SWEEPER = 'SYNTHETIC Morph X Sweeper'; // {2}{B}{B} 4/3, morph {X}{B}{B}; turned face up: all creatures get -X/-X
const HEALER = 'SYNTHETIC Megamorph X Healer'; // {2}{G} 2/2, megamorph {X}{G}; turned face up: you gain X life
const UNMASKER = 'SYNTHETIC Morph X Unmasker'; // {U} instant: turn target face-down creature you control face up
const HIDER = 'SYNTHETIC Morph X Hider'; // {U} instant: turn target creature you control face down
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const ANGEL = 'Serra Angel'; // 4/4
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
  seats = 2,
) {
  let b = mine(
    scenario({ seats })
      .seat(0)
      .life(20)
      .library(...FILLER),
  );
  for (let s = 1; s < seats; s++) {
    b = theirs(
      b
        .seat(s)
        .life(20)
        .library(...FILLER),
    );
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const swamps = (b: Builder, count: number) => b.battlefield('Swamp', { count });
const faceDown = (b: Builder, card: string) => b.battlefield(card, { faceDown: 'morph' });

function asked(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'chooseX') throw new Error(`expected chooseX, got ${d?.kind}`);
  return d;
}

describe('the cards and the amount are known to the engine', () => {
  test('the SYNTHETIC cards validate and the amount is a supported feature', () => {
    for (const name of [SWEEPER, HEALER, UNMASKER, HIDER]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    expect(isFeatureSupported('amount:turnedUpX')).toBe(true);
  });

  const face = (opts: {
    morphX: boolean;
    trigger: 'turnedFaceUp' | 'dies';
    what: 'this' | 'any';
  }) =>
    singleFace({
      name: 'SYNTHETIC Test Morph X Reader',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'triggered' as const,
          trigger:
            opts.trigger === 'dies'
              ? { kind: 'dies' as const, what: { kind: 'this' as const } }
              : {
                  kind: 'turnedFaceUp' as const,
                  what: opts.what === 'this' ? { kind: 'this' as const } : {},
                },
          effect: {
            kind: 'gainLife' as const,
            player: { kind: 'you' as const },
            amount: { kind: 'turnedUpX' as const },
          },
        },
      ],
      alternativeCosts: [
        {
          kind: 'morph' as const,
          cost: [{ kind: 'mana' as const, symbols: opts.morphX ? ['X', 'B'] : ['B'] }],
        },
      ],
    });

  test('turnedUpX is read only by the turned face up trigger of the permanent itself, on a face whose morph cost has an {X}', () => {
    expect(validateCard(face({ morphX: true, trigger: 'turnedFaceUp', what: 'this' }))).toEqual([]);
    expect(
      validateCard(face({ morphX: false, trigger: 'turnedFaceUp', what: 'this' })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(face({ morphX: true, trigger: 'dies', what: 'this' })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(face({ morphX: true, trigger: 'turnedFaceUp', what: 'any' })).length,
    ).toBeGreaterThan(0);
  });
});

describe('X is announced as the permanent is turned face up', () => {
  test('the trigger shrinks every creature by X, the creature set is fixed at resolution, and the creature itself shrinks too', () => {
    const g = game(
      (b) =>
        swamps(faceDown(b.seat(0).battlefield(BEARS), SWEEPER), 4)
          .seat(0)
          .battlefield(ANGEL),
      (b) => b.battlefield(ELVES),
    );
    g.act(0).turnFaceUp(SWEEPER);
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'turnFaceUp', min: 0, max: 2, sourceName: SWEEPER });
    expect(d.perX).toEqual({ mana: 1, life: 0 });
    g.act(0).chooseX(2).payAuto();
    // The special action does not use the stack; the trigger does.
    g.expect.stack([`${SWEEPER} (ability)`]);
    g.expect.pt(SWEEPER, 4, 3);
    g.passAll();
    g.expect.zone(ELVES, 'graveyard');
    g.expect.zone(BEARS, 'graveyard');
    g.expect.zone(SWEEPER, 'battlefield');
    g.expect.pt(SWEEPER, 2, 1);
    g.expect.pt(ANGEL, 2, 2);
    expect(g.object(SWEEPER).turnedUpX).toBe(2);
    g.expect.invariants();
  });

  test('X is paid as generic mana on top of the colored mana: all four lands are tapped for X = 2', () => {
    const g = game((b) => swamps(faceDown(b.seat(0), SWEEPER), 5).seat(0));
    g.act(0).turnFaceUp(SWEEPER, { x: 2, pay: true });
    const tapped = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.tapped === true,
    );
    expect(tapped).toHaveLength(4);
  });

  test('a big X kills the creature itself too: the trigger resolves and the creature that was turned up dies', () => {
    const g = game(
      (b) =>
        swamps(faceDown(b.seat(0), SWEEPER), 5)
          .seat(0)
          .battlefield(ANGEL),
      (b) => b.battlefield(ANGEL),
    );
    g.act(0).turnFaceUp(SWEEPER, { x: 3, pay: true });
    g.passAll();
    g.expect.zone(SWEEPER, 'graveyard');
    g.expect.pt({ name: ANGEL, seat: 0 }, 1, 1);
    g.expect.pt({ name: ANGEL, seat: 1 }, 1, 1);
    g.expect.invariants();
  });

  test('X = 0 is a legal answer: nothing shrinks', () => {
    const g = game(
      (b) => swamps(faceDown(b.seat(0), SWEEPER), 4).seat(0),
      (b) => b.battlefield(ELVES),
    );
    g.act(0).turnFaceUp(SWEEPER, { x: 0, pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield');
    g.expect.pt(ELVES, 1, 1);
    g.expect.pt(SWEEPER, 4, 3);
    g.expect.invariants();
  });

  test('the X is limited by the mana the player can pay, and a larger answer is refused', () => {
    const g = game((b) => swamps(faceDown(b.seat(0), SWEEPER), 3).seat(0));
    g.act(0).turnFaceUp(SWEEPER);
    expect(asked(g)).toMatchObject({ min: 0, max: 1 });
    const bigger = g.act(0).try.action({ kind: 'chooseX', value: 2 });
    expect(bigger.ok).toBe(false);
    g.expect.pending('chooseX');
  });

  test('with only the colored mana left there is no X to ask: it is turned face up at once for {B}{B} with X = 0', () => {
    const g = game(
      (b) => swamps(faceDown(b.seat(0), SWEEPER), 2).seat(0),
      (b) => b.battlefield(ELVES),
    );
    g.act(0).turnFaceUp(SWEEPER);
    g.expect.pending('payMana');
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt(SWEEPER, 4, 3);
    g.expect.zone(ELVES, 'battlefield');
  });

  test('it cannot be turned face up without the colored mana, whatever X', () => {
    const g = game((b) =>
      b
        .seat(0)
        .battlefield('Swamp')
        .battlefield('Plains', { count: 4 })
        .seat(0)
        .battlefield(SWEEPER, { faceDown: 'morph' }),
    );
    expect(g.act(0).try.turnFaceUp(SWEEPER).ok).toBe(false);
  });
});

describe('cancelling takes the special action back', () => {
  test('cancel at the X question: still face down, nothing paid, priority again', () => {
    const g = game((b) => swamps(faceDown(b.seat(0), SWEEPER), 4).seat(0));
    g.act(0).turnFaceUp(SWEEPER);
    g.act(0).cancel();
    g.expect.pending('priority', 0);
    expect(g.object(SWEEPER).faceDown).toBeDefined();
    expect(
      Object.values(g.state.objects).some((o) => o.zone === 'battlefield' && o.tapped === true),
    ).toBe(false);
    expect(g.object(SWEEPER).turnedUpX).toBeUndefined();
    g.expect.invariants();
  });

  test('cancel at the payment after X: still face down, no X remembered, and it can be done again', () => {
    const g = game((b) => swamps(faceDown(b.seat(0), SWEEPER), 4).seat(0));
    g.act(0).turnFaceUp(SWEEPER, { x: 2 });
    g.expect.pending('payMana');
    g.act(0).cancel();
    g.expect.pending('priority', 0);
    expect(g.object(SWEEPER).faceDown).toBeDefined();
    expect(g.object(SWEEPER).turnedUpX).toBeUndefined();
    g.act(0).turnFaceUp(SWEEPER, { x: 1, pay: true });
    expect(g.object(SWEEPER).turnedUpX).toBe(1);
  });
});

describe('X is 0 when no cost is paid', () => {
  test('an effect that turns it face up pays nothing: the trigger shrinks nothing', () => {
    const g = game(
      (b) => faceDown(b.seat(0).hand(UNMASKER).battlefield('Island'), SWEEPER),
      (b) => b.battlefield(ELVES),
    );
    g.act(0).cast(UNMASKER, { targets: [SWEEPER], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield');
    g.expect.pt(ELVES, 1, 1);
    expect(g.object(SWEEPER).faceDown).toBeUndefined();
    g.expect.pt(SWEEPER, 4, 3);
    g.expect.invariants();
  });

  test('an X remembered from an earlier turn-up is forgotten when an effect turns it up again', () => {
    const g = game(
      (b) =>
        swamps(b.seat(0).hand(HIDER, HIDER, UNMASKER).battlefield('Island', { count: 5 }), 4)
          .seat(0)
          .battlefield(SWEEPER),
      (b) => b.battlefield(ELVES),
    );
    // Face up from the start; hidden by an effect (a morph for the card), turned up for X = 1, hidden again, and turned up by an effect.
    g.act(0).cast(`${HIDER}[1]`, { targets: [SWEEPER], pay: true });
    g.passAll();
    expect(g.object(SWEEPER).faceDown).toBeDefined();
    g.act(0).turnFaceUp(SWEEPER, { x: 1, pay: true });
    g.passAll();
    expect(g.object(SWEEPER).turnedUpX).toBe(1);
    g.expect.zone(ELVES, 'graveyard');
    g.expect.pt(SWEEPER, 3, 2);
    g.act(0).cast(HIDER, { targets: [SWEEPER], pay: true });
    g.passAll();
    expect(g.object(SWEEPER).faceDown).toBeDefined();
    g.act(0).cast(UNMASKER, { targets: [SWEEPER], pay: true });
    g.passAll();
    expect(g.object(SWEEPER).faceDown).toBeUndefined();
    expect(g.object(SWEEPER).turnedUpX).toBe(0);
    g.expect.invariants();
  });

  test('a manifested card is turned face up for its mana cost, with no X to announce', () => {
    const g = game((b) =>
      b.seat(0).battlefield('Forest', { count: 3 }).battlefield(HEALER, { faceDown: true }),
    );
    g.act(0).turnFaceUp(HEALER);
    g.expect.pending('payMana');
    g.act(0).payAuto();
    g.expect.counters(HEALER, {});
    g.expect.stack([`${HEALER} (ability)`]);
    g.passAll();
    g.expect.invariants();
    expect(g.state.seats[0]?.life).toBe(20);
  });
});

describe('Megamorph with an {X}', () => {
  test('the megamorph counter is put on it and the trigger reads X', () => {
    const g = game((b) =>
      b.seat(0).battlefield('Forest', { count: 4 }).battlefield(HEALER, { faceDown: 'morph' }),
    );
    g.act(0).turnFaceUp(HEALER);
    expect(asked(g)).toMatchObject({ max: 3, perX: { mana: 1, life: 0 } });
    g.act(0).chooseX(3).payAuto();
    g.expect.counters(HEALER, { '+1/+1': 1 });
    g.expect.pt(HEALER, 3, 3);
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(23);
    g.expect.invariants();
  });
});

describe('cast face down from the hand, then turned up for X', () => {
  test('{3} face down, later {X}{B}{B}', () => {
    const g = game(
      (b) => swamps(b.seat(0).hand(SWEEPER), 8).seat(0),
      (b) => b.battlefield(BEARS),
    );
    g.act(0).cast(SWEEPER, { alternative: 'morph', pay: true });
    g.pass();
    g.pass();
    g.expect.pt(SWEEPER, 2, 2);
    g.act(0).turnFaceUp(SWEEPER, { x: 2, pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    g.expect.zone(SWEEPER, 'battlefield');
    g.expect.invariants();
  });
});

describe('more than one opponent', () => {
  test('all creatures of every player shrink, in a game of three seats', () => {
    const g = game(
      (b) => swamps(faceDown(b.seat(0), SWEEPER), 4).seat(0),
      (b) => b.battlefield(BEARS),
      3,
    );
    g.act(0).turnFaceUp(SWEEPER, { x: 2, pay: true });
    g.passAll();
    const bears = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.owner !== 0 && o.card !== null,
    );
    expect(bears).toHaveLength(0);
    g.expect.invariants();
  });
});
