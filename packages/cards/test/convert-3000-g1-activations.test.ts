// Ranks 2,500 to 3,000, group 1: abilities activated from the hand. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, settle, table, zoneNames } from './convert-2500-g2-helpers';

const KOGLA = real('Kogla and Yidaro');
const RELIC = made({
  name: 'SYNTHETIC Relic',
  manaCost: '{1}',
  typeLine: 'Artifact',
  oracleText: '',
});
const PURGE = made({
  name: 'SYNTHETIC Purge',
  manaCost: '{B}',
  typeLine: 'Instant',
  oracleText: "Exile target player's graveyard.",
});

describe('Kogla and Yidaro', () => {
  const board = () =>
    table([KOGLA, RELIC, PURGE], (b) =>
      b
        .seat(0)
        .hand(KOGLA.name)
        .battlefield('Mountain', 'Forest', 'Mountain', 'Forest')
        .library('Island', 'Island', 'Island')
        .seat(1)
        .battlefield(RELIC.name, 'Swamp')
        .hand(PURGE.name),
    );

  test('discarded: destroys the artifact, is shuffled back into the library and a card is drawn', () => {
    const g = board();
    g.act(0).activate(KOGLA.name, { targets: [RELIC.name], pay: true });
    g.expect.zone(KOGLA.name, 'graveyard');
    settle(g);
    expect(zoneNames(g, g.state.seats[1]?.graveyard ?? [])).toContain(RELIC.name);
    expect(zoneNames(g, g.state.seats[0]?.graveyard ?? [])).not.toContain(KOGLA.name);
    const after = g.state.seats[0];
    // In the library, or the card just drawn from it.
    expect(zoneNames(g, [...(after?.library ?? []), ...(after?.hand ?? [])])).toContain(KOGLA.name);
    expect(zoneNames(g, g.state.seats[0]?.hand ?? [])).toHaveLength(1);
    g.expect.invariants();
  });

  test('exiled from the graveyard in response: it stays in exile and the card is still drawn', () => {
    const g = board();
    g.act(0).activate(KOGLA.name, { targets: [], pay: true });
    g.act(0).pass();
    g.act(1).cast(PURGE.name, { targets: [{ player: 0 }], pay: true });
    settle(g);
    g.expect.zone(KOGLA.name, 'exile');
    expect(zoneNames(g, g.state.seats[0]?.hand ?? [])).toHaveLength(1);
    g.expect.invariants();
  });
});
