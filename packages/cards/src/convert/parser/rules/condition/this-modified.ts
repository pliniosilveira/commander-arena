/**
 * Conditions about what is on the permanent itself, read after "as long as" of a static ability (Orochi Merge-Keeper, Kosei, Penitent Warlord; CR 700.9, 303.4, 301.5, 122.1,
 * 611.3a): "~ is modified", and a list of "enchanted", "equipped" and "has a counter on it".
 */
import { fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.this-modified`: "~ is modified" (CR 700.9: a permanent is modified if it has a counter on it, is equipped, or is enchanted by an Aura its controller controls). The
 * permanent the ability is on. The engine's `thisMatches` with `modified`, read where the condition is read. Not read: another permanent ("target creature is modified"), "it is
 * modified" (what "it" is has no antecedent here), a negative ("isn't modified") and "becomes modified" (an event, not a state).
 */
export const CONDITION_THIS_MODIFIED = defineRule<IrCondition>({
  id: 'condition.this-modified',
  family: 'condition',
  leading: ['~'],
  cites: ['CR 700.9 (Modified)', 'CR 611.3a (Continuous Effects)'],
  examples: ['~ is modified'],
  rejects: [
    '~ is modified.',
    "~ isn't modified",
    '~ is not modified',
    '~ becomes modified',
    'it is modified',
    'target creature is modified',
    '~ is modified and',
    '~ is modified creature',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`~ is modified${BOUNDARY}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisMatches', filter: { modified: true, raw: 'modified' }, who: 'self' },
        span: { start: pos, end: r.pos },
        rule: 'condition.this-modified',
      },
      pos: r.pos,
    };
  },
});

type SelfState = 'enchanted' | 'equipped' | 'counter';

