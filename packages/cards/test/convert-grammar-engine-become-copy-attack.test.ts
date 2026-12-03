// "Whenever ~ attacks, you may have it become a copy of another target Dinosaur you control, except its name is ~ and it has this ability." read through the grammar and played
// through applyAction (issue 137, Sunfrill Imitator; CR 707.2, 707.9a, 707.9b, 613.2a). SYNTHETIC cards only: the wording is that of the real card with the name replaced by ~.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Mountain');

describe('"Whenever ~ attacks, you may have it become a copy of another target Dinosaur you control, except its name is ~ and it has this ability."', () => {
  const imitator = parsed(
    'SYNTHETIC Parsed Imitator',
    'Creature — Dinosaur',
    'Whenever ~ attacks, you may have it become a copy of another target Dinosaur you control, except its name is ~ and it has this ability.',
    { manaCost: '{3}{G}', power: '2', toughness: '2', colors: ['G'] },
  );
  const raptor = parsed('SYNTHETIC Parsed Raptor', 'Creature — Dinosaur', 'Flying', {
    manaCost: '{3}{G}',
    power: '4',
    toughness: '3',
    colors: ['G'],
  });

  function attacking() {
    const g = scenario()
      .define(imitator)
      .define(raptor)
      .seat(0)
      .library(...FILLER)
      .battlefield(imitator.name, raptor.name, 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([imitator.name]);
    return g;
  }

  test('the only legal target is the other Dinosaur (the Bears and the Imitator itself are not), so it is chosen as the trigger goes on the stack', () => {
    const g = attacking();
    expect(g.state.stack).toHaveLength(1);
    const [top] = g.state.stack.map((id) => g.state.objects[id]);
    const [target] = top?.stack?.chosenTargets ?? [];
    expect(target).toMatchObject({ kind: 'object' });
    expect(g.find({ name: raptor.name }).map((o) => o.id)).toContain(
      target?.kind === 'object' ? target.id : undefined,
    );
  });

  test('accepted: the Imitator is a 4/3 flying Dinosaur that keeps its name', () => {
    const g = attacking();
    g.passAll();
    g.act(0).accept();
    g.expect.pt(imitator.name, 4, 3);
    g.expect.derived(imitator.name, { keywords: ['flying'], subtypes: ['Dinosaur'] });
    g.expect.invariants();
  });

  test('declined: nothing changes', () => {
    const g = attacking();
    g.passAll();
    g.act(0).decline();
    g.expect.pt(imitator.name, 2, 2);
  });

  test('"it" must be the permanent itself: the same words on a trigger about any creature are not read', () => {
    const other = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Other Imitator',
        typeLine: 'Creature — Dinosaur',
        oracleText:
          'Whenever a creature you control attacks, you may have it become a copy of another target Dinosaur you control, except its name is SYNTHETIC Parsed Other Imitator and it has this ability.',
        power: '2',
        toughness: '2',
      }),
    );
    expect(other.support.status).not.toBe('supported');
  });
});
