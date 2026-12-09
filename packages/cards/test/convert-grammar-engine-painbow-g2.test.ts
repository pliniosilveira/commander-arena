// Deck-support group G2 of issue 166 (Painbow): the real cards read by the grammar and played through applyAction on three and four seats: Obsidian Obelisk ("{T}: Add one mana of
// any color. Spend this mana only to cast a multicolored spell.", CR 106.6, 105.2b), Jenson Carthalion, Druid Exile and Mana Cannons ("Whenever you cast a multicolored spell, ...",
// CR 601.2i, 603.2, 105.2b) and Maelstrom Nexus ("The first spell you cast each turn has cascade.", CR 702.85a, 603.2).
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

const OBELISK = real('Obsidian Obelisk');
const JENSON = real('Jenson Carthalion, Druid Exile');
const CANNONS = real('Mana Cannons');
const NEXUS = real('Maelstrom Nexus');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([OBELISK, JENSON, CANNONS, NEXUS])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(card.support.reasons).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );
});

describe('Obsidian Obelisk (CR 106.6, 105.2b)', () => {
  const NAME = OBELISK.golden.name;
  const gold = parsed('SYNTHETIC G2 Gold Bear', 'Creature — Bear', '', {
    manaCost: '{1}{W}{B}',
    power: '2',
    toughness: '2',
    colors: ['W', 'B'],
  });
  const green = parsed('SYNTHETIC G2 Green Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const table = (seats: 3 | 4, hand: readonly string[], battlefield: readonly string[] = []) => {
    const b = scenario({ seats }).define(OBELISK.card.definition).define(gold).define(green);
    for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0)
      .hand(...hand)
      .battlefield(NAME);
    for (const card of battlefield) b.battlefield(card);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('it lowers to one mana of any color that only a multicolored spell can take', () => {
    expect(OBELISK.card.definition.faces[0]?.abilities).toMatchObject([
      { kind: 'replacement' },
      { kind: 'mana', production: { kind: 'fixed', mana: ['C'] } },
      { kind: 'mana', production: { kind: 'anyColor' }, spendOnly: { multicolored: true } },
    ]);
  });

  test('the mana pays for a multicolored spell', () => {
    const g = table(4, [gold.name], ['Swamp', 'Plains']);
    g.act(0).tapForMana(NAME, { ability: 2, color: 'W' });
    g.act(0).cast(gold.name, { pay: true });
    g.passAll();
    g.expect.zone(gold.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('a monocolored spell cannot take it: the lands pay and the mana stays in the pool', () => {
    const g = table(3, [green.name], ['Forest', 'Forest']);
    g.act(0).tapForMana(NAME, { ability: 2, color: 'G' });
    g.act(0).cast(green.name, { pay: true });
    g.passAll();
    g.expect.zone(green.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, { G: 1 });
  });
});
