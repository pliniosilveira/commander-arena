// Validation of the nodes of O-Kagachi, Vengeful Kami and Primeval Spawn (issue 166): the condition `triggerPlayerAttackedYouLastTurn` ("if that player attacked you during their last
// turn", CR 508.6, 603.4), the replacement `exileUnlessCastWithMana` (CR 614.1a, 601.2h) and `castFree.totalManaValueAtMost` over the cards an effect before moved (CR 608.2g, 202.3).
// A node the engine reads in one place only is refused elsewhere with a message. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, SUPPORTED_FEATURES, validateCard } from '../src/index';

const probe = (abilities: Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Kagachi Probe',
    manaCost: ['3'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    subtypes: ['Dragon'],
    power: 3,
    toughness: 3,
    oracleText: 'SYNTHETIC: probes the nodes of issue 166.',
    abilities,
  });

const messages = (abilities: Ability[]) => validateCard(probe(abilities)).map((i) => i.message);

describe('the new kinds are supported', () => {
  test('they are in SUPPORTED_FEATURES', () => {
    expect(SUPPORTED_FEATURES.conditionKinds).toContain('triggerPlayerAttackedYouLastTurn');
    expect(SUPPORTED_FEATURES.replacementKinds).toContain('exileUnlessCastWithMana');
  });
});

describe('triggerPlayerAttackedYouLastTurn', () => {
  const damaged = (interveningIf: unknown, trigger: unknown) =>
    ({
      kind: 'triggered',
      trigger,
      interveningIf,
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    }) as unknown as Ability;
  test('is the intervening "if" of a trigger about a player', () => {
    const upkeep = { kind: 'drawn', who: 'opponent' };
    expect(messages([damaged({ kind: 'triggerPlayerAttackedYouLastTurn' }, upkeep)])).toEqual([]);
    expect(
      messages([
        damaged({ kind: 'not', term: { kind: 'triggerPlayerAttackedYouLastTurn' } }, upkeep),
      ]),
    ).toEqual([]);
  });

  test('needs a trigger whose event is about a player', () => {
    const enters = { kind: 'entersBattlefield', what: { kind: 'this' } };
    expect(
      messages([damaged({ kind: 'triggerPlayerAttackedYouLastTurn' }, enters)]).join(),
    ).toContain('needs a trigger whose event is about a player');
  });
});

describe('exileUnlessCastWithMana', () => {
  test('is a valid replacement of the object itself', () => {
    expect(
      messages([{ kind: 'replacement', replacement: { kind: 'exileUnlessCastWithMana' } }]),
    ).toEqual([]);
  });
});
