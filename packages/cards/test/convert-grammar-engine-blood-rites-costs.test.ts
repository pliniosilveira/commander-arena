// Blood Rites deck (issue 135), group B (costs and mana): the REAL Oracle text of each card (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction, with 2, 3 and 4 seats where an opponent is named.
// Pins (numbers as the code and docs already cite them; the CR text was not available here, so they are unchecked against it): CR 702.79a (Persist), CR 613.1f (an effect gives an
// ability, layer 6), CR 611.2a and 611.2c (an effect of a resolving ability and its group), CR 602.2 (activating an ability), CR 118.12 (costs).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const BOLT = 'Lightning Bolt';

describe('Dusk Legion Sergeant', () => {
  const sergeant = real('Dusk Legion Sergeant');
  const NAME = sergeant.name;
  const VAMP = 'SYNTHETIC Blood Vampire'; // Vampire 2/2
  const VAMP2 = 'SYNTHETIC Blood Vampire Two'; // Vampire 3/3
  const HUMAN = 'SYNTHETIC Blood Human'; // Human 2/2
  const FOE = 'SYNTHETIC Blood Foe Vampire'; // another player's Vampire 2/2
  const MAKER = 'SYNTHETIC Blood Token Maker';
  const vamp = parsed(VAMP, 'Creature — Vampire', '', { power: '2', toughness: '2' });
  const vamp2 = parsed(VAMP2, 'Creature — Vampire', '', { power: '3', toughness: '3' });
  const human = parsed(HUMAN, 'Creature — Human', '', { power: '2', toughness: '2' });
  const foe = parsed(FOE, 'Creature — Vampire', '', { power: '2', toughness: '2' });
  const maker = parsed(MAKER, 'Creature — Vampire', '{B}: Create a 1/1 black Vampire creature token.', {
    power: '1',
    toughness: '1',
  });

  const table = (seats: 2 | 3 | 4) =>
    scenario({ seats }).define(sergeant).define(vamp).define(vamp2).define(human).define(foe).define(maker);

  const base = (seats: 2 | 3 | 4) => {
    const b = table(seats).at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(VAMP, VAMP2, HUMAN)
      .hand(BOLT)
      .battlefield('Swamp', 'Swamp', 'Mountain')
      .library(...FILLER);
    for (let s = 1; s < seats; s += 1)
      b.seat(s as 1 | 2 | 3)
        .battlefield(FOE)
        .library(...FILLER);
    return b;
  };

  test('the card is valid and its ability gives persist to the group', () => {
    expect(validateCard(sergeant)).toEqual([]);
  });

  test('{1}{B}, sacrifice it: each nontoken Vampire you control gains persist until end of turn, and only those', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = base(seats).build();
      g.act(0).activate(NAME, { ability: 1, pay: true });
      g.passAll();
      g.expect.zone(NAME, 'graveyard', { seat: 0 });
      g.expect.derived(VAMP, { keywords: ['persist'] });
      g.expect.derived(VAMP2, { keywords: ['persist'] });
      g.expect.derived(HUMAN, { keywords: [] });
      for (let s = 1; s < seats; s += 1)
        g.expect.derived({ name: FOE, seat: s as 1 | 2 | 3 }, { keywords: [] });
      g.expect.invariants();
    }
  });

  test('the persist it gave works: the Vampire dies and returns with a -1/-1 counter (CR 702.79a)', () => {
    const g = base(2).build();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ name: VAMP, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(VAMP, 'battlefield', { seat: 0 });
    g.expect.counters(VAMP, { '-1/-1': 1 });
    g.expect.pt(VAMP, 1, 1);
    g.expect.derived(VAMP, { keywords: [] });
  });

  test('a token Vampire is not given persist (nontoken)', () => {
    const b = table(2).at('precombatMain', { active: 0, turn: 5 });
    b.seat(0)
      .battlefield(NAME)
      .battlefield(MAKER)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...FILLER);
    b.seat(1).library(...FILLER);
    const g = b.build();
    g.act(0).activate(MAKER, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(MAKER, { keywords: ['persist'] });
    const token = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => (o?.token ?? null)?.characteristics.name === 'Vampire');
    expect(token).toBeDefined();
    g.expect.derived(token?.id ?? '', { keywords: [] });
  });

  test('it lasts until end of turn', () => {
    const g = base(2).build();
    g.act(0).activate(NAME, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(VAMP, { keywords: ['persist'] });
    g.advanceTo('end');
    g.passAll();
    g.expect.derived(VAMP, { keywords: [] });
  });
});
