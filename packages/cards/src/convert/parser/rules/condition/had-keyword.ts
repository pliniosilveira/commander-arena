/**
 * Condition of the Undead Unleashed deck (Wilhelt, the Rotcleaver): "if it didn't have decayed" (CR 603.4, 603.10a, 113.7a, 702.147a): whether the permanent an event is about had a
 * keyword ability, as it last was once it has left the battlefield.
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition, IrFilter, IrNoun } from '../../ir/types';
import { GRANTABLE_KEYWORDS } from '../keyword/vocabulary';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.it-had-keyword`: "it had flying", "it didn't have decayed", "that creature had flying", "that creature did not have trample" (CR 702, 603.10a, 113.7a): one keyword
 * the engine can grant (the keywords without parameters), had or not had, said in the past of "it" or of "that" and a noun. The engine's `objectMatches` with `keywords` or
 * `notKeywords` (the same object test as `condition.it-matches`). Not read: the present tense ("it has flying"), a list of keywords, a keyword with a parameter, a word that is no
 * keyword, "it had no flying".
 */
export const CONDITION_IT_HAD_KEYWORD = defineRule<IrCondition>({
  id: 'condition.it-had-keyword',
  family: 'condition',
  leading: ['it', 'that'],
  cites: [
    'CR 603.4 (Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 113.7a (Abilities)',
    'CR 702.147a (Decayed)',
  ],
  examples: [
    "it didn't have decayed",
    'it didn’t have decayed',
    'it did not have decayed',
    'it had flying',
    'that creature had first strike',
    "that creature didn't have trample",
  ],
  rejects: [
    'it has flying',
    "it doesn't have flying",
    'it had flying and trample',
    'it had flying or reach',
    'it had no flying',
    'it had banana',
    'it had ward',
    'it had',
    "it didn't have",
    'that had flying',
  ],
  parse: (ctx, pos) => {
    const lead = spanned(pattern(/(it|that [a-z]+) (had|did(?:n['’]t| not) have) /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const has = (lead.value.value[2] ?? '').toLowerCase() === 'had';
    for (const [word] of GRANTABLE_KEYWORDS) {
      const r = pattern(new RegExp(`${word.replace(' ', '\\s+')}${BOUNDARY}`, 'iu'))(ctx, lead.pos);
      if (!r.ok) continue;
      const words = (lead.value.value[1] ?? 'it').toLowerCase();
      const it: IrNoun = {
        kind: 'noun',
        det: 'anaphor',
        filter: { raw: words },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + words.length },
        rule: 'condition.it-had-keyword',
      };
      const filter: IrFilter = {
        raw: r.value[0],
        ...(has ? { keywords: [word] } : { notKeywords: [word] }),
      };
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: { kind: 'objectMatches', who: it, filter },
          span: { start: pos, end: r.pos },
          rule: 'condition.it-had-keyword',
        },
        pos: r.pos,
      };
    }
    return fail(ctx, pos);
  },
});

/**
 * `condition.that-was-token`: "that creature was a token" (Prowling Geistcatcher; CR 111.1, 603.10a, 608.2c, 113.7a): whether the object an event is about was a token, as it last was
 * once it has left the battlefield (a token that left ceased to exist, so only its last-known information says what it was). The engine's `objectMatches` with `token: true`. "It" is
 * left to `condition.this-is-token`, which reads the permanent with the ability. Not read: "it", the present tense, "not a token", a kind of token, "token card", a plural.
 */
export const CONDITION_THAT_WAS_TOKEN = defineRule<IrCondition>({
  id: 'condition.that-was-token',
  family: 'condition',
  leading: ['that'],
  cites: [
    'CR 111.1 (Tokens)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: ['that creature was a token', 'that permanent was a token'],
  rejects: [
    'it was a token',
    'that creature is a token',
    'that creature was not a token',
    'that creature was a nontoken',
    'that creature was a token card',
    'that creature was a tokens',
    'that creature was a Treasure token',
    'that was a token',
    'that creature was token',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/(that [a-z]+) was a token(?![\p{L}\p{N}])(?! card)/iu))(ctx, pos);
    if (!r.ok) return r;
    const words = (r.value.value[1] ?? 'that creature').toLowerCase();
    const it: IrNoun = {
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: words },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + words.length },
      rule: 'condition.that-was-token',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'objectMatches', who: it, filter: { token: true, raw: 'token' } },
        span: { start: pos, end: r.pos },
        rule: 'condition.that-was-token',
      },
      pos: r.pos,
    };
  },
});

export const HAD_KEYWORD_CONDITION_RULES = [CONDITION_IT_HAD_KEYWORD, CONDITION_THAT_WAS_TOKEN];
