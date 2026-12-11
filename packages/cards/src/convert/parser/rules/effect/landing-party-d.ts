/**
 * Effect rules of group D of the Landing Party deck (U.S.S. Farragut, Bold Explorer; The Guardian of Forever; T'Pring, Never Parted; S.S. Botany Bay).
 *
 * - `effect.put-it-your-library`: "put it on the bottom of your library" (Farragut, CR 401.1, 401.3, 400.3).
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/** Succeeds, reading nothing, when the text from here on is the end of the sentence (a period or the end of the text). */
const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

const IT = () => family<IrNoun>('noun', { only: ['noun.it'] });

/**
 * `effect.put-it-your-library`: "put it on the bottom of your library", "put it on top of your library" (U.S.S. Farragut, Bold Explorer; CR 401.1, 401.3, 400.3: a card put into a
 * library goes to its owner's, on the top or the bottom as the effect says). About "it", the card an instruction before it put onto the battlefield; the lowering reads it only after
 * a put from the controller's own hand (so "your library" is the owner's), and refuses it anywhere else. Not read: another object than "it", "its owner's library" (`effect.put-library`),
 * another place in the library, more words.
 */
export const EFFECT_PUT_IT_YOUR_LIBRARY = defineRule<Clauses>({
  id: 'effect.put-it-your-library',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.1 (Library)',
    'CR 401.3 (Library)',
    'CR 400.3 (General)',
    'CR 603.7c (Delayed Triggered Abilities)',
  ],
  examples: ['put it on the bottom of your library', 'put it on top of your library'],
  rejects: [
    'put it on the bottom of your library and draw a card',
    'put it on the bottom of their library',
    'put it into your library',
    'put them on the bottom of your library',
    'put target creature on the bottom of your library',
    'put ~ on the bottom of your library',
    'put it third from the top of your library',
    'put it on the bottom of your library in a random order',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.put-it-your-library';
    const r = sequence(
      literal('put '),
      IT(),
      spanned(
        sequence(
          choice(
            map(literal(' on the bottom of '), () => 'bottom' as const),
            map(literal(' on top of '), () => 'top' as const),
          ),
          pattern(/your library(?![\p{L}\p{N}])/iu),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const [, objects, where] = r.value;
    const span = { start: pos, end: r.pos };
    const to: IrArg = {
      kind: 'zoneSpec',
      zone: 'library',
      position: where.value[0],
      whose: 'you',
      span: where.span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'putItYourLibrary', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const LANDING_PARTY_D_EFFECT_RULES = [quietly(EFFECT_PUT_IT_YOUR_LIBRARY)];
