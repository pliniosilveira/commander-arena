// "Whenever ~ or another nontoken Spirit you control dies or deals combat damage to a player, create a 1/1 white Spirit creature token with flying" (deck support issue 178; CR 603.2c, 700.4,
// 510.2): the lowering gives one ability for each subject and event. The card name is SYNTHETIC; the Oracle text is the real wording of the ability.
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const card = parsed(
  'SYNTHETIC Parsed Revenant',
  'Legendary Creature — Spirit',
  'Whenever ~ or another nontoken Spirit you control dies or deals combat damage to a player, create a 1/1 white Spirit creature token with flying.',
  { manaCost: '{2}{W}{U}', power: '3', toughness: '3', colors: ['W', 'U'] },
);

describe('the lowering', () => {
  test('is four triggered abilities: each subject dying and dealing combat damage to a player', () => {
    const triggers = (card.faces[0]?.abilities ?? []).map((a) =>
      a.kind === 'triggered' ? a.trigger : null,
    );
    expect(triggers).toHaveLength(4);
    const other = { subtypes: ['Spirit'], token: false, other: true, controller: 'you' };
    expect(triggers).toContainEqual({ kind: 'dies', what: { kind: 'this' } });
    expect(triggers).toContainEqual({ kind: 'dies', what: other });
    expect(triggers).toContainEqual({
      kind: 'dealsCombatDamage',
      what: { kind: 'this' },
      to: 'player',
    });
    expect(triggers).toContainEqual({ kind: 'dealsCombatDamage', what: other, to: 'player' });
  });

  test('every ability makes the same token', () => {
    const effects = (card.faces[0]?.abilities ?? []).map((a) =>
      a.kind === 'triggered' ? JSON.stringify(a.effect) : '',
    );
    expect(new Set(effects).size).toBe(1);
    expect(effects[0]).toContain('Spirit');
  });
});
