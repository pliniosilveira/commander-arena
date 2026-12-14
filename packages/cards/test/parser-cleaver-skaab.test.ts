// Cleaver Skaab (deck-support issue 181): "{3}, {T}, Sacrifice another Zombie: Create two tokens that are copies of the sacrificed creature." (CR 707.2, 111.4, 602.2b, 113.7a). The
// real wording read through the whole pipeline, SYNTHETIC variants that share its grammar, the near misses the grammar must not read, and the lowered card played through applyAction.
import { readFileSync } from 'node:fs';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const LINE =
  '{3}, {T}, Sacrifice another Zombie: Create two tokens that are copies of the sacrificed creature.';

describe('"Create two tokens that are copies of the sacrificed creature" (CR 707.2, 602.2b)', () => {
  test('the real line: two tokens copying the permanent the cost sacrificed', () => {
    expect(readAll(LINE, 'creature', ['Zombie']).abilities).toEqual([
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['3'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { subtypes: ['Zombie'], other: true } },
        ],
        effect: {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'sacrificedCost' } },
          count: 2,
        },
      },
    ]);
  });

  test('one token, three tokens and the curly apostrophe say the same (SYNTHETIC variants)', () => {
    for (const text of [
      '{1}, Sacrifice a creature: Create a token that’s a copy of the sacrificed creature.',
      "{1}, Sacrifice a creature: Create a token that's a copy of the sacrificed creature.",
      '{1}, Sacrifice a creature: Create three tokens that are copies of the sacrificed creature.',
      '{1}, Sacrifice an artifact: Create two tokens that are copies of the sacrificed artifact.',
    ]) {
      expect(readAll(text, 'creature').abilities, text).toHaveLength(1);
    }
  });

  test('near misses are not read: an exception, several creatures, nothing sacrificed', () => {
    for (const text of [
      '{1}, Sacrifice a creature: Create two tokens that are copies of the sacrificed creature, except they’re 1/1.',
      '{1}, Sacrifice two creatures: Create two tokens that are copies of the sacrificed creatures.',
    ]) {
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
    // Nothing was sacrificed: the grammar reads the words and the engine's validator refuses them, so the card is not supported.
    const bare = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Bare Copier',
        typeLine: 'Creature — Zombie',
        oracleText: '{3}: Create two tokens that are copies of the sacrificed creature.',
        manaCost: '{3}',
        power: '1',
        toughness: '1',
      }),
    );
    expect(bare.support.status).not.toBe('supported');
  });
});

describe('the golden row of Cleaver Skaab', () => {
  test('is fully supported through importCard, with no override', () => {
    const rows = readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as GoldenCard);
    const card = rows.find((c) => c.name === 'Cleaver Skaab');
    if (card === undefined) throw new Error('Cleaver Skaab is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('the lowered card is played through the engine', () => {
  const SKAAB = parsed('SYNTHETIC Parsed Skaab', 'Creature — Zombie Horror', LINE, {
    manaCost: '{3}{U}',
    colors: ['U'],
    power: '2',
    toughness: '4',
  });
  const GHOUL = parsed('SYNTHETIC Parsed Ghoul', 'Creature — Zombie', '', {
    manaCost: '{1}{B}',
    colors: ['B'],
    power: '3',
    toughness: '1',
  });
  const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

  const game = (seats: 2 | 3, active: 0 | 1 | 2): ScenarioGame => {
    let b = scenario({ seats }).define(SKAAB).define(GHOUL);
    for (let s = 0; s < seats; s += 1)
      b = b
        .seat(s as 0 | 1 | 2)
        .life(20)
        .library(...FILLER);
    return b
      .seat(active)
      .battlefield('SYNTHETIC Parsed Skaab')
      .battlefield('SYNTHETIC Parsed Ghoul')
      .battlefield('Island', { count: 3 })
      .at('precombatMain', { active, turn: 2 })
      .build();
  };

  test.each([
    [2, 0],
    [3, 2],
  ] as const)(
    '%i seats, seat %i activates: the Ghoul is sacrificed, two Ghoul tokens come',
    (seats, active) => {
      const g = game(seats, active);
      expect(SKAAB.faces[0]?.abilities).toHaveLength(1);
      g.act(active).activate('SYNTHETIC Parsed Skaab', { pay: true });
      if (g.state.pending?.kind === 'choosePermanent') {
        g.act(active).choosePermanents('SYNTHETIC Parsed Ghoul');
      }
      g.passAll();
      g.expect.zone('SYNTHETIC Parsed Ghoul', 'graveyard', { seat: active });
      const tokens = Object.values(g.state.objects).filter(
        (o) =>
          o.zone === 'battlefield' && o.token?.characteristics.name === 'SYNTHETIC Parsed Ghoul',
      );
      expect(tokens).toHaveLength(2);
      for (const token of tokens) {
        expect(token.controller).toBe(active);
        g.expect.pt(token.id, 3, 1);
      }
      g.expect.invariants();
    },
  );
});
