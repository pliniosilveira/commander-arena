// Group H of the Faceless Menace deck (issue 202): "+1: Until your next turn, whenever a creature deals combat damage to ~, destroy that creature." (Vraska the Unseen; CR 120.3, 603.2,
// 113.7a, 611.2a, 613.1f, 500.1). The wording is read by the grammar (`effect.until-next-turn-self-gains-trigger` and `trigger.creature-deals-damage-to-self`) and played through
// applyAction at three seats. The card is a SYNTHETIC copy of the real one's text.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const TEXT =
  '+1: Until your next turn, whenever a creature deals combat damage to ~, destroy that creature.\n−3: Destroy target nonland permanent.';
const walker = parsed('SYNTHETIC Parsed Unseen', 'Legendary Planeswalker — Vraska', TEXT, {
  manaCost: '{3}{B}{G}',
  colors: ['B', 'G'],
  loyalty: '5',
});
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';

function game() {
  return scenario({ seats: 3 })
    .define(walker)
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(walker.name)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .battlefield(BEARS)
    .seat(2)
    .life(20)
    .library(...FILLER)
    .battlefield(SPIDER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('what the grammar writes for the +1 of Vraska the Unseen', () => {
  test('it is a grant of a triggered ability to the planeswalker until your next turn', () => {
    expect(walker.faces[0]?.abilities[0]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: {
        kind: 'grantAbility',
        objects: { kind: 'this' },
        duration: 'untilYourNextTurn',
        abilities: [
          {
            kind: 'triggered',
            trigger: {
              kind: 'dealtDamage',
              what: { kind: 'this' },
              combat: true,
              by: { types: ['creature'] },
            },
            effect: { kind: 'destroy', objects: { kind: 'triggerSources' } },
          },
        ],
      },
    });
  });
});

describe('Vraska the Unseen, +1 (CR 120.3, 603.2, 611.2a)', () => {
  test('each creature that deals combat damage to it is destroyed, whoever controls it', () => {
    const g = game();
    g.act(0).activate(walker.name, { ability: 0 });
    g.passAll();
    g.expect.counters(walker.name, { loyalty: 6 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.playCombat({ attack: [{ attacker: BEARS, target: walker.name }], until: 'endOfCombat' });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.playCombat({ attack: [{ attacker: SPIDER, target: walker.name }], until: 'endOfCombat' });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.counters(walker.name, { loyalty: 2 });
    g.expect.invariants();
  });

  test('a creature that damages a player instead is not destroyed, and the grant ends as your next turn begins', () => {
    const g = game();
    g.act(0).activate(walker.name, { ability: 0 });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.playCombat({ attack: [{ attacker: BEARS, target: { player: 0 } }], until: 'endOfCombat' });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.playCombat({ attack: [{ attacker: BEARS, target: walker.name }], until: 'endOfCombat' });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });
});
