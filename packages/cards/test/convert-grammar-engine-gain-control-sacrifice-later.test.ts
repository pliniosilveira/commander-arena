// "Untap target creature you don't control and gain control of it. It gains haste until end of turn. At the beginning of the next end step, sacrifice it. If you do, you gain life equal to
// its toughness." (Spinal Embrace), the REAL card of the golden corpus read through the grammar only and played through applyAction (CR 613.1b, 611.2a, 603.7c, 701.21a, 608.2h,
// 113.7a; "cast this spell only during combat" is read by the same card). Stand-ins are SYNTHETIC (named so).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getLegalActions, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const EMBRACE = real('Spinal Embrace');
const BEAST = parsed('SYNTHETIC Beast', 'Creature — Beast', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '4',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

describe('"gain control of it ... At the beginning of the next end step, sacrifice it. If you do, ..."', () => {
  test('lowered as a delayed sacrifice of the target, then a life gain that reads the creature as it last was', () => {
    const face = readAll(
      "Untap target creature you don't control and gain control of it. At the beginning of the next end step, sacrifice it. If you do, you gain life equal to its toughness.",
      'instant',
    );
    const json = JSON.stringify(face.spell);
    expect(json).toContain('"gainControl"');
    expect(json).toContain('"delayedTrigger"');
    expect(json).toContain('"sacrifice"');
    expect(json).toContain('"sacrificed"');
  });

  test('without control taken, "sacrifice it" of a target you do not control is not read', () => {
    expect(
      dropped(
        "Untap target creature you don't control. At the beginning of the next end step, sacrifice it.",
        'instant',
      ),
    ).toBeDefined();
    expect(
      dropped(
        'Gain control of target creature until end of turn. At the beginning of the next end step, sacrifice it. If you do, you gain life equal to its toughness.',
        'instant',
      ),
    ).toBeDefined();
  });

  const game = (counters?: Record<string, number>) => {
    let s = scenario({ seats: 3 })
      .define(EMBRACE)
      .define(BEAST)
      .seat(0)
      .hand(EMBRACE.name)
      .battlefield('Island', { count: 5 })
      .battlefield('Swamp', { count: 2 })
      .library(...FILLER);
    s = s
      .seat(2)
      .battlefield(BEAST.name, counters === undefined ? {} : { counters })
      .library(...FILLER);
    s = s.seat(1).library(...FILLER);
    return s.at('beginningOfCombat', { active: 0, turn: 1 }).build();
  };

  test('cast in combat on the creature of the third seat: it is yours, untapped and hasty, sacrificed at the end step, and you gain its toughness', () => {
    const g = game();
    const before = g.state.seats[0]?.life ?? 0;
    g.act(0).cast(EMBRACE.name, { pay: true, targets: [BEAST.name] });
    g.passAll();
    const taken = getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name);
    expect(taken?.controller).toBe(0);
    expect(taken?.owner).toBe(2);
    g.expect.tapped(BEAST.name, false);
    g.expect.derived(BEAST.name, { keywords: ['haste'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEAST.name, 'graveyard', { seat: 2 });
    expect(g.state.seats[0]?.life).toBe(before + 4);
    g.expect.invariants();
  });

  test('the toughness gained is the one it had as it was sacrificed, counters included (CR 113.7a)', () => {
    const g = game({ '+1/+1': 2 });
    const before = g.state.seats[0]?.life ?? 0;
    g.act(0).cast(EMBRACE.name, { pay: true, targets: [BEAST.name] });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(before + 6);
  });

  test('it can be cast only during combat (CR 601.3)', () => {
    const g = scenario({ seats: 3 })
      .define(EMBRACE)
      .define(BEAST)
      .seat(0)
      .hand(EMBRACE.name)
      .battlefield('Island', { count: 5 })
      .battlefield('Swamp', { count: 2 })
      .library(...FILLER)
      .seat(2)
      .battlefield(BEAST.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(
      getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell'),
      'main phase',
    ).toHaveLength(0);
  });
});
