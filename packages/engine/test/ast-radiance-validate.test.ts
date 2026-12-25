// Validation of the nodes of the Heavenly Inferno group C (CR 105.1, 508.4, 608.2c): `each.sharingColorWith`, `chooseRandomFromGraveyard.player` and `enterAttacking.attacked`: what is
// accepted, and what is refused with a message, never half run.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

const NAME = 'SYNTHETIC Rivendell Warden';
function withAbility(ability: unknown): CardDefinition {
  const card = syntheticCard(NAME);
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
}
const messages = (ability: unknown) =>
  validateCard(withAbility(ability))
    .map((i) => i.message)
    .join(' | ');

const creature = { zone: 'battlefield', types: ['creature'] };
const target = { kind: 'target', id: 't' };
const activated = (targets: unknown, effect: unknown) => ({
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  targets,
  effect,
});
const attacks = (effect: unknown, at?: string) => ({
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' }, ...(at === undefined ? {} : { at }) },
  effect,
});

describe('each.sharingColorWith (radiance)', () => {
  const damage = (sharingColorWith: unknown) =>
    activated([{ id: 't', what: { kind: 'object', filter: creature } }], {
      kind: 'dealDamage',
      amount: 1,
      to: { kind: 'each', filter: creature, sharingColorWith, plus: target },
    });

  test('a target is accepted', () => {
    expect(messages(damage(target))).toBe('');
  });

  test('a target the ability does not have is refused', () => {
    expect(messages(damage({ kind: 'target', id: 'x' }))).not.toBe('');
  });
});

describe('chooseRandomFromGraveyard.player', () => {
  const pick = (player: unknown) =>
    activated([{ id: 't', what: { kind: 'player', filter: 'opponent' } }], {
      kind: 'chooseRandomFromGraveyard',
      count: 1,
      player,
    });

  test('a target player is accepted', () => {
    expect(messages(pick(target))).toBe('');
  });

  test('another selector is refused', () => {
    expect(messages(pick({ kind: 'eachOpponent' }))).toContain('target player');
  });
});

describe('enterAttacking.attacked', () => {
  const enter = (extra: object) => ({
    kind: 'sequence',
    effects: [
      {
        kind: 'moveToZone',
        objects: { kind: 'choose', filter: { zone: 'hand', controller: 'you' } },
        to: 'battlefield',
      },
      { kind: 'enterAttacking', objects: { kind: 'moved' }, ...extra },
    ],
  });
  const named = { attacked: 'triggerAttackedPlayer' };

  test('in a trigger about one attacked opponent it is accepted', () => {
    expect(messages(attacks(enter(named), 'opponent'))).toBe('');
  });

  test.each([
    ['an attack on anyone', attacks(enter(named))],
    ['another word', attacks(enter({ attacked: 'you' }), 'opponent')],
    [
      'with the choice of a planeswalker',
      attacks(enter({ ...named, thatPlayerOrTheirPlaneswalkers: true }), 'opponent'),
    ],
  ])('%s is refused', (_label, ability) => {
    expect(messages(ability)).not.toBe('');
  });
});
