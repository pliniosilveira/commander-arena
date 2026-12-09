// "If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead." (Thor, Asgard's Avenger):
// the replacement `damageBonus` whose `sources` filter says `other`. The card below is SYNTHETIC (src/cards/fixtures/synthetic-damage-bonus.ts). Pins: CR 614.1a (an effect that
// says "instead" is a replacement effect), CR 120.3 (the extra damage is dealt by the original source), CR 102.2 (at three seats every opponent counts), CR 609.7 (a spell is a source).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LORD = 'SYNTHETIC Asgard Lord'; // 4/4 red creature: another source you control +1
const RAIDER = 'SYNTHETIC Red Raider'; // red 2/2
const BOLT = 'Lightning Bolt';
const V55 = 'SYNTHETIC Vanilla 5/5';

describe('another source you control deals 1 more damage', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(LORD))).toEqual([]);
  });

  test('a spell you control deals 1 more to an opponent (CR 609.7)', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 36);
  });

  test('the permanent with the effect is not another source: it deals its own damage unchanged', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([LORD]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 36);
  });

  test('another attacker deals 1 more combat damage to the defending player', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD, RAIDER)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([RAIDER]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
  });

  test('a permanent an opponent controls is dealt the extra damage: a 5/5 dies to a Bolt', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .battlefield(V55)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ name: V55, seat: 1 }] });
    g.passAll();
    g.expect.damage(V55, 4);
  });

  test('damage to the controller, or to their permanents, is not increased', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('a source of an opponent is not increased', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LORD)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('with three seats, each opponent is dealt the extra damage', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(LORD, 'Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(1, 36);
    g.expect.life(2, 36);
  });
});
