/**
 * Replacement rule of the Everyone's Invited deck, group G3 (Moritte of the Frost): "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in
 * addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling." (CR 614.12, 707.2, 707.9a, 707.9b, 205.4a, 122.6: the
 * supertypes of the exception are copiable values; counters are not copied, so they come from the exception, and only a copy that is a creature gets them and the keywords.)
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type {
  IrAbility,
  IrAmount,
  IrClause,
  IrKeywordList,
  IrNoun,
  IrTypeList,
} from '../../ir/types';
import { quantity } from '../amount/index';
import { KEYWORD_WORD, keywordWordsOf } from '../keyword/list';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.enters-as-copy-creature-bonus`: "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a
 * creature, it enters with two additional +1/+1 counters on it and has changeling." The copy lasts for good; the permanents it may copy are those of the phrase, which names whose they
 * are ("you control"). The engine's `entersAsCopy` with `addSupertypes`, `extraCounters` (with a count) and `gainsIfCreature`. Not read: another supertype list, another counter, a
 * count that is not a number word or digits, a keyword that cannot be granted, a missing part of the exception, no end.
 */
/** The keywords a copy may have by exception: those the engine can grant, and changeling (a characteristic-defining ability, CR 702.73a, that a copy has as a copiable value). */
const CHANGELING_WORD = map(pattern(/changeling(?![\p{L}\p{N}])/iu), () => 'changeling');
const COPY_KEYWORD_WORDS = keywordWordsOf(choice(KEYWORD_WORD, CHANGELING_WORD));

export const REPLACEMENT_ENTERS_AS_COPY_CREATURE_BONUS = defineRule<IrAbility>({
  id: 'replacement.enters-as-copy-creature-bonus',
  family: 'replacement',
  leading: ['you'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
    'CR 707.9a (Copying Objects)',
    'CR 707.9b (Copying Objects)',
    'CR 205.4a (Supertypes)',
    'CR 122.6 (Counters)',
  ],
  examples: [
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling.",
    'You may have ~ enter as a copy of a permanent you control, except it’s legendary and snow in addition to its other types and, if it’s a creature, it enters with three additional +1/+1 counters on it and has flying.',
  ],
  rejects: [
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling",
    "You may have ~ enter as a copy of a permanent, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling.",
    "You may have ~ enter as a copy of any permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling.",
    "You may have ~ enter as a copy of a permanent you control, except it's legendary in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling.",
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling.",
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional -1/-1 counters on it and has changeling.",
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has flash.",
    "You may have ~ enter as a copy of a permanent you control, except it's legendary and snow in addition to its other types and, if it's a creature, it enters with two additional +1/+1 counters on it and has changeling. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.enters-as-copy-creature-bonus';
    const head = pattern(/you may have ~ enter as a copy of an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const kind = spanned(map(permanentPhrase(false, false), withoutZone))(ctx, head.pos);
    if (!kind.ok) return kind;
    // "of a permanent" with no owner named is any permanent on the battlefield: another statement.
    if (kind.value.value.controller === undefined) return fail(ctx, pos);
    const tail = sequence(
      pattern(
        /, except it['’]s legendary and snow in addition to its other types and, if it['’]s a creature, it enters with /iu,
      ),
      spanned(quantity),
      literal(' additional +1/+1 counters on it and has '),
      spanned(COPY_KEYWORD_WORDS),
      literal('.'),
    )(ctx, kind.pos);
    if (!tail.ok) return tail;
    const [, count, , keywords] = tail.value;
    if (count.value < 2) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: kind.value.value,
      upTo: false,
      plural: false,
      other: false,
      span: kind.value.span,
      rule: id,
    };
    const addSupertypes: IrTypeList = {
      kind: 'typeList',
      subtypes: [],
      supertypes: ['legendary', 'snow'],
      additive: true,
      span,
      rule: id,
    };
    const creatureCounters: IrAmount = {
      kind: 'number',
      value: count.value,
      span: count.span,
    };
    const creatureGains: IrKeywordList = {
      kind: 'keywordList',
      names: keywords.value,
      span: keywords.span,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersAsCopy',
      args: {
        what,
        duration: { kind: 'flag', value: false, span, rule: id },
        addSupertypes,
        creatureCounters,
        creatureGains,
      },
      optional: true,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: tail.pos };
  },
});

export const ENTERS_AS_COPY_CREATURE_BONUS_RULES = [REPLACEMENT_ENTERS_AS_COPY_CREATURE_BONUS].map(
  quietly,
);
