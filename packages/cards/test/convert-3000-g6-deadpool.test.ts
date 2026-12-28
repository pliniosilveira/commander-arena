// Ranks 2,500 to 3,000, group 6: Deadpool, Trading Card. Real card text from the golden corpus, played through applyAction (CR 612.5).
import { getView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const DEADPOOL = real('Deadpool, Trading Card');
const DRAGON = creature('Dragon', 'Flying\nWhen ~ enters, you gain 5 life.', 4, 4, '{2}{R}');
const BOLT = spell('Bolt', '~ deals 9 damage to target creature.', '{R}');

const board = () =>
  table([DEADPOOL, DRAGON, BOLT], (s) => {
    s.seat(0)
      .hand(DEADPOOL.name, BOLT.name)
      .battlefield(...Array.from({ length: 4 }, () => 'Swamp'), 'Mountain', 'Mountain');
    s.seat(1).battlefield(DRAGON.name, 'Mountain');
    return s.seat(0);
  });

function cast(g: ReturnType<typeof board>, exchange: boolean) {
  g.act(0).cast(DEADPOOL.name, { pay: true });
  for (let i = 0; i < 8 && g.state.pending?.kind === 'priority' && g.state.stack.length > 0; i += 1)
    g.act(g.state.pending.seat).pass();
  const d = g.state.pending;
  expect(d?.kind).toBe('choosePermanent');
  if (d?.kind !== 'choosePermanent') return;
  expect(d.exchangeText).toBe(true);
  if (exchange) g.act(0).choosePermanents({ name: DRAGON.name, seat: 1, zone: 'battlefield' });
  else g.act(0).choosePermanents();
  settle(g);
}

const abilitiesOf = (g: ReturnType<typeof board>, name: string) =>
  getView(g.state, 0).battlefield.find((o) => zoneNames(g, [o.id])[0] === name)?.keywords;

describe('Deadpool, Trading Card', () => {
  test('exchanging text boxes as he enters: each has the rules text of the other', () => {
    const g = board();
    cast(g, true);
    g.expect.derived(DEADPOOL.name, { keywords: ['flying'] });
    g.expect.derived(DRAGON.name, { keywords: [] });
    g.expect.pt(DEADPOOL.name, 5, 3);
    g.expect.pt(DRAGON.name, 4, 4);
    // He entered with the Dragon's text, so its "when this enters" is his.
    g.expect.life(0, 45);
    expect(abilitiesOf(g, DEADPOOL.name)).toContain('flying');
    g.expect.invariants();
  });

  test('the creature has his upkeep, and keeps it after he leaves the battlefield', () => {
    const g = board();
    cast(g, true);
    g.act(0).cast(BOLT.name, { targets: [DEADPOOL.name], pay: true });
    settle(g);
    g.expect.zone(DEADPOOL.name, 'graveyard');
    for (let i = 0; i < 200; i += 1) {
      const d = g.state.pending;
      if (g.state.turn.activeSeat === 1 && g.state.turn.step === 'draw') break;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareAttackers') g.act(d.seat).declareAttackers([]);
      else throw new Error(`stuck at ${d?.kind}`);
    }
    g.expect.life(1, 37);
  });

  test('declining, he enters as himself', () => {
    const g = board();
    cast(g, false);
    g.expect.derived(DEADPOOL.name, { keywords: [] });
    g.expect.derived(DRAGON.name, { keywords: ['flying'] });
    g.expect.life(0, 40);
  });
});
