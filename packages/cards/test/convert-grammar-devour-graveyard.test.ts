// Skullbriar, the Walking Grave, Szadek, Lord of Secrets and Svogthos, the Restless Tomb (Devour for Power deck), read through the grammar only and played in an engine scenario
// on three seats. CR 122.1, 604.1 (counters that remain), CR 614.1a, 120.3, 701.17a (combat damage replaced by counters and milling), CR 613.1d, 613.1e, 613.4b, 604.3a (the land
// that becomes a creature with a given power and toughness ability).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const golden: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const read = (name: string) => {
  const card = golden.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};
const BRIAR = read('Skullbriar, the Walking Grave');
const SZADEK = read('Szadek, Lord of Secrets');
const SVOGTHOS = read('Svogthos, the Restless Tomb');
const FILLER = Array.from({ length: 20 }, () => 'Island');

test('the three cards are supported and valid, with nothing left unparsed', () => {
  for (const card of [BRIAR, SZADEK, SVOGTHOS]) {
    expect(card.support.status).toBe('supported');
    expect(card.support.unparsed).toEqual([]);
    expect(validateCard(card.definition)).toEqual([]);
  }
  expect(SZADEK.definition.faces[0]?.abilities).toContainEqual({
    kind: 'replacement',
    replacement: {
      kind: 'damageMill',
      sources: { controller: 'you' },
      combatOnly: true,
      itself: true,
      counters: '+1/+1',
    },
  });
  expect(BRIAR.definition.faces[0]?.abilities).toContainEqual({
    kind: 'static',
    static: { kind: 'keepsCounters', subject: { kind: 'this' } },
  });
});

describe('played on three seats', () => {
  test('Skullbriar gets a counter for combat damage and Szadek takes counters and mills the player it attacked', () => {
    const g = scenario({ seats: 3 })
      .define(BRIAR.definition)
      .define(SZADEK.definition)
      .seat(0)
      .battlefield(BRIAR.definition.faces[0]?.name ?? '', SZADEK.definition.faces[0]?.name ?? '')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Skullbriar, the Walking Grave', target: { player: 1 } },
      { attacker: 'Szadek, Lord of Secrets', target: { player: 2 } },
    ]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 40);
    g.expect.librarySize(1, 20);
    g.expect.librarySize(2, 15);
    g.expect.counters('Skullbriar, the Walking Grave', { '+1/+1': 1 });
    g.expect.counters('Szadek, Lord of Secrets', { '+1/+1': 5 });
  });

  test('Svogthos becomes a black and green Plant Zombie creature sized by the creature cards in its controller’s graveyard', () => {
    const g = scenario({ seats: 3 })
      .define(SVOGTHOS.definition)
      .seat(0)
      .battlefield('Svogthos, the Restless Tomb', 'Swamp', 'Forest', 'Swamp', 'Forest', 'Mountain')
      .graveyard('Grizzly Bears', 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .graveyard('Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('Svogthos, the Restless Tomb', { pay: true });
    g.passAll();
    g.expect.pt('Svogthos, the Restless Tomb', 2, 2);
    g.expect.derived('Svogthos, the Restless Tomb', {
      types: ['land', 'creature'],
      subtypes: ['Plant', 'Zombie'],
      colors: ['B', 'G'],
    });
  });
});
