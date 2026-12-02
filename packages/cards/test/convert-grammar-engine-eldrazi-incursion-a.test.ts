// The Eldrazi Incursion deck (issue 115), group A: restricted mana and mana abilities. REAL cards of the golden corpus read through the grammar only (no override), defined in an engine
// scenario and played through applyAction on three and four seats: Cascading Cataracts ("{5}, {T}: Add five mana in any combination of colors.", CR 106.1b, 605.3b) and Ruins of
// Oran-Rief ("{T}: Put a +1/+1 counter on target colorless creature that entered this turn.", CR 105.2c, 400.7, 115.1).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const CATARACTS = real('Cascading Cataracts');
const RUINS = real('Ruins of Oran-Rief');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([CATARACTS, RUINS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Cascading Cataracts: a mana ability of five mana in any combination of colors, for {5} and {T}', () => {
    const abilities = CATARACTS.card.definition.faces[0]?.abilities ?? [];
    expect(abilities.filter((a) => a.kind === 'mana')).toMatchObject([
      { production: { kind: 'fixed', mana: ['C'] } },
      {
        cost: [{ kind: 'mana', symbols: ['5'] }, { kind: 'tap' }],
        production: { kind: 'anyCombination', count: 5 },
      },
    ]);
  });

  test('Ruins of Oran-Rief: a +1/+1 counter on a target colorless creature that entered this turn', () => {
    const activated = RUINS.card.definition.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(activated).toMatchObject({
      cost: [{ kind: 'tap' }],
      targets: [
        {
          what: {
            kind: 'object',
            filter: { types: ['creature'], colorless: true, enteredThisTurn: true },
          },
        },
      ],
      effect: { kind: 'addCounters', counter: '+1/+1', count: 1 },
    });
  });
});

describe('Cascading Cataracts (CR 106.1b, 605.3b)', () => {
  const NAME = CATARACTS.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats }).define(CATARACTS.card.definition);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    return b
      .seat(0)
      .battlefield(NAME)
      .pool({ C: 5 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('the five mana are any combination of colors the player names', () => {
    const g = table(4);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'WUBRR' });
    g.expect.pool(0, { W: 1, U: 1, B: 1, R: 2 });
    g.expect.invariants();
  });

  test('all five of one color', () => {
    const g = table(3);
    g.act(0).tapForMana(NAME, { ability: 2, combination: 'GGGGG' });
    g.expect.pool(0, { G: 5 });
  });

  test('not four mana, not six, and never colorless (CR 106.1b: colorless is not a color)', () => {
    const g = table(4);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBR' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRGG' }).ok).toBe(false);
    expect(g.act(0).try.tapForMana(NAME, { ability: 2, combination: 'WUBRC' }).ok).toBe(false);
  });
});

describe('Ruins of Oran-Rief (CR 105.2c, 400.7, 115.1)', () => {
  const NAME = RUINS.golden.name;
  const fresh = parsed('SYNTHETIC Eldrazi A Construct', 'Artifact Creature — Construct', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const old = parsed('SYNTHETIC Eldrazi A Old Construct', 'Artifact Creature — Construct', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const flash = parsed(
    'SYNTHETIC Eldrazi A Flash Construct',
    'Artifact Creature — Construct',
    'Flash',
    {
      manaCost: '{1}',
      power: '1',
      toughness: '1',
    },
  );
  const bear = parsed('SYNTHETIC Eldrazi A Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(RUINS.card.definition)
      .define(fresh)
      .define(old)
      .define(flash)
      .define(bear);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).hand(fresh.name, bear.name).battlefield(NAME).battlefield(old.name).pool({ G: 2 });
    b.seat(1).hand(flash.name).battlefield('Forest');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a colorless creature cast this turn gets the counter, the one that was already there does not', () => {
    const g = table(4);
    g.act(0).cast(fresh.name, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { targets: [fresh.name] });
    g.passAll();
    g.expect.counters(fresh.name, { '+1/+1': 1 });
    g.expect.counters(old.name, {});
    g.expect.invariants();
  });

  test('no creature entered this turn: no legal target, so the ability cannot be activated (CR 602.2b, 601.2c)', () => {
    const g = table(3);
    expect(g.act(0).try.activate(NAME).ok).toBe(false);
  });

  test('a colored creature that entered this turn is not a legal target (CR 105.2c)', () => {
    const g = table(3);
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    expect(g.act(0).try.activate(NAME).ok).toBe(false);
  });

  test("an opponent's colorless creature that entered this turn is a legal target", () => {
    const g = table(4);
    g.act(0).pass();
    g.act(1).cast(flash.name, { pay: true });
    g.passAll();
    g.expect.zone(flash.name, 'battlefield', { seat: 1 });
    g.expect.pending('priority', 0);
    g.act(0).activate(NAME, { targets: [flash.name] });
    g.passAll();
    g.expect.counters(flash.name, { '+1/+1': 1 });
  });
});
