/**
 * Effect rule of the Undead Unleashed deck (issue 181): "reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies
 * sacrificed this way" after "Sacrifice X Zombies" (Empty the Laboratory), CR 701.20 Reveal, 701.21a Sacrifice, 608.2c.
 */
import { fail, literal, pattern } from '../../combinators';
import type { IrAmount, IrClause, IrNoun } from '../../ir/types';
import { NO_PARTS, toFilter } from '../noun/phrases';
import { subtypeOf } from '../noun/subtypes';
import { defineRule, spanned } from '../registry';
import type { Clauses } from './operands';

const ID = 'effect.reveal-until-number-sacrificed';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.reveal-until-number-sacrificed`: "reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way.
 * Put those cards onto the battlefield and the rest on the bottom of your library in a random order" (CR 701.20, 701.21a, 608.2c: the cards are revealed one at a time until as many cards of
 * the kind as the instruction before it sacrificed have been revealed, all of them if the library runs out first; the cards found enter together, the rest go to the bottom in a random order).
 * Two sentences that `splitSentences` keeps together. The creature type of the cards and of the sacrificed permanents is the same one. The engine's `revealUntil` with a `count`; the lowering
 * checks the sacrifice before it.
 */
export const EFFECT_REVEAL_UNTIL_NUMBER_SACRIFICED = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of Elf creature cards equal to the number of Elves sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Elves sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed. Put those cards onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield tapped and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards into your hand and the rest on the bottom of your library in a random order',
    'reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest into your graveyard',
  ],
  parse: (ctx, pos) => {
    const head = literal('reveal cards from the top of your library until you reveal a number of ')(
      ctx,
      pos,
    );
    if (!head.ok) return head;
    const kind = spanned(pattern(/([\p{Lu}][\p{L}'’-]*) creature cards equal to the number of /u))(
      ctx,
      head.pos,
    );
    if (!kind.ok) return kind;
    const cardSubtype = subtypeOf(kind.value.value[1] ?? '');
    if (cardSubtype === undefined || cardSubtype.plural === true) {
      return fail(ctx, head.pos);
    }
    const counted = spanned(
      pattern(new RegExp(`([\\p{Lu}][\\p{L}'’-]*) sacrificed this way${BOUNDARY}`, 'u')),
    )(ctx, kind.pos);
    if (!counted.ok) return counted;
    const sacrificed = subtypeOf(counted.value.value[1] ?? '');
    if (sacrificed === undefined || sacrificed.plural !== true) {
      return fail(ctx, kind.pos);
    }
    if (sacrificed.subtype !== cardSubtype.subtype) {
      return fail(ctx, kind.pos);
    }
    const tail = pattern(
      new RegExp(
        `[.,] put those cards onto the battlefield and the rest on the bottom of your library in a random order${BOUNDARY}`,
        'iu',
      ),
    )(ctx, counted.pos);
    if (!tail.ok) return tail;
    const card: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...toFilter(
          'library',
          { ...NO_PARTS, types: ['creature'] },
          `${cardSubtype.subtype} creature cards`,
        ),
        subtypes: [cardSubtype.subtype],
        card: true,
      },
      upTo: false,
      plural: true,
      other: false,
      span: kind.value.span,
      rule: ID,
    };
    // The kind of the permanents is the creature type, which `countsWhatHappened` reads as "creature".
    const count: IrAmount = {
      kind: 'thisWay',
      what: 'sacrificed',
      words: ['creature'],
      span: counted.value.span,
    };
    const clause: IrClause = {
      kind: 'clause',
      verb: 'revealUntilNumberSacrificed',
      args: { card, count },
      optional: false,
      span: { start: pos, end: tail.pos },
      rule: ID,
    };
    return { ok: true, value: [clause], pos: tail.pos };
  },
});

export const REVEAL_NUMBER_SACRIFICED_EFFECT_RULES = [EFFECT_REVEAL_UNTIL_NUMBER_SACRIFICED];
