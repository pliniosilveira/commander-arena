// Ranks 2,500 to 3,000, group 5: Tishana's Tidebinder. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const TIDEBINDER = real("Tishana's Tidebinder");
const DRAKE = creature('Drake', 'Flying\n{1}: Draw a card.', 2, 2, '{U}');

const board = () =>
  table([TIDEBINDER, DRAKE], (s) =>
    s
      .seat(0)
      .hand(TIDEBINDER.name)
      .battlefield('Island', 'Island', 'Island')
      .seat(1)
      .battlefield(DRAKE.name, 'Island'),
  );

// Seat 1 activates the Drake's ability and seat 0 answers with the Tidebinder, naming that ability.
function respond(take: boolean) {
  const g = board();
  g.act(0).pass();
  g.act(1).activate(DRAKE.name, { ability: 1 }).pay();
  g.act(1).pass();
  g.act(2).pass();
  g.act(0).cast(TIDEBINDER.name, { pay: true });
  // Pass until the enters trigger asks for its target.
  for (let i = 0; i < 9 && g.state.pending?.kind === 'priority'; i += 1) {
    g.act(g.state.pending.seat).pass();
  }
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`unexpected ${d?.kind}`);
  const [spec] = d.specs;
  const ability = spec?.legal[0];
  if (spec === undefined || ability?.kind !== 'object') throw new Error('no ability to target');
  const targets = take ? [{ ...ability, specId: spec.specId }] : [];
  g.act(0).choose({ kind: 'chooseTargets', targets });
  settle(g);
  return g;
}

describe("Tishana's Tidebinder", () => {
  test('counters the ability and takes the abilities of its creature while it stays', () => {
    const g = respond(true);
    expect(g.state.seats[1]?.hand).toHaveLength(0);
    g.expect.derived(DRAKE.name, { keywords: [] });
    g.expect.invariants();
  });

  test('with no target nothing is countered and nothing is lost', () => {
    const g = respond(false);
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    g.expect.derived(DRAKE.name, { keywords: ['flying'] });
  });
});
