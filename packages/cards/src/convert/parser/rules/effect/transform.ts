/**
 * `effect.transform`: "Transform ~" (CR 701.27, Transform). A permanent turns over so that its other
 * face is up (CR 701.27a); nothing happens to a permanent that is not double-faced (CR 701.27c) or
 * whose other face is an instant or sorcery (CR 701.27d), and an ability of the permanent that
 * tries to transform it does so only once (CR 701.27f); the engine's `transform` effect does all
 * of that, so the rule only has to read the sentence. Only "~" is read: the backlog has no line
 * that transforms another permanent, a condition after the effect ("if it's night") is not read.
 * "it" is read as a word and means "~" only where the binding pass says so (Elbrus, the Binding
 * Blade: "unattach ~, then transform it"); the lowering refuses any other "it".
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

export const EFFECT_TRANSFORM = defineRule<Clauses>({
  id: 'effect.transform',
  family: 'effect',
  leading: ['transform'],
  cites: ['CR 701.27 (Transform)', 'CR 701.27f (Transform)', 'CR 712 (Double-Faced Cards)'],
  examples: ['transform ~', 'transform it'],
  rejects: [
    'transform target creature',
    'transform',
    'transform ~ if it’s night',
    'transform ~ and ~',
    'transform all creatures',
  ],
  parse: single(
    'effect.transform',
    sequence(literal('transform '), family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] })),
    ([, objects]) => ({ verb: 'transform', args: { objects } }),
  ),
});

/**
 * `effect.flip-self`: "Flip ~" (CR 710 Flip Cards, 710.4, 110.5). The permanent with the ability gets the flipped status, the one-way turn of
 * a flip card (the coin of CR 705 reads "flip a coin" and is another rule). Only "~" is read, as for `effect.transform`; "it" means "~" only where
 * the binding pass says so, and the lowering refuses any other "it". Nothing reads another permanent: no card flips one.
 */
export const EFFECT_FLIP_SELF = defineRule<Clauses>({
  id: 'effect.flip-self',
  family: 'effect',
  leading: ['flip'],
  cites: ['CR 710 (Flip Cards)', 'CR 710.4 (Flip Cards)', 'CR 110.5 (Permanents)'],
  examples: ['flip ~', 'flip it'],
  rejects: ['flip target creature', 'flip', 'flip a coin', 'flip ~ and ~', 'flip all creatures'],
  parse: single(
    'effect.flip-self',
    sequence(literal('flip '), family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] })),
    ([, objects]) => ({ verb: 'flip', args: { objects } }),
  ),
});

export const TRANSFORM_RULES = [EFFECT_TRANSFORM, EFFECT_FLIP_SELF];
