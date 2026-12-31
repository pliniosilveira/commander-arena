// Family support (Mogg Flunkies, Loyal Pegasus, Pet Sehlat, Craven Hulk and others): "This creature can't attack alone.", "can't block alone." and "can't attack or block alone."
// Pins: CR 506.5 (a creature attacks or blocks alone when it is the only creature declared as an attacker or as a blocker), CR 508.1a and 509.1a (a restriction on the declaration), CR 508.1d (a
// restriction is never broken to obey a requirement), CR 604.1 (a static ability of the creature itself), and the decision and the legal actions: no declaration the engine would refuse is listed.
// Cards: the SYNTHETIC "Loner" (can't attack or block alone), the SYNTHETIC "Homebody" (can't attack alone only), the SYNTHETIC "Sentry" (can't block alone only), the real Grizzly Bears and
// Llanowar Elves, and the basic lands.
import { describe, expect, test } from 'vitest';
import { getLegalActions } from '../src/index';
import { attackCandidates } from '../src/rules/combat-legality';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LONER = 'SYNTHETIC Loner';
const HOMEBODY = 'SYNTHETIC Homebody';
const SENTRY = 'SYNTHETIC Sentry';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const withRestrictions = (
  name: string,
  restrictions: readonly ('cantAttackAlone' | 'cantBlockAlone')[],
) =>
  singleFaceCard({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: can not attack or block alone.',
    abilities: restrictions.map((restriction) => ({
      kind: 'static' as const,
      static: { kind: 'restriction' as const, subject: { kind: 'this' as const }, restriction },
    })),
  });

const loner = withRestrictions(LONER, ['cantAttackAlone', 'cantBlockAlone']);
const homebody = withRestrictions(HOMEBODY, ['cantAttackAlone']);
const sentry = withRestrictions(SENTRY, ['cantBlockAlone']);