const STATE_WORDS: Parser<SelfState> = (ctx, pos) => {
  const r = pattern(/(enchanted(?! by)|equipped(?! with)|has an? counter on it)(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  const word = (r.value[1] ?? '').toLowerCase();
  const state: SelfState = word.startsWith('enchanted')
    ? 'enchanted'
    : word.startsWith('equipped')
      ? 'equipped'
      : 'counter';
  return { ok: true, value: state, pos: r.pos };
};

/** One state of the permanent as a condition: an Aura on it, an Equipment on it, or a counter of any kind on it. */
function stateCondition(
  state: SelfState,
  span: { start: number; end: number },
  rule = 'condition.this-enchanted-equipped-counter',
): IrCondition {
  if (state === 'counter') {
    return {
      kind: 'condition',
      test: { kind: 'thisMatches', filter: { hasCounter: true, raw: 'a counter' }, who: 'self' },
      span,
      rule,
    };
  }
  const subtype = state === 'enchanted' ? 'Aura' : 'Equipment';
  return {
    kind: 'condition',
    test: {
      kind: 'attachedCount',
      attachment: { subtypes: [subtype], raw: subtype },
      compare: { cmp: 'atLeast', value: 1 },
    },
    span,
    rule,
  };
}

/**
 * `condition.this-enchanted-equipped-counter`: "~ is equipped", "~ is enchanted, equipped, and has a counter on it", "~ is enchanted and equipped" (CR 303.4, 301.5, 122.1: a permanent is enchanted
 * when an Aura is attached to it, equipped when an Equipment is, and has a counter when at least one of any kind is on it; the Auras and Equipment of any controller count). One "equipped", or two or three
 * of the states, each once, in the order the words give them, all of which must hold: the engine's `and` of `attachedCount` (the Auras, the Equipment) and `thisMatches` with `hasCounter`.
 * Not read: "enchanted" or a counter alone ("~ is enchanted by exactly one Aura" is its own rule, "~ is equipped with"), a state twice, "or", another permanent ("enchanted creature is equipped") and "it".
 */
export const CONDITION_THIS_ENCHANTED_EQUIPPED_COUNTER = defineRule<IrCondition>({
  id: 'condition.this-enchanted-equipped-counter',
  family: 'condition',
  leading: ['~'],
  cites: [
    'CR 303.4 (Auras)',
    'CR 301.5 (Equipment)',
    'CR 122.1 (Counters)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    '~ is enchanted, equipped, and has a counter on it',
    '~ is enchanted and equipped',
    '~ is equipped and has a counter on it',
    '~ is enchanted and has a counter on it',
    '~ is equipped',
  ],
  rejects: [
    '~ is enchanted, equipped, and has a counter on it.',
    '~ is enchanted',
    '~ is enchanted by exactly one Aura',
    '~ is enchanted and enchanted',
    '~ is enchanted, equipped, or has a counter on it',
    '~ is enchanted, equipped, and has a counter',
    '~ is enchanted, equipped, and has a +1/+1 counter on it',
    'it is enchanted and equipped',
    'enchanted creature is equipped and has a counter on it',
    '~ is enchanted, equipped, and',
  ],
  parse: (ctx, pos) => {
    const lead = literal('~ is ')(ctx, pos);
    if (!lead.ok) return lead;
    const states: SelfState[] = [];
    let at = lead.pos;
    const first = STATE_WORDS(ctx, at);
    if (!first.ok) return first;
    states.push(first.value);
    at = first.pos;
    for (;;) {
      const next = sequence(pattern(/(?:, and |, | and )/iu), STATE_WORDS)(ctx, at);
      if (!next.ok) break;
      states.push(next.value[1]);
      at = next.pos;
    }
    // Two or three different states, in the order of the words ("enchanted", "equipped", "has a counter on it").
    const order: SelfState[] = ['enchanted', 'equipped', 'counter'];
    // "~ is equipped" alone is read too (Sunspear Shikari, Raksha Golden Cub); "enchanted" or a counter alone is not.
    if (states.length < 2 && states[0] !== 'equipped') return fail(ctx, pos);
    const indexes = states.map((s) => order.indexOf(s));
    if (indexes.some((n, i) => i > 0 && n <= (indexes[i - 1] ?? 0))) return fail(ctx, pos);
    const span = { start: pos, end: at };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test:
          states.length === 1
            ? stateCondition('equipped', span).test
            : { kind: 'and', terms: states.map((s) => stateCondition(s, span)) },
        span,
        rule: 'condition.this-enchanted-equipped-counter',
      },
      pos: at,
    };
  },
});

/**
 * `condition.its-enchanted`: "it's enchanted", "it is enchanted" (Fledgling Osprey, Skyrider Trainee, Metathran Elite; CR 303.4, 611.3a): an Aura is attached to the permanent the ability
 * is on, whoever controls it. The engine's `attachedCount` of Auras, as "~ is equipped" reads Equipment. Not read: "by" after it, "and", a negative, another subject, the past ("it was enchanted").
 */
export const CONDITION_ITS_ENCHANTED = defineRule<IrCondition>({
  id: 'condition.its-enchanted',
  family: 'condition',
  leading: ['it', 'it’s', "it's"],
  cites: ['CR 303.4 (Auras)', 'CR 611.3a (Continuous Effects)'],
  examples: ["it's enchanted", 'it’s enchanted', 'it is enchanted'],
  rejects: [
    "it's enchanted by exactly one Aura",
    "it's enchanted and equipped",
    "it's not enchanted",
    'it was enchanted',
    "that creature's enchanted",
    "it's enchanted creature",
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/it(?: is|['’]s) enchanted(?![\p{L}\p{N}])(?=[,.]|$)/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: stateCondition('enchanted', { start: pos, end: r.pos }, 'condition.its-enchanted'),
      pos: r.pos,
    };
  },
});

export const THIS_MODIFIED_CONDITION_RULES = [
  CONDITION_THIS_ENCHANTED_EQUIPPED_COUNTER,
  CONDITION_ITS_ENCHANTED,
];
