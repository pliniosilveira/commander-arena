// validateCard for `ChooseSelector.alsoCommand` (Next of Kin, CR 903.8, 408.1): the command zone is added to a choice among the cards of the hand, put onto the battlefield. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const card = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Command Chooser',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities,
  });

const put = (choose: Record<string, unknown>, to: string): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
    effect: { kind: 'moveToZone', objects: { kind: 'choose', ...choose }, to },
  }) as unknown as Ability;

const problems = (ability: Ability) => validateCard(card([ability])).map((i) => i.message);

describe('alsoCommand', () => {
  test('a choice among the cards of the hand and of the command zone, put onto the battlefield, is valid', () => {
    expect(
      validateCard(
        card([
          put(
            { filter: { zone: 'hand', types: ['creature'], controller: 'you' }, alsoCommand: true },
            'battlefield',
          ),
        ]),
      ),
    ).toEqual([]);
  });

  test('another zone, the graveyard added too, or another destination is refused', () => {
    const hand = { zone: 'hand', types: ['creature'], controller: 'you' };
    expect(
      problems(
        put({ filter: { ...hand, zone: 'graveyard' }, alsoCommand: true }, 'battlefield'),
      ).join('|'),
    ).toContain('command zone');
    expect(
      problems(put({ filter: hand, alsoCommand: true, alsoGraveyard: true }, 'battlefield')).join(
        '|',
      ),
    ).toContain('command zone');
    expect(problems(put({ filter: hand, alsoCommand: true }, 'hand')).join('|')).toContain(
      'command zone',
    );
    expect(problems(put({ filter: hand, alsoCommand: false }, 'battlefield')).join('|')).toContain(
      'alsoCommand must be true',
    );
  });
});
