/**
 * Lowering of "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it." (Virtue and Valor deck, issue 139, Liberated
 * Livestock; CR 608.2c, 400.7j, 303.4f, 303.4g): the sentence reads the tokens the instruction before it made, so it is refused after anything else.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrSentence } from '../ir/types';
import type { Effects } from './clauses';
import { missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

interface Step {
  readonly effects: Effects;
}

/** The effect `lowerAuraPerToken` makes of the sentence, or null when it is no such sentence. */
export function lowerAuraPerToken(
  sentence: IrSentence,
  previous: Step | undefined,
  refuse: (sentence: IrSentence) => LowerFailure,
): LowerResult<Effects> | null {
  const [clause, ...more] = sentence.clauses;
  if (clause?.verb !== 'forEachTokenPutAura') return null;
  if (more.length > 0 || clause.optional || sentence.condition !== undefined) {
    return refuse(sentence);
  }
  if (clause.condition !== undefined || clause.duration !== undefined) return refuse(sentence);
  // The tokens are the ones the instruction before it created, and nothing else.
  const before = previous?.effects ?? [];
  if (before.length === 0 || before.some((e) => e.kind !== 'createToken')) {
    return refuse(sentence);
  }
  const blocked = missingFeatures([
    'effect:forEachCreatedToken',
    'ability:attachedCardChoice',
    'selector:moved',
  ]);
  if (blocked.length > 0) return { ...refuse(sentence), needs: blocked };
  const effect: Effect = {
    kind: 'forEachCreatedToken',
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', subtypes: ['Aura'], controller: 'you' },
        optional: true,
        alsoGraveyard: true,
      },
      to: 'battlefield',
      controller: 'you',
      attachTo: { kind: 'moved' },
    },
  };
  return { ok: true, value: [effect], rule: clause.rule };
}
