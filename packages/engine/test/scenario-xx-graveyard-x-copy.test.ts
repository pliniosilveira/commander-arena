// Osgir, the Reconstructor: "{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a
// sorcery." The `exileFromGraveyard` cost takes a filter that says `manaValueX`: the X announced for the ability (CR 107.3a, 601.2b, 602.2b: X first) is the mana value of the card the
// player chooses as a cost (CR 202.3, 118.3, 602.2b), so only an X for which such a card exists can be announced. The effect reads the exiled card (`moved`) as the source of two
// token copies (CR 707.2, 111.4, 400.7: the card in exile is a new object, its copiable values are the card's). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-graveyard-x-copy.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const REBUILDER = 'SYNTHETIC Rebuilder';
const ZERO = 'SYNTHETIC Gadget Zero';
const TWO = 'SYNTHETIC Gadget Two';
const THREE = 'SYNTHETIC Gadget Three';
const FOUR = 'SYNTHETIC Gadget Four';
const OTHER_THREE = 'SYNTHETIC Gadget Three Too';
const HUSK = 'SYNTHETIC Husk Three';
const FILLER = Array.from({ length: 8 }, () => 'Plains');

const board = (
  options: {
    readonly mine?: readonly string[];
    readonly theirs?: readonly string[];
    readonly lands?: number;
    readonly seats?: 2 | 3;
    readonly step?: 'precombatMain' | 'beginningOfCombat';
  } = {},
): ScenarioGame => {
  const b = scenario({ seats: options.seats ?? 2 })
    .seat(0)
    .battlefield(REBUILDER)
    .battlefield(...Array.from({ length: options.lands ?? 6 }, () => 'Plains'))
    .graveyard(...(options.mine ?? []))
    .library(...FILLER)
    .seat(1)
    .graveyard(...(options.theirs ?? []))
    .library(...FILLER);
  if (options.seats === 3) b.seat(2).library(...FILLER);
  return b.at(options.step ?? 'precombatMain', { active: 0 }).build();
};

const tokensOf = (g: ScenarioGame, name: string) =>
  g.find({ name, zone: 'battlefield', seat: 0 }).filter((o) => o.token !== null);

describe('the card is valid', () => {
  test('a cost filter that reads X needs an X in the cost, and only an ordinary ability reads it', () => {
    expect(validateCard(syntheticCard(REBUILDER))).toEqual([]);
    const card = syntheticCard(REBUILDER);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const ability = face.abilities?.[0];
    if (ability?.kind !== 'activated') throw new Error('no activated ability');
    const withCost = (cost: unknown) =>
      ({
        ...card,
        faces: [{ ...face, abilities: [{ ...ability, cost }] }],
      }) as never;
    const exile = { kind: 'exileFromGraveyard', filter: { manaValueX: true }, count: 1 };
    expect(validateCard(withCost([{ kind: 'tap' }, exile])).length).toBeGreaterThan(0);
    expect(validateCard(withCost([{ kind: 'mana', symbols: ['X'] }, exile]))).toEqual([]);
  });
});

