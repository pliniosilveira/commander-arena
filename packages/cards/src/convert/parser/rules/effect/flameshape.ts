/**
 * Effect rules of Flameshape (Gandalf, Goblins' Bane // Flameshape, Judith deck): the cards of the top of the library looked at and exiled face down, and the permission to play them for as long
 * as they stay exiled, if the player controls a permanent of a kind. The engine's `exileTop` (`faceDown`, `lookAt`) and `mayPlay` with `lasts` `whileExiled` and `onlyIf`.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrCondition, IrDuration } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const LOOK_ID = 'effect.look-top-exile-face-down';

/**
 * `effect.look-top-exile-face-down`: "look at the top two cards of your library and exile them face down" (Flameshape; CR 401.2, 701.13, 406.3: the controller looks at the top cards of
 * their own library and exiles them face down, so they may go on looking at them while they stay in exile). The engine's `exileTop` with `faceDown` and `lookAt`; the cards are what "them"
 * names afterwards. Not read: another library, a single card (`effect.look-exile-top-each-opponent` and `effect.exile-top-face-down-look` read the singular forms), another number,
 * the cards face up, a trailing instruction in the same sentence.
 */
export const EFFECT_LOOK_TOP_EXILE_FACE_DOWN = defineRule<Clauses>({
  id: LOOK_ID,
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 701.13 (Exile)', 'CR 406.3 (Exile)'],
  examples: [
    'look at the top two cards of your library and exile them face down',
    'Look at the top three cards of your library and exile them face down',
  ],
  rejects: [
    'look at the top two cards of your library and exile them',
    "look at the top two cards of target opponent's library and exile them face down",
    'look at the top card of your library and exile them face down',
    'look at the top two cards of your library and exile it face down',
    'look at the top two cards of your library and exile them face down and draw a card',
    'look at the top two cards of your library and exile them face down, then',
    'look at the top two cards of your library',
    'look at the top cards of your library and exile them face down',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `look at the top (?:two|three|four|five) cards of your library and exile them face down${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const word = /top (two|three|four|five) cards/iu.exec(ctx.text.slice(pos, r.pos))?.[1];
    const count = ['two', 'three', 'four', 'five'].indexOf((word ?? '').toLowerCase()) + 2;
    return {
      ok: true,
      value: [
        makeClause(
          LOOK_ID,
          'exileTop',
          {
            count: { kind: 'number', value: count, span },
            faceDown: flag(LOOK_ID, true, span),
            lookAt: flag(LOOK_ID, true, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const PLAY_ID = 'effect.may-play-while-exiled-if-control';

/**
 * `effect.may-play-while-exiled-if-control`: "for as long as they remain exiled, you may play them if you control a Wizard" (Flameshape; CR 601.2, 305.1, 611.2b, 406.3: for as long as the
 * cards stay in exile the controller may cast them or play them as lands, each time only while they control a permanent of the kind, which is read when they do it, not once). The engine's
 * `mayPlay` of `moved` with `lasts` `whileExiled` and `onlyIf` a `controlsAtLeast`. The cards are those of the exile before it, which the lowering requires (and that the controller looked at
 * them as they were exiled face down). Not read: "cast", a duration other than "as long as they remain exiled", another condition ("if you control two or more"), "that card" for several cards,
 * another instruction after it.
 */
export const EFFECT_MAY_PLAY_WHILE_EXILED_IF_CONTROL = defineRule<Clauses>({
  id: PLAY_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 611.2b (Continuous Effects)',
    'CR 406.3 (Exile)',
  ],
  examples: [
    'for as long as they remain exiled, you may play them if you control a Wizard',
    'For as long as they remain exiled, you may play them if you control an Elf',
    'for as long as it remains exiled, you may play it if you control a Wizard',
  ],
  rejects: [
    'for as long as they remain exiled, you may play them',
    'for as long as they remain exiled, you may cast them if you control a Wizard',
    'for as long as they remain exiled, you may play them if you control two Wizards',
    'for as long as they remain exiled, you may play them if an opponent controls a Wizard',
    'for as long as they remain exiled, you may play them if you control a Wizard and draw a card',
    'for as long as they remain exiled, you may play it if you control a Wizard',
    'for as long as it remains exiled, you may play them if you control a Wizard',
    'this turn, you may play them if you control a Wizard',
    'for as long as they remain exiled, you may play them if you control a Wizard, then',
  ],
  parse: (ctx, pos) => {
    const lead = spanned(
      pattern(
        /for as long as (?:they remain exiled, you may play them|it remains exiled, you may play it) if /iu,
      ),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const cond = sequence(
      family<IrCondition>('condition', { only: ['condition.control-a'] }),
      pattern(new RegExp(`${BOUNDARY}(?!,| and\\b| then\\b)`, 'iu')),
    )(ctx, lead.pos);
    if (!cond.ok) return cond;
    const [condition] = cond.value;
    if (condition.test.kind !== 'control' || condition.test.atLeast !== undefined) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: cond.pos };
    const duration: IrDuration = { kind: 'duration', scope: 'whileExiled', span, rule: PLAY_ID };
    return {
      ok: true,
      value: [
        {
          ...makeClause(PLAY_ID, 'mayPlay', { onlyIfControl: condition.test.noun }, span),
          duration,
        },
      ],
      pos: cond.pos,
    };
  },
});

/** Tried first: they start like the plain look and may-play rules. */
export const FLAMESHAPE_EFFECT_RULES = [
  EFFECT_LOOK_TOP_EXILE_FACE_DOWN,
  EFFECT_MAY_PLAY_WHILE_EXILED_IF_CONTROL,
].map(quietly);
