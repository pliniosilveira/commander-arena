// "Can't be blocked unless all creatures defending player controls block it" (Tromokratis). Pins: CR 509.1b (a blocking restriction is read as blockers are declared and
// checks the whole declaration), the ruling that a tapped creature or one that can't block makes it unblockable. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const ALL = singleFace({
  name: 'SYNTHETIC All Must Block',
  manaCost: ['5'],
  types: ['creature'],
  subtypes: ['Kraken'],
  colors: [],
  colorIdentity: [],
  power: 5,
  toughness: 5,
  oracleText:
    "SYNTHETIC: this creature can't be blocked unless all creatures defending player controls block it.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'this' },
        restriction: 'cantBeBlockedUnlessAllDefenderCreaturesBlock',
      },
    },
  ],
});
const BEAR = (n: string) =>
  singleFace({
    name: `SYNTHETIC All Block Bear ${n}`,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });
const A = BEAR('A');
const B = BEAR('B');
const C = BEAR('C');

function table(
  setup: (seat1: ReturnType<ReturnType<typeof scenario>['seat']>) => void,
  attackSeat: 1 | 2 = 1,
): ScenarioGame {
  const base = scenario({ seats: 3 })
    .define(ALL)
    .define(A)
    .define(B)
    .define(C)
    .seat(0)
    .battlefield(ALL.name);
  const s1 = base.seat(1);
  setup(s1);
  const g = s1.seat(2).battlefield(C.name).at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(ALL.name, { player: attackSeat });
  g.advanceTo('declareBlockers');
  return g;
}

describe('can not be blocked unless all creatures defending player controls block it (CR 509.1b)', () => {
  test('the card is valid', () => {
    expect(validateCard(ALL)).toEqual([]);
  });

  test('a partial block is refused, blocking with every creature is accepted', () => {
    const g = table((s) => s.battlefield(A.name).battlefield(B.name));
    const before = g.hash();
    expect(g.act(1).try.declareBlockers([{ blocker: A.name, attacker: ALL.name }]).ok).toBe(false);
    g.expect.hash(before);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: A.name, attacker: ALL.name },
        { blocker: B.name, attacker: ALL.name },
      ]),
    ).toMatchObject({ ok: true });
  });

  test('not blocking is legal, and the engine lists only the full block or none', () => {
    const g = table((s) => s.battlefield(A.name).battlefield(B.name));
    const sizes = getLegalActions(g.state, 1)
      .filter((a) => a.kind === 'declareBlockers')
      .map((a) => a.blocks.length);
    expect(sizes.every((n) => n === 0 || n === 2)).toBe(true);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.attackers.map((a) => a.minBlockers)).toEqual([2]);
    expect(g.act(1).try.declareBlockers([])).toMatchObject({ ok: true });
  });

  test('a tapped creature makes it unblockable', () => {
    const g = table((s) => s.battlefield(A.name).battlefield(B.name, { tapped: true }));
    const legal = getLegalActions(g.state, 1).filter((a) => a.kind === 'declareBlockers');
    expect(legal.every((a) => a.blocks.length === 0)).toBe(true);
    expect(g.act(1).try.declareBlockers([{ blocker: A.name, attacker: ALL.name }]).ok).toBe(false);
  });

  test('only the creatures of the player it attacks count, in a multiplayer game', () => {
    // Seat 2 controls one creature (C): blocking with it alone is a full block when seat 2 is attacked.
    const g = table((s) => s.battlefield(A.name).battlefield(B.name), 2);
    expect(g.act(2).try.declareBlockers([{ blocker: C.name, attacker: ALL.name }])).toMatchObject({
      ok: true,
    });
  });
});
