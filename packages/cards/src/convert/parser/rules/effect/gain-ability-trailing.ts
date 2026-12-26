/**
 * Effect rules of the family of Undying Malice: a creature or a group is given a triggered ability for the turn, with the duration at the end of the sentence.
 */
import { fail, literal, type Parser, satisfy, sequence } from '../../combinators';
import type { IrArg, IrDuration, IrNoun } from '../../ir/types';
import { KEYWORD_WORD, keywordWordsOf } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';

const CITES = [
  'CR 611.2a (Continuous Effects)',
  'CR 611.2c (Continuous Effects)',
  'CR 613.1f (Interaction of Continuous Effects)',
  'CR 514.2 (Cleanup Step)',
];

/** One chosen creature: "target creature", "target creature you control". */
const ONE_TARGET_CREATURE = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (n) =>
    n.det === 'target' &&
    !n.plural &&
    !n.upTo &&
    n.count === undefined &&
    n.filter.types?.includes('creature') === true,
);

/** The quote, then " until end of turn": the same grant as the lead form, said in the other order of words. */
const quotedThenDuration =
  (
    rule: string,
    subject: Parser<IrNoun>,
    verb: string,
    kinds: readonly string[],
  ): Parser<Clauses> =>
  (ctx, pos) => {
    const who = subject(ctx, pos);
    if (!who.ok) return who;
    const gain = literal(verb)(ctx, who.pos);
    if (!gain.ok) return gain;
    const quoted = readQuotedAbility(ctx, gain.pos, { mana: false, unpunctuated: true });
    if (!quoted.ok) return quoted;
    if (!kinds.includes(quoted.value.ability.kind)) return fail(ctx, gain.pos);
    const space = literal(' ')(ctx, quoted.pos);
    if (!space.ok) return space;
    const duration = family<IrDuration>('duration')(ctx, space.pos);
    if (!duration.ok) return duration;
    if (duration.value.scope !== 'untilEndOfTurn') return fail(ctx, space.pos);
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            rule,
            'grantAbility',
            { objects: who.value, ability: quoted.value },
            quoted.value.span,
          ),
          duration: duration.value,
        },
      ],
      pos: duration.pos,
    };
  };

/**
 * `effect.gains-triggered-ability-until-end-of-turn`: "target creature gains \"When ~ dies, return it to the battlefield tapped under its owner's control with a +1/+1 counter on it.\" until end of turn"
 * (CR 611.2a, 613.1f, 514.2): `effect.lead-granted-ability` with the duration at the end. One chosen creature is given one triggered ability, which `~` of its own text means the creature itself.
 * Not read: a plural or another subject, an activated or a mana ability, a keyword or a pump with it, another duration, no duration.
 */
export const EFFECT_GAINS_TRIGGERED_ABILITY_UNTIL_END_OF_TURN = defineRule<Clauses>({
  id: 'effect.gains-triggered-ability-until-end-of-turn',
  family: 'effect',
  leading: ['target'],
  cites: CITES,
  examples: [
    'target creature gains "When ~ dies, draw a card." until end of turn',
    'target creature you control gains "When ~ dies, return it to the battlefield tapped under its owner\'s control with a +1/+1 counter on it." until end of turn',
    'target creature gains "Whenever ~ attacks, you gain 1 life" until end of turn',
  ],
  rejects: [
    'target creature gains "When ~ dies, draw a card."',
    'target creature gains "When ~ dies, draw a card." until your next turn',
    'target creature gains "{T}: Draw a card." until end of turn',
    'target creatures gain "When ~ dies, draw a card." until end of turn',
    'target creature gain "When ~ dies, draw a card." until end of turn',
    'target creature gains flying until end of turn',
  ],
  parse: quotedThenDuration(
    'effect.gains-triggered-ability-until-end-of-turn',
    ONE_TARGET_CREATURE,
    ' gains ',
    ['triggered'],
  ),
});

/**
 * `effect.gain-ability-all-until-end-of-turn`: "creatures you control gain \"When ~ dies, draw a card.\" until end of turn" (CR 611.2a, 611.2c, 613.1f, 514.2): `effect.lead-grant-ability-all`
 * with the duration at the end. Which permanents it means is fixed as the effect resolves. Not read: a singular verb, a mana ability, another duration, no duration, a keyword.
 */
