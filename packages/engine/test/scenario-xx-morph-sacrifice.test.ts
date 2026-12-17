// A morph cost that is not mana, on an Aura (Gift of Doom: "Enchant creature. Enchanted creature has deathtouch and indestructible. Morph—Sacrifice another creature. As this Aura is
// turned face up, you may attach it to a creature."; CR 702.37a, 702.37e, 118.3, 701.21a, 303.4f, 701.3, 116.2b): the card is cast face down as a 2/2 creature (it is no Aura then, and
// nothing is enchanted), turned face up by the special action for a sacrifice of another creature its controller controls, and as it turns the controller may attach it to a creature,
// which is no target. The CR text was not available: nothing here cites a rule beyond what the code already does. Cards are SYNTHETIC (src/cards/fixtures/synthetic-morph-sacrifice.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const GIFT = 'SYNTHETIC Morph Gift'; // {4}{B} Aura, morph—sacrifice another creature, attaches as it is turned face up
const HEXER = 'SYNTHETIC Morph Gift Hexer'; // 2/2 hexproof
const SHADE = 'SYNTHETIC Morph Gift Shade'; // 2/2 protection from black
const UNMASKER = 'SYNTHETIC Morph X Unmasker'; // {U} instant: turn target face-down creature you control face up
const WATCHER = 'SYNTHETIC Turn-Up Gain'; // whenever a permanent is turned face up, you gain 1 life
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const ANGEL = 'Serra Angel';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder, seat: number) => Builder = (b) => b,
  seats = 2,
): ScenarioGame {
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
      s,
    );
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const faceDown = (b: Builder) => b.battlefield(GIFT, { faceDown: 'morph' });

function asked(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
}

/** The ids of the cards named, sorted, to compare with a decision's `legal`. */
const idsOf = (g: ScenarioGame, ...cards: string[]): string[] => cards.map((c) => g.id(c)).sort();
const sorted = (ids: readonly string[]): string[] => [...ids].sort();

describe('the cards are known to the engine', () => {
  test('the SYNTHETIC cards validate, and the morph sacrifice and the attach are supported features', () => {
    for (const name of [GIFT, HEXER, SHADE]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    expect(isFeatureSupported('ability:morphSacrifice')).toBe(true);
    expect(isFeatureSupported('replacement:asTurnedFaceUpAttach')).toBe(true);
  });

  const gift = syntheticCard(GIFT);
  const withFace = (change: (face: (typeof gift.faces)[number]) => Record<string, unknown>) => ({
    ...gift,
    faces: gift.faces.map((f) => ({ ...f, ...change(f) })),
  });
  const morphCost = (extra: Record<string, unknown>, cost = [{ kind: 'mana', symbols: ['0'] }]) =>
    withFace(() => ({
      alternativeCosts: [
        { kind: 'morph', cost, turnUpSacrifice: { types: ['creature'], other: true }, ...extra },
      ],
    }));
  const issues = (card: unknown): string => JSON.stringify(validateCard(card as typeof gift));

  test('a morph sacrifice cost has {0} for mana, is not a megamorph cost and sacrifices "another" permanent', () => {
    expect(issues(morphCost({}))).toBe('[]');
    expect(issues(morphCost({}, [{ kind: 'mana', symbols: ['1', 'B'] }]))).toContain('{0}');
    expect(issues(morphCost({ megamorph: true }))).toContain('megamorph');
    expect(
      issues(
        withFace(() => ({
          alternativeCosts: [
            {
              kind: 'morph',
              cost: [{ kind: 'mana', symbols: ['0'] }],
              turnUpSacrifice: { types: ['creature'] },
            },
          ],
        })),
      ),
    ).toContain('another permanent');
  });

  test('only a morph cost sacrifices as it is turned face up', () => {
    const bad = withFace(() => ({
      alternativeCosts: [
        {
          kind: 'disguise',
          cost: [{ kind: 'mana', symbols: ['0'] }],
          turnUpSacrifice: { types: ['creature'], other: true },
        },
      ],
    }));
    expect(issues(bad)).toContain('only a morph cost sacrifices');
  });

  test('"attach it as it is turned face up" is on an Aura with a morph or disguise cost', () => {
    const noMorph = withFace(() => ({ alternativeCosts: undefined }));
    expect(issues(noMorph)).toContain('Aura with a morph or disguise cost');
    const creature = singleFace({
      name: 'SYNTHETIC Test Morph Attacher',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'replacement' as const,
          replacement: {
            kind: 'asTurnedFaceUpAttach' as const,
            filter: { types: ['creature' as const] },
          },
        },
      ],
      alternativeCosts: [
        { kind: 'morph' as const, cost: [{ kind: 'mana' as const, symbols: ['B'] }] },
      ],
    });
    expect(issues(creature)).toContain('Aura with a morph or disguise cost');
  });
});

