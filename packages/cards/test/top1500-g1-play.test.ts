// The last cards of the top 1,500, group 1: their REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played through applyAction.
// Pins: CR 603.2d (an ability triggers an additional time), 603.10a (look back), 700.4 (dies), 105.2c (colorless), 301.5 (equipped), 603.6a (entering).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { checkInvariants, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CLAMP = real('Skullclamp');
const TEYSA = real('Teysa Karlov');
const ECHOES = real('Echoes of Eternity');
const CLOUD = real('Cloud, Midgar Mercenary');
// SYNTHETIC: a colorless creature with a cast trigger.
const HERALD = importCard(
  syntheticCard({
    name: 'SYNTHETIC Void Herald',
    manaCost: '{2}',
    typeLine: 'Creature — Eldrazi',
    oracleText: 'When you cast this spell, draw four cards.',
    power: '1',
    toughness: '1',
  }),
  undefined,
  NO_OVERRIDES,
).definition;

const CARDS = [CLAMP, TEYSA, ECHOES, CLOUD, HERALD];
const LIBRARY = Array.from({ length: 20 }, () => 'Plains');

function table(configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  return configure(
    s
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY),
  )
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** Answers ordering prompts and passes until nothing is on the stack. */
function settle(g: ScenarioGame): void {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else return;
  }
}

const hand = (g: ScenarioGame): number => g.state.seats[0]?.hand.length ?? -1;

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Teysa Karlov: a creature dying causes triggers again', () => {
  test.each([
    [true, 4],
    [false, 2],
  ])('with Teysa %s: Skullclamp draws %i cards', (teysa, cards) => {
    const g = table((b) => {
      const s = b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain')
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { label: 'clamp', attachedTo: 'lion' });
      return teysa ? s.battlefield(TEYSA.name) : s;
    });
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    expect(hand(g)).toBe(cards);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test("an opponent's creature dying counts too", () => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain', TEYSA.name)
        .seat(1)
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    // Only the triggers of Teysa's controller's permanents are doubled: the Clamp is the opponent's.
    expect(g.state.seats[1]?.hand.length).toBe(2);
  });
});

describe('Echoes of Eternity', () => {
  test("a colorless spell's own cast trigger happens twice", () => {
    const g = table((b) =>
      b.seat(0).hand(HERALD.name).battlefield(ECHOES.name).battlefield('Sol Ring'),
    );
    g.act(0).cast(HERALD.name, { pay: true });
    settle(g);
    expect(hand(g)).toBe(8);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('without it, once', () => {
    const g = table((b) => b.seat(0).hand(HERALD.name).battlefield('Sol Ring'));
    g.act(0).cast(HERALD.name, { pay: true });
    settle(g);
    expect(hand(g)).toBe(4);
  });

  test('the triggers of a colorless permanent happen twice too', () => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain', ECHOES.name)
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: ['lion'], pay: true });
    settle(g);
    expect(hand(g)).toBe(4);
  });
});

describe('Cloud, Midgar Mercenary', () => {
  const run = (onCloud: boolean) => {
    const g = table((b) =>
      b
        .seat(0)
        .hand('Lightning Bolt')
        .battlefield('Mountain')
        .battlefield(CLOUD.name, { label: 'cloud' })
        .battlefield('Grizzly Bears', { label: 'lion' })
        .battlefield(CLAMP.name, { attachedTo: onCloud ? 'cloud' : 'lion' }),
    );
    g.act(0).cast('Lightning Bolt', { targets: [onCloud ? 'cloud' : 'lion'], pay: true });
    settle(g);
    return g;
  };

  test("Cloud dying equipped: its Equipment's trigger happens twice", () => {
    expect(hand(run(true))).toBe(4);
  });

  test('not equipped: once', () => {
    expect(hand(run(false))).toBe(2);
  });
});
