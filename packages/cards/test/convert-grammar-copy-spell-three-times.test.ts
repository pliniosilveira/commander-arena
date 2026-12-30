import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Copy target permanent spell you control three times." (Myojin of Cryptic Dreams): three copies, each of which becomes a token as it resolves (CR 707.10, 707.10f).
const BODY =
  'Remove an indestructible counter from ~: Copy target permanent spell you control three times.';

const MYOJIN = parsed(
  'SYNTHETIC Dream Myojin',
  'Legendary Creature — Spirit',
  `~ enters with an indestructible counter on it if you cast it from your hand.\n${BODY} (The copies become tokens.)`,
  { manaCost: '{1}', power: '3', toughness: '3' },
);
// Its counter comes only to the card that was cast: a copy is not cast (CR 707.10), so the tokens have none.
const SPIRIT = parsed(
  'SYNTHETIC Hand Spirit',
  'Creature — Spirit',
  '~ enters with a divinity counter on it if you cast it from your hand.',
  { manaCost: '{1}', power: '2', toughness: '2' },
);
const AURA = parsed(
  'SYNTHETIC Dream Ward',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature gets +1/+1.',
  { manaCost: '{1}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

function game(...defs: CardDefinition[]) {
  let s = scenario();
  for (const def of defs) s = s.define(def);
  return s
    .seat(0)
    .hand(MYOJIN.name, ...defs.slice(1).map((d) => d.name))
    .battlefield('Mountain', 'Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

it.each(['~', 'it'])('does not read the count of %s', (what) => {
  expect(() => parsed('SYNTHETIC Echo', 'Instant', `Copy ${what} three times.`)).toThrow();
});

describe('Myojin of Cryptic Dreams shape', () => {
  test('three copies of a permanent spell become three tokens without the cast-only counter', () => {
    const g = game(MYOJIN, SPIRIT);
    g.act(0).cast(MYOJIN.name, { pay: true });
    g.passAll();
    g.expect.counters(MYOJIN.name, { indestructible: 1 });
    g.act(0).cast(SPIRIT.name, { pay: true });
    g.act(0).activate(MYOJIN.name, { targets: [SPIRIT.name] });
    g.passAll();
    g.expect.counters(MYOJIN.name, {});
    // Only the card that was cast has its counter; the three copies are tokens (no card) with none.
    const carded = g.state.battlefield.filter((id) => g.state.objects[id]?.counters.divinity === 1);
    expect(carded).toHaveLength(1);
    const tokens = g.state.battlefield.flatMap((id) => {
      const o = g.state.objects[id];
      return o !== undefined && o.card === null ? [o] : [];
    });
    expect(tokens).toHaveLength(3);
    expect(tokens.map((o) => o.counters)).toEqual([{}, {}, {}]);
  });

  // Scryfall ruling 2022-02-18: the copies of an Aura spell keep its target.
  test('copies of an Aura spell are attached to the same creature', () => {
    const g = game(MYOJIN, SPIRIT, AURA);
    g.act(0).cast(MYOJIN.name, { pay: true });
    g.passAll();
    g.act(0).cast(AURA.name, { pay: true, targets: [MYOJIN.name] });
    g.act(0).activate(MYOJIN.name, { targets: [AURA.name] });
    g.passAll();
    g.expect.pt(MYOJIN.name, 7, 7);
  });

  test('without the counter it cannot be activated', () => {
    const g = scenario()
      .define(MYOJIN)
      .define(SPIRIT)
      .seat(0)
      .hand(SPIRIT.name)
      .battlefield(MYOJIN.name, 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SPIRIT.name, { pay: true });
    expect(g.act(0).try.activate(MYOJIN.name).ok).toBe(false);
  });
});
