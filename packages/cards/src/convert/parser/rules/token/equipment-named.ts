/**
 * `token.equipment-named`: "a colorless Book Equipment artifact token named Wasteland Survival Guide with \"Equipped creature gets +1/+1 for each quest counter among permanents you
 * control\" and equip {1}" (Moira Brown, Guide Author; CR 111.4, 111.3, 301.5, 702.6a: a token that is an Equipment has the static ability in its quotes, which gives to the creature it
 * is attached to, and an equip ability of its own). One colorless artifact token with the Equipment subtype, the name the effect gives it, the one static ability in quotes (its period is
 * left out in the quotes) and the equip cost as plain mana. The equip cost is kept as a keyword word of the token, "equip {1}". The quotes and the equip may both be left out,
 * the next sentence then saying what the token has. Not read: a color, a count above one, no name, quotes without equip or equip without quotes, an equip cost that is not plain mana,
 * other words after the cost.
 */
import { map, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';

type Bare = Omit<IrToken, 'span' | 'rule'>;

/** The name a token is given: capitalized words that "of", "the" and the like may join. */
const NAME = pattern(/[A-Z][\p{L}'’-]*(?:(?: (?:of|the|de|la|in|on))* [A-Z][\p{L}'’-]*)*/u);

export const TOKEN_EQUIPMENT_NAMED = defineRule<IrToken>({
  id: 'token.equipment-named',
  family: 'token',
  leading: ['a'],
  cites: ['CR 111.3 (Tokens)', 'CR 111.4 (Tokens)', 'CR 301.5 (Artifacts)', 'CR 702.6a (Equip)'],
  examples: [
    'a colorless Book Equipment artifact token named Wasteland Survival Guide with "Equipped creature gets +1/+1 for each quest counter among permanents you control" and equip {1}',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0" and equip {3}',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0." and equip {3}',
    // Nahiri, the Lithomancer: what it has follows in the next sentence.
    'a colorless Equipment artifact token named Stoneforged Blade',
  ],
  rejects: [
    'a red Equipment artifact token named Blade with "Equipped creature gets +2/+0" and equip {3}',
    'two colorless Equipment artifact tokens named Blade with "Equipped creature gets +2/+0" and equip {3}',
    'a colorless Equipment artifact token with "Equipped creature gets +2/+0" and equip {3}',
    'a colorless Equipment artifact token named Blade and equip {3}',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0"',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0" and equip {X}',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0" and equip Pirate {3}',
    'a colorless Book artifact token named Blade with "Equipped creature gets +2/+0" and equip {3}',
    'a colorless Equipment artifact token named Blade with "Equipped creature gets +2/+0" and equip {3} and flying',
  ],
  parse: node<Bare, IrToken>(
    'token.equipment-named',
    map(
      sequence(
        map(
          spanned(pattern(/a colorless /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        satisfy(
          map(pattern(/[A-Z][a-z]+(?: [A-Z][a-z]+)* (?=artifact token named )/), (m) =>
            m[0].trim().split(' '),
          ),
          (subtypes) => subtypes.includes('Equipment'),
        ),
        pattern(/artifact token named /),
        NAME,
        // Without them, the next sentence says what the token has ("It has indestructible, \"...\" and equip {0}.", `effect.it-has-equipment-abilities`).
        optional(
          sequence(
            pattern(/ with /),
            (ctx, pos) =>
              readQuotedAbility(ctx, pos, { mana: false, statics: true, unpunctuated: true }),
            pattern(/ and equip (?=\{)/),
            satisfy(family<IrCost>('cost', { only: ['cost.mana'] }), isPlainMana),
          ),
          null,
        ),
      ),
      ([count, subtypes, , named, own]): Bare => ({
        kind: 'token',
        count,
        colors: [],
        types: ['artifact'],
        subtypes,
        named: named[0],
        ...(own === null ? {} : { abilities: [own[1]], keywords: [`equip ${symbolsOf(own[3])}`] }),
      }),
    ),
    (b) => b,
  ),
});

function isPlainMana(cost: IrCost): boolean {
  return cost.kind === 'mana' && cost.symbols.every((s) => /^(\d+|[WUBRGC])$/u.test(s));
}

function symbolsOf(cost: IrCost): string {
  return cost.kind === 'mana' ? cost.symbols.map((s) => `{${s}}`).join('') : '';
}

export const EQUIPMENT_NAMED_TOKEN_RULES = [TOKEN_EQUIPMENT_NAMED];
