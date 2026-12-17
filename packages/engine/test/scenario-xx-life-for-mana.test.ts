// "For each {B} in a cost, you may pay 2 life rather than pay that mana." (`payLifeForColoredMana`; K'rrik, Son of Yawgmoth). Rulings pinned: it applies to every cost the player
// pays (a spell's mana cost, an activation cost, a special action such as turning a face-down creature face up, a Ward cost); it changes how a {B} is paid and never the cost; generic
// mana is never paid with life; a hybrid symbol is first paid as {B} or as the other half; only its controller has the permission (several seats: an opponent's permanent helps nobody
// else); two of them do not pay a {B} twice. CR 107.4f (a Phyrexian symbol and its 2 life), CR 118.3 and 119.4 (a cost is paid only when it can be: life only as far as the life total
// goes; the planner keeps 1 life), CR 602.2b (the cost of an ability is paid like that of a spell), CR 116.2b (turning a permanent face up is a special action), CR 702.21a (Ward).
// The Comprehensive Rules text was not available: no rule was looked up beyond what the code and the docs cite. Cards are SYNTHETIC (src/cards/fixtures/synthetic-life-for-mana.ts).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LORD = 'SYNTHETIC Life Lord';
const RED_LORD = 'SYNTHETIC Red Life Lord';
const BEAR = 'SYNTHETIC Black Bear'; // {B}{B}
const CHEAP = 'SYNTHETIC Cheap Black Bear'; // {B}
const BRUTE = 'SYNTHETIC Black Brute'; // {2}{B}{B}
const HYBRID = 'SYNTHETIC Hybrid Bear'; // {B/R}{B/R}
const MONO = 'SYNTHETIC Monohybrid Bear'; // {2/B}{2/B}
const SCRIBE = 'SYNTHETIC Black Scribe'; // {B}: draw a card
const GENERIC_SCRIBE = 'SYNTHETIC Generic Scribe'; // {2}: draw a card
const GOLEM = 'SYNTHETIC Colorless Golem'; // {3}
const MORPH = 'SYNTHETIC Black Morph'; // {3}{B}, morph {B}
const FILLER = Array.from({ length: 6 }, () => 'Plains');

const ALL = [
  LORD,
  RED_LORD,
  BEAR,
  CHEAP,
  BRUTE,
  HYBRID,
  MONO,
  SCRIBE,
  GENERIC_SCRIBE,
  GOLEM,
  MORPH,
];

type Builder = ReturnType<typeof scenario>;

