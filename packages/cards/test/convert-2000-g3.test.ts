// The last cards of the top 2,000, group 3: library search, graveyard, exile and bounce. Each card is the real text of the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

// Patriarch's Bidding: "Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield."
// Pins: CR 101.4 (choices in turn order, the returns at the same time), CR 205.3m (creature types), CR 110.2a (each under its owner's control).
describe("Patriarch's Bidding", () => {
  const BIDDING = real("Patriarch's Bidding");
  const elf = parsed('SYNTHETIC Elf', 'Creature — Elf', '', { power: '1', toughness: '1' });
  const goblin = parsed('SYNTHETIC Goblin', 'Creature — Goblin', '', {
    power: '1',
    toughness: '1',
  });
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '1', toughness: '1' });
  const board = () =>
    scenario({ seats: 3 })
      .define(BIDDING)
      .define(elf)
      .define(goblin)
      .define(bear)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard(elf.name, goblin.name, bear.name)
      .hand(BIDDING.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .graveyard(elf.name, goblin.name)
      .seat(2)
      .library('Island', { count: 4 })
      .graveyard(bear.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('every chosen type comes back for every player, under its owner, and no other (3 seats)', () => {
    const g = board();
    g.act(0).cast(BIDDING.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.act(1).chooseOption('Goblin');
    g.act(2).chooseOption('Elf');
    g.passAll();
    const on = getView(g.state, 0).battlefield.filter((o) => o.name.startsWith('SYNTHETIC'));
    const list = on.map((o) => `${o.owner}:${o.controller}:${o.name}`).sort();
    expect(list).toEqual([
      '0:0:SYNTHETIC Elf',
      '0:0:SYNTHETIC Goblin',
      '1:1:SYNTHETIC Elf',
      '1:1:SYNTHETIC Goblin',
    ]);
    g.expect.invariants();
  });
});

// Desynchronization: "Return each nonland permanent that's not historic to its owner's hand. (Artifacts, legendaries, and Sagas are historic.)"
// Pins: CR 700.6 (historic), CR 400.3 (to its owner's hand).
describe('Desynchronization', () => {
  const DESYNC = real('Desynchronization');
  const legend = parsed('SYNTHETIC Legend', 'Legendary Creature — Bear', '', {
    power: '1',
    toughness: '1',
  });
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  const aura = parsed('SYNTHETIC Shrine', 'Enchantment', '');
  test('a Saga is historic too: the filter leaves out all three kinds (CR 700.6)', () => {
    const text = JSON.stringify(DESYNC.faces[0]?.spell);
    expect(text).toContain('"notSubtypes":["Saga"]');
    expect(text).toContain('"notSupertypes":["legendary"]');
    expect(text).toContain('"notTypes":["land","artifact"]');
  });

  test('only the nonland permanents that are not historic return, each to its owner (CR 700.6)', () => {
    const g = scenario()
      .define(DESYNC)
      .define(legend)
      .define(trinket)
      .define(aura)
      .seat(0)
      .library('Island', { count: 4 })
      .battlefield('Island', 'Island', 'Island', 'Island', legend.name, aura.name)
      .hand(DESYNC.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield('Forest', trinket.name, 'Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DESYNC.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.zone(aura.name, 'hand', { seat: 0 });
    g.expect.zone(legend.name, 'battlefield', { seat: 0 });
    g.expect.zone(trinket.name, 'battlefield', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});
