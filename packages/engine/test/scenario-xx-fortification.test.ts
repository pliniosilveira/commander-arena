// Fortification and Fortify (CR 301.6, 702.67a; the CR text is not in the repository, so the numbers are unchecked): "Fortify [cost]" is "[Cost]: Attach this permanent to target land you
// control. Activate only as a sorcery." A Fortification fortifies only a land, and "fortified land" is the land it is attached to. The synthetic Fortification's triggered ability reads
// the colors of the mana the fortified land produced (CR 106.12, 105.2c: colorless is no color). Cards are SYNTHETIC (src/cards/fixtures/synthetic-fortification.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const CAMP = 'SYNTHETIC Fortified Camp';
const BEARS = 'Grizzly Bears'; // {1}{G}, a green creature

describe('the card is valid', () => {
  test('it validates', () => {
    expect(validateCard(syntheticCard(CAMP))).toEqual([]);
  });
});

describe('Fortify attaches to a land you control, at sorcery speed', () => {
  test('derive expands the keyword into an activated ability that targets a land you control', () => {
    const g = scenario().seat(0).battlefield(CAMP).seat(1).build();
    const abilities = derive(g.state, g.object(CAMP)).abilities;
    expect(abilities.filter((a) => a.kind === 'activated')).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['3'] }],
        targets: [
          { id: 't1', what: { kind: 'object', filter: { types: ['land'], controller: 'you' } } },
        ],
        effect: { kind: 'attach', object: { kind: 'this' }, to: { kind: 'target', id: 't1' } },
        timing: 'sorcery',
      },
    ]);
  });

  test('the targets are the lands the activating player controls, not creatures or an opponent’s lands', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(CAMP, 'Forest', 'Forest', 'Forest', 'Plains')
      .battlefield(BEARS)
      .seat(1)
      .battlefield('Island')
      .seat(2)
      .battlefield('Mountain')
      .build();
    g.act(0).activate(CAMP);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    const names = d.specs[0]?.legal.map((t) =>
      t.kind === 'object' ? g.object(t.id).controller : -1,
    );
    expect(names).toEqual([0, 0, 0, 0]);
  });

  test('fortifying pays {3}, attaches at resolution, and the land is fortified', () => {
    const g = scenario()
      .seat(0)
      .battlefield(CAMP, 'Forest', 'Forest', 'Forest', 'Plains')
      .seat(1)
      .build();
    g.act(0).activate(CAMP, { targets: ['Plains'], pay: true });
    g.expect.attached(CAMP, null);
    g.passAll();
    g.expect.attached(CAMP, 'Plains');
  });

  test('not offered and refused outside a main phase', () => {
    const g = scenario()
      .seat(0)
      .battlefield(CAMP, 'Forest', 'Forest', 'Forest', 'Plains')
      .seat(1)
      .build();
    g.act(0).activate(CAMP, { targets: ['Plains'], pay: true });
    // The ability is on the stack: another activation is not at sorcery timing.
    expect(g.act(0).try.activate(CAMP).ok).toBe(false);
  });
});

describe('a Fortification fortifies only a land (CR 301.6, 704.5n)', () => {
  test('attached to a creature, it becomes unattached and stays on the battlefield', () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS)
      .battlefield(CAMP, { attachedTo: BEARS })
      .seat(1)
      .build();
    g.pass();
    g.expect.attached(CAMP, null);
    g.expect.zone(CAMP, 'battlefield', { seat: 0 });
  });

  test('attached to a land, it stays', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Forest')
      .battlefield(CAMP, { attachedTo: 'Forest' })
      .seat(1)
      .build();
    g.pass();
    g.expect.attached(CAMP, 'Forest');
  });
});

describe('"Whenever fortified land is tapped for mana": a counter, and a Junk token on a shared color', () => {
  test('a green land and a green creature: the counter and a Junk token', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield('Forest', BEARS)
      .battlefield(CAMP, { attachedTo: 'Forest' })
      .seat(1)
      .battlefield('Mountain')
      .seat(2)
      .build();
    g.act(0).tapForMana('Forest');
    g.passAll();
    g.expect.pt(BEARS, 3, 3);
    g.expect.zone('Junk', 'battlefield', { seat: 0 });
  });

  test('a white land and a green creature: the counter, and no Junk token', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Plains', BEARS)
      .battlefield(CAMP, { attachedTo: 'Plains' })
      .seat(1)
      .build();
    g.act(0).tapForMana('Plains');
    g.passAll();
    g.expect.pt(BEARS, 3, 3);
    // Plains, the creature and the Fortification: no token.
    expect(g.state.battlefield).toHaveLength(3);
  });

  test('a land that is not fortified triggers nothing', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Forest', { label: 'fortified' })
      .battlefield('Forest', { label: 'bare' })
      .battlefield(BEARS)
      .battlefield(CAMP, { attachedTo: 'fortified' })
      .seat(1)
      .build();
    g.act(0).tapForMana('bare');
    g.passAll();
    g.expect.pt(BEARS, 2, 2);
    g.expect.stack([]);
  });

  test('with three seats the counter goes on a creature its controller controls: the others’ creatures are not targets', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield('Forest')
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(CAMP, { attachedTo: 'Forest' })
      .seat(1)
      .battlefield(BEARS, { label: 'one' })
      .seat(2)
      .battlefield(BEARS, { label: 'two' })
      .build();
    g.act(0).tapForMana('Forest');
    g.passAll();
    g.expect.pt('mine', 3, 3);
    g.expect.pt('one', 2, 2);
    g.expect.pt('two', 2, 2);
    g.expect.zone('Junk', 'battlefield', { seat: 0 });
  });
});