export const EFFECT_GAIN_ABILITY_ALL_UNTIL_END_OF_TURN = defineRule<Clauses>({
  id: 'effect.gain-ability-all-until-end-of-turn',
  family: 'effect',
  leading: ['creatures', 'other', 'all', 'each', 'permanents', 'tokens'],
  cites: CITES,
  examples: [
    'creatures you control gain "When ~ dies, draw a card." until end of turn',
    'creatures you control gain "{T}: Destroy target creature." until end of turn',
  ],
  rejects: [
    'creatures you control gain "When ~ dies, draw a card."',
    'creatures you control gains "When ~ dies, draw a card." until end of turn',
    'creatures you control gain "{T}: Add {G}." until end of turn',
    'creatures you control gain "When ~ dies, draw a card." until your next turn',
    'creatures you control gain flying until end of turn',
  ],
  parse: quotedThenDuration(
    'effect.gain-ability-all-until-end-of-turn',
    family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
    ' gain ',
    ['triggered', 'activated'],
  ),
});

/**
 * `effect.lead-gains-keywords-and-quoted`: "Until end of turn, target creature you control with power 4 or greater gains trample and \"Whenever this creature deals combat damage to a
 * player, draw a card.\"" (Herd Heirloom; CR 611.2a, 613.1f, 514.2): the keywords and the triggered ability in one grant, the duration said first. The trailing form is read by the
 * sentence rules already. Not read: another duration or subject, an activated or a mana ability, a pump.
 */
export const EFFECT_LEAD_GAINS_KEYWORDS_AND_QUOTED = defineRule<Clauses>({
  id: 'effect.lead-gains-keywords-and-quoted',
  family: 'effect',
  leading: ['until'],
  cites: CITES,
  examples: [
    'Until end of turn, target creature gains trample and "Whenever ~ deals combat damage to a player, draw a card."',
    'Until end of turn, target creature you control with power 4 or greater gains flying and haste and "When ~ dies, draw a card."',
  ],
  rejects: [
    'Until your next turn, target creature gains trample and "When ~ dies, draw a card."',
    'Until end of turn, target creatures gain trample and "When ~ dies, draw a card."',
    'Until end of turn, target creature gains trample and "{T}: Draw a card."',
    'Until end of turn, target creature gains "When ~ dies, draw a card."',
    'Until end of turn, target creature gains trample',
    'Until end of turn, target creature gets +1/+1 and "When ~ dies, draw a card."',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.lead-gains-keywords-and-quoted';
    const duration = family<IrDuration>('duration')(ctx, pos);
    if (!duration.ok) return duration;
    if (duration.value.scope !== 'untilEndOfTurn') return fail(ctx, pos);
    const head = sequence(
      literal(', '),
      ONE_TARGET_CREATURE,
      literal(' gains '),
    )(ctx, duration.pos);
    if (!head.ok) return head;
    const words = spanned(keywordWordsOf(KEYWORD_WORD))(ctx, head.pos);
    if (!words.ok) return words;
    const and = literal(' and ')(ctx, words.pos);
    if (!and.ok) return and;
    const quoted = readQuotedAbility(ctx, and.pos, { mana: false, unpunctuated: true });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, and.pos);
    const objects = head.value[1];
    const span = words.value.span;
    const keywords = words.value.value.map((name): Clauses[number] => ({
      ...makeClause(
        id,
        'grantKeyword',
        { objects, keyword: { kind: 'keywordName', name, span, rule: id } satisfies IrArg },
        span,
      ),
      duration: duration.value,
      connector: 'and',
    }));
    const granted: Clauses[number] = {
      ...makeClause(id, 'grantAbility', { objects, ability: quoted.value }, quoted.value.span),
      duration: duration.value,
    };
    return { ok: true, value: [...keywords, granted], pos: quoted.pos };
  },
});

export const GAIN_ABILITY_TRAILING_EFFECT_RULES = [
  EFFECT_GAINS_TRIGGERED_ABILITY_UNTIL_END_OF_TURN,
  EFFECT_GAIN_ABILITY_ALL_UNTIL_END_OF_TURN,
  EFFECT_LEAD_GAINS_KEYWORDS_AND_QUOTED,
];
