/**
 * Static rule of the Maestros Massacre deck (Anhelo, the Painter): "The first instant or sorcery spell you cast each turn has casualty 2." (CR 702.153a, 601.2a, 601.2i, 613.1f, 604.2).
 */
import { pattern } from '../../combinators';
import type { IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'static.first-spell-has-casualty';

/** The card types the spell may have, as the engine reads them: "instant or sorcery" is two members of a choice, any other word one type. */
function typesOf(words: string): readonly IrFilter[] {
  return words.split(' or ').map((type): IrFilter => ({ types: [type], raw: type }));
}

/**
 * `static.first-spell-has-casualty`: a static ability of a permanent that gives casualty N (CR 702.153a) to the first spell of one of the card types its controller casts each turn
 * (CR 601.2i: no other spell of those types was cast before it this turn; a copy is not cast, CR 707.10). The engine's `grantKeywordToSpells` with `casualty` and the filter with
 * `firstOfTypeThisTurn`. Not read: another keyword, "spells" in the plural, no card type ("the first spell" has nothing before it), another caster, "each turn" missing, a number that is not a
 * positive whole number in digits, more after the sentence.
 */
export const STATIC_FIRST_SPELL_HAS_CASUALTY = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['The', 'the'],
  cites: [
    'CR 702.153a (Casualty)',
    'CR 601.2i (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 604.2 (Handling Static Abilities)',
  ],
  examples: [
    'The first instant or sorcery spell you cast each turn has casualty 2.',
    'The first creature spell you cast each turn has casualty 1.',
    'The first sorcery spell you cast each turn has casualty 3.',
    'The first nonlegendary artifact spell you cast each turn has casualty 2.',
  ],
  rejects: [
    'The first instant or sorcery spell you cast each turn has casualty 2',
    'The first instant or sorcery spell you cast each turn has casualty.',
    'The first instant or sorcery spell you cast each turn has casualty 0.',
    'The first instant or sorcery spell you cast each turn has casualty X.',
    'The first instant or sorcery spell you cast each turn has cascade.',
    'The first instant or sorcery spells you cast each turn have casualty 2.',
    'The first spell you cast each turn has casualty 2.',
    'The first instant or sorcery spell your opponents cast each turn has casualty 2.',
    'The first instant or sorcery spell you cast has casualty 2.',
    'The first instant or sorcery spell you cast each turn has casualty 2 and flying.',
    'The second instant or sorcery spell you cast each turn has casualty 2.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /[Tt]he first (nonlegendary artifact|instant or sorcery|creature|artifact|enchantment|instant|sorcery|planeswalker) spell you cast each turn has casualty ([1-9]\d*)\./u,
    )(ctx, pos);
    if (!r.ok) return r;
    const words = r.value[1] ?? '';
    const count = Number(r.value[2]);
    const nonlegendary = words.startsWith('nonlegendary ');
    const members = typesOf(words.replace('nonlegendary ', ''));
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        controller: 'you',
        ...(members.length > 1 ? { anyOf: members } : { types: members[0]?.types ?? [] }),
        ...(nonlegendary ? { notSupertypes: ['legendary'] } : {}),
        firstOfTypeThisTurn: true,
        raw: ctx.text.slice(
          pos,
          pos + 'The first '.length + words.length + ' spell you cast each turn'.length,
        ),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'spellKeyword', keyword: 'casualty', count }],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const CASUALTY_SPELL_GRANT_STATIC_RULES = [STATIC_FIRST_SPELL_HAS_CASUALTY];
