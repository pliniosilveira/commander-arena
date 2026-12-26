// The Fugitive Doctor (the real card of the golden corpus): "When The Fugitive Doctor enters, investigate. Whenever The Fugitive Doctor attacks, you may sacrifice a Clue. When you do,
// target instant or sorcery card in your graveyard gains flashback {2}{R}{G} until end of turn." Pins CR 603.12 (reflexive trigger), 702.34a (flashback) and 107.3a (X is 0).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const DOCTOR = real('The Fugitive Doctor');
const SPELL = synthetic('SYNTHETIC Big Spell', {
  types: ['sorcery'],
  manaCost: ['6'],
  power: null,
  toughness: null,
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 } },
});
const LANDS = [
  'Mountain',
  'Forest',
  'Mountain',
  'Forest',
  'Mountain',
  'Forest',
  'Mountain',
  'Forest',
];

describe('The Fugitive Doctor', () => {
  test('entering investigates; attacking with the Clue gives a sorcery flashback {2}{R}{G}', () => {
    let b = scenario({ seats: 3 }).define(DOCTOR).define(SPELL);
    b = b
      .seat(0)
      .hand(DOCTOR.name)
      .battlefield(...LANDS)
      .graveyard(SPELL.name)
      .library('Forest', 'Forest', 'Forest');
    for (const seat of [1, 2]) b = b.seat(seat).library('Forest', 'Forest', 'Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(DOCTOR.name, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Clue', zone: 'battlefield' })).toHaveLength(1);
    g.advanceTo('precombatMain', { turn: 6 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([DOCTOR.name], { player: 1 });
    g.passAll();
    g.act(0).accept();
    if (g.state.pending?.kind === 'targets') g.act(0).chooseTargets(SPELL.name);
    g.passAll();
    expect(g.find({ name: 'Clue', zone: 'battlefield' })).toHaveLength(0);
    g.advanceTo('postcombatMain');
    g.act(0).cast(SPELL.name, { alternative: 'flashback', pay: true });
    const tapped = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped);
    g.passAll();
    g.expect.zone(SPELL.name, 'exile', { seat: 0 });
    g.expect.life(0, 43);
    expect(tapped.length).toBeGreaterThanOrEqual(4);
    expect(tapped.length).toBeLessThanOrEqual(5);
    g.expect.invariants();
  });
});
