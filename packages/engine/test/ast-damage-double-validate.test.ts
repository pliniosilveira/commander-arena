// What `validateCard` allows of the replacement `damageDouble` (CR 614.1a, 120.2b, 701.10g): "a source you control" with the opponents as recipients (Twinflame Tyrant, Solphim, Mayhem
// Dominus), `noncombatOnly` (Solphim) and `factor` 3 (Fiery Emancipation). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Replacement, validateCard } from '../src/index';

const withReplacement = (replacement: unknown) =>
  singleFace({
    name: 'SYNTHETIC Test Doubler',
    manaCost: ['2'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities: [{ kind: 'replacement', replacement: replacement as Replacement }],
  });

const messages = (replacement: unknown) =>
  validateCard(withReplacement(replacement))
    .map((i) => i.message)
    .join(' | ');

describe('damageDouble', () => {
  test('the sources of the controller, to the opponents or their permanents, noncombat only', () => {
    expect(
      messages({
        kind: 'damageDouble',
        sources: { controller: 'you' },
        recipients: 'opponents',
        noncombatOnly: true,
      }),
    ).toBe('');
    expect(
      messages({
        kind: 'damageDouble',
        sources: { controller: 'you' },
        recipients: 'opponentPlayers',
      }),
    ).toBe('');
  });

  test('triple is factor 3; no other factor is read', () => {
    expect(messages({ kind: 'damageDouble', sources: { controller: 'you' }, factor: 3 })).toBe('');
    expect(messages({ kind: 'damageDouble', sources: { controller: 'you' }, factor: 2 })).toMatch(
      /factor/,
    );
    expect(messages({ kind: 'damageDouble', sources: { controller: 'you' }, factor: 4 })).toMatch(
      /factor/,
    );
  });

  test('noncombatOnly is true when present', () => {
    expect(
      messages({ kind: 'damageDouble', sources: { controller: 'you' }, noncombatOnly: false }),
    ).toMatch(/noncombatOnly/);
  });

  test("another player's sources, or a controller with the chosen players, are refused", () => {
    expect(
      messages({
        kind: 'damageDouble',
        sources: { controller: 'opponent' },
        recipients: 'opponents',
      }),
    ).toMatch(/controller/);
    expect(
      messages({
        kind: 'damageDouble',
        sources: { controller: 'you' },
        recipients: 'chosenPlayer',
      }),
    ).toMatch(/controller/);
  });
});
