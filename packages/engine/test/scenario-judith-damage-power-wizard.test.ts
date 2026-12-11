// Two damage replacements of deck-support issue 948: "If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that
// much damage plus X, where X is this creature's power" (the `damageBonus` with `amount: { kind: 'thisPower' }`, Hawkeye, Young Avenger) and "If a Wizard you control would deal
// damage to a permanent or player, it deals double that damage instead" (the `damageDouble` of a creature subtype on the battlefield, Trance Kuja). The cards are SYNTHETIC
// (src/cards/fixtures/synthetic-damage-bonus.ts). CR 614.1a, 120.3, 120.2b, 102.2 as cited in rules/damage-bonus.ts.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ARCHER = 'SYNTHETIC Archer Marshal'; // 2/4: noncombat damage plus its power
const MAGE = 'SYNTHETIC Star Mage'; // 4/6 Wizard: Wizards you control deal double damage
const APPRENTICE = 'SYNTHETIC Apprentice Wizard'; // 1/1 Wizard
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

test('the cards are valid', () => {
  expect(validateCard(syntheticCard(ARCHER))).toEqual([]);
  expect(validateCard(syntheticCard(MAGE))).toEqual([]);
});

describe('noncombat damage plus the power of the permanent with the ability', () => {
  const build = (seats: 2 | 3 = 2, extra: readonly string[] = []) => {
    let b = scenario({ seats })
      .seat(0)
      .battlefield(ARCHER, 'Mountain', ...extra)
      .hand(BOLT);
    for (let s = 1; s < seats; s++) b = b.seat(s).battlefield(BEARS);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('a Bolt to an opponent deals 3 plus 2', () => {
    const g = build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 35);
  });

  test('at three seats every opponent is covered', () => {
    const g = build(3);
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 35);
  });

  test('a creature an opponent controls is dealt the extra damage too', () => {
    const g = build();
    g.act(0).cast(BOLT, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('damage to the controller is not increased', () => {
    const g = build();
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('combat damage is not increased', () => {
    const g = scenario()
      .seat(0)
      .battlefield(ARCHER, BEARS)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
  });
});

describe('a Wizard you control deals double damage', () => {
  test('a Wizard attacking deals double combat damage to a player', () => {
    const g = scenario()
      .seat(0)
      .battlefield(MAGE, APPRENTICE)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([APPRENTICE]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
  });

  test('a creature that is not a Wizard deals its damage unchanged', () => {
    const g = scenario()
      .seat(0)
      .battlefield(MAGE, BEARS)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
  });

  test('a spell is not a Wizard permanent: a Bolt deals 3', () => {
    const g = scenario()
      .seat(0)
      .battlefield(MAGE, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
  });

  test("an opponent's Wizard is not doubled", () => {
    const g = scenario()
      .seat(0)
      .battlefield(MAGE)
      .seat(1)
      .battlefield(APPRENTICE)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([APPRENTICE]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 39);
  });
});
