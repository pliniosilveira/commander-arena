// The reference `exiledThisResolution` ("the exiled card" of an ability an effect gives, CR 400.7, 608.2c) and `mayPay.exiling` ("you may pay {1} and exile it", CR 118.3), validated on
// SYNTHETIC cards that carry no text of a real card. The real Timothar, Baron of Bats is read and run in `packages/cards/test/convert-grammar-engine-timothar.test.ts`.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import {
  type Ability,
  type CardDefinition,
  type Effect,
  type FeatureRef,
  isFeatureSupported,
  type ObjectRef,
  validateCard,
} from '../src/index';

const creature = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 3,
    toughness: 3,
    oracleText: 'SYNTHETIC test card.',
    abilities,
  });

const issues = (card: CardDefinition) => validateCard(card).map((i) => `${i.path}: ${i.message}`);

const returnIt = (ref: ObjectRef): Effect => ({
  kind: 'moveToZone',
  objects: ref,
  to: 'battlefield',
  tapped: true,
});

/** "When this enters, create a Bat. It gains 'When this deals combat damage to a player, return the exiled card to the battlefield tapped.'" */
const gives = (ref: ObjectRef): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
      {
        kind: 'grantAbility',
        objects: { kind: 'moved' },
        duration: 'permanent',
        abilities: [
          {
            kind: 'triggered',
            trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
            effect: returnIt(ref),
          },
        ],
      },
    ],
  },
});

describe('exiledThisResolution', () => {
  test('is a known, supported selector and ability feature', () => {
    const features: FeatureRef[] = ['selector:exiledThisResolution', 'ability:mayPayExiling'];
    for (const f of features) expect(isFeatureSupported(f), f).toBe(true);
  });

  test('is valid in the abilities an effect grantAbility gives', () => {
    expect(issues(creature('SYNTHETIC Giver', [gives({ kind: 'exiledThisResolution' })]))).toEqual(
      [],
    );
  });

  test('the engine names the card: a card that writes ids is refused', () => {
    const card = creature('SYNTHETIC Ids', [gives({ kind: 'exiledThisResolution', ids: ['o1'] })]);
    expect(issues(card).join('\n')).toContain('the engine names the exiled card');
  });

  test('is refused outside a granted ability', () => {
    const card = creature('SYNTHETIC Loose', [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: returnIt({ kind: 'exiledThisResolution' }),
      },
    ]);
    expect(issues(card).join('\n')).toContain('only valid in the abilities an effect grantAbility');
  });
});
