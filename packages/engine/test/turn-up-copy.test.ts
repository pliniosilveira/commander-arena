// "As this creature enters or is turned face up, you may choose another creature on the battlefield. If you do, until this creature is turned face down, it becomes a copy of that creature,
// except it has \"At the beginning of your upkeep, you may turn this creature face down.\"" (Vesuvan Shapeshifter; CR 708.11, 707.9, 707.9a, 707.9b, 708.8, 702.37e, 611.2a, 708.10): the
// replacement `entersAsCopy` with `orTurnedFaceUp` and `untilTurnedFaceDown`. Asked as the permanent enters, by the special action of its morph cost and by an effect that turns it up; the
// copy is made before the `turnedFaceUp` event comes out; nothing enters when it turns up (the enters abilities of the copy do not trigger, its "turned face up" ones do). Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported, validateCard } from '../src/index';
import { copiableValues } from '../src/rules/copiable';
import { manaValueOfCost } from '../src/rules/mana-value';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const SHAPER = 'SYNTHETIC Shapeshifter'; // {3}{U}{U} 0/0, the replacement of Vesuvan Shapeshifter, Morph {1}{U}
const HERALD = 'SYNTHETIC Copy Herald'; // 2/2: enters: gain 3 life; turned face up: gain 7 life
const XBEAST = 'SYNTHETIC Copy X Beast'; // {X}{G} 0/0: enters with X +1/+1 counters
const WALKER = 'SYNTHETIC Copy Walker'; // 2/2 creature planeswalker with loyalty 3
const MAKER = 'SYNTHETIC Copy Token Maker'; // 1/1: enters: create a 3/3 Wraith token with flying
const CLONE = 'SYNTHETIC Copy Clone'; // {3}{U} 0/0: enters as a copy of any creature
const HYDRA = 'SYNTHETIC Turn-Up Hydra'; // 0/0 with morph; "As this creature is turned face up, put five +1/+1 counters on it."
const UNMASKER = 'SYNTHETIC Morph X Unmasker'; // {U} instant: turn target face-down creature you control face up
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

const UPKEEP_DOWN = {
  kind: 'triggered',
  trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
  optional: true,
  effect: { kind: 'turnFaceDown', objects: { kind: 'this' } },
} as const;

const shaper = singleFace({
  name: SHAPER,
  manaCost: ['3', 'U', 'U'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 0,
  toughness: 0,
  oracleText:
    'As this creature enters or is turned face up, you may choose another creature on the battlefield. If you do, until this creature is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn this creature face down."\nMorph {1}{U}',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'], other: true },
        optional: true,
        duration: 'permanent',
        orTurnedFaceUp: true,
        untilTurnedFaceDown: true,
        addTriggered: [UPKEEP_DOWN],
      },
    },
  ],
  alternativeCosts: [{ kind: 'morph', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] }],
});

const herald = singleFace({
  name: HERALD,
  manaCost: ['2', 'W'],
  types: ['creature'],
  subtypes: ['Cleric'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText:
    'When this creature enters, you gain 3 life.\nWhen this creature is turned face up, you gain 7 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'turnedFaceUp', what: { kind: 'this' } },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 7 },
    },
  ],
});

const xBeast = singleFace({
  name: XBEAST,
  manaCost: ['X', 'G'],
  types: ['creature'],
  subtypes: ['Beast'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 0,
  toughness: 0,
  oracleText: 'This creature enters with X +1/+1 counters on it.',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: { kind: 'x' } },
    },
  ],
});

const walker = singleFace({
  name: WALKER,
  manaCost: ['2', 'B'],
  types: ['creature', 'planeswalker'],
  subtypes: ['Elf'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  loyalty: 3,
  oracleText: 'Vigilance',
  abilities: [{ kind: 'keyword', keyword: { kind: 'vigilance' } }],
});

const maker = singleFace({
  name: MAKER,
  manaCost: ['2', 'U'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText: 'When this creature enters, create a 3/3 red Wraith creature token with flying.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Wraith',
            manaCost: null,
            supertypes: [],
            types: ['creature'],
            subtypes: ['Wraith'],
            colors: ['R'],
            power: 3,
            toughness: 3,
            loyalty: null,
            defense: null,
            oracleText: 'Flying',
            abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
          },
        },
      },
    },
  ],
});

