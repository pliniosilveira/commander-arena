// Ranks 2,500 to 3,000, group 5: Ugin's Labyrinth. Real card text from the golden corpus, played through applyAction.
import { describe, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const LABYRINTH = real('Ugin’s Labyrinth'.replace('’', "'"));
const TITAN = creature('Titan', 'Trample', 7, 7, '{7}');
const BIG_GREEN = creature('Wurm', 'Trample', 7, 7, '{5}{G}{G}');
const SMALL = creature('Golem', 'Trample', 3, 3, '{3}');

const board = () =>
  table([LABYRINTH, TITAN, BIG_GREEN, SMALL], (s) =>
    s.seat(0).hand(LABYRINTH.name, TITAN.name, BIG_GREEN.name, SMALL.name),
  );

// The "may exile" is answered as the Imprint trigger resolves.
const imprint = (g: ReturnType<typeof table>, take: boolean) => {
  settle(g);
  const d = g.state.pending;
  if (d?.kind === 'confirmOptional') take ? g.act(d.seat).accept() : g.act(d.seat).decline();
  else throw new Error(`unexpected ${d?.kind}`);
};

describe("Ugin's Labyrinth", () => {
  test('exiles only a colorless card with mana value 7 or more, then taps for two and returns it', () => {
    const g = board();
    g.act(0).playLand(LABYRINTH.name);
    imprint(g, true);
    g.expect.zone(TITAN.name, 'exile');
    g.expect.zone(BIG_GREEN.name, 'hand');
    g.expect.zone(SMALL.name, 'hand');
    g.act(0).tapForMana(LABYRINTH.name);
    g.expect.pool(0, { C: 2 });
    g.expect.invariants();
  });

  test('taps for one with nothing exiled, and gets the card back', () => {
    const g = board();
    g.act(0).playLand(LABYRINTH.name);
    imprint(g, false);
    g.expect.zone(TITAN.name, 'hand');
    g.act(0).tapForMana(LABYRINTH.name);
    g.expect.pool(0, { C: 1 });
  });

  test('{T}: returns the exiled card to its owner’s hand', () => {
    const g = board();
    g.act(0).playLand(LABYRINTH.name);
    imprint(g, true);
    g.act(0).activate(LABYRINTH.name, { ability: 2 });
    settle(g);
    g.expect.zone(TITAN.name, 'hand');
    g.expect.invariants();
  });
});