describe('the Aura cast face down (CR 702.37c, 708.4)', () => {
  test('it is cast for {3} with no target, and resolves as a face-down 2/2 creature that is no Aura and enchants nothing', () => {
    const g = game((b) =>
      b.seat(0).hand(GIFT).battlefield('Swamp', { count: 3 }).battlefield(BEARS),
    );
    g.expect.legal(0, { cast: GIFT, alternative: 'morph' });
    g.act(0).cast(GIFT, { alternative: 'morph', pay: true });
    g.expect.derived(GIFT, { types: ['creature'], subtypes: [], keywords: [] });
    g.pass();
    g.pass();
    g.expect.stack([]);
    expect(g.object(GIFT).zone).toBe('battlefield');
    expect(g.object(GIFT).faceDown?.by).toBe('morph');
    expect(g.object(GIFT).attachedTo).toBeNull();
    g.expect.pt(GIFT, 2, 2);
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.invariants();
  });
});

describe('turning it face up for a sacrifice (CR 702.37e, 118.3, 701.21a)', () => {
  test("it is offered only while another creature can be sacrificed: none, or only the opponent's, is not enough", () => {
    const alone = game((b) => faceDown(b.seat(0)));
    alone.expect.illegal(0, { turnFaceUp: GIFT });
    const theirs = game(
      (b) => faceDown(b.seat(0)),
      (b) => b.battlefield(ANGEL),
    );
    theirs.expect.illegal(0, { turnFaceUp: GIFT });
    const mine = game((b) => faceDown(b.seat(0)).battlefield(BEARS));
    mine.expect.legal(0, { turnFaceUp: GIFT });
  });

  test("it asks for the creature to sacrifice: only the controller's others, and the opponents' creatures are not offered", () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS).battlefield(ELVES),
      (b) => b.battlefield(ANGEL),
    );
    g.act(0).turnFaceUp(GIFT);
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'sacrifice', forCost: true, turnUp: true, min: 1, max: 1 });
    expect(sorted(d.legal)).toEqual(idsOf(g, ELVES, BEARS));
    expect(d.source).toBe(g.id(GIFT));
  });

  test('cancel takes the special action back: nothing is sacrificed, it stays face down, and the same player has priority', () => {
    const g = game((b) => faceDown(b.seat(0)).battlefield(BEARS));
    g.act(0).turnFaceUp(GIFT);
    g.act(0).cancel();
    g.expect.pending('priority', 0);
    g.expect.zone(BEARS, 'battlefield');
    expect(g.object(GIFT).faceDown?.by).toBe('morph');
    g.expect.legal(0, { turnFaceUp: GIFT });
    g.expect.invariants();
  });

  test('the sacrifice is paid, the Aura is turned face up, and it is attached to the creature chosen: deathtouch and indestructible, no stack, the same player has priority', () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS).battlefield(ELVES),
      (b) => b.battlefield(ANGEL),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    // Paid and turned up: the Aura now asks what it is attached to; the sacrificed creature is not among the choices.
    g.expect.zone(BEARS, 'graveyard');
    expect(g.object(GIFT).faceDown).toBeUndefined();
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'auraHost', turnUp: true, min: 0, max: 1 });
    expect(sorted(d.legal)).toEqual(idsOf(g, ANGEL, ELVES));
    g.act(0).choosePermanents(ELVES);
    g.expect.attached(GIFT, ELVES);
    g.expect.stack([]);
    g.expect.pending('priority', 0);
    g.expect.derived(ELVES, { keywords: ['deathtouch', 'indestructible'] });
    g.expect.zone(GIFT, 'battlefield');
    g.expect.invariants();
  });

  test('it may be attached to a creature of an opponent', () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS),
      (b) => b.battlefield(ANGEL),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    g.act(0).choosePermanents({ name: ANGEL, seat: 1 });
    g.expect.attached(GIFT, ANGEL);
    g.expect.derived(ANGEL, { keywords: ['flying', 'vigilance', 'deathtouch', 'indestructible'] });
    g.expect.invariants();
  });

  test('it is a special action: it cannot be responded to, and the stack is as it was', () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS).battlefield(ELVES),
      (b) => b.hand(BEARS),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    g.act(0).choosePermanents(ELVES);
    g.expect.stack([]);
    g.expect.noEvent({ kind: 'spellCast' });
    g.expect.pending('priority', 0);
  });
});

