// A static ability that reads the face-down status and "As ~ enters, turn all other nontoken creatures face down." (CR 708.2, 614.12, 708.2a; Secret Plans, Ixidron): read by the existing
// static and count rules (the validator now lets a static subject and a count it reads name `facing`) and by `replacement.as-enters-turn-face-down`, lowered to the engine's
// `asEntersTurnFaceDown`. The engine runs them in packages/engine/test/scenario-xx-face-down-statics.test.ts.
import { validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const WEAVER = parsed(
  'SYNTHETIC Parsed Weaver',
  'Creature — Illusion',
  "As ~ enters, turn all other nontoken creatures face down.\n~'s power and toughness are each equal to the number of face-down creatures on the battlefield.",
  { manaCost: '{3}{U}{U}', colors: ['U'], power: '*', toughness: '*' },
);
const SECRET_PLANS = parsed(
  'SYNTHETIC Parsed Plans',
  'Enchantment',
  'Face-down creatures you control get +0/+1.\nWhenever a permanent you control is turned face up, draw a card.',
  { manaCost: '{G}{U}', colors: ['G', 'U'] },
);

const FACE_DOWN_CREATURES = { types: ['creature'], facing: 'down' };

describe('"Face-down creatures you control get +0/+1."', () => {
  test('a static modifyPt whose subject is the face-down creatures you control (Secret Plans)', () => {
    const face = readAll('Face-down creatures you control get +0/+1.', 'enchantment');
    expect(face.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'filter', filter: { ...FACE_DOWN_CREATURES, controller: 'you' } },
          power: 0,
          toughness: 1,
        },
      },
    ]);
  });

  test('the card with its second ability is valid for the engine', () => {
    expect(validateCard(SECRET_PLANS)).toEqual([]);
  });

  test('"Face-up" is read the same way', () => {
    const face = readAll('Face-up creatures you control get +1/+1.', 'enchantment');
    expect(face.abilities).toMatchObject([
      {
        kind: 'static',
        static: { subject: { filter: { types: ['creature'], facing: 'up', controller: 'you' } } },
      },
    ]);
  });
});

describe('"~\'s power and toughness are each equal to the number of face-down creatures on the battlefield."', () => {
  test('a characteristic-defining ability that counts the face-down creatures of every player (Ixidron)', () => {
    const face = readAll(
      "~'s power and toughness are each equal to the number of face-down creatures on the battlefield.",
      'creature',
    );
    const count = { kind: 'countOf', filter: FACE_DOWN_CREATURES };
    expect(face.abilities).toEqual([
      { kind: 'static', static: { kind: 'characteristicPt', power: count, toughness: count } },
    ]);
  });
});

describe('"As ~ enters, turn all other nontoken creatures face down."', () => {
  const TEXT = 'As ~ enters, turn all other nontoken creatures face down.';

  test("the engine's asEntersTurnFaceDown with the creatures that are not tokens (Ixidron)", () => {
    const face = readAll(TEXT, 'creature');
    expect(face.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'asEntersTurnFaceDown',
          filter: { types: ['creature'], token: false },
        },
      },
    ]);
  });

  test('the older "enters the battlefield" wording and every creature are read as well', () => {
    expect(
      readAll('As ~ enters the battlefield, turn all other creatures face down.', 'creature')
        .abilities,
    ).toEqual([
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersTurnFaceDown', filter: { types: ['creature'] } },
      },
    ]);
  });

  test('a card that has both abilities is valid for the engine', () => {
    const face = readAll(
      `${TEXT}\n~'s power and toughness are each equal to the number of face-down creatures on the battlefield.`,
      'creature',
    );
    expect(face.abilities).toHaveLength(2);
    expect(validateCard(WEAVER)).toEqual([]);
  });

  test('a variation the engine does not run is dropped as a whole, never half read', () => {
    for (const text of [
      'As ~ enters, turn all other nontoken creatures you control face down.',
      'As ~ enters, you may turn all other nontoken creatures face down.',
      'As ~ enters, turn target nontoken creature face down.',
      'As ~ enters, turn all other nontoken creatures face up.',
    ]) {
      expect(read(text, 'creature').abilities, text).toEqual([]);
      expect(dropped(text, 'creature').text, text).toBeTruthy();
    }
  });

  test('without the engine feature the line is dropped and names it', () => {
    const first = withoutFeature('replacement:asEntersTurnFaceDown', TEXT);
    expect(JSON.stringify(first)).toContain('asEntersTurnFaceDown');
  });
});
