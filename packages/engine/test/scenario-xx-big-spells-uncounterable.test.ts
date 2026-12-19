// "Spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered." (Thryx, the Sudden Storm, issue 1125): a static ability of a permanent whose
// controller's spells it names cost less (CR 601.2f, 118.7a) and are not countered (CR 101.2, 701.6a). "Spells you cast" on the stack is a spell its controller cast
// (`ObjectFilter.wasCast`, CR 601.2a): a copy of a spell was not cast (CR 707.10), so a copy can be countered. Pins the card's rulings: the mana value of the spell does not change
// with the discount, and a counterspell can still target the spell and resolve without countering it. Cards are SYNTHETIC but for the real Counterspell and basic lands; the
// tests hold with more seats (only the permanent's controller is named).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type ObjectFilter, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const GIANT = 'SYNTHETIC Storm Giant';
const BIG = 'SYNTHETIC Big Bolt'; // {4}{R} instant, mana value 5
const SMALL = 'SYNTHETIC Small Bolt'; // {3}{R} instant, mana value 4
const TWIN = 'SYNTHETIC Twin Spell';
const COUNTERSPELL = 'Counterspell';

const BIG_SPELLS: ObjectFilter = { controller: 'you', manaValue: { cmp: 'atLeast', value: 5 } };

const giant: CardDefinition = singleFace({
  name: GIANT,
  manaCost: ['3', 'U', 'U'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 4,
  toughness: 5,
  oracleText:
    "SYNTHETIC: spells you cast with mana value 5 or greater cost {1} less to cast and can't be countered.",
  abilities: [
    { kind: 'static', static: { kind: 'costReduction', spells: BIG_SPELLS, amount: 1 } },
    {
      kind: 'static',
      static: { kind: 'spellsCantBeCountered', spells: { ...BIG_SPELLS, wasCast: true } },
    },
  ],
});

const bolt = (name: string, generic: string): CardDefinition =>
  singleFace({
    name,
    manaCost: [generic, 'R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC: deals 3 damage to any target.',
    abilities: [],
    spell: {
      targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
      effect: { kind: 'dealDamage', amount: 3, to: { kind: 'target', id: 't1' } },
    },
  });

const resolveTop = (g: ScenarioGame) => g.pass().pass();

const build = (lands: number) =>
  scenario()
    .define(giant)
    .define(bolt(BIG, '4'))
    .define(bolt(SMALL, '3'))
    .seat(0)
    .hand(BIG, SMALL, TWIN)
    .battlefield(GIANT)
    .battlefield('Mountain', { count: lands })
    .battlefield('Island', { count: 2 })
    .seat(1)
    .hand(COUNTERSPELL, COUNTERSPELL)
    .battlefield('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();

describe('the card is valid', () => {
  test('the SYNTHETIC permanent passes validateCard', () => {
    expect(validateCard(giant)).toEqual([]);
  });
});

describe("CR 101.2, 601.2f: spells you cast with mana value 5 or greater cost {1} less and can't be countered", () => {
  test('a spell of mana value 5 costs {1} less: four lands pay for {4}{R}', () => {
    const g = build(4);
    g.act(0).cast(BIG, { targets: [{ player: 1 }], pay: true });
    g.expect.stack([BIG]);
  });

  test('Counterspell resolves but does not counter it, and the spell deals its damage', () => {
    const g = build(4);
    g.act(0).cast(BIG, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell[0]', { targets: [{ name: BIG, zone: 'stack' }], pay: true });
    resolveTop(g);
    g.expect.zone(COUNTERSPELL, 'graveyard', { seat: 1 });
    g.expect.noEvent({ kind: 'countered' });
    resolveTop(g);
    g.expect.life(1, 37);
  });

  test('a spell of mana value 4 can still be countered', () => {
    const g = build(4);
    g.act(0).cast(SMALL, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell[0]', { targets: [{ name: SMALL, zone: 'stack' }], pay: true });
    resolveTop(g);
    g.expect.zone(SMALL, 'graveyard', { seat: 0 });
    g.expect.life(1, 40);
  });

  test('CR 707.10: a copy of the spell was not cast, so a counterspell counters the copy', () => {
    const g = build(4);
    g.act(0).cast(BIG, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(TWIN, { targets: [{ name: BIG, zone: 'stack' }], pay: true });
    resolveTop(g);
    g.act(0).chooseTargets({ player: 1 });
    const copyIndex = g.state.stack.findIndex((id) => g.state.objects[id]?.copyOf !== undefined);
    expect(copyIndex).toBeGreaterThanOrEqual(0);
    g.act(0).pass();
    g.act(1).cast('Counterspell[0]', {
      targets: [{ name: BIG, zone: 'stack', nth: copyIndex }],
      pay: true,
    });
    resolveTop(g);
    g.expect.eventLog([{ kind: 'countered' }]);
  });
});
