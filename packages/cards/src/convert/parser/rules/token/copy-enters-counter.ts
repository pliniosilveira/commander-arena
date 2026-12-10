/**
 * Token rule of Littjara Mirrorlake: `token.copy-enters-counter`, "a token that's a copy of target creature you control, except it enters with an additional +1/+1 counter on it"
 * (CR 707.9b, 614.1c, 122.6). The copy has the copiable values of the creature, and as the token enters it gets one +1/+1 counter besides the counters its own abilities give it; the counter
 * is not a copiable value (a copy of the token does not have it). The engine's `createToken` of a `copyOf` with `entersWithCounters`.
 */
import { map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun, IrToken } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';

type Bare = Omit<IrToken, 'span' | 'rule'>;

export const TOKEN_COPY_ENTERS_COUNTER = defineRule<IrToken>({
  id: 'token.copy-enters-counter',
  family: 'token',
  leading: [],
  cites: [
    'CR 707.9b (Copying Objects)',
    'CR 707.2 (Copying Objects)',
    'CR 614.1c (Replacement Effects)',
    'CR 122.6 (Counters)',
    'CR 111.4 (Tokens)',
  ],
  examples: [
    'a token that’s a copy of target creature you control, except it enters with an additional +1/+1 counter on it',
    "a token that's a copy of target creature you control, except it enters with an additional +1/+1 counter on it",
    "a token that's a copy of ~, except it enters with an additional +1/+1 counter on it",
  ],
  rejects: [
    "a token that's a copy of target creature you control",
    "a token that's a copy of target creature you control, except it enters with a +1/+1 counter on it",
    "a token that's a copy of target creature you control, except it enters with an additional -1/-1 counter on it",
    "a token that's a copy of target creature you control, except it enters with an additional +1/+1 counter on it and has haste",
    "a token that's a copy of target creature you control, except it enters with an additional +1/+1 counter",
    'two tokens that are copies of target creature you control, except they enter with an additional +1/+1 counter on them',
    "a tapped token that's a copy of target creature you control, except it enters with an additional +1/+1 counter on it",
  ],
  parse: node<Bare, IrToken>(
    'token.copy-enters-counter',
    map(
      sequence(
        map(
          spanned(pattern(/an? /i)),
          ({ span }): IrAmount => ({ kind: 'number', value: 1, span }),
        ),
        pattern(/token that['’]s a copy of /i),
        family<IrNoun>('noun', { only: ['noun.self', 'noun.target-permanent'] }),
        pattern(
          /, except it enters with an additional \+1\/\+1 counter on it(?![\p{L}\p{N}'’,])(?!\s+and(?![\p{L}\p{N}]))/iu,
        ),
      ),
      ([count, , copyOf]): Bare => ({
        kind: 'token',
        copyOf,
        count,
        copyEntersWithCounters: { counter: '+1/+1', count: 1 },
      }),
    ),
    (b) => b,
  ),
});

export const COPY_ENTERS_COUNTER_TOKEN_RULES = [TOKEN_COPY_ENTERS_COUNTER];
