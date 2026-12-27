// Force of Despair: its REAL Oracle text through the grammar with no override, played through applyAction. All creatures that entered this turn (CR 400.7), every controller.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const FORCE = real('Force of Despair');
const BEAR = creature('Bear', '');
const NEWCOMER = creature('Newcomer', '');
const ROCK = spell('Rock', '{T}: Add {C}.', '{0}', 'Artifact');
const ANIMATE = spell('Animate', 'Target artifact becomes a 3/3 artifact creature until end of turn.');
const BLACK = creature('Black', '', 1, 1, '{B}');
const CARDS = [FORCE, BEAR, NEWCOMER, ROCK, ANIMATE, BLACK];

const names = (g: ReturnType<typeof table>) => zoneNames(g, g.state.battlefield).sort();

describe('Force of Despair', () => {
  test('destroys the creatures of every player that entered this turn, and no others', () => {
    const g = table(CARDS, (b) =>
      b
        .seat(0)
        .battlefield(BEAR.name)
        .battlefield('Swamp', 'Swamp', 'Swamp')
        .hand(FORCE.name, NEWCOMER.name)
        .seat(2)
        .battlefield(BEAR.name),
    );
    g.act(0).cast(NEWCOMER.name, { pay: true });
    settle(g);
    g.act(0).cast(FORCE.name, { pay: true });
    settle(g);
    expect(names(g)).toEqual([BEAR.name, BEAR.name, 'Swamp', 'Swamp', 'Swamp'].sort());
  });

  test('a permanent that entered this turn and became a creature later is destroyed', () => {
    const g = table(CARDS, (b) =>
      b
        .seat(0)
        .battlefield('Swamp', 'Swamp', 'Swamp')
        .hand(FORCE.name, ROCK.name, ANIMATE.name),
    );
    g.act(0).cast(ROCK.name, { pay: true });
    settle(g);
    g.act(0).cast(ANIMATE.name, { targets: [ROCK.name], pay: true });
    settle(g);
    g.act(0).cast(FORCE.name, { pay: true });
    settle(g);
    expect(names(g)).toEqual(['Swamp', 'Swamp', 'Swamp']);
  });
});