const clone = singleFace({
  name: CLONE,
  manaCost: ['3', 'U'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 0,
  toughness: 0,
  oracleText: 'You may have this creature enter as a copy of any creature on the battlefield.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'] },
        optional: true,
        duration: 'permanent',
      },
    },
  ],
});

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder, seat: number) => Builder = (b) => b,
  seats = 2,
  turn = 3,
): ScenarioGame {
  let b = mine(
    scenario({ seats })
      .define(shaper)
      .define(herald)
      .define(xBeast)
      .define(walker)
      .define(maker)
      .define(clone)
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
  return b.at('precombatMain', { active: 0, turn }).build();
}

const islands = (b: Builder, n: number) => b.battlefield('Island', { count: n });
const faceDown = (b: Builder) => b.battlefield(SHAPER, { faceDown: 'morph' });

function asked(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
}

/** Casts the Shapeshifter face up and lets the spell resolve: the question of what it copies is next. */
function castUp(g: ScenarioGame): void {
  g.act(0).cast(SHAPER, { pay: true });
  g.passAll();
}

/** The continuous effects that end when the permanent is turned face down (`whileFaceUp`). */
const upEffects = (g: ScenarioGame) =>
  g.state.continuousEffects.filter(
    (e) => typeof e.until === 'object' && e.until.kind === 'whileFaceUp',
  );

describe('the cards are known to the engine', () => {
  test('the SYNTHETIC cards validate, and the copy features are supported', () => {
    for (const card of [shaper, herald, xBeast, walker, maker, clone]) {
      expect(validateCard(card), card.faces[0]?.name).toEqual([]);
    }
    expect(isFeatureSupported('ability:copyAsTurnedFaceUp')).toBe(true);
    expect(isFeatureSupported('ability:copyEntersUntilFaceDown')).toBe(true);
  });

  const withRule = (rule: Record<string, unknown>, what: Record<string, unknown> = {}) =>
    ({
      ...shaper,
      faces: shaper.faces.map((f) => ({
        ...f,
        abilities: [
          {
            kind: 'replacement',
            replacement: {
              kind: 'entersAsCopy',
              what: { types: ['creature'], ...what },
              optional: true,
              duration: 'permanent',
              ...rule,
            },
          },
        ],
      })),
    }) as never;

  test('"until turned face down" has a lasting copy; "or is turned face up" is a "may"', () => {
    expect(validateCard(withRule({ untilTurnedFaceDown: true, orTurnedFaceUp: true }))).toEqual([]);
    expect(
      validateCard(withRule({ untilTurnedFaceDown: true, duration: 'untilEndOfTurn' })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withRule({ orTurnedFaceUp: true, optional: undefined })).length,
    ).toBeGreaterThan(0);
    expect(validateCard(withRule({ orTurnedFaceUp: false })).length).toBeGreaterThan(0);
  });

  test('"another creature" (other) is read only as the permanent is turned face up', () => {
    expect(validateCard(withRule({ orTurnedFaceUp: true }, { other: true }))).toEqual([]);
    expect(validateCard(withRule({}, { other: true })).length).toBeGreaterThan(0);
  });

  test('a copy as it is turned face up is not of a card in a graveyard, with X counters or tapped', () => {
    expect(
      validateCard(withRule({ orTurnedFaceUp: true, entersTapped: true })).length,
    ).toBeGreaterThan(0);
    expect(
      validateCard(withRule({ untilTurnedFaceDown: true, withX: { counter: '+1/+1' } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('as it enters (CR 707.9, 614.12)', () => {
  test('cast face up, it asks what to copy and enters as it: the enters ability of the copy triggers, "another creature" leaves itself out', () => {
    const g = game((b) => islands(b, 5).seat(0).hand(SHAPER).battlefield(HERALD));
    castUp(g);
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'entersCopy', min: 0, max: 1 });
    expect(d.legal).toEqual([g.id(HERALD)]);
    g.act(0).choosePermanents(HERALD);
    g.expect.derived(SHAPER, { types: ['creature'], subtypes: ['Cleric'], colors: ['W'] });
    g.expect.pt(SHAPER, 2, 2);
    g.passAll(); // its enters trigger (gain 3 life), as the copy of the Herald
    g.expect.life(0, 23);
    expect(upEffects(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('declining, or nothing to copy, it enters as a 0/0 and dies', () => {
    const declined = game((b) => islands(b, 5).seat(0).hand(SHAPER).battlefield(HERALD));
    castUp(declined);
    declined.act(0).choosePermanents();
    declined.expect.zone(SHAPER, 'graveyard');
    const alone = game((b) => islands(b, 5).seat(0).hand(SHAPER));
    castUp(alone);
    alone.expect.zone(SHAPER, 'graveyard');
    expect(upEffects(alone)).toHaveLength(0);
  });

  test('the {X} of the copied cost is 0: it enters with no counters and has the mana value of the cost without X', () => {
    const g = game((b) =>
      islands(b, 5)
        .seat(0)
        .hand(SHAPER)
        .battlefield(XBEAST, { counters: { '+1/+1': 2 } }),
    );
    castUp(g);
    g.act(0).choosePermanents(XBEAST);
    g.expect.zone(SHAPER, 'graveyard'); // 0/0: X was 0
    const again = game((b) =>
      islands(b, 5)
        .seat(0)
        .hand(SHAPER)
        .battlefield(XBEAST, { counters: { '+1/+1': 2 } }),
    );
    castUp(again);
    again.act(0).choosePermanents(XBEAST);
    const dead = again.object(SHAPER);
    expect(dead.counters).toEqual({});
    const beast = again.object(XBEAST);
    expect(
      manaValueOfCost(copiableValues(again.state, beast).characteristics.manaCost, beast),
    ).toBe(1);
  });

  test('a copy of a token has the original characteristics of the token and is not a token (it is not a copy of the creature that made it)', () => {
    const g = game((b) => islands(b, 8).seat(0).hand(MAKER).hand(SHAPER));
    g.act(0).cast(MAKER, { pay: true });
    g.passAll(); // the spell, then its enters trigger, which makes the Wraith
    g.act(0).cast(SHAPER, { pay: true });
    g.passAll();
    const wraith = g.find({ name: 'Wraith' })[0];
    if (wraith === undefined) throw new Error('no Wraith');
    expect(asked(g).legal).toContain(wraith.id);
    g.act(0).choosePermanents({ name: 'Wraith' });
    const copy = g.object(SHAPER);
    expect(copy.token).toBeNull();
    g.expect.pt(SHAPER, 3, 3);
    g.expect.derived(SHAPER, { subtypes: ['Wraith'], colors: ['R'], keywords: ['flying'] });
  });

  test('a copy of a copy has what the other one copied, with the ability that turns it face down', () => {
    const g = game((b) => islands(b, 9).seat(0).hand(CLONE).hand(SHAPER).battlefield(ANGEL));
    g.act(0).cast(CLONE, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(ANGEL);
    g.act(0).cast(SHAPER, { pay: true });
    g.passAll();
    expect(asked(g).legal).toContain(g.id(CLONE));
    g.act(0).choosePermanents(CLONE);
    g.expect.pt(SHAPER, 4, 4);
    g.expect.derived(SHAPER, { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    g.expect.invariants();
  });
});

describe('as it is turned face up by its morph cost (CR 708.11, 702.37e, 708.8)', () => {
  test('cast face down it asks nothing; the special action asks what to copy after the cost is paid, and it is not a spell or ability on the stack', () => {
    const g = game((b) => islands(b, 6).seat(0).hand(SHAPER).battlefield(HERALD));
    g.act(0).cast(SHAPER, { alternative: 'morph', pay: true });
    g.passAll();
    expect(g.object(SHAPER).faceDown?.by).toBe('morph');
    g.expect.pending('priority', 0);
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'turnUpCopy', turnUp: true, min: 0, max: 1 });
    expect(d.legal).toEqual([g.id(HERALD)]);
    expect(d.subject).toBe(g.id(SHAPER));
    g.expect.stack([]);
  });

  test('it becomes the copy as it turns: its enters ability does not trigger, its "turned face up" ability does, and the abilities come after the copy', () => {
    const g = game((b) => islands(faceDown(b.seat(0)), 2).battlefield(HERALD));
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    g.act(0).choosePermanents(HERALD);
    expect(g.object(SHAPER).faceDown).toBeUndefined();
    g.expect.pt(SHAPER, 2, 2);
    g.expect.derived(SHAPER, { subtypes: ['Cleric'] });
    g.expect.life(0, 20);
    g.expect.stack([`${SHAPER} (ability)`]);
    g.expect.eventLog([{ kind: 'enteredAsCopy', asTurnedUp: true }, { kind: 'turnedFaceUp' }]);
    g.passAll();
    g.expect.life(0, 27); // 7 for the copied "turned face up", not 3 for the enters ability
    g.expect.pending('priority', 0);
    expect(upEffects(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('with another creature to copy but none chosen, or none at all, it is a 0/0 and dies', () => {
    const none = game((b) => islands(faceDown(b.seat(0)), 2).battlefield(HERALD));
    none.act(0).turnFaceUp(SHAPER, { pay: true });
    none.act(0).choosePermanents();
    none.expect.zone(SHAPER, 'graveyard');
    const alone = game((b) => islands(faceDown(b.seat(0)), 2));
    alone.act(0).turnFaceUp(SHAPER, { pay: true });
    alone.expect.zone(SHAPER, 'graveyard');
    alone.expect.life(0, 20);
  });

  test('the creatures of every opponent and the face-down ones are choices; itself is not (3 seats)', () => {
    const g = game(
      (b) => islands(faceDown(b.seat(0)), 2).battlefield(BEARS),
      (b, seat) => (seat === 1 ? b.battlefield(ANGEL) : b.battlefield(HERALD)),
      3,
    );
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    const d = asked(g);
    expect([...d.legal].sort()).toEqual(
      [g.id(BEARS), g.id({ name: ANGEL, seat: 1 }), g.id({ name: HERALD, seat: 2 })].sort(),
    );
    g.act(0).choosePermanents({ name: ANGEL, seat: 1 });
    g.expect.pt(SHAPER, 4, 4);
    g.expect.invariants();
  });

  test('the copied "as it is turned face up" ability applies while it turns (CR 708.11): five counters', () => {
    const g = game((b) =>
      islands(faceDown(b.seat(0)), 2).battlefield(HYDRA, { counters: { '+1/+1': 5 } }),
    );
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    g.act(0).choosePermanents(HYDRA);
    g.expect.counters(SHAPER, { '+1/+1': 5 });
    g.expect.pt(SHAPER, 5, 5);
    g.expect.invariants();
  });

  test('on entering, the copy of that creature gets no counters from "as it is turned face up"', () => {
    const g = game((b) =>
      islands(b, 5)
        .seat(0)
        .hand(SHAPER)
        .battlefield(HYDRA, { counters: { '+1/+1': 5 } }),
    );
    castUp(g);
    g.act(0).choosePermanents(HYDRA);
    g.expect.zone(SHAPER, 'graveyard');
  });

  test('a copy of a creature planeswalker gets its loyalty counters as it enters, not as it is turned face up (CR 306.5b)', () => {
    const entering = game((b) => islands(b, 5).seat(0).hand(SHAPER).battlefield(WALKER));
    castUp(entering);
    entering.act(0).choosePermanents(WALKER);
    entering.expect.counters(SHAPER, { loyalty: 3 });
    const turnedUp = game((b) => islands(faceDown(b.seat(0)), 2).battlefield(WALKER));
    turnedUp.act(0).turnFaceUp(SHAPER, { pay: true });
    turnedUp.act(0).choosePermanents(WALKER);
    turnedUp.expect.noEvent({ kind: 'counterAdded', counter: 'loyalty' });
    turnedUp.expect.zone(SHAPER, 'graveyard'); // no loyalty: state-based action
  });
});

describe('an effect turns it face up (CR 701.40g, 708.8, 708.11)', () => {
  test('the question is asked of the controller as the effect resolves, and the copied "turned face up" ability triggers from the copy', () => {
    const g = game((b) => islands(faceDown(b.seat(0)).hand(UNMASKER), 1).battlefield(HERALD));
    g.act(0).cast(UNMASKER).targets([SHAPER]).pay();
    g.passAll();
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'turnUpCopy', min: 0, max: 1, seat: 0 });
    expect(d.turnUp).toBeUndefined();
    g.act(0).choosePermanents(HERALD);
    g.expect.pt(SHAPER, 2, 2);
    g.expect.stack([`${SHAPER} (ability)`]);
    g.expect.life(0, 20);
    g.passAll();
    g.expect.life(0, 27);
    g.expect.invariants();
  });

  test('declining it dies; counters of a copied "as it is turned face up" are put as it turns', () => {
    const declined = game((b) =>
      islands(faceDown(b.seat(0)).hand(UNMASKER), 1).battlefield(HERALD),
    );
    declined.act(0).cast(UNMASKER).targets([SHAPER]).pay();
    declined.passAll();
    declined.act(0).choosePermanents();
    declined.expect.zone(SHAPER, 'graveyard');
    const g = game((b) =>
      islands(faceDown(b.seat(0)).hand(UNMASKER), 1).battlefield(HYDRA, {
        counters: { '+1/+1': 5 },
      }),
    );
    g.act(0).cast(UNMASKER).targets([SHAPER]).pay();
    g.passAll();
    g.act(0).choosePermanents(HYDRA);
    g.expect.counters(SHAPER, { '+1/+1': 5 });
  });

  test('with no other creature nothing is asked, and it dies', () => {
    const g = game((b) => islands(faceDown(b.seat(0)).hand(UNMASKER), 1));
    g.act(0).cast(UNMASKER).targets([SHAPER]).pay();
    g.passAll();
    g.expect.zone(SHAPER, 'graveyard');
  });
});

describe('until it is turned face down (CR 611.2a, 708.8, 708.10)', () => {
  /** The Shapeshifter cast face up as a copy of the Angel, on turn 3; the game is then walked to the upkeep of turn 5, its controller's. */
  function atUpkeep(): ScenarioGame {
    const g = game((b) => islands(b, 5).seat(0).hand(SHAPER).battlefield(ANGEL));
    castUp(g);
    g.act(0).choosePermanents(ANGEL);
    g.advanceTo('upkeep', { turn: 5 });
    return g;
  }

  test('"you may turn this creature face down" is the ability the copy has; declining keeps the copy', () => {
    const g = atUpkeep();
    g.expect.stack([`${SHAPER} (ability)`]);
    g.passAll();
    g.act(0).decline();
    g.expect.derived(SHAPER, { subtypes: ['Angel'] });
    expect(upEffects(g)).toHaveLength(1);
  });

  test('accepting turns it face down: the copy ends, it is a face-down 2/2 and its morph cost turns it up again, as another copy', () => {
    const g = atUpkeep();
    g.passAll();
    g.act(0).accept();
    expect(g.object(SHAPER).faceDown?.by).toBe('morph');
    g.expect.pt(SHAPER, 2, 2);
    expect(upEffects(g)).toHaveLength(0);
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'copy')).toHaveLength(0);
    g.expect.derived(SHAPER, { types: ['creature'], subtypes: [], keywords: [] });
    g.advanceTo('precombatMain');
    g.expect.legal(0, { turnFaceUp: SHAPER });
    g.act(0).turnFaceUp(SHAPER, { pay: true });
    expect(asked(g).purpose).toBe('turnUpCopy');
    g.act(0).choosePermanents(ANGEL);
    g.expect.derived(SHAPER, { subtypes: ['Angel'], keywords: ['flying', 'vigilance'] });
    expect(upEffects(g)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('a copy of it (CR 707.9a, 708.10)', () => {
  test('the copy has the ability that turns it face down, which is part of the copiable values; its own copy does not end as it is turned face down', () => {
    const g = game((b) =>
      islands(b, 9).seat(0).hand(SHAPER).hand(CLONE).battlefield(HERALD).battlefield(BEARS),
    );
    castUp(g);
    g.act(0).choosePermanents(HERALD);
    g.passAll();
    g.act(0).cast(CLONE, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(SHAPER);
    const abilities = copiableValues(g.state, g.object({ name: CLONE })).abilities;
    expect(JSON.stringify(abilities)).toContain('turnFaceDown');
    g.expect.pt(CLONE, 2, 2);
    // Its own copy lasts (the Clone's replacement has no "until turned face down"): not an effect that ends when it is turned face down.
    expect(upEffects(g)).toHaveLength(1);
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'copy')).toHaveLength(2);
  });
});

describe('the copy ends with the permanent (CR 611.2a, 400.7)', () => {
  test('a Shapeshifter that leaves the battlefield leaves no copy effect behind, and cast again it is asked again', () => {
    const g = game((b) => islands(b, 6).seat(0).hand(SHAPER).hand('Unsummon').battlefield(HERALD));
    castUp(g);
    g.act(0).choosePermanents(HERALD);
    g.passAll();
    expect(upEffects(g)).toHaveLength(1);
    g.act(0).cast('Unsummon').targets([SHAPER]).pay();
    g.passAll();
    g.expect.zone(SHAPER, 'hand');
    expect(upEffects(g)).toHaveLength(0);
  });
});

describe('what the copy of a face-down permanent keeps (CR 708.10)', () => {
  test('a Clone that copied the Shapeshifter and is turned face down by that ability keeps its own copy; turned up by an effect it is the copy again and asks nothing', () => {
    const g = game((b) =>
      islands(b, 9).seat(0).hand(SHAPER).hand(CLONE).hand(UNMASKER).battlefield(HERALD),
    );
    castUp(g);
    g.act(0).choosePermanents(HERALD);
    g.passAll();
    g.act(0).cast(CLONE, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(SHAPER);
    g.passAll();
    g.advanceTo('upkeep', { turn: 5 });
    // Both the Shapeshifter and its Clone have the ability: the Shapeshifter keeps being the copy, the Clone is turned face down.
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    for (let i = 0; i < 2; i++) {
      g.passAll();
      const d = g.state.pending;
      if (d?.kind !== 'confirmOptional')
        throw new Error(`expected confirmOptional, got ${d?.kind}`);
      if (g.object(d.source).stack?.source === g.id(CLONE)) g.act(0).accept();
      else g.act(0).decline();
    }
    expect(g.object(CLONE).faceDown?.by).toBe('morph');
    g.expect.pt(CLONE, 2, 2);
    g.expect.derived(CLONE, { subtypes: [] });
    expect(g.state.continuousEffects.filter((e) => e.change.kind === 'copy')).toHaveLength(2);
    g.advanceTo('precombatMain');
    g.act(0).cast(UNMASKER).targets([CLONE]).pay();
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.derived(CLONE, { subtypes: ['Cleric'] });
    g.expect.life(0, 33); // 20, 3 for each of the two that entered as the Herald, 7 as the Clone is turned up
    g.expect.invariants();
  });
});