/** Seat 0 attacks with `mine`; seat 1 holds `theirs`. Stops at the declare attackers step. */
function attackGame(mine: readonly string[], theirs: readonly string[] = [BEARS]) {
  const g = scenario()
    .seat(0)
    .define(loner)
    .define(homebody)
    .define(sentry)
    .library(...LIBRARY)
    .battlefield(...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...theirs)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

/** Seat 0 attacks with `attackers`; seat 1 holds `blockers`. Stops at the declare blockers step. */
function blockGame(attackers: readonly string[], blockers: readonly string[]) {
  const g = scenario()
    .seat(0)
    .library(...LIBRARY)
    .battlefield(...attackers)
    .seat(1)
    .define(loner)
    .define(homebody)
    .define(sentry)
    .library(...LIBRARY)
    .battlefield(...blockers)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack(attackers);
  g.advanceTo('declareBlockers', { block: false });
  return g;
}

const at1 = { player: 1 } as const;

describe('"can\'t attack alone" (CR 506.5, 508.1a)', () => {
  test('the creature alone cannot be declared as an attacker', () => {
    const g = attackGame([HOMEBODY, BEARS]);
    expect(g.act(0).try.declareAttackers([{ attacker: HOMEBODY, target: at1 }]).ok).toBe(false);
  });

  test('with another creature attacking too it can attack (neither attacks alone)', () => {
    const g = attackGame([HOMEBODY, BEARS]);
    expect(
      g.act(0).try.declareAttackers([
        { attacker: HOMEBODY, target: at1 },
        { attacker: BEARS, target: at1 },
      ]).ok,
    ).toBe(true);
  });

  test('a creature without the restriction can attack alone', () => {
    const g = attackGame([HOMEBODY, BEARS]);
    expect(g.act(0).try.declareAttackers([{ attacker: BEARS, target: at1 }]).ok).toBe(true);
  });

  test('two creatures that both have it may attack together', () => {
    const g = attackGame([HOMEBODY, LONER]);
    expect(
      g.act(0).try.declareAttackers([
        { attacker: HOMEBODY, target: at1 },
        { attacker: LONER, target: at1 },
      ]).ok,
    ).toBe(true);
  });

  test('"can\'t block alone" does not stop it attacking alone', () => {
    const g = attackGame([SENTRY, BEARS]);
    expect(g.act(0).try.declareAttackers([{ attacker: SENTRY, target: at1 }]).ok).toBe(true);
  });

  test('the creature that is the only one able to attack cannot attack at all: it is no candidate', () => {
    const g = attackGame([HOMEBODY]);
    expect(attackCandidates(g.state, 0)).toEqual([]);
    const both = attackGame([HOMEBODY, ELVES]);
    expect(attackCandidates(both.state, 0).map((c) => c.attacker)).toEqual(
      expect.arrayContaining([both.id(HOMEBODY), both.id(ELVES)]),
    );
  });

  test('the decision names the creatures that cannot attack alone, and no listed declaration is a lone one of them', () => {
    const g = attackGame([HOMEBODY, BEARS]);
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers') throw new Error('expected declareAttackers');
    expect(d.cantAttackAlone).toEqual([g.id(HOMEBODY)]);
    const lone = getLegalActions(g.state, 0).filter(
      (a) =>
        a.kind === 'declareAttackers' &&
        a.attacks.length === 1 &&
        a.attacks[0]?.attacker === g.id(HOMEBODY),
    );
    expect(lone).toEqual([]);
    const withBoth = getLegalActions(g.state, 0).filter(
      (a) =>
        a.kind === 'declareAttackers' &&
        a.attacks.some((x) => x.attacker === g.id(HOMEBODY)) &&
        a.attacks.length > 1,
    );
    expect(withBoth.length).toBeGreaterThan(0);
  });

  test('the decision has no such field when no candidate has the restriction', () => {
    const g = attackGame([BEARS, ELVES]);
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers') throw new Error('expected declareAttackers');
    expect(d.cantAttackAlone).toBeUndefined();
  });
});

describe('"can\'t block alone" (CR 506.5, 509.1a)', () => {
  test('the creature alone cannot block', () => {
    const g = blockGame([BEARS], [SENTRY, ELVES]);
    expect(g.act(1).try.declareBlockers([{ blocker: SENTRY, attacker: BEARS }]).ok).toBe(false);
  });

  test('with another creature blocking too, it can block', () => {
    const g = blockGame([BEARS], [SENTRY, ELVES]);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: SENTRY, attacker: BEARS },
        { blocker: ELVES, attacker: BEARS },
      ]).ok,
    ).toBe(true);
  });

  test('a creature without the restriction can block alone, and no block at all is legal', () => {
    const g = blockGame([BEARS], [SENTRY, ELVES]);
    expect(g.act(1).try.declareBlockers([{ blocker: ELVES, attacker: BEARS }]).ok).toBe(true);
    const h = blockGame([BEARS], [SENTRY, ELVES]);
    expect(h.act(1).try.declareBlockers([]).ok).toBe(true);
  });

  test('"can\'t attack alone" does not stop it blocking alone', () => {
    const g = blockGame([BEARS], [HOMEBODY, ELVES]);
    expect(g.act(1).try.declareBlockers([{ blocker: HOMEBODY, attacker: BEARS }]).ok).toBe(true);
  });

  test('"can\'t attack or block alone" has both halves', () => {
    const g = blockGame([BEARS], [LONER, ELVES]);
    expect(g.act(1).try.declareBlockers([{ blocker: LONER, attacker: BEARS }]).ok).toBe(false);
    const a = attackGame([LONER, BEARS]);
    expect(a.act(0).try.declareAttackers([{ attacker: LONER, target: at1 }]).ok).toBe(false);
  });

  test('the decision names the creatures that cannot block alone, and no listed block is a lone one of them', () => {
    const g = blockGame([BEARS], [SENTRY, ELVES]);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.cantBlockAlone).toEqual([g.id(SENTRY)]);
    const lone = getLegalActions(g.state, 1).filter(
      (a) =>
        a.kind === 'declareBlockers' &&
        a.blocks.length === 1 &&
        a.blocks[0]?.blocker === g.id(SENTRY),
    );
    expect(lone).toEqual([]);
    const together = getLegalActions(g.state, 1).filter(
      (a) =>
        a.kind === 'declareBlockers' &&
        a.blocks.some((b) => b.blocker === g.id(SENTRY)) &&
        a.blocks.length > 1,
    );
    expect(together.length).toBeGreaterThan(0);
  });

  test('the decision has no such field when no candidate has the restriction', () => {
    const g = blockGame([BEARS], [ELVES]);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.cantBlockAlone).toBeUndefined();
  });
});
