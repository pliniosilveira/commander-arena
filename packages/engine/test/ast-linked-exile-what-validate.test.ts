// `playFromLinkedExile` with `what` and `onceEachTurn` (Hedonist's Trove; CR 305.1, 601.2a): a permission for the lands or for the spells among the cards a permanent exiled, one spell a turn
// for the spells only. The cards are inline and SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const card = (permission: Record<string, unknown>) =>
  singleFace({
    name: 'SYNTHETIC Linked Permission',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'SYNTHETIC: when this enters, exile all cards from target opponent’s graveyard. A permission.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
        effect: {
          kind: 'exile',
          objects: {
            kind: 'each',
            filter: { zone: 'graveyard', owner: { kind: 'target', id: 't1' } },
          },
          linked: true,
        },
      },
      { kind: 'static', static: { kind: 'playFromLinkedExile', ...permission } as never },
    ],
  });

describe('playFromLinkedExile: what and onceEachTurn', () => {
  test.each([
    [{ what: 'lands' }],
    [{ what: 'spells' }],
    [{ what: 'spells', onceEachTurn: true }],
    [{}],
  ])('valid: %j', (permission) => {
    expect(validateCard(card(permission))).toEqual([]);
  });

  test.each([
    [{ what: 'cards' }, 'what must be'],
    [{ onceEachTurn: true }, 'what is spells'],
    [{ what: 'lands', onceEachTurn: true }, 'what is spells'],
    [{ what: 'spells', onceEachTurn: false }, 'onceEachTurn must be true'],
    [{ what: 'spells', turnPlayer: {} }, 'not read with turnPlayer'],
  ])('refused: %j', (permission, message) => {
    expect(JSON.stringify(validateCard(card(permission)))).toContain(message);
  });
});
