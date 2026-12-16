// "~ has bushido X, where X is the number of attacking creatures." (Fumiko the Lowblood, CR 702.45a, 107.3c, 506.4): the real card of the golden corpus, read through the grammar with no
// override and played through applyAction with three seats. A bushido whose X the engine does not count stays unsupported.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function fumiko(): CardDefinition {
  const card = GOLDEN.find((c) => c.name === 'Fumiko the Lowblood');
  if (card === undefined) throw new Error('Fumiko the Lowblood is not in the golden corpus');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

const FILLER = ['Island', 'Island', 'Island'] as const;

describe('Fumiko the Lowblood: bushido X for the attacking creatures', () => {
  test('the card reads as the bushido keyword with the attackers as its number', () => {
    const abilities = fumiko().faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'bushido', count: 'attackingCreatures' },
    });
  });

  test('blocking one of three attackers aimed at two opponents: +3/+3 as the trigger resolves', () => {
    const def = fumiko();
    const g = scenario({ seats: 3 })
      .define(def)
      .seat(0)
      .battlefield('Grizzly Bears', 'Giant Spider', 'Llanowar Elves')
      .library(...FILLER)
      .seat(1)
      .battlefield(def.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'Giant Spider', target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 2 } },
      { attacker: 'Llanowar Elves', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: def.name, attacker: 'Giant Spider' }]);
    g.passAll();
    // 3/2 and three attacking creatures.
    g.expect.pt(def.name, 6, 5);
  });

  test('a bushido X of another number stays unsupported: nothing of the line is run', () => {
    for (const text of [
      '~ has bushido X, where X is the number of creatures you control.',
      '~ has bushido X, where X is the number of attacking creatures you control.',
    ]) {
      const imported = parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Odd Samurai',
          typeLine: 'Creature — Human Samurai',
          manaCost: '{R}',
          colors: ['R'],
          power: '1',
          toughness: '1',
          oracleText: text.replaceAll('~', 'SYNTHETIC Odd Samurai'),
        }),
      );
      expect(imported.support.status, text).toBe('unsupported');
      expect(imported.definition.faces[0]?.abilities ?? [], text).toEqual([]);
    }
  });
});
