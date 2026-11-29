// Validation of what the Planar Portal dice group added to the AST (SYNTHETIC probes, no real card text): `rollDie` of two dice and with a modifier, the amount `otherDieResult`, the engine's own
// `pickDieResult`, `moveToZone.beneathTop`, `may` of the continuous effects, the selector `sacrificed` with `byController` and `ChooseSelector.fromSacrificed`.
// CR 706.2 (the result after a modification), CR 706.3 (two dice, one result chosen), CR 401.7 (just beneath the top X cards), CR 608.2d (the controller chooses as it resolves),
// CR 701.21a (the permanents sacrificed in this resolution).
import { describe, expect, test } from 'vitest';
import { type CardDefinition, type Effect, SUPPORTED_FEATURES, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const seq = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });
const YOU = { kind: 'you' } as const;
const gain = (amount: Extract<Effect, { kind: 'gainLife' }>['amount']): Effect => ({
  kind: 'gainLife',
  player: YOU,
  amount,
});

function spell(effect: Effect): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Dice Probe',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: { effect },
  });
}

const messages = (c: CardDefinition) => validateCard(c).map((i) => `${i.path}: ${i.message}`);
const sacrificeEach: Effect = {
  kind: 'sacrifice',
  objects: { kind: 'choose', filter: { types: ['creature'], controller: 'you' } },
  player: { kind: 'eachPlayer' },
};

describe('rollDie of two dice (Reckless Endeavor)', () => {
  test('the amount otherDieResult is valid after it, and dieResult too', () => {
    const card = spell(
      seq(
        { kind: 'rollDie', sides: 12, count: 2 },
        gain({ kind: 'otherDieResult' }),
        gain({ kind: 'dieResult' }),
      ),
    );
    expect(messages(card)).toEqual([]);
  });

  test('otherDieResult needs a roll of two dice before it', () => {
    expect(messages(spell(gain({ kind: 'otherDieResult' })))).not.toEqual([]);
    expect(
      messages(spell(seq({ kind: 'rollDie', sides: 12 }, gain({ kind: 'otherDieResult' })))),
    ).not.toEqual([]);
  });

  test('a count other than 2, and two dice with a modifier, are refused', () => {
    expect(messages(spell({ kind: 'rollDie', sides: 12, count: 3 as unknown as 2 }))).not.toEqual(
      [],
    );
    expect(
      messages(spell({ kind: 'rollDie', sides: 12, count: 2, plus: 1 as unknown as never })),
    ).not.toEqual([]);
  });

  test('pickDieResult is the engine own: a card does not write it', () => {
    expect(
      messages(spell({ kind: 'pickDieResult', pick: 'higher', results: [1, 2] })).join(' '),
    ).toContain('pickDieResult');
  });
});

describe('rollDie with a modifier (Danse Macabre)', () => {
  const sacrificedToughness = {
    kind: 'toughnessOf',
    of: { kind: 'sacrificed', byController: true },
  } as const;

  test('the toughness of the creature the controller sacrificed is a valid modifier after a sacrifice', () => {
    const card = spell(
      seq(sacrificeEach, { kind: 'rollDie', sides: 20, plus: sacrificedToughness }),
    );
    expect(messages(card)).toEqual([]);
  });

  test('without a sacrifice before it the modifier is refused', () => {
    expect(messages(spell({ kind: 'rollDie', sides: 20, plus: sacrificedToughness }))).not.toEqual(
      [],
    );
  });

  test('the result can be above the sides of the die, so a row of the table may name a result over them', () => {
    const row = (value: number): Effect => ({
      kind: 'conditional',
      condition: { kind: 'dieResult', compare: { cmp: 'atLeast', value } },
      effect: gain(1),
    });
    const modified = spell(
      seq(sacrificeEach, { kind: 'rollDie', sides: 20, plus: sacrificedToughness }, row(25)),
    );
    expect(messages(modified)).toEqual([]);
    expect(messages(spell(seq({ kind: 'rollDie', sides: 20 }, row(25))))).not.toEqual([]);
  });

  test('the cards put into graveyards by the sacrifice can be chosen, in any graveyard, none up to a count', () => {
    const back: Effect = {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
        fromSacrificed: true,
        fromAnyGraveyard: true,
        count: 2,
        optional: true,
      },
      to: 'battlefield',
      controller: 'you',
    };
    expect(messages(spell(seq(sacrificeEach, back)))).toEqual([]);
    expect(messages(spell(back))).not.toEqual([]);
  });
});

describe('moveToZone.beneathTop (Underdark Rift)', () => {
  const put = (to: 'library' | 'hand'): Effect => ({
    kind: 'moveToZone',
    objects: { kind: 'target', id: 't' },
    to,
    beneathTop: { kind: 'dieResult' },
  });

  test('is valid for a library, after a roll', () => {
    const card = singleFaceCard({
      name: 'SYNTHETIC Dice Probe',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      spell: {
        targets: [{ id: 't', what: { kind: 'object', filter: { types: ['creature'] } } }],
        effect: seq({ kind: 'rollDie', sides: 10 }, put('library')),
      },
    });
    expect(messages(card)).toEqual([]);
  });

  test('is refused for any other zone', () => {
    const card = singleFaceCard({
      name: 'SYNTHETIC Dice Probe',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      spell: {
        targets: [{ id: 't', what: { kind: 'object', filter: { types: ['creature'] } } }],
        effect: seq({ kind: 'rollDie', sides: 10 }, put('hand')),
      },
    });
    expect(messages(card).join(' ')).toContain('beneathTop');
  });
});

describe('may of continuous effects (Ebony Fly)', () => {
  const become: Effect = {
    kind: 'may',
    effect: seq(
      {
        kind: 'setTypes',
        objects: { kind: 'thisSpell' },
        types: ['creature'],
        additive: true,
        duration: 'untilEndOfTurn',
      },
      {
        kind: 'grantKeyword',
        objects: { kind: 'thisSpell' },
        keyword: { kind: 'flying' },
        duration: 'untilEndOfTurn',
      },
    ),
  };

  test('is valid as a sequence of continuous effects', () => {
    expect(messages(spell(become))).toEqual([]);
  });

  test('another sequence is still refused: "if you do" could not tell what was done', () => {
    expect(messages(spell({ kind: 'may', effect: seq(gain(1), gain(2)) }))).not.toEqual([]);
  });
});

describe('features', () => {
  test('the new kinds are supported', () => {
    expect(SUPPORTED_FEATURES.abilityFeatures).toContain('moveBeneathTop');
    expect(SUPPORTED_FEATURES.abilityFeatures).toContain('chooseAmongSacrificed');
    expect(SUPPORTED_FEATURES.amountKinds).toContain('otherDieResult');
  });
});
