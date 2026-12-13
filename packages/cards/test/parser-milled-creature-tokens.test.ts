// Necron Monolith: "Whenever this Vehicle attacks, mill three cards. For each creature card milled this way, create a 2/2 black Necron Warrior artifact creature token."
// The count is the engine's thisWay milledCreature (CR 701.17a, 608.2c).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'Eternity Gate — Whenever this Vehicle attacks, mill three cards. For each creature card milled this way, create a 2/2 black Necron Warrior artifact creature token.';

describe('for each creature card milled this way, create a token', () => {
  test('lowers to a mill, then tokens counted by the creature cards milled', () => {
    const [ability] = readAll(REAL.replaceAll('this Vehicle', '~'), 'artifact', [
      'Vehicle',
    ]).abilities;
    expect(JSON.stringify(ability)).toContain('"milledCreature"');
    expect(ability).toMatchObject({ kind: 'triggered', trigger: { kind: 'attacks' } });
  });

  test('a noncreature card milled is dropped, never half read (SYNTHETIC)', () => {
    const text =
      'Whenever ~ attacks, mill three cards. For each artifact card milled this way, create a 2/2 black Necron Warrior artifact creature token.';
    expect(dropped(text, 'artifact', ['Vehicle']).text).toBe(text);
  });
});
