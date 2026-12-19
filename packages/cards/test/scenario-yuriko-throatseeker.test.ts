// Yuriko deck (issue 1120): Throatseeker, "Unblocked attacking Ninjas you control have lifelink.", the real card read through the grammar with no override.
// Pins: CR 509.1h (Declare Blockers Step: an attacker no creature was declared to block becomes an unblocked creature, until it leaves combat or the combat phase ends),
// CR 506.4 (a creature removed from combat stops being unblocked), CR 511.3 (every creature is removed from combat as the end of combat step ends), CR 702.15b (Lifelink).
// Rulings: the effect applies only after blockers have been declared; an unblocked Ninja that leaves combat loses lifelink. Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const body = (name: string, type: string) =>
  parsed(name, type, '', { manaCost: '{1}', power: '2', toughness: '2' });

describe('Throatseeker', () => {
  const SEEKER = real('Throatseeker');
  const NINJA = body('SYNTHETIC Throat Ninja', 'Creature — Human Ninja');
  const OTHER_NINJA = body('SYNTHETIC Blocked Ninja', 'Creature — Human Ninja');
  const BEAR = body('SYNTHETIC Throat Bear', 'Creature — Bear');
  const FOE_NINJA = body('SYNTHETIC Foe Ninja', 'Creature — Human Ninja');
  const WALL = body('SYNTHETIC Throat Wall', 'Creature — Wall');

  const build = () =>
    scenario({ seats: 3 })
      .define(SEEKER)
      .define(NINJA)
      .define(OTHER_NINJA)
      .define(BEAR)
      .define(FOE_NINJA)
      .define(WALL)
      .seat(0)
      .library(...FILLER)
      .battlefield(SEEKER.name, NINJA.name, OTHER_NINJA.name, BEAR.name)
      .seat(1)
      .library(...FILLER)
      .battlefield(WALL.name, FOE_NINJA.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const attack = () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: NINJA.name, target: { player: 2 } },
      { attacker: OTHER_NINJA.name, target: { player: 1 } },
      { attacker: BEAR.name, target: { player: 2 } },
    ]);
    return g;
  };

  test('before blockers are declared no attacker is unblocked, so no Ninja has lifelink', () => {
    const g = attack();
    expect(g.state.turn.step).toBe('declareAttackers');
    g.expect.derived(NINJA.name, { keywords: [] });
    g.expect.derived(OTHER_NINJA.name, { keywords: [] });
  });

  test('once blockers are declared only the unblocked attacking Ninjas you control have lifelink', () => {
    const g = attack();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: OTHER_NINJA.name }]);
    g.expect.derived(NINJA.name, { keywords: ['lifelink'] });
    // Blocked: not unblocked, even though it is attacking.
    g.expect.derived(OTHER_NINJA.name, { keywords: [] });
    // Unblocked but not a Ninja.
    g.expect.derived(BEAR.name, { keywords: [] });
    // Not attacking: Throatseeker itself is a Ninja that stayed home.
    g.expect.derived(SEEKER.name, { keywords: [] });
    // An opponent's Ninja is not one you control.
    g.expect.derived(FOE_NINJA.name, { keywords: [] });
  });

  test('the unblocked Ninja’s combat damage gains its controller life, and the lifelink ends with the combat', () => {
    const g = attack();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: OTHER_NINJA.name }]);
    g.advanceTo('endOfCombat');
    // Ninja (2, lifelink) and Bear (2) hit seat 2; only the Ninja's damage gains life.
    g.expect.life(2, 36);
    g.expect.life(0, 42);
    // CR 509.1h: still unblocked during the end of combat step.
    g.expect.derived(NINJA.name, { keywords: ['lifelink'] });
    g.advanceTo('postcombatMain');
    g.expect.derived(NINJA.name, { keywords: [] });
    g.expect.invariants();
  });
});
