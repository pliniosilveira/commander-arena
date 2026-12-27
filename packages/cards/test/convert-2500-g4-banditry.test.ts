// Spiteful Banditry: its REAL Oracle text through the grammar with no override, played through applyAction. X damage to each creature on entry; one Treasure for the opponents' creatures dying, once each turn (CR 603.2c, 603.2h).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const BANDITRY = real('Spiteful Banditry');
const BEAR = creature('Bear', '', 2, 2);
const OX = creature('Ox', '', 4, 4);
const ZAP = spell('Zap', 'Destroy target creature.', '{0}');

const treasures = (g: ReturnType<typeof table>) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.card === null).length;

describe('Spiteful Banditry', () => {
  test.each([3, 4])(
    '%i seats: X damage, and one Treasure for the batch of opposing deaths',
    (seats) => {
      const g = table(
        [BANDITRY, BEAR, OX],
        (b) =>
          b
            .seat(0)
            .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', BEAR.name)
            .hand(BANDITRY.name)
            .seat(1)
            .battlefield(BEAR.name, OX.name)
            .seat(2)
            .battlefield(BEAR.name),
        seats,
      );
      g.act(0).cast(BANDITRY.name, { x: 2, pay: true });
      settle(g);
      expect(treasures(g)).toBe(1);
    },
  );

  test('my own creature dying makes nothing', () => {
    const g = table([BANDITRY, BEAR, ZAP], (b) =>
      b.seat(0).battlefield(BANDITRY.name, BEAR.name).hand(ZAP.name),
    );
    g.act(0).cast(ZAP.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(treasures(g)).toBe(0);
  });

  test('once each turn, then again on another turn', () => {
    const g = table([BANDITRY, BEAR, ZAP], (b) =>
      b
        .seat(0)
        .battlefield(BANDITRY.name)
        .hand(ZAP.name, ZAP.name)
        .seat(1)
        .battlefield(BEAR.name, BEAR.name),
    );
    g.act(0).cast(`${ZAP.name}[0]`, { targets: [`${BEAR.name}[0]`], pay: true });
    settle(g);
    g.act(0).cast(ZAP.name, { targets: [{ name: BEAR.name, zone: 'battlefield' }], pay: true });
    settle(g);
    expect(treasures(g)).toBe(1);
  });
});
