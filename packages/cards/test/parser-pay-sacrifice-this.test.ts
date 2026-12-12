// Canoptek Wraith: "When this creature deals combat damage to a player, you may pay {3} and sacrifice it. If you do, choose a land you control. Then search your library for up to two
// basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle."
// The engine runs it in packages/engine/test/scenario-xx-may-pay-sacrifice-this.test.ts and scenario-xx-search-same-name.test.ts (CR 701.21a, 201.2, 701.23).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'When ~ deals combat damage to a player, you may pay {3} and sacrifice it. If you do, choose a land you control. Then search your library for up to two basic land cards which have the same name as the chosen land, put them onto the battlefield tapped, then shuffle.';

describe('pay and sacrifice it, then choose a land and search for its name', () => {
  test('lowers to a may-pay of mana and the permanent itself, then a choice and a same-name search', () => {
    const [ability] = readAll(REAL, 'creature', ['Wraith']).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana' }, { kind: 'sacrifice', what: { kind: 'this' } }],
      },
    });
    expect(JSON.stringify(ability)).toContain('"sameNameAs":{"kind":"chosen"');
  });

  test('another number of lands is dropped, never half read (SYNTHETIC)', () => {
    const text = REAL.replace('up to two', 'up to three');
    expect(dropped(text, 'creature', ['Wraith']).text).toBe(text);
  });
});
