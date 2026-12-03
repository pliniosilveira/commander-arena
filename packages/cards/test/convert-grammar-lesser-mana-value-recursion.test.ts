// "Whenever this creature dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser
// mana value." (CR 700.4, 603.2c, 603.10a, 608.2h, 202.3): the trigger of the creature itself and of another artifact of the controller, one ability each; the target card has a mana value
// below that of the permanent that died, as it last was. The text of the real card (the golden corpus has it); the name is the card's, so `~` is it.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const NAME = 'Scrap Trawler';
const TEXT =
  'Whenever this creature dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser mana value.';

const abilities = (text: string, typeLine = 'Artifact Creature — Construct') =>
  parsed(NAME, typeLine, text, { manaCost: '{3}', power: '3', toughness: '2' }).faces[0]
    ?.abilities ?? [];

const importText = (text: string, typeLine = 'Artifact Creature — Construct') =>
  parseOnly(
    syntheticCard({
      name: NAME,
      typeLine,
      oracleText: text,
      manaCost: '{3}',
      power: '3',
      toughness: '2',
    }),
  );

describe('the dies-or-another trigger with the lesser mana value return', () => {
  test('is fully supported', () => {
    const imported = importText(TEXT);
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
  });

  test('is two triggered abilities of one body: the death of this creature and of another artifact you control', () => {
    const [own, other, ...rest] = abilities(TEXT);
    expect(rest).toEqual([]);
    expect(own).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
    });
    expect(other).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { types: ['artifact'], other: true, controller: 'you' } },
    });
    expect(JSON.stringify(own).replace(/"trigger":\{[^}]*\}\}/, '')).toBe(
      JSON.stringify(other).replace(/"trigger":\{[^}]*\}\}/, ''),
    );
  });

  test('the target is an artifact card of your graveyard whose mana value is below the one of the permanent that died', () => {
    const [own] = abilities(TEXT);
    if (own?.kind !== 'triggered') throw new Error('no trigger');
    expect(own.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: {
            zone: 'graveyard',
            types: ['artifact'],
            controller: 'you',
            manaValueBelow: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
          },
        },
      },
    ]);
    expect(own.effect).toEqual({
      kind: 'moveToZone',
      objects: { kind: 'target', id: 't1' },
      to: 'hand',
    });
  });

  test('the death alone, with the same return, is read too', () => {
    const [own, ...rest] = abilities(
      'Whenever this creature dies, return to your hand target artifact card in your graveyard with lesser mana value.',
    );
    expect(rest).toEqual([]);
    expect(JSON.stringify(own)).toContain('"manaValueBelow"');
  });

  test('the old wording of the death is read in both places', () => {
    const [own, other] = abilities(
      'Whenever this creature is put into a graveyard from the battlefield or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser mana value.',
    );
    expect(own).toMatchObject({ trigger: { kind: 'dies', what: { kind: 'this' } } });
    expect(other).toMatchObject({ trigger: { kind: 'dies', what: { other: true } } });
  });

  test('another kind of permanent is the same trigger with another filter', () => {
    const [, other] = abilities(
      TEXT.replace('another artifact you control', 'another creature you control'),
    );
    expect(other).toMatchObject({ trigger: { what: { types: ['creature'], other: true } } });
  });
});

describe('what is not read', () => {
  test('"lesser mana value" outside the trigger of a death is refused, not guessed', () => {
    const imported = importText(
      'Whenever this creature attacks, return to your hand target artifact card in your graveyard with lesser mana value.',
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"lesser mana value" in a spell has nothing to compare with', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Recall',
        typeLine: 'Sorcery',
        manaCost: '{1}',
        oracleText:
          'Return to your hand target artifact card in your graveyard with lesser mana value.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"or another artifact" without "another" could be this creature twice: not read', () => {
    const imported = importText(TEXT.replace('another artifact', 'an artifact'));
    expect(imported.support.status).toBe('unsupported');
  });

  test('another event of the second subject is not read', () => {
    const imported = importText(
      TEXT.replace('is put into a graveyard from the battlefield', 'attacks'),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"greater mana value" is not "lesser"', () => {
    const imported = importText(TEXT.replace('lesser', 'greater'));
    expect(imported.support.status).toBe('unsupported');
  });

  test('a card of any graveyard is not "your graveyard"', () => {
    const imported = importText(TEXT.replace('your graveyard', 'a graveyard'));
    expect(imported.support.status).toBe('unsupported');
  });

  test('two cards are not one', () => {
    const imported = importText(TEXT.replace('target artifact card', 'two target artifact cards'));
    expect(imported.support.status).toBe('unsupported');
  });
});
