/**
 * Effect rules of the Doom Prevails deck, group "exileplay" (Extract Power, Superior Foes of Spider-Man): the top cards of every library exiled face down for the controller to play for free, and the
 * optional exile of the top card of the controller's library with a permission that ends when the permanent exiles another card. The engine's `exileTop` (`faceDown`, `lookAt`, `linked`), `may` and
 * `mayPlay`; the lowerings are in `lower/exileplay.ts`.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const LOOK_ID = 'effect.look-exile-top-each-player';

/**
 * `effect.look-exile-top-each-player`: "look at the top card of each player's library, then exile those cards face down" (Extract Power; CR 101.4, 701.13, 406.3: the controller looks at the top
 * card of every library, in the order of CR 101.4, and exiles each face down; nobody else may look at them, and no permanent remembers them). The engine's `exileTop` with `from` `eachPlayer`, `faceDown` and
 * `lookAt`. Not read: "each opponent's" (`effect.look-exile-top-each-opponent`, which a permanent remembers), another library, more than the top card, the cards face up, a trailing instruction.
 */
export const EFFECT_LOOK_EXILE_TOP_EACH_PLAYER = defineRule<Clauses>({
  id: LOOK_ID,
  family: 'effect',
  leading: ['look'],
  cites: ['CR 101.4 (APNAP)', 'CR 701.13 (Exile)', 'CR 406.3 (Exile)', 'CR 401.1 (Library)'],
  examples: [
    "look at the top card of each player's library, then exile those cards face down",
    'look at the top card of each player’s library, then exile those cards face down',
  ],
  rejects: [
    "look at the top card of each opponent's library, then exile those cards face down",
    "look at the top card of each player's library, then exile those cards",
    "look at the top card of each player's library and exile those cards face down",
    "look at the top two cards of each player's library, then exile those cards face down",
    'look at the top card of your library, then exile it face down',
    "look at the top card of each player's library, then exile those cards face down and draw a card",
    "look at the top card of each player's library, then exile those cards face down, then",
    "look at the top card of each player's library",
  ],
  parse: (ctx, pos) => {
    const head = literal('look at the top card of ')(ctx, pos);
    if (!head.ok) return head;
    const owner = sequence(
      family<IrNoun>('noun', { only: ['noun.player'] }),
      pattern(
        /['’]s library, then exile those cards face down(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu,
      ),
    )(ctx, head.pos);
    if (!owner.ok) return owner;
    const [who] = owner.value;
    if (who.det !== 'eachPlayer') return fail(ctx, pos);
    const span = { start: pos, end: owner.pos };
    return {
      ok: true,
      value: [
        makeClause(
          LOOK_ID,
          'exileTop',
          {
            count: number(1, span),
            from: who,
            faceDown: flag(LOOK_ID, true, span),
            lookAt: flag(LOOK_ID, true, span),
          },
          span,
        ),
      ],
      pos: owner.pos,
    };
  },
});

const FREE_ID = 'effect.may-play-them-free-while-exiled';

/**
 * `effect.may-play-them-free-while-exiled`: "you may play them without paying their mana costs for as long as they remain exiled" (Extract Power; CR 118.9, 601.2, 305.1, 406.3, 611.2b): the controller may
 * play the cards the instruction before it exiled, casting a spell for no mana cost (a land is played as usual), for as long as they stay in exile (a card that leaves exile is a new object, CR 400.7).
 * The engine's `mayPlay` with `free` that lasts `whileExiled`; the cards were exiled face down and looked at, which the lowering requires. Not read: "cast", "that card", another length, a cost, a
 * trailing instruction.
 */
export const EFFECT_MAY_PLAY_THEM_FREE_WHILE_EXILED = defineRule<Clauses>({
  id: FREE_ID,
  family: 'effect',
  leading: ['you', 'play'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 406.3 (Exile)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    'you may play them without paying their mana costs for as long as they remain exiled',
    'play them without paying their mana costs for as long as they remain exiled',
    'you may play those cards without paying their mana costs for as long as they remain exiled',
  ],
  rejects: [
    'you may play them for as long as they remain exiled',
    'you may play them without paying their mana costs',
    'you may cast them without paying their mana costs for as long as they remain exiled',
    'you may play that card without paying its mana cost for as long as it remains exiled',
    'you may play them without paying their mana costs this turn',
    'you may play them without paying their mana costs for as long as they remain exiled and draw a card',
    'you may play them without paying their mana costs for as long as they remain exiled, then',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:you may )?play (?:them|those cards) without paying their mana costs for as long as they remain exiled${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const duration: IrDuration = { kind: 'duration', scope: 'whileExiled', span, rule: FREE_ID };
    return {
      ok: true,
      value: [
        { ...makeClause(FREE_ID, 'mayPlay', { free: flag(FREE_ID, true, span) }, span), duration },
      ],
      pos: r.pos,
    };
  },
});

const FOES_ID = 'effect.may-exile-top-play-until-another';

/**
 * `effect.may-exile-top-play-until-another`: "you may exile the top card of your library. If you do, you may play that card until you exile another card with ~" (Superior Foes of Spider-Man; CR 701.13,
 * 607.2a, 608.2c, 611.2a): the controller may exile the top card, which the permanent remembers as exiled with it (a linked ability), and if they did, may play it for as long as it stays in exile and the
 * permanent has not exiled another card with that ability. Two sentences that `splitSentences` keeps together; the engine's `may` of an `exileTop` with `linked`, then a `conditional` on `didPrevious` of
 * the `mayPlay` that lasts `untilSourceExilesAnother`. Not read: no "you may", no "If you do", more than one card, another library, "cast", another duration, a trailing instruction.
 */
export const EFFECT_MAY_EXILE_TOP_PLAY_UNTIL_ANOTHER = defineRule<Clauses>({
  id: FOES_ID,
  family: 'effect',
  leading: ['you', 'exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 607.2a (Linked Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 611.2a (Continuous Effects)',
    'CR 305.1 (Lands)',
  ],
  examples: [
    'you may exile the top card of your library. If you do, you may play that card until you exile another card with ~',
    'you may exile the top card of your library. If you do, you may play it until you exile another card with ~',
  ],
  rejects: [
    'you may exile the top card of your library. you may play that card until you exile another card with ~',
    'you may exile the top card of your library. If you do, you may play that card until you exile another card with ~.',
    'you may exile the top two cards of your library. If you do, you may play those cards until you exile another card with ~',
    "you may exile the top card of target player's library. If you do, you may play that card until you exile another card with ~",
    'you may exile the top card of your library. If you do, you may cast that card until you exile another card with ~',
    'you may exile the top card of your library. If you do, you may play that card until end of turn',
    'you may exile the top card of your library. If you do, you may play that card until you exile another card with ~ and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(you may )?exile the top card of your library\\. if you do, you may play (?:that card|it) until you exile another card with ~${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilYouExileAnotherWithSelf',
      span,
      rule: FOES_ID,
    };
    // "you may" said in the rule is the offer; without it the sentence of the ability made the clause optional (the lowering requires one of the two).
    const may = r.value.value[1] !== undefined;
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            FOES_ID,
            'mayExileTopPlayUntilAnother',
            { may: flag(FOES_ID, may, span) },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

export const EXILEPLAY_EFFECT_RULES = [
  EFFECT_LOOK_EXILE_TOP_EACH_PLAYER,
  EFFECT_MAY_PLAY_THEM_FREE_WHILE_EXILED,
  EFFECT_MAY_EXILE_TOP_PLAY_UNTIL_ANOTHER,
].map(quietly);