describe('as it is turned face up it may be attached to a creature, which is no target (CR 303.4f, 701.3)', () => {
  test('a creature with hexproof can be chosen, a creature with protection from black cannot (the Aura is black)', () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS),
      (b) => b.battlefield(HEXER).battlefield(SHADE),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    const d = asked(g);
    expect(sorted(d.legal)).toEqual(idsOf(g, HEXER));
    g.act(0).choosePermanents({ name: HEXER, seat: 1 });
    g.expect.attached(GIFT, HEXER);
    g.expect.derived(HEXER, { keywords: ['hexproof', 'deathtouch', 'indestructible'] });
    g.expect.invariants();
  });

  test('"may": choosing none leaves it unattached and the state-based action puts it into the graveyard', () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS).battlefield(ELVES),
      (b) => b.battlefield(ANGEL),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    g.act(0).choosePermanents();
    g.expect.zone(GIFT, 'graveyard');
    g.expect.pending('priority', 0);
    g.expect.zone(ELVES, 'battlefield');
    g.expect.invariants();
  });

  test('with no creature it could be attached to, nothing is asked and it goes to the graveyard (the sacrificed creature is gone, the Aura is no creature)', () => {
    const g = game((b) => faceDown(b.seat(0)).battlefield(BEARS));
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard');
    g.expect.zone(GIFT, 'graveyard');
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('the abilities that the turning up triggers wait for the attach and go on the stack after it', () => {
    const g = game((b) =>
      faceDown(b.seat(0).battlefield(WATCHER)).battlefield(BEARS).battlefield(ELVES),
    );
    g.act(0).turnFaceUp(GIFT);
    g.act(0).choosePermanents(BEARS);
    g.expect.stack([]);
    g.act(0).choosePermanents(ELVES);
    g.expect.stack([`${WATCHER} (ability)`]);
    g.expect.attached(GIFT, ELVES);
    g.passAll();
    g.expect.life(0, 21);
  });
});

describe('a table of three seats', () => {
  test("only the controller's own creatures are sacrificed; the Aura may go on a creature of either opponent", () => {
    const g = game(
      (b) => faceDown(b.seat(0)).battlefield(BEARS),
      (b, seat) => b.battlefield(seat === 1 ? ANGEL : HEXER),
      3,
    );
    g.act(0).turnFaceUp(GIFT);
    expect(sorted(asked(g).legal)).toEqual(idsOf(g, BEARS));
    g.act(0).choosePermanents(BEARS);
    expect(sorted(asked(g).legal)).toEqual(idsOf(g, ANGEL, HEXER));
    g.act(0).choosePermanents({ name: HEXER, seat: 2 });
    g.expect.attached(GIFT, HEXER);
    g.expect.invariants();
  });

  test("another player's face-down Aura is not turned up by this seat", () => {
    const g = game(
      (b) => b.seat(0).battlefield(BEARS),
      (b, seat) => (seat === 1 ? faceDown(b.battlefield(ELVES)) : b),
      3,
    );
    g.expect.illegal(0, { turnFaceUp: GIFT });
  });
});

describe('an effect turns it face up (CR 701.40g, 708.8)', () => {
  test('no cost is paid, so nothing is sacrificed; the controller may attach it to a creature as it turns', () => {
    const g = game((b) =>
      faceDown(b.seat(0).hand(UNMASKER).battlefield('Island')).battlefield(BEARS),
    );
    g.act(0).cast(UNMASKER, { targets: [GIFT], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield');
    expect(g.object(GIFT).faceDown).toBeUndefined();
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'auraHost', min: 0, max: 1 });
    expect(sorted(d.legal)).toEqual(idsOf(g, BEARS));
    g.act(0).choosePermanents(BEARS);
    g.expect.attached(GIFT, BEARS);
    g.expect.derived(BEARS, { keywords: ['deathtouch', 'indestructible'] });
    g.expect.invariants();
  });

  test('declining it, or having no creature, puts the Aura into the graveyard', () => {
    const declined = game((b) =>
      faceDown(b.seat(0).hand(UNMASKER).battlefield('Island')).battlefield(BEARS),
    );
    declined.act(0).cast(UNMASKER, { targets: [GIFT], pay: true });
    declined.passAll();
    declined.act(0).choosePermanents();
    declined.expect.zone(GIFT, 'graveyard');
    const none = game((b) => faceDown(b.seat(0).hand(UNMASKER).battlefield('Island')));
    none.act(0).cast(UNMASKER, { targets: [GIFT], pay: true });
    none.passAll();
    none.expect.zone(GIFT, 'graveyard');
    none.expect.invariants();
  });
});
