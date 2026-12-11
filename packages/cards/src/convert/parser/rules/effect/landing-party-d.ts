/**
 * Effect rules of group D of the Landing Party deck (U.S.S. Farragut, Bold Explorer; The Guardian of Forever; T'Pring, Never Parted; S.S. Botany Bay).
 *
 * - `effect.put-it-your-library`: "put it on the bottom of your library" (Farragut, CR 401.1, 401.3, 400.3).
 * - `effect.return-that-card-at-end-step`: "return that card to the battlefield under its owner's control at the beginning of the next end step" (The Guardian of Forever, CR 400.7j, 603.7c).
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

/**
 * `effect.return-that-card-at-end-step`: "Return that card to the battlefield under its owner's control at the beginning of the next end step." (The Guardian of Forever; CR 400.7j: the
 * effects of an ability whose cost sacrificed a permanent can find the card it became in the graveyard; CR 603.7, 603.7c: a delayed triggered ability about that card; CR 110.2a, 108.3: it
 * enters under its owner's control). About "that card" only; the binding pass gives it the permanent the cost sacrificed, which the lowering requires. The engine's `delayedTrigger` at the end
 * step of each turn whose effect moves that card to the battlefield. Not read: another object than "that card", "your next end step", under your control, tapped, another zone, more text.
 */
export const EFFECT_RETURN_THAT_CARD_AT_END_STEP = defineRule<Clauses>({
  id: 'effect.return-that-card-at-end-step',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 400.7j (General)',
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 110.2a (Permanents)',
    'CR 108.3 (Owners and Controllers)',
  ],
  examples: [
    "return that card to the battlefield under its owner's control at the beginning of the next end step",
    'Return that card to the battlefield under its owner’s control at the beginning of the next end step',
  ],
  rejects: [
    "return that card to the battlefield under its owner's control at the beginning of your next end step",
    "return that card to the battlefield under its owner's control",
    'return that card to the battlefield under your control at the beginning of the next end step',
    "return that card to the battlefield tapped under its owner's control at the beginning of the next end step",
    "return that card to its owner's hand at the beginning of the next end step",
    "return it to the battlefield under its owner's control at the beginning of the next end step",
    "return those cards to the battlefield under their owner's control at the beginning of the next end step",
    "return that card to the battlefield under its owner's control at the beginning of the next end step and draw a card",
    "return that card to the battlefield under its owner's control at the beginning of the next end",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.return-that-card-at-end-step';
    const r = sequence(
      literal('return '),
      family<IrNoun>('noun', { only: ['noun.that-card'] }),
      pattern(
        /[ ]to the battlefield under its owner['’]s control at the beginning of the next end step(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'returnThatCardAtEndStep', { objects: r.value[1] }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const LANDING_PARTY_D_EFFECT_RULES = [
  quietly(EFFECT_PUT_IT_YOUR_LIBRARY),
  quietly(EFFECT_RETURN_THAT_CARD_AT_END_STEP),
];