/** Seat 0 is the active player in a main phase with `life` life and the given permanents and hand; seat 1 plays nothing. */
function table(
  life: number,
  hand: readonly string[],
  battlefield: readonly string[],
  more: (b: Builder) => Builder = (b) => b,
) {
  const b = scenario()
    .seat(0)
    .life(life)
    .library(...FILLER);
  if (hand.length > 0) b.hand(...hand);
  if (battlefield.length > 0) b.battlefield(...battlefield);
  return more(
    b
      .seat(1)
      .life(40)
      .library(...FILLER),
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('the cards', () => {
  test('the SYNTHETIC cards are valid and the static ability is a supported feature', () => {
    for (const name of ALL) expect(validateCard(syntheticCard(name))).toEqual([]);
    expect(isFeatureSupported('static:payLifeForColoredMana')).toBe(true);
  });

  test('the permission takes no condition: the validator refuses one', () => {
    const lord = syntheticCard(LORD);
    const conditional = {
      ...lord,
      faces: lord.faces.map((f) => ({
        ...f,
        abilities: f.abilities.map((a) => ({ ...a, condition: { kind: 'yourTurn' } })),
      })),
    } as unknown as typeof lord;
    expect(validateCard(conditional).length).toBeGreaterThan(0);
  });

  test('the permission names one of the five colors', () => {
    const lord = syntheticCard(LORD);
    const bad = {
      ...lord,
      faces: lord.faces.map((f) => ({
        ...f,
        abilities: [{ kind: 'static', static: { kind: 'payLifeForColoredMana', color: 'C' } }],
      })),
    } as unknown as typeof lord;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('a spell with {B} in its mana cost (CR 107.4f, 118.3)', () => {
  test('with no black mana each {B} is paid with 2 life', () => {
    const g = table(40, [BEAR], [LORD]);
    g.expect.legal(0, { cast: BEAR });
    g.act(0).cast(BEAR, { pay: true });
    g.expect.life(0, 36);
    g.expect.stack([BEAR]);
    g.expect.invariants();
  });

  test('without the permanent the same spell cannot be cast', () => {
    const g = table(40, [BEAR], []);
    g.expect.illegal(0, { cast: BEAR });
  });

  test('a permanent in hand gives nothing', () => {
    const g = table(40, [BEAR, LORD], []);
    g.expect.illegal(0, { cast: BEAR });
  });

  test('black mana is spent before life: one Swamp pays one {B}, the other is 2 life', () => {
    const g = table(40, [BEAR], [LORD, 'Swamp']);
    g.act(0).cast(BEAR, { pay: true });
    g.expect.tapped('Swamp');
    g.expect.life(0, 38);
    g.expect.invariants();
  });

  test('with enough black mana no life is paid', () => {
    const g = table(40, [BEAR], [LORD, 'Swamp', 'Swamp']);
    g.act(0).cast(BEAR, { pay: true });
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('generic mana is never paid with life: {2}{B}{B} needs two other mana', () => {
    const poor = table(40, [BRUTE], [LORD, 'Island']);
    poor.expect.illegal(0, { cast: BRUTE });
    const g = table(40, [BRUTE], [LORD, 'Island', 'Island']);
    g.expect.legal(0, { cast: BRUTE });
    g.act(0).cast(BRUTE, { pay: true });
    g.expect.life(0, 36);
    g.expect.tapped('Island[0]');
    g.expect.tapped('Island[1]');
    g.expect.invariants();
  });

  test('a cost with no {B} in it cannot be paid with life at all', () => {
    const g = table(40, [GOLEM], [LORD]);
    g.expect.illegal(0, { cast: GOLEM });
    const paid = table(40, [GOLEM], [LORD, 'Swamp', 'Swamp', 'Swamp']);
    paid.act(0).cast(GOLEM, { pay: true });
    paid.expect.life(0, 40);
  });

  test('the permission is for the color it names: a red permission does not pay {B}', () => {
    const g = table(40, [BEAR], [RED_LORD]);
    g.expect.illegal(0, { cast: BEAR });
  });

  test('life is only paid as far as the life total goes, keeping 1 (CR 119.4)', () => {
    const rich = table(3, [CHEAP], [LORD]);
    rich.expect.legal(0, { cast: CHEAP });
    rich.act(0).cast(CHEAP, { pay: true });
    rich.expect.life(0, 1);
    const poor = table(2, [CHEAP], [LORD]);
    poor.expect.illegal(0, { cast: CHEAP });
    const two = table(4, [BEAR], [LORD]);
    two.expect.illegal(0, { cast: BEAR });
    const five = table(5, [BEAR], [LORD]);
    five.expect.legal(0, { cast: BEAR });
  });

  test('paying by hand: no taps pays the life even with a Swamp untapped, the Swamp pays {B}', () => {
    const life = table(40, [CHEAP], [LORD, 'Swamp']);
    life.act(0).cast(CHEAP).payManual([]);
    life.expect.life(0, 38);
    life.expect.tapped('Swamp', false);
    const mana = table(40, [CHEAP], [LORD, 'Swamp']);
    mana.act(0).cast(CHEAP).payManual(['Swamp']);
    mana.expect.life(0, 40);
    mana.expect.tapped('Swamp');
  });

  test('two permanents with it pay a {B} once: {B}{B} is 4 life, not 8', () => {
    const g = table(40, [BEAR], [LORD, LORD]);
    g.act(0).cast(BEAR, { pay: true });
    g.expect.life(0, 36);
  });
});

describe('hybrid symbols are paid first, and {B} may then be life (ruling)', () => {
  test('{B/R}{B/R} with no mana is two {B}: 4 life', () => {
    const g = table(40, [HYBRID], [LORD]);
    g.act(0).cast(HYBRID, { pay: true });
    g.expect.life(0, 36);
  });

  test('{B/R}{B/R} with a Mountain: the Mountain pays one as {R}, the other is {B} paid with 2 life', () => {
    const g = table(40, [HYBRID], [LORD, 'Mountain']);
    g.act(0).cast(HYBRID, { pay: true });
    g.expect.tapped('Mountain');
    g.expect.life(0, 38);
  });

  test('{B/R}{B/R} with two Mountains pays no life', () => {
    const g = table(40, [HYBRID], [LORD, 'Mountain', 'Mountain']);
    g.act(0).cast(HYBRID, { pay: true });
    g.expect.life(0, 40);
  });

  test('without the permission {B/R}{B/R} needs mana', () => {
    const g = table(40, [HYBRID], []);
    g.expect.illegal(0, { cast: HYBRID });
  });

  test('{2/B}{2/B} with two Islands: one is two generic mana, the other {B} for 2 life', () => {
    const g = table(40, [MONO], [LORD, 'Island', 'Island']);
    g.act(0).cast(MONO, { pay: true });
    g.expect.life(0, 38);
    g.expect.tapped('Island[0]');
    g.expect.tapped('Island[1]');
  });

  test('{2/B}{2/B} with one Island is still not payable: the generic half is never life, but {B}{B} is', () => {
    const g = table(40, [MONO], [LORD, 'Island']);
    g.act(0).cast(MONO, { pay: true });
    g.expect.life(0, 36);
  });
});

describe('an activated ability (CR 602.2b)', () => {
  test('{B}: Draw a card is paid with 2 life', () => {
    const g = table(40, [], [LORD, SCRIBE]);
    g.expect.legal(0, { activate: SCRIBE });
    g.act(0).activate(SCRIBE, { pay: true });
    g.passAll();
    g.expect.life(0, 38);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('{2}: Draw a card is generic: life does not pay it', () => {
    const g = table(40, [], [LORD, GENERIC_SCRIBE]);
    g.expect.illegal(0, { activate: GENERIC_SCRIBE });
  });

  test('without the permission {B} needs black mana', () => {
    const g = table(40, [], [SCRIBE]);
    g.expect.illegal(0, { activate: SCRIBE });
  });
});

describe('turning a face-down creature face up (CR 116.2b)', () => {
  test('a morph cost of {B} is paid with 2 life', () => {
    const g = table(40, [MORPH], [LORD, 'Island', 'Island', 'Island']);
    g.act(0).cast(MORPH, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.legal(0, { turnFaceUp: MORPH });
    g.act(0).turnFaceUp(MORPH, { pay: true });
    g.expect.life(0, 38);
    g.expect.invariants();
  });

  test('without the permission the same turn up needs black mana', () => {
    const g = table(40, [MORPH], ['Island', 'Island', 'Island']);
    g.act(0).cast(MORPH, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.illegal(0, { turnFaceUp: MORPH });
  });
});

describe('Ward {B} (CR 702.21a)', () => {
  const WARDED = 'SYNTHETIC Black Warded Bear';
  const warded = singleFaceCard({
    name: WARDED,
    manaCost: ['1', 'B'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 2,
    toughness: 2,
    oracleText: 'Ward {B}',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['B'] }] } },
    ],
  });

  test('the ward cost is paid with 2 life by the player who has the permission', () => {
    const g = table(40, ['Lightning Bolt'], [LORD, 'Mountain'], (b) =>
      b.define(warded).seat(1).battlefield(WARDED),
    );
    g.act(0).cast('Lightning Bolt', { targets: [WARDED], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.life(0, 38);
    g.expect.noEvent({ kind: 'countered' });
    g.passAll();
    g.expect.zone(WARDED, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});

describe('only the controller of the permanent has it (three seats)', () => {
  const three = (build: (b: Builder) => void) => {
    const b = scenario({ seats: 3 });
    build(b);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test("an opponent's permanent does not pay my {B}", () => {
    const g = three((b) => {
      b.seat(0)
        .hand(BEAR)
        .library(...FILLER);
      b.seat(1)
        .battlefield(LORD)
        .library(...FILLER);
      b.seat(2)
        .battlefield(LORD)
        .library(...FILLER);
    });
    g.expect.illegal(0, { cast: BEAR });
  });

  test('the seat that controls it pays its own life, and nobody else loses any', () => {
    const g = three((b) => {
      b.seat(0)
        .hand(BEAR)
        .battlefield(LORD)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    g.act(0).cast(BEAR, { pay: true });
    g.expect.life(0, 36);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('a permanent I control but do not own is read for its controller (controllerOf)', () => {
    // The Lord belongs to seat 1 and seat 0 controls it: seat 0 has the permission, seat 1 (the active player in the second table) does not.
    const mine = three((b) => {
      b.seat(0)
        .hand(BEAR)
        .library(...FILLER);
      b.seat(1)
        .battlefield(LORD, { controller: 0 })
        .library(...FILLER);
      b.seat(2).library(...FILLER);
    });
    mine.expect.legal(0, { cast: BEAR });
    const theirs = scenario({ seats: 3 });
    theirs.seat(0).library(...FILLER);
    theirs
      .seat(1)
      .hand(BEAR)
      .library(...FILLER);
    theirs.seat(2).library(...FILLER);
    theirs.seat(0).battlefield(LORD, { controller: 1 });
    const g = theirs.at('precombatMain', { active: 1, turn: 3 }).build();
    g.expect.legal(1, { cast: BEAR });
    const other = scenario({ seats: 3 });
    other
      .seat(0)
      .battlefield(LORD)
      .library(...FILLER);
    other
      .seat(1)
      .hand(BEAR)
      .library(...FILLER);
    other.seat(2).library(...FILLER);
    const h = other.at('precombatMain', { active: 1, turn: 3 }).build();
    h.expect.illegal(1, { cast: BEAR });
  });
});
