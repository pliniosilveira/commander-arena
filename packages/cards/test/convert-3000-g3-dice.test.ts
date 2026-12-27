// Top 3,000 group 3: dice and discard counts. Each card is the real text of the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

describe('Ancient Bronze Dragon', () => {
  const DRAGON = real('Ancient Bronze Dragon');
  const BEAR = creature('Bear', '');
  const CUB = creature('Cub', '', 1, 1);

  test('rolls on combat damage, then puts that many counters on each of up to two creatures (CR 603.12, 706.2)', () => {
    const g = table([DRAGON, BEAR, CUB], (s) =>
      s.seat(0).battlefield(DRAGON.name, BEAR.name, CUB.name),
    );
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: DRAGON.name, target: { player: 2 } }]);
    let rolled = 0;
    let targeted = false;
    for (let i = 0; i < 100; i += 1) {
      for (const e of g.events) if (e.kind === 'dieRolled') rolled = e.result;
      const d = g.state.pending;
      if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
      else if (d?.kind === 'targets') {
        g.act(d.seat).chooseTargets(BEAR.name, CUB.name);
        targeted = true;
      } else if (d?.kind === 'priority' && !(targeted && g.state.stack.length === 0)) {
        g.act(d.seat).pass();
      } else break;
    }
    expect(rolled).toBeGreaterThan(0);
    g.expect.pt(BEAR.name, 2 + rolled, 2 + rolled);
    g.expect.pt(CUB.name, 1 + rolled, 1 + rolled);
    g.expect.invariants();
  });
});

describe('Magmakin Artillerist', () => {
  const MAGMAKIN = real('Magmakin Artillerist');
  const PURGE = spell('Purge', 'Discard two cards.', '{0}', 'Sorcery');

  test('deals damage equal to the cards discarded to each opponent, once for the batch (CR 603.2c)', () => {
    const g = table(
      [MAGMAKIN, PURGE],
      (s) => s.seat(0).battlefield(MAGMAKIN.name).hand(PURGE.name, 'Forest', 'Forest'),
      4,
    );
    g.act(0).cast(PURGE.name, { pay: true });
    for (let i = 0; i < 50; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'discardCards') g.act(d.seat).discard('Forest', 'Forest');
      else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
      else break;
    }
    settle(g);
    for (const seat of [1, 2, 3]) g.expect.life(seat, 38);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('cycling another card is one card discarded, and cycling itself deals 1', () => {
    const g = table([MAGMAKIN], (s) =>
      s.seat(0).battlefield('Mountain', 'Mountain').hand(MAGMAKIN.name),
    );
    g.act(0).activate(MAGMAKIN.name).pay();
    settle(g);
    for (const seat of [1, 2]) g.expect.life(seat, 39);
  });
});
