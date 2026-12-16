/**
 * Effect rule of Selective Adaptation (issue 200): reveal the top cards, choose a card for each keyword of a list, put one of the chosen cards onto the battlefield, the others into the
 * hand and the rest into the graveyard.
 *
 * - `effect.reveal-choose-keyword-cards`: "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike, and so on for double strike,
 *   ..., and vigilance. Put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard." (CR 701.20a Reveal, 608.2d, 401.2, 404.1):
 *   one card for each keyword written, in the order written, each a different card (a card with two of the keywords is chosen for the keyword the player picks, ruling 2020-04-17), then
 *   the split. The three sentences are one instruction (`segment-keyword-choose.ts` keeps them together). The engine's `lookAtTop` of a reveal with `take.kinds`.
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrClause, IrKeywordList } from '../../ir/types';
import { FAMILY_WORD, FAMILY_WORDS } from '../keyword/same-is-true';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.reveal-choose-keyword-cards';

/** A number of cards: digits or a word from one to ten (X is not read). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/** The sentence that says what becomes of the chosen cards and of the rest, the end of the instruction. */
const PUT_THE_CHOSEN =
  /\.\s+put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard(?![\p{L}\p{N}])/iu;

export const EFFECT_REVEAL_CHOOSE_KEYWORD_CARDS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.2 (Library)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with first strike, and so on for double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'Reveal the top five cards of your library. Choose from among them a card with flying, a card with reach, and so on for trample. Put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top four cards of your library. choose from among them a card with flying, a card with reach, and so on for trample and haste. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
  ],
  rejects: [
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for flying. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for flying and trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with flying, and so on for trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for landwalk. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for protection. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for trample and. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for trample',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into exile',
    'reveal the top seven cards of your library. choose from among them a card with flying, a card with reach, and so on for trample. put one of the chosen cards onto the battlefield and the rest into your graveyard',
    'reveal the top one card of your library. choose from among them a card with flying, a card with reach, and so on for trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top x cards of your library. choose from among them a card with flying, a card with reach, and so on for trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
    'reveal the top seven cards of target player’s library. choose from among them a card with flying, a card with reach, and so on for trample. put one of the chosen cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      pattern(/ cards of your library\.\s+choose from among them a card with /iu),
      FAMILY_WORD,
      pattern(/,\s+a card with /iu),
      FAMILY_WORD,
      pattern(/,\s+and so on for /iu),
      FAMILY_WORDS,
    )(ctx, pos);
    if (!head.ok) return head;
    const [, count, , first, , second, , rest] = head.value;
    const names = [first, second, ...rest];
    // One card for each keyword, none twice; a family that is no keyword a card has as a whole (landwalk, protection) is not a card to look for.
    if (new Set(names).size !== names.length) return fail(ctx, pos);
    if (names.includes('landwalk') || names.includes('protection')) return fail(ctx, pos);
    const end = pattern(PUT_THE_CHOSEN)(ctx, head.pos);
    if (!end.ok) return fail(ctx, head.pos);
    const span = { start: pos, end: end.pos };
    const keywords: IrKeywordList = { kind: 'keywordList', names, span, rule: ID };
    const clause: IrClause = makeClause(ID, 'revealChooseKeywordCards', { count, keywords }, span);
    return { ok: true, value: [clause], pos: end.pos };
  },
});

export const REVEAL_CHOOSE_KEYWORD_CARDS_EFFECT_RULES = [EFFECT_REVEAL_CHOOSE_KEYWORD_CARDS];
