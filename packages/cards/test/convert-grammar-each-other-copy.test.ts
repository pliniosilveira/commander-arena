// "Each other creature becomes a copy of target nonlegendary creature until end of turn" (Mirrorweave). The card text is the Oracle text as the task gave it; the card is
// SYNTHETIC (built here, not read from the golden corpus). CR 707.2, 613.2a, 611.2c.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Island');

describe('each other creature becomes a copy of target nonlegendary creature until end of turn', () => {
  const weave = parsed(
    'SYNTHETIC Weave',
    'Instant',
    'Each other creature becomes a copy of target nonlegendary creature until end of turn.',
    { manaCost: '{2}{U}' },
  );
  const start = () =>
    scenario()
      .define(weave)
      .seat(0)
      .hand(weave.name)
      .battlefield('Island', 'Island', 'Island')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Llanowar Elves', { label: 'mine-other' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves', { label: 'theirs' })
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('every creature but the target becomes a copy of it, for every player', () => {
    const g = start();
    g.act(0).cast(weave.name, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.derived('mine-other', { subtypes: ['Bear'] });
    g.expect.pt('mine-other', 2, 2);
    g.expect.derived('theirs', { subtypes: ['Bear'] });
    g.expect.pt('theirs', 2, 2);
    g.expect.pt('bears', 2, 2);
    g.expect.invariants();
  });

  test('the copies end with the turn', () => {
    const g = start();
    g.act(0).cast(weave.name, { targets: ['bears'], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('theirs', { subtypes: ['Elf', 'Druid'] });
  });
});
