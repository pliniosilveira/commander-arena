// The We Are The Borg deck (Star Trek Commander): the REAL Oracle text of Shore Leave Planet (golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction with 3 seats. Pins: CR 707.2 (the copy gets the copiable values of the creature, so it loses the abilities of the land), CR 707.9b (the exceptions are part of
// the copiable values: it isn't legendary, and it's a Robot artifact in addition to its other types), CR 611.2a and 514.2 (until end of turn), CR 115.1 ("target creature you control").
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = GOLDEN.find((c) => c.name === 'Shore Leave Planet');
if (card === undefined) throw new Error('Shore Leave Planet is not in the golden corpus');
const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
const PLANET: CardDefinition = imported.definition;
const PLANET_NAME = 'Shore Leave Planet';

const HERO = parsed('SYNTHETIC Legend Knight', 'Legendary Creature — Human Knight', 'Flying', {
  manaCost: '{2}{W}',
  colors: ['W'],
  power: '3',
  toughness: '4',
});
const ENEMY = parsed('SYNTHETIC Rival Giant', 'Creature — Giant', 'Trample', {
  manaCost: '{3}{R}',
  colors: ['R'],
  power: '5',
  toughness: '5',
});
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const build = () =>
  scenario({ seats: 3 })
    .define(PLANET)
    .define(HERO)
    .define(ENEMY)
    .seat(0)
    .battlefield(PLANET_NAME)
    .battlefield(HERO.name)
    .battlefield('Island', { count: 5 })
    .library(...LIBRARY)
    .seat(1)
    .battlefield(ENEMY.name)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('Shore Leave Planet (real Oracle text)', () => {
  test('is supported through the grammar with no unread text', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(JSON.stringify(PLANET.faces[0]?.abilities)).toContain(
      '"removeSupertypes":["legendary"]',
    );
  });

  test('copy of your legendary creature: not legendary, a Robot artifact too, and the land abilities are gone', () => {
    const g = build();
    g.act(0).activate(PLANET_NAME, { targets: [{ name: HERO.name }], pay: true });
    g.passAll();
    g.expect.derived(PLANET_NAME, {
      types: ['creature', 'artifact'],
      supertypes: [],
      subtypes: ['Human', 'Knight', 'Robot'],
      keywords: ['flying'],
    });
    g.expect.pt(PLANET_NAME, 3, 4);
    // It is no longer a land and has no mana ability or {4}{U} ability of its own (CR 707.2).
    expect(() => g.act(0).tapForMana(PLANET_NAME)).toThrow(/no mana ability/);
    expect(() => g.act(0).activate(PLANET_NAME)).toThrow(/no activated ability/);
    // The legendary rule does not apply: both stay on the battlefield (CR 704.5j).
    g.expect.zone(HERO.name, 'battlefield');
    g.expect.invariants();
  });

  test('until end of turn: on a later turn it is the land again, with its own abilities', () => {
    const g = build();
    g.act(0).activate(PLANET_NAME, { targets: [{ name: HERO.name }], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(PLANET_NAME, { types: ['land'], subtypes: ['Planet'], keywords: [] });
    g.expect.invariants();
  });

  test('only a creature you control is a legal target: an opponent creature and the land itself are not', () => {
    const g = build();
    g.act(0).activate(PLANET_NAME);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected a target decision');
    const legal = d.specs[0]?.legal ?? [];
    const hero = g.find({ name: HERO.name, zone: 'battlefield', seat: 0 }).map((o) => o.id);
    expect(hero).toHaveLength(1);
    expect(legal.map((t) => (t.kind === 'object' ? t.id : t.kind))).toEqual(hero);
  });
});
