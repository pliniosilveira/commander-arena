// Aura of Courage deck: Catti-brie of Mithral Hall read from its real Oracle text and run by the engine, at two and three seats.
// "Whenever ~ attacks, put a +1/+1 counter on it for each Equipment attached to it."
// "{1}, Remove all +1/+1 counters from ~: It deals X damage to target attacking or blocking creature an opponent controls, where X is the number of counters removed this way."
// Pins: CR 301.5 (an Equipment is attached to one creature), CR 122.1, CR 602.2b (the cost is paid before the effect), CR 120.3, CR 113.7a ("it" is the source).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CATTI = real('Catti-brie of Mithral Hall');
const BLADE = parsed('SYNTHETIC Catti Blade', 'Artifact — Equipment', '', { manaCost: '{1}' });
const CLOAK = parsed('SYNTHETIC Catti Cloak', 'Artifact — Equipment', '', { manaCost: '{1}' });
const BOOTS = parsed('SYNTHETIC Catti Boots', 'Artifact — Equipment', '', { manaCost: '{1}' });

function board(seats: 2 | 3): ScenarioGame {
  const b = scenario({ seats }).define(CATTI).define(BLADE).define(CLOAK).define(BOOTS);
  b.seat(0)
    .library(...Array.from({ length: 5 }, () => 'Island'))
    .battlefield(CATTI.name, { label: 'catti' })
    .battlefield('Grizzly Bears', { label: 'bear' })
    .battlefield(BLADE.name, { attachedTo: 'catti' })
    .battlefield(CLOAK.name, { attachedTo: 'catti' })
    .battlefield(BOOTS.name, { attachedTo: 'bear' })
    .battlefield('Plains', { count: 2 });
  b.seat(1)
    .library(...Array.from({ length: 5 }, () => 'Plains'))
    .battlefield('Serra Angel', { label: 'angel' });
  if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Catti-brie of Mithral Hall', () => {
  for (const seats of [2, 3] as const) {
    test(`attacking puts one counter for each Equipment attached to it, and only those, at ${seats} seats`, () => {
      const g = board(seats);
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).attack('catti', { player: 1 });
      g.passAll();
      g.expect.counters('catti', { '+1/+1': 2 });
      g.expect.invariants();
    });

    test(`removing all counters deals that much damage to an attacking creature an opponent controls, at ${seats} seats`, () => {
      const b = scenario({ seats }).define(CATTI);
      b.seat(0)
        .library(...Array.from({ length: 5 }, () => 'Island'))
        .battlefield(CATTI.name, { counters: { '+1/+1': 3 } })
        .battlefield('Plains', { count: 2 });
      b.seat(1)
        .library(...Array.from({ length: 5 }, () => 'Plains'))
        .battlefield('Serra Angel');
      if (seats === 3) b.seat(2).library(...Array.from({ length: 5 }, () => 'Swamp'));
      const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
      g.advanceTo('declareAttackers', { attack: false });
      g.act(1).attack('Serra Angel', { player: 0 });
      g.act(1).pass();
      if (seats === 3) g.act(2).pass();
      g.act(0).activate(CATTI.name, { pay: true, targets: ['Serra Angel'] });
      g.passAll();
      g.expect.counters(CATTI.name, {});
      g.expect.damage('Serra Angel', 3);
      g.expect.invariants();
    });
  }
});
