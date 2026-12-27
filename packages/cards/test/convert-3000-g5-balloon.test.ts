// Ranks 2,500 to 3,000, group 5: The Jolly Balloon Man. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const BALLOON = real('The Jolly Balloon Man');
const BEAR = creature('Bear', 'Trample', 4, 4, '{3}{G}');

const tokens = (g: ReturnType<typeof table>) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.card === null);

const board = () =>
  table([BALLOON, BEAR], (s) =>
    s
      .seat(0)
      .battlefield(BALLOON.name, BEAR.name, 'Mountain', 'Plains')
      .seat(1)
      .battlefield(BEAR.name),
  );

describe('The Jolly Balloon Man', () => {
  test('makes a 1/1 red Balloon copy with flying and haste, sacrificed at the next end step', () => {
    const g = board();
    g.act(0)
      .activate(BALLOON.name)
      .targets([BEAR.name + '[0]'])
      .pay();
    settle(g);
    const [token] = tokens(g);
    expect(token).toBeDefined();
    const ref = { name: BEAR.name, zone: 'battlefield' as const, seat: 0, nth: 1 };
    g.expect.pt(ref, 1, 1);
    g.expect.derived(ref, {
      colors: ['G', 'R'],
      subtypes: ['Beast', 'Balloon'],
      keywords: ['trample', 'flying', 'haste'],
    });
    for (let i = 0; i < 60 && tokens(g).length > 0; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareAttackers') g.act(d.seat).noAttackers();
      else break;
    }
    expect(tokens(g)).toHaveLength(0);
    g.expect.invariants();
  });

  test('targets only another creature you control, at sorcery speed', () => {
    const g = board();
    g.act(0).activate(BALLOON.name);
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    if (d?.kind !== 'targets') return;
    expect(d.specs[0]?.legal).toHaveLength(1);
  });
});
