// Ruthless Regiment deck, group GB: Kelsien, the Plague. REAL Oracle text from the golden corpus, read through the grammar only (no override) and played through applyAction in games of three
// and four seats: "Kelsien gets +1/+1 for each experience counter you have." (a static +N/+N that follows the counters of its controller) and "{T}: Kelsien deals 1 damage to target creature you
// don't control. When that creature dies this turn, you get an experience counter." (a delayed triggered ability about that creature, made as the ability resolves).
// Pins: CR 122.1 (experience counters are on a player and stay), CR 613.4c and 611.3a (the +N/+N follows the board), CR 603.7 and 603.7c (a delayed triggered ability is made as the effect
// resolves, about that object), CR 700.4 (dies), CR 514.2 (it ends with the turn), CR 608.2b (a spell or ability with one illegal target does nothing: no delayed ability), CR 115.1.
// Stand-in creatures are SYNTHETIC (invented stats).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const KELSIEN = real('Kelsien, the Plague');
const LIBRARY = Array.from({ length: 20 }, () => 'Island');
const SMALL = parsed('SYNTHETIC Small Victim', 'Creature — Human', '', {
  manaCost: '{W}',
  power: '1',
  toughness: '1',
});
const TOUGH = parsed('SYNTHETIC Tough Victim', 'Creature — Human', '', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
});

describe('the lowering', () => {
  test('the card is valid; the bonus counts the experience counters of the controller', () => {
    expect(validateCard(KELSIEN)).toEqual([]);
    expect(KELSIEN.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'this' },
        power: { kind: 'experienceCounters' },
        toughness: { kind: 'experienceCounters' },
      },
    });
  });

  test('the ping is followed by a delayed ability about the target that gives its controller an experience counter', () => {
    const activated = KELSIEN.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'dealDamage' },
          {
            kind: 'delayedDies',
            objects: { kind: 'target' },
            effect: { kind: 'gainExperience', player: { kind: 'you' }, amount: 1 },
          },
        ],
      },
    });
  });
});

describe('Kelsien in play (CR 122.1, 603.7)', () => {
  const board = (seats: 3 | 4 = 3, experience = 0) => {
    let b = scenario({ seats })
      .define(KELSIEN)
      .define(SMALL)
      .define(TOUGH)
      .seat(0)
      .experience(experience)
      .library(...LIBRARY)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield(KELSIEN.name)
      .battlefield('Mountain', 'Mountain');
    b = b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(TOUGH.name, { label: 'tough' });
    b = b
      .seat(2)
      .library(...LIBRARY)
      .battlefield(SMALL.name, { label: 'small' });
    if (seats === 4) b = b.seat(3).library(...LIBRARY);
    return b.at('precombatMain', { active: 0 }).build();
  };
  const experience = (g: ReturnType<typeof board>, seat: 0 | 1 | 2) =>
    g.state.seats[seat]?.experience ?? 0;

  test('a creature an opponent controls that the damage kills gives its controller one counter, and Kelsien grows', () => {
    for (const seats of [3, 4] as const) {
      const g = board(seats);
      g.expect.pt(KELSIEN.name, 2, 2);
      g.act(0).activate(KELSIEN.name, { targets: [{ name: SMALL.name, zone: 'battlefield' }] });
      g.passAll();
      g.expect.zone(SMALL.name, 'graveyard', { seat: 2 });
      expect(experience(g, 0)).toBe(1);
      expect(experience(g, 1)).toBe(0);
      expect(experience(g, 2)).toBe(0);
      g.expect.pt(KELSIEN.name, 3, 3);
      expect(g.state.delayedTriggers).toEqual([]);
      g.expect.invariants();
    }
  });

  test('a creature that survives gives nothing, and one that dies later this turn does (the delayed ability lasts the turn)', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name, { targets: [{ name: TOUGH.name, zone: 'battlefield' }] });
    g.passAll();
    g.expect.zone(TOUGH.name, 'battlefield', { seat: 1 });
    expect(experience(g, 0)).toBe(0);
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.act(0).cast('Lightning Bolt[0]', {
      targets: [{ name: TOUGH.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(TOUGH.name, 'graveyard', { seat: 1 });
    expect(experience(g, 0)).toBe(1);
    expect(experience(g, 1)).toBe(0);
  });

  test('the delayed ability ends with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name, { targets: [{ name: TOUGH.name, zone: 'battlefield' }] });
    g.passAll();
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.delayedTriggers).toEqual([]);
    expect(experience(g, 0)).toBe(0);
  });

  test('another creature that dies this turn gives nothing: the ability is about the one it damaged', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name, { targets: [{ name: TOUGH.name, zone: 'battlefield' }] });
    g.passAll();
    g.act(0).cast('Lightning Bolt[0]', {
      targets: [{ name: SMALL.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(SMALL.name, 'graveyard', { seat: 2 });
    expect(experience(g, 0)).toBe(0);
  });

  test('a target that dies before the ability resolves makes no delayed ability and gives nothing (ruling 2020-04-17)', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name, { targets: [{ name: SMALL.name, zone: 'battlefield' }] });
    g.act(0).cast('Lightning Bolt[0]', {
      targets: [{ name: SMALL.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(SMALL.name, 'graveyard', { seat: 2 });
    expect(experience(g, 0)).toBe(0);
    expect(g.state.delayedTriggers).toEqual([]);
  });

  test('the counter is still given when Kelsien has left the battlefield, and the player keeps it (rulings 2020-04-17)', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name, { targets: [{ name: TOUGH.name, zone: 'battlefield' }] });
    g.passAll();
    g.act(0).cast('Lightning Bolt[0]', {
      targets: [{ name: KELSIEN.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(KELSIEN.name, 'graveyard', { seat: 0 });
    g.act(0).cast('Lightning Bolt[0]', {
      targets: [{ name: TOUGH.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(TOUGH.name, 'graveyard', { seat: 1 });
    expect(experience(g, 0)).toBe(1);
  });

  test('a creature you control is not a legal target', () => {
    const g = board();
    g.act(0).activate(KELSIEN.name);
    expect(() => g.act(0).chooseTargets({ name: KELSIEN.name, zone: 'battlefield' })).toThrow();
    g.act(0).chooseTargets({ name: SMALL.name, zone: 'battlefield' });
    g.passAll();
    expect(experience(g, 0)).toBe(1);
  });

  test('the experience counters the player already has make Kelsien bigger, the counters of opponents do not', () => {
    const g = board(3, 3);
    g.expect.pt(KELSIEN.name, 5, 5);
  });
});
