// Ranks 2,500 to 3,000, group 5: Gisa, Glorious Resurrector. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const GISA = real('Gisa, Glorious Resurrector');
const BEAR = creature('Bear', '', 2, 2);
const OGRE = creature('Ogre', '', 3, 3);
const KILL = spell('Kill', 'Destroy target creature.');

const find = (g: ReturnType<typeof table>, name: string, zone: 'battlefield' | 'exile') =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && zoneNames(g, [o.id])[0] === name);

const board = () =>
  table([GISA, BEAR, OGRE, KILL], (s) =>
    s
      .seat(0)
      .hand(KILL.name)
      .battlefield(GISA.name, BEAR.name)
      .seat(1)
      .battlefield(OGRE.name)
      .seat(2)
      .battlefield(BEAR.name),
  );

/** Passes and settles until seat 0's next upkeep has resolved. */
function toMyNextTurn(g: ReturnType<typeof table>): void {
  for (let i = 0; i < 400; i += 1) {
    if (g.state.turn.number > 3 && g.state.turn.activeSeat === 0 && g.state.turn.step === 'draw')
      return;
    const d = g.state.pending;
    if (d?.kind === 'priority') g.act(d.seat).pass();
    else if (d?.kind === 'declareAttackers') g.act(d.seat).noAttackers();
    else if (d?.kind === 'discard') g.act(d.seat).chooseCards(...d.candidates.slice(0, d.count));
    else throw new Error(`unexpected ${d?.kind}`);
  }
  throw new Error('no upkeep');
}

describe('Gisa, Glorious Resurrector', () => {
  test("exiles opponents' creatures that would die, then puts them under your control with decayed at your upkeep", () => {
    const g = board();
    const [ogre] = find(g, OGRE.name, 'battlefield');
    g.act(0).cast(KILL.name, { targets: [ogre?.id ?? ''], pay: true });
    settle(g);
    g.expect.zone(OGRE.name, 'exile');
    toMyNextTurn(g);
    const [back] = find(g, OGRE.name, 'battlefield');
    expect(back).toBeDefined();
    expect(back?.controller).toBe(0);
    g.expect.derived(OGRE.name, { keywords: ['decayed'] });
    g.expect.invariants();
  });

  test('your own creature that dies is not exiled', () => {
    const g = table([GISA, BEAR, KILL], (s) =>
      s.seat(0).hand(KILL.name).battlefield(GISA.name, BEAR.name),
    );
    g.act(0).cast(KILL.name, { targets: [BEAR.name], pay: true });
    settle(g);
    g.expect.zone(BEAR.name, 'graveyard');
  });
});
