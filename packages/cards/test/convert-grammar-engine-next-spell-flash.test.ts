// "The next spell of the chosen type you cast this turn can be cast as though it had flash." read through the grammar and played through applyAction
// (issue 137, Progenitor's Icon; CR 601.3b, 607.2d, 611.2a). SYNTHETIC card; the wording is that of the real card with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // {1}{G}, 2/2 Bear
const ELVES = 'Llanowar Elves'; // {G}, 1/1 Elf Druid
const BOLT = 'Lightning Bolt';

describe('"The next spell of the chosen type you cast this turn can be cast as though it had flash."', () => {
  const icon = parsed(
    'SYNTHETIC Parsed Icon',
    'Artifact',
    'As ~ enters, choose a creature type.\n{T}: The next spell of the chosen type you cast this turn can be cast as though it had flash.',
    { manaCost: '{3}' },
  );

  /** The Icon in play with Elf chosen, and a Bolt on the stack so that no sorcery could be cast. */
  function game() {
    const g = scenario()
      .define(icon)
      .seat(0)
      .hand(icon.name, ELVES, BEARS, BOLT)
      .battlefield(
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Forest',
        'Forest',
        'Forest',
      )
      .seat(1)
      .build();
    g.act(0).cast(icon.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    return g;
  }

  test('without the ability, a creature spell cannot be cast with a spell on the stack', () => {
    const g = game();
    g.expect.illegal(0, { cast: ELVES });
  });

  test('after it, a spell of the chosen type (and only that type) can be cast at instant speed, once', () => {
    const g = game();
    g.act(0).activate(icon.name);
    // Resolve only the ability: the Bolt stays on the stack, so no sorcery could be cast.
    g.act(0).pass();
    g.act(1).pass();
    g.expect.legal(0, { cast: ELVES });
    g.expect.illegal(0, { cast: BEARS });
    g.act(0).cast(ELVES, { pay: true });
    g.expect.zone(ELVES, 'stack', { seat: 0 });
    // The permission was used up by that cast.
    g.expect.illegal(0, { cast: BEARS });
    g.expect.invariants();
  });

  test('a spell of another type stays at sorcery timing while the permission waits for the chosen type', () => {
    const g = game();
    g.act(0).activate(icon.name);
    g.act(0).pass();
    g.act(1).pass();
    g.expect.illegal(0, { cast: BEARS });
    g.expect.legal(0, { cast: ELVES });
  });
});
