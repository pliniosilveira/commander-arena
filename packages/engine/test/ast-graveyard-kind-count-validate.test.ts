// Validation of the `cardsInGraveyard` condition with a `filter` (Tomb Tyrant; CR 404.1, 205.3m, 613.8): a kind of card counted in the controller's graveyard is accepted as an
// activation's "only if", and refused where it would be read by a layer, with an opponent's graveyard or with a zone of its own, never half run.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

const NAME = 'SYNTHETIC Rivendell Warden';
const ZOMBIES = { types: ['creature'], subtypes: ['Zombie'] };
const AT_LEAST_THREE = { cmp: 'atLeast', value: 3 };

function withAbility(ability: unknown): CardDefinition {
  const card = syntheticCard(NAME);
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, abilities: [ability] }] } as never;
}

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

const activated = (condition: unknown) => ({
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  activateOnlyIf: condition,
});

describe('cardsInGraveyard with a filter', () => {
  test('is valid as the "only if" of an activated ability', () => {
    const condition = { kind: 'cardsInGraveyard', compare: AT_LEAST_THREE, filter: ZOMBIES };
    expect(messages(withAbility(activated(condition)))).toEqual([]);
  });

  test('is valid inside "and" with the controller\'s turn', () => {
    const condition = {
      kind: 'and',
      terms: [
        { kind: 'yourTurn' },
        { kind: 'cardsInGraveyard', compare: AT_LEAST_THREE, filter: ZOMBIES },
      ],
    };
    expect(messages(withAbility(activated(condition)))).toEqual([]);
  });

  test("is refused with an opponent's graveyard", () => {
    const condition = {
      kind: 'cardsInGraveyard',
      compare: AT_LEAST_THREE,
      filter: ZOMBIES,
      player: 'anOpponent',
    };
    expect(messages(withAbility(activated(condition))).join('\n')).toContain('not with player');
  });

  test('is refused with a zone or a controller of its own', () => {
    for (const key of ['zone', 'controller'] as const) {
      const filter = { ...ZOMBIES, [key]: key === 'zone' ? 'graveyard' : 'you' };
      const condition = { kind: 'cardsInGraveyard', compare: AT_LEAST_THREE, filter };
      expect(messages(withAbility(activated(condition))).join('\n')).toContain(
        `the cards counted are in the graveyard: no ${key}`,
      );
    }
  });

  test('is refused as the "as long as" of a static ability, which no layer may make read characteristics (CR 613.8)', () => {
    const ability = {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'this' }, power: 1, toughness: 1 },
      condition: { kind: 'cardsInGraveyard', compare: AT_LEAST_THREE, filter: ZOMBIES },
    };
    expect(messages(withAbility(ability)).join('\n')).toContain('not a kind of card');
  });
});
