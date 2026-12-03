// Tricky Terrain deck (issue 117), Aggressive Biomancy read from its real Oracle text and run by the engine at three seats.
// "Create X tokens that are copies of target creature you control, except they have "When this token enters, it fights up to one target creature you don't control.""
// Pins: CR 707.2 and 111.4 (tokens with the copiable values), CR 707.9b (the quoted ability is one of the copiable values, so the copies have it as they enter, CR 603.6a), CR 107.3
// (X is chosen as the spell is cast), CR 701.14 (fight), CR 115.1 (each trigger has its own target of a creature the controller doesn't control, in any seat, up to one).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SPELL = real('Aggressive Biomancy');
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function board(extra: (b: ReturnType<typeof scenario>) => void, seats = 3): ScenarioGame {
  const b = scenario({ seats }).define(SPELL);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(SPELL.name)
    .battlefield(BEARS, { label: 'mine' })
    .battlefield('Forest', { count: 3 })
    .battlefield('Island', { count: 3 });
  extra(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Aggressive Biomancy', () => {
  test('the card is valid', () => {
    expect(validateCard(SPELL)).toEqual([]);
  });

  test('X = 2: two copies enter, each fights a creature of a different opponent', () => {
    const g = board((b) => {
      b.seat(1).battlefield(GOBLIN, { label: 'goblin' });
      b.seat(2).battlefield(GOBLIN, { label: 'other' });
    });
    g.act(0).cast(SPELL.name, { x: 2, targets: ['mine'], pay: true });
    g.passAll();
    // Two triggers, one per token: each chooses up to one target creature its controller doesn't control.
    g.act(0).orderTriggers(0, 1);
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('goblin');
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('other');
    g.passAll();
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 2 });
    // The two copies are Grizzly Bears tokens beside the original.
    const mine = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.controller === 0 && o.token !== null,
    );
    expect(mine).toHaveLength(2);
    for (const token of mine) {
      g.expect.derived(token.id, { types: ['creature'], subtypes: ['Bear'] });
    }
    g.expect.invariants();
  });

  test('the copies have the ability, the original does not: it does not fight, and with no target the copy fights nothing', () => {
    const g = board((b) => {
      b.seat(1).battlefield(GOBLIN, { label: 'goblin' });
    });
    g.act(0).cast(SPELL.name, { x: 1, targets: ['mine'], pay: true });
    g.passAll();
    // "Up to one": none is a legal answer.
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
  });

  test('X = 0 creates nothing', () => {
    const g = board((b) => {
      b.seat(1).battlefield(GOBLIN, { label: 'goblin' });
    });
    g.act(0).cast(SPELL.name, { x: 0, targets: ['mine'], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('targets');
    g.expect.zone(GOBLIN, 'battlefield', { seat: 1 });
  });
});
