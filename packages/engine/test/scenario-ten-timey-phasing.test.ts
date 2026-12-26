// CR 702.26d, 610.3: a permanent that holds others "until it leaves the battlefield" has not left when it phases out, so they stay out (Out of Time's ruling).
import { describe, expect, test } from 'vitest';
import { phaseOut, releasePhasedOut } from '../src/rules/phasing';
import { scenario } from '../src/testing';

const table = () =>
  scenario({ seats: 3 })
    .seat(0)
    .battlefield('Grizzly Bears', { label: 'holder' })
    .seat(1)
    .battlefield('Grizzly Bears', { label: 'held' })
    .build();

describe('phasing until a permanent leaves', () => {
  test('a holder that phases out keeps what it holds phased out', () => {
    const g = table();
    const holder = g.id('holder');
    const held = g.id('held');
    const out = phaseOut(g.state, [held], { source: holder, tapped: false });
    const both = phaseOut(out, [holder]);
    expect(releasePhasedOut(both)).toBeNull();
    expect(both.objects[held]?.zone).toBe('phased');
  });

  test('once the holder is gone from the battlefield they return', () => {
    const g = table();
    const held = g.id('held');
    const out = phaseOut(g.state, [held], { source: g.id('holder'), tapped: false });
    const gone = {
      ...out,
      battlefield: out.battlefield.filter((id) => id !== g.id('holder')),
      objects: {
        ...out.objects,
        [g.id('holder')]: { ...g.object('holder'), zone: 'graveyard' as const },
      },
    };
    expect(releasePhasedOut(gone)?.objects[held]?.zone).toBe('battlefield');
  });
});