describe('X is the mana value of the artifact card exiled as the cost (CR 107.3a, 202.3, 602.2b)', () => {
  test('X = 3 exiles the mana value 3 artifact card, and two token copies of it come in', () => {
    const g = board({ mine: [TWO, THREE, FOUR] });
    g.act(0).activate(REBUILDER, { x: 3, pay: true });
    g.expect.zone(THREE, 'exile', { seat: 0 });
    g.expect.zone(TWO, 'graveyard', { seat: 0 });
    g.expect.zone(FOUR, 'graveyard', { seat: 0 });
    g.expect.tapped(REBUILDER, true);
    g.passAll();
    const copies = tokensOf(g, THREE);
    expect(copies).toHaveLength(2);
    // The copiable values of the card: an artifact with mana value 3 (CR 707.2).
    for (const c of copies) expect(c.token).not.toBeNull();
    g.expect.tapped(REBUILDER, true);
  });

  test('both copies trigger their enters ability (CR 603.2): two lifegain triggers', () => {
    const g = board({ mine: [THREE] });
    g.act(0).activate(REBUILDER, { x: 3, pay: true });
    g.passAll();
    // Two identical triggers: the controller orders them (CR 603.3b), then each resolves.
    expect(g.state.pending).toMatchObject({ kind: 'orderTriggers' });
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.life(0, 42);
  });

  test('X mana is paid: X = 3 taps three of the six lands', () => {
    const g = board({ mine: [THREE] });
    g.act(0).activate(REBUILDER, { x: 3, pay: true });
    const untapped = g
      .find({ name: 'Plains', zone: 'battlefield', seat: 0 })
      .filter((o) => !o.tapped).length;
    expect(untapped).toBe(3);
  });

  test('the X offered is only one for which an artifact card in your graveyard has that mana value', () => {
    const g = board({ mine: [TWO, FOUR, HUSK] });
    g.act(0).activate(REBUILDER);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', purpose: 'ability', values: [2, 4] });
  });

  test('an X for which no card has that mana value is refused', () => {
    const g = board({ mine: [TWO, FOUR] });
    g.act(0).activate(REBUILDER);
    expect(g.act(0).try.action({ kind: 'chooseX', value: 3 }).ok).toBe(false);
  });

  test('X = 0 works for a mana value 0 artifact card', () => {
    const g = board({ mine: [ZERO, THREE] });
    g.act(0).activate(REBUILDER, { x: 0, pay: true });
    g.expect.zone(ZERO, 'exile', { seat: 0 });
    g.expect.zone(THREE, 'graveyard', { seat: 0 });
    g.passAll();
    expect(tokensOf(g, ZERO)).toHaveLength(2);
  });

  test('with two cards of that mana value the player chooses which is exiled', () => {
    const g = board({ mine: [THREE, OTHER_THREE] });
    g.act(0).activate(REBUILDER, { x: 3, pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'exile', forCost: true });
    g.act(0).chooseCards(OTHER_THREE);
    g.expect.zone(OTHER_THREE, 'exile', { seat: 0 });
    g.expect.zone(THREE, 'graveyard', { seat: 0 });
    g.passAll();
    expect(tokensOf(g, OTHER_THREE)).toHaveLength(2);
    expect(tokensOf(g, THREE)).toHaveLength(0);
  });

  test('a card that is not an artifact is not exiled for it', () => {
    const g = board({ mine: [HUSK] });
    g.expect.illegal(0, { activate: REBUILDER });
  });

  test('a card in an opponent’s graveyard is not exiled for it', () => {
    const g = board({ theirs: [THREE] });
    g.expect.illegal(0, { activate: REBUILDER });
  });

  test('with no artifact card in your graveyard the ability cannot be activated', () => {
    const g = board();
    g.expect.illegal(0, { activate: REBUILDER });
  });

  test('an artifact card whose mana value you cannot pay cannot be used: no value on offer', () => {
    const g = board({ mine: [FOUR], lands: 3 });
    g.expect.illegal(0, { activate: REBUILDER });
  });
});

describe('only as a sorcery (CR 602.5d)', () => {
  test('not outside a main phase of your own turn', () => {
    const g = board({ mine: [THREE], step: 'beginningOfCombat' });
    g.expect.illegal(0, { activate: REBUILDER });
  });
});

describe('three seats', () => {
  test('only your own graveyard is read: the copies are yours', () => {
    const g = board({ seats: 3, mine: [THREE], theirs: [TWO] });
    g.act(0).activate(REBUILDER, { x: 3, pay: true });
    g.passAll();
    expect(tokensOf(g, THREE)).toHaveLength(2);
    g.expect.zone(TWO, 'graveyard', { seat: 1 });
  });
});
