// Grip of Phyresis: "Gain control of target Equipment, then create a 0/0 black Phyrexian Germ creature token and attach that Equipment to it." (CR 611.2a, 701.3a, 400.7j), read through
// the whole pipeline. The engine runs the nodes in packages/engine/test/scenario-xx-gain-control-germ-attach.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const line =
  'Gain control of target Equipment, then create a 0/0 black Phyrexian Germ creature token and attach that Equipment to it.';

describe('"Gain control of target Equipment, then create a ... token and attach that Equipment to it."', () => {
  test('the real line of Grip of Phyresis: a permanent gain control, the token, then the target attached to it', () => {
    const { spell } = readAll(line, 'sorcery');
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', subtypes: ['Equipment'] } },
      },
    ]);
    expect(spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
        { kind: 'createToken', count: 1 },
        { kind: 'attach', object: { kind: 'target', id: 't1' }, to: { kind: 'moved' } },
      ],
    });
  });

  test.each([
    // SYNTHETIC near misses: a spell attaches only what an earlier instruction named, and never itself.
    ['Create a 0/0 black Phyrexian Germ creature token and attach that Equipment to it.'],
    ['Attach this to target creature you control.'],
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'sorcery').stoppedAt).toBeDefined();
  });
});
