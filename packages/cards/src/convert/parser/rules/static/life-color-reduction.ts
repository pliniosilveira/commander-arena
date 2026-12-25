/**
 * The Defiler cycle's optional additional cost of life (CR 118.8, 118.8b, 601.2b, 601.2f): "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U}
 * less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay."
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { spellSubject, statement } from './cost';

const COLOR_WORDS: Readonly<Record<'W' | 'U' | 'B' | 'R' | 'G', string>> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
};

/**
 * `static.pay-life-color-reduction`: "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect
 * reduces only the amount of blue mana you pay." (the Defiler cycle; CR 118.8, 118.8b: an optional additional cost another effect applies to a spell; CR 601.2b: announced as it is cast;
 * CR 601.2f, 118.7: the reduction is part of the total cost). A static ability of a permanent that gives the spells its controller casts an optional cost of life, and takes the colored
 * mana off those it was paid for: the engine's `payLifeColorReduction`. The spells are those a cost reduction reads ("blue permanent spells"); the reduction is one or more symbols of
 * different colors, and the last sentence names their one color ("blue") or says "colored". Not read: generic mana in the reduction, "more", a sentence that names another color, a
 * reduction without the last sentence (CR 118.7b and 118.7c would then turn it into generic mana), "you may pay X life", a condition other than "if you paid life this way".
 */
export const STATIC_PAY_LIFE_COLOR_REDUCTION = defineRule<IrStatic>({
  id: 'static.pay-life-color-reduction',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 118.8 (Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 601.2f (Casting Spells)',
    'CR 118.7 (Costs)',
  ],
  examples: [
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast white permanent spells, you may pay 2 life. Those spells cost {W} less to cast if you paid life this way. This effect reduces only the amount of white mana you pay.',
    'As an additional cost to cast black permanent spells, you may pay 2 life. Those spells cost {B} less to cast if you paid life this way. This effect reduces only the amount of black mana you pay.',
    'As an additional cost to cast red permanent spells, you may pay 2 life. Those spells cost {R} less to cast if you paid life this way. This effect reduces only the amount of red mana you pay.',
    'As an additional cost to cast green permanent spells, you may pay 2 life. Those spells cost {G} less to cast if you paid life this way. This effect reduces only the amount of green mana you pay.',
  ],
  rejects: [
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of red mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {1} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {1}{U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} more to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay X life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue artifact permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay.',
    'As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay',
  ],
  parse: (ctx, pos) => {
    const id = 'static.pay-life-color-reduction';
    const head = sequence(
      literal('as an additional cost to cast '),
      spanned(spellSubject(undefined, { permanentWord: true })),
      literal(', you may pay '),
      pattern(/([1-9]\d*) life\. Those spells cost /iu),
      pattern(/((?:\{[WUBRG]\})+) less to cast if you paid life this way\. /iu),
      pattern(
        /This effect reduces only the amount of (white|blue|black|red|green|colored) mana you pay\./iu,
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subjectRead, , lifeMatch, symbolsMatch, onlyMatch] = head.value;
    const colors = [...(symbolsMatch[1] ?? '').matchAll(/\{([WUBRG])\}/giu)].map(
      (m) => (m[1] ?? '').toUpperCase() as 'W' | 'U' | 'B' | 'R' | 'G',
    );
    if (new Set(colors).size !== colors.length) return fail(ctx, pos);
    // "the amount of blue mana": the one color of the reduction; "colored": any colors.
    const only = (onlyMatch[1] ?? '').toLowerCase();
    if (only !== 'colored' && (colors.length !== 1 || COLOR_WORDS[colors[0] ?? 'W'] !== only)) {
      return fail(ctx, pos);
    }
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      // CR 601.2b: the caster announces the additional cost, so the permanent gives it to the spells its controller casts.
      filter: { ...subjectRead.value, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: subjectRead.span,
      rule: id,
    };
    const effect = {
      kind: 'costReduction' as const,
      amount: { kind: 'number' as const, value: 0, span: subjectRead.span },
      colors,
      payLife: Number(lifeMatch[1]),
    };
    return { ok: true, value: statement(id, subject, effect, pos, head.pos), pos: head.pos };
  },
});

/**
 * `static.pay-any-mana-counters`: "As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1
 * counters on it." (Chorus of the Conclave; CR 118.8, 118.8b, 601.2b, 614.1c). The optional cost is given to the spells the controller casts, which a cost reduction reads as
 * "creature spells": the engine's `payAnyManaForCounters`. Not read: another counter, a fixed or bounded amount, a type of mana, no second sentence, "other creature spells".
 */
export const STATIC_PAY_ANY_MANA_COUNTERS = defineRule<IrStatic>({
  id: 'static.pay-any-mana-counters',
  family: 'static',
  leading: ['as'],
  cites: ['CR 118.8 (Costs)', 'CR 601.2b (Casting Spells)', 'CR 614.1c (Replacement Effects)'],
  examples: [
    'As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it.',
  ],
  rejects: [
    'As an additional cost to cast creature spells, you may pay any amount of mana.',
    'As an additional cost to cast creature spells, you may pay any amount of {G}. If you do, that creature enters with that many additional +1/+1 counters on it.',
    'As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many additional charge counters on it.',
    'As an additional cost to cast creature spells, you may pay any amount of mana. If you do, that creature enters with that many +1/+1 counters on it.',
    'As an additional cost to cast creature spells, pay any amount of mana. If you do, that creature enters with that many additional +1/+1 counters on it.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.pay-any-mana-counters';
    const head = sequence(
      literal('as an additional cost to cast '),
      spanned(spellSubject()),
      pattern(
        /, you may pay any amount of mana\. If you do, that creature enters with that many additional \+1\/\+1 counters on it\./iu,
      ),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, subjectRead] = head.value;
    // Only creature spells: "that creature" names what the spell becomes.
    if (
      subjectRead.value.types?.length !== 1 ||
      subjectRead.value.types[0] !== 'creature' ||
      Object.keys(subjectRead.value).some((k) => k !== 'types' && k !== 'raw')
    ) {
      return fail(ctx, pos);
    }
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...subjectRead.value, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span: subjectRead.span,
      rule: id,
    };
    const effect = { kind: 'payAnyManaForCounters' as const };
    return { ok: true, value: statement(id, subject, effect, pos, head.pos), pos: head.pos };
  },
});

export const LIFE_COLOR_REDUCTION_STATIC_RULES = [
  STATIC_PAY_LIFE_COLOR_REDUCTION,
  STATIC_PAY_ANY_MANA_COUNTERS,
];
