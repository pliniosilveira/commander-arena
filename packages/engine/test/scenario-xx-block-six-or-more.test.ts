// "Can't be blocked except by six or more creatures" (Hexmark Destroyer). Pins: CR 509.1b (a blocking restriction is read as blockers are declared; a declaration that breaks it is
// illegal), CR 702.111b (Menace, the same rule with two blockers). The card and the blockers are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const DESTROYER = singleFace({
  name: 'SYNTHETIC Six Blocker Destroyer',
  manaCost: ['6'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 6,
  toughness: 6,
  oracleText: "SYNTHETIC: this creature can't be blocked except by six or more creatures.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'this' },
        restriction: 'cantBeBlockedExceptBySixOrMore',
      },
    },
  ],
});
const BLOCKERS = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) =>
  singleFace({
    name: `SYNTHETIC Six Blocker ${n}`,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  }),
);

function attacked(defenders: number): ScenarioGame {
  let b = scenario().define(DESTROYER);
  for (const card of BLOCKERS) b = b.define(card);
  b = b.seat(0).battlefield(DESTROYER.name).seat(1);
  for (const card of BLOCKERS.slice(0, defenders)) b.battlefield(card.name);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([DESTROYER.name]);
  g.advanceTo('declareBlockers');
  return g;
}

describe('can not be blocked except by six or more creatures (CR 509.1b)', () => {
  test('the card is valid', () => {
    expect(validateCard(DESTROYER)).toEqual([]);
  });

  test('fewer than six blockers are refused; the decision asks for six', () => {
    const g = attacked(6);
    const d = g.state.pending;
    if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
    expect(d.attackers.map((a) => a.minBlockers)).toEqual([6]);
    const block = (n: number) =>
      BLOCKERS.slice(0, n).map((c) => ({ blocker: c.name, attacker: DESTROYER.name }));
    const before = g.hash();
    for (const n of [1, 3, 5]) {
      expect(g.act(1).try.declareBlockers(block(n))).toEqual({
        ok: false,
        error: 'That attacker needs 6 or more blockers',
      });
    }
    g.expect.hash(before);
  });

  test('six blockers are accepted', () => {
    const g = attacked(6);
    const blocks = BLOCKERS.map((c) => ({ blocker: c.name, attacker: DESTROYER.name }));
    expect(g.act(1).try.declareBlockers(blocks)).toMatchObject({ ok: true });
  });

  test('with fewer than six creatures to block, it is as if unblockable', () => {
    const g = attacked(5);
    const legal = getLegalActions(g.state, 1).filter((a) => a.kind === 'declareBlockers');
    expect(legal.every((a) => a.blocks.length === 0)).toBe(true);
  });
});
