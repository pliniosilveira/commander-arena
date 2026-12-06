// Madness with an {X} in its cost and a condition on it (Avacyn's Judgment): "Madness {X}{R}" and "If this spell's madness cost was paid, it deals X damage divided as you
// choose among those permanents and/or players instead" (`TargetSpec.divide.ifCastFor`, `castForAlternative: 'madness'`).
// Pins: CR 702.35a (madness: cast it for its madness cost), 107.3a (the X of an alternative cost is announced as the spell is cast), 601.2d (the division is announced with the
// targets), 608.2c (the spell checks how it was cast), 118.9 (alternative cost). The card is SYNTHETIC (src/cards/fixtures/synthetic-later.ts); the sentence that builds the real card
// is in packages/cards/test/parser-madness-x-divided.test.ts. Written for 3 seats: the discarding player is chosen among the opponents of the caster.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';
import { targetsDecision } from './pending-helpers';

const VOLLEY = 'SYNTHETIC Madness Volley'; // {1}{R} sorcery, 2 divided among any number of targets; madness {X}{R}: X divided instead
const NIBBLE = 'SYNTHETIC Mind Nibble'; // {B} sorcery: each opponent discards a card
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

/** Seat 0 casts Mind Nibble; seat 1 discards Madness Volley with `mountains` Mountains; seat 2 is a bystander with a creature. The discard is done and the trigger resolved. */
function discarded(mountains: number): ScenarioGame {
  const g = scenario({ seats: 3 })
    .seat(0)
    .life(20)
    .hand(NIBBLE)
    .battlefield('Swamp')
    .battlefield('Grizzly Bears', { label: 'bears0' })
    .library(...FILLER)
    .seat(1)
    .life(20)
    .hand(VOLLEY)
    .battlefield('Mountain', { count: mountains })
    .library(...FILLER)
    .seat(2)
    .life(20)
    .battlefield('Grizzly Bears', { label: 'bears2' })
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(NIBBLE, { pay: true });
  g.passAll();
  return g;
}

describe('the card is valid', () => {
  test('X in the madness cost, a division read from it', () => {
    expect(validateCard(syntheticCard(VOLLEY))).toEqual([]);
  });
});

describe('cast for its madness cost', () => {
  test('X is announced, then the division is X (CR 107.3a, 601.2d, 608.2c)', () => {
    const g = discarded(4); // {X}{R}: X up to 3
    g.expect.zone(VOLLEY, 'exile', { seat: 1 });
    g.act(1).accept();
    g.expect.pending('chooseX', 1);
    g.act(1).chooseX(3);
    expect(targetsDecision(g).specs[0]?.divide).toBe(3);
    g.act(1).try.action({
      kind: 'chooseTargets',
      targets: [
        { kind: 'player', seat: 0, specId: 't1', share: 1 },
        { kind: 'object', id: g.id('bears0'), specId: 't1', share: 1 },
        { kind: 'player', seat: 2, specId: 't1', share: 1 },
      ],
    });
    g.act(1).payAuto();
    g.expect.eventLog([{ kind: 'spellCast', seat: 1, fromZone: 'exile', alternative: 'madness' }]);
    g.passAll();
    g.expect.life(0, 19);
    g.expect.life(2, 19);
    g.expect.damage('bears0', 1);
    g.expect.zone(VOLLEY, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('X can be 0: the division is 0 and no target can be chosen', () => {
    const g = discarded(1);
    g.act(1).accept();
    expect(targetsDecision(g).specs[0]?.divide).toBe(0);
  });
});

describe('cast for its mana cost the division is the printed 2', () => {
  test('the same card from the hand divides 2 (the condition fails)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .hand(VOLLEY)
      .battlefield('Mountain', { count: 4 })
      .seat(1)
      .life(20)
      .seat(2)
      .life(20)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const cast = g.act(0).cast(VOLLEY);
    expect(targetsDecision(g).specs[0]?.divide).toBe(2);
    cast.targets([{ player: 1 }, { player: 2 }], [1, 1]).pay();
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 19);
    expect(g.state.pending?.kind).toBe('priority');
  });
});
