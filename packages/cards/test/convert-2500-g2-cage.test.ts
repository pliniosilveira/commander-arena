// Grafdigger's Cage: its REAL Oracle text through the grammar with no override, played through applyAction. Creature cards of graveyards and libraries can't enter the battlefield and no
// one casts spells from those zones (CR 101.2).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const CAGE = real("Grafdigger's Cage");
const RAISE = spell('Raise', 'Return target creature card from your graveyard to the battlefield.');
const FLASH = spell('Flashy', 'Draw a card.\nFlashback {1}');
const BEAR = creature('Bear', '');
const GROUND = made({
  name: 'SYNTHETIC Grove',
  manaCost: '',
  typeLine: 'Land Creature — Forest Dryad',
  oracleText: '',
  power: '1',
  toughness: '1',
});
const RUINS = made({
  name: 'SYNTHETIC Digger',
  manaCost: '{0}',
  typeLine: 'Enchantment',
  oracleText: 'You may play lands from your graveyard.',
});
const SEEK = spell(
  'Seek',
  'Search your library for a creature card, put it onto the battlefield, then shuffle.',
);
const MAKE = spell('Manifest', 'Manifest the top card of your library.');
const CARDS = [SEEK, MAKE, CAGE, RAISE, FLASH, BEAR, GROUND, RUINS];

const inGraveyard = (g: ReturnType<typeof table>, name: string) =>
  zoneNames(g, g.state.seats[0]?.graveyard ?? []).includes(name);

describe("Grafdigger's Cage", () => {
  test('a creature card does not come back from the graveyard', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).hand(RAISE.name).graveyard(BEAR.name).seat(2).battlefield(CAGE.name),
    );
    g.act(0).cast(RAISE.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(inGraveyard(g, BEAR.name)).toBe(true);
    expect(zoneNames(g, g.state.battlefield)).not.toContain(BEAR.name);
  });

  test('without it the card comes back', () => {
    const g = table(CARDS, (b) => b.seat(0).hand(RAISE.name).graveyard(BEAR.name));
    g.act(0).cast(RAISE.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(zoneNames(g, g.state.battlefield)).toContain(BEAR.name);
  });

  test('a creature card found by a search stays in the library', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).hand(SEEK.name).library(BEAR.name, 'Plains').battlefield(CAGE.name),
    );
    g.act(0).cast(SEEK.name, { pay: true });
    settle(g);
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') {
      g.act(0).chooseCards(BEAR.name);
      settle(g);
    }
    expect(zoneNames(g, g.state.battlefield)).not.toContain(BEAR.name);
    expect(zoneNames(g, g.state.seats[0]?.library ?? [])).toContain(BEAR.name);
  });

  test('a creature card on top is not manifested', () => {
    let s = scenario({ seats: 3 });
    for (const card of CARDS) s = s.define(card);
    const g = s
      .seat(0)
      .hand(MAKE.name)
      .library(BEAR.name)
      .battlefield(CAGE.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MAKE.name, { pay: true });
    settle(g);
    expect(g.state.battlefield).toHaveLength(1);
    expect(zoneNames(g, g.state.seats[0]?.library ?? [])).toContain(BEAR.name);
  });

  test('no spell is cast from a graveyard, by flashback either', () => {
    const g = table(CARDS, (b) => b.seat(0).graveyard(FLASH.name).battlefield(CAGE.name, 'Plains'));
    expect(() => g.act(0).cast(FLASH.name, { alternative: 'flashback', pay: true })).toThrow();
    const free = table(CARDS, (b) => b.seat(0).graveyard(FLASH.name).battlefield('Plains'));
    free.act(0).cast(FLASH.name, { alternative: 'flashback', pay: true });
  });

  test('a creature land is not played from the graveyard', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).graveyard(GROUND.name).battlefield(RUINS.name, CAGE.name),
    );
    expect(() => g.act(0).playLand(GROUND.name)).toThrow();
    const free = table(CARDS, (b) => b.seat(0).graveyard(GROUND.name).battlefield(RUINS.name));
    free.act(0).playLand(GROUND.name);
  });

  test('no card is manifested from the library, a land included', () => {
    const g = table(CARDS, (b) => b.seat(0).hand(MAKE.name).battlefield(CAGE.name));
    g.act(0).cast(MAKE.name, { pay: true });
    settle(g);
    expect(g.state.battlefield).toHaveLength(1);
    expect(g.state.seats[0]?.library).toHaveLength(10);
  });
});
