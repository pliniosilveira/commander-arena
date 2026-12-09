// Mill, then "You may put a permanent card from among them onto the battlefield" (CR 608.2c, 608.2d, 110.2a). SYNTHETIC siblings of the TMNT Mole Module line.
import { describe, expect, test } from 'vitest';

import { readAll, spellEffect } from './parser-p5-helpers';

const PERMANENT = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'].map(
  (t) => ({ types: [t] }),
);

describe('mill, then put a permanent card from among them onto the battlefield', () => {
  test('is the offered move of the milled cards to the battlefield', () => {
    expect(
      spellEffect(
        'Mill four cards. You may put a permanent card from among them onto the battlefield.',
      ),
    ).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'mill', player: { kind: 'you' }, count: 4 },
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { anyOf: PERMANENT, zone: 'graveyard', controller: 'you' },
            optional: true,
            fromMoved: true,
          },
          to: 'battlefield',
          controller: 'you',
        },
      ],
    });
  });

  test('reads as a triggered ability of a Vehicle, the offer being the move itself', () => {
    const parsed = readAll(
      'Whenever ~ deals combat damage to a player, mill four cards. You may put a permanent card from among them onto the battlefield.',
      'artifact',
      ['Vehicle'],
    );
    expect(JSON.stringify(parsed)).toContain('"fromMoved":true');
    expect(JSON.stringify(parsed)).not.toContain('"optional":true,"effect"');
  });
});
