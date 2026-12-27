/**
 * The amounts that read the game (stage P28, D-131): one family of amount phrases for the numbers a card gets from
 * the board instead of printing them. The phrases are built from a few parts that combine, not one rule for each
 * card line:
 *
 * - a count of objects ("the number of Zombies you control", the filter family of `count.ts`);
 * - a number read from one object ("that creature's toughness", "its power", "the number of +1/+1 counters on ~");
 * - a number read from a group ("the greatest power among creatures you control", "the total power of creatures
 *   you control", "the greatest mana value among artifacts you control");
 * - a number read from a player ("your devotion to black", CR 700.5, "the number of colors in your commanders'
 *   color identity", CR 903.4);
 * - arithmetic on those ("half the number of Zombies you control, rounded down", CR 107.1a, "twice the number of
 *   ...", "the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards");
 * - the counts that follow "for each" and are not objects ("for each opponent who has more cards in hand than
 *   you", "for each creature sacrificed this way", "for each +1/+1 counter on ~").
 *
 * The value phrases are used after "equal to " (`amount.equal-to`: the kinds the older rules do not read) and after
 * "where X is " (`amount.where-x`: every kind; CR 107.3c says what the text defines X as is its value wherever X is
 * read). The older rules (`amount.number-of`, `amount.power-of`, ...) keep the plain "equal to the number of ..."
 * and "equal to its power".
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { possessedNoun } from '../noun/controller';
import { BOUNDARY, permanentPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { AMASSED_ARMY_POWER, EXCESS_DAMAGE_OF_TRIGGER } from './amassed';
import {
  BASIC_LAND_TYPES_AMONG_VALUE,
  CARD_TYPES_AMONG_THOSE_VALUE,
  CARD_TYPES_AMONG_VALUE,
  COUNTER_KINDS_AMONG_VALUE,
  DIFFERENT_POWERS_VALUE,
  PLANESWALKER_TYPES_AMONG_VALUE,
} from './card-types';
import { countAmount, counted } from './count';
import { DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN } from './damage-to-opponents';
import { NUMBER_OF_OPPONENTS_DEALT_DAMAGE_THIS_WAY } from './damaged-players';
import { DESTROYED_VALUE_AMOUNT } from './death-toll-d';
import { DIFFERENT_NAMES_COUNT } from './different-names';
import { ENERGY_YOU_HAVE } from './energy-paid';
import { EXPERIENCE_YOU_HAVE } from './experience';
import { GOADED_POWER_AMOUNT } from './goaded-power';
import { HISTORY_VALUE } from './history';
import { DAMAGE_DEALT_AMOUNT } from './hofri';
import { TIMES_KICKED_VALUE } from './kicked';
import { COLORS_AMONG_VALUE } from './korvold';
import { MANA_SPENT_AMOUNT } from './mana-spent';
import { MOVED_TOTAL_AMOUNT } from './moved-total';
import { TIMES_MUTATED_VALUE } from './mutated';
import { NUMBER_OF_OPPONENTS_WHO_CONTROL } from './opponents-who-control';
import { NUMBER_OF_OPPONENTS_WITH_CARDS_IN_HAND } from './opponents-with-cards-in-hand';
import { NUMBER_OF_OPPONENTS_WITH_POISON } from './opponents-with-poison';
import { PARTY_SIZE_VALUE } from './party';
import { NUMBER_OF_PLAYERS_WHO } from './players-who';
import { RAD_COUNTERS_VALUE } from './rad';
import { SPELL_COLORS_AMOUNT } from './spells-cast-each';
import { VOTES_AMOUNT } from './votes';

const COLOR_WORD = pattern(/(white|blue|black|red|green)(?![\p{L}\p{N}])/iu);

/** `~`, "it" or "her"/"him" (a card the text names by a person's pronoun, as `noun.it` does) as the object of "counters on ...": the permanent itself, or what the binding pass makes of the pronoun. */
function selfOrIt(rule: string): Parser<IrNoun> {
  return (ctx, pos) => {
    // Issue 1052 (Study the Classics): "that creature" and "that permanent" are pronouns for the binding pass, as in `NUMBER_OF_ANY_COUNTERS`.
    const m = pattern(/(~|it|her|him|that creature|that permanent)(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!m.ok) return m;
    const word = (m.value[1] ?? '').toLowerCase();
    const span = { start: pos, end: m.pos };
    const noun: IrNoun = {
      kind: 'noun',
      det: word === '~' ? 'self' : 'anaphor',
      filter: { raw: word },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule,
    };
    return { ok: true, value: noun, pos: m.pos };
  };
}

/** A counter's name as the text writes it: "+1/+1", "-1/-1" or a word ("charge", "stun"). */
const COUNTER_NAME = pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i);

/** "+1/+1 counter on ~", "+1/+1 counters on it": the number of counters of a kind an object has (CR 122.1). */
function countersOn(rule: string, head: Parser<unknown>, plural: boolean): Parser<IrAmount> {
  const tail = pattern(new RegExp(` counter${plural ? 's' : ''} on `, 'i'));
  return (ctx, pos) => {
    const r = spanned(sequence(head, COUNTER_NAME, tail, selfOrIt(rule)))(ctx, pos);
    if (!r.ok) return r;
    const [, name, , of] = r.value.value;
    // A word that is no counter ("for each creature on ...") stays for the counted-noun rules.
    if (!/^[+-]/.test(name[0]) && /^(?:creatures?|cards?|permanents?|lands?)$/i.test(name[0])) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: { kind: 'countersOn', of, counter: name[0].toLowerCase(), span: r.value.span },
      pos: r.pos,
    };
  };
}

/**
 * "the number of counters on that creature", "the number of counters on it" (Puca's Covenant, CR 122.1, 603.10a): the counters of every kind an object has, as it is or as it last
 * was. The object is a pronoun for the binding pass ("that creature", "that permanent", "it") or `~`; the counter has no kind (`IrAmount` `countersOn` with none).
 */
export const NUMBER_OF_ANY_COUNTERS = (rule: string): Parser<IrAmount> => {
  return (ctx, pos) => {
    const r = spanned(
      // CR 603.10a, 122.1 (Felisa, Fang of Silverquill): "the number of counters it had on it" is the same count for the permanent that left the battlefield, read as it last existed.
      pattern(
        /the number of counters (?:(?:that creature|it) had )?on (that creature|that permanent|it|~)(?![\p{L}\p{N}'’])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value.value[1] ?? '').toLowerCase();
    const of: IrNoun = {
      kind: 'noun',
      det: word === '~' ? 'self' : 'anaphor',
      filter: { raw: word },
      upTo: false,
      plural: false,
      other: false,
      span: r.value.span,
      rule,
    };
    return {
      ok: true,
      value: { kind: 'countersOn', of, span: r.value.span },
      pos: r.pos,
    };
  };
};

/**
 * `amount.for-each-counter-kind`: "for each kind of counter on it" (Blitzball Stadium, CR 122.1): the number of different kinds of counter an object has, now. After a quantity ("draw a card
 * for each ..."): the quantity is the count, as for `amount.for-each`.
 */
export const AMOUNT_FOR_EACH_COUNTER_KIND = defineRule<IrAmount>({
  id: 'amount.for-each-counter-kind',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['for each kind of counter on it', 'for each kind of counter on ~'],
  rejects: [
    'for each kind of counter',
    'for each kind of counters on it',
    'for each counter on it',
    'for each kind of counter on target creature',
    'for each type of counter on it',
    'for each kind of counter on it you control',
  ],
  // Quiet: a "for each" this rule does not read stops where `amount.for-each` stops.
  parse: quiet((ctx, pos) => {
    const r = spanned(
      sequence(literal('for each kind of counter on '), selfOrIt('amount.for-each-counter-kind')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of] = r.value.value;
    return {
      ok: true,
      value: { kind: 'countersOn', of, kinds: true, span: r.value.span },
      pos: r.pos,
    };
  }),
});

/** "the number of Zombies you control": a count of the objects a filter matches (CR 608.2c). */
const NUMBER_OF = (rule: string): Parser<IrAmount> =>
  countAmount(rule, choice(literal('the number of '), literal('the total number of ')), true);

/**
 * "the number of +1/+1 counters on lands you control" (Toph, the Blind Bandit; CR 122.1): the counters of one kind on the permanents of a plural group, added together. The group is a
 * plural phrase with a controller, as in a count of objects; a counter of no kind ("counters") and an object that is `~`, "it" or a pronoun are the other counts of counters.
 */
const NUMBER_OF_COUNTERS_ON_GROUP = (rule: string): Parser<IrAmount> => {
  const group = counted(rule, true);
  return (ctx, pos) => {
    const head = spanned(
      sequence(literal('the number of '), COUNTER_NAME, literal(' counters on ')),
    )(ctx, pos);
    if (!head.ok) return head;
    const name = head.value.value[1][0];
    if (!/^[+-]\d+\/[+-]\d+$/.test(name)) return fail(ctx, pos);
    const of = group(ctx, head.pos);
    if (!of.ok) return of;
    return {
      ok: true,
      value: {
        kind: 'countersOnGroup',
        of: of.value,
        counter: name,
        span: { start: pos, end: of.pos },
      },
      pos: of.pos,
    };
  };
};

/** "the number of +1/+1 counters on ~". Exported for the rules of effects that read it as a limit (Galadriel deck, group 1: "mana value less than or equal to the number of loyalty counters on ~"). */
export const NUMBER_OF_COUNTERS = (rule: string): Parser<IrAmount> =>
  countersOn(rule, literal('the number of '), true);

const AGGREGATE_HEAD = /the (greatest|total) (power|toughness|mana value) (among|of) /iu;

/**
 * "creatures you controlled as you cast ~" (CR 601.2i): a group of the permanents the caster controlled as the spell was cast, and the position after " as you cast ~". The group is
 * a plural type phrase with no controller of its own (`permanentPhrase`), the controller being "you".
 */
function pastControlled(
  ctx: Parameters<Parser<unknown>>[0],
  pos: number,
): { readonly noun: IrNoun; readonly pos: number } | null {
  const phrase = permanentPhrase(true, 'all')(ctx, pos);
  if (!phrase.ok || phrase.value.controller !== undefined) return null;
  const tail = literal(' you controlled as you cast ~')(ctx, phrase.pos);
  if (!tail.ok) return null;
  const raw = ctx.text.slice(pos, tail.pos);
  return {
    noun: {
      kind: 'noun',
      det: 'each',
      filter: { ...phrase.value, controller: 'you', raw },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: tail.pos },
      rule: 'amount.where-x',
    },
    pos: tail.pos,
  };
}

/**
 * "the greatest power among creatures you control", "the total power of creatures you control", "the greatest mana
 * value among artifacts you control" (CR 208.1, 202.3): over the objects a group names, the largest or the sum of
 * a stat. "Greatest" goes with "among"; "total" with "of" or "among".
 */
const AGGREGATE = (rule: string): Parser<IrAmount> => {
  const group = counted(rule, true);
  return (ctx, pos) => {
    const head = spanned(pattern(AGGREGATE_HEAD))(ctx, pos);
    if (!head.ok) return head;
    const how = (head.value.value[1] ?? '').toLowerCase() as 'greatest' | 'total';
    const stat = (head.value.value[2] ?? '').toLowerCase();
    const prep = (head.value.value[3] ?? '').toLowerCase();
    if (how === 'greatest' && prep !== 'among') return fail(ctx, pos);
    // "the greatest power among creatures you controlled as you cast ~" (Lifestream's Blessing, CR 601.2i): the creatures the caster had as the spell was cast. The past tense is
    // read only with "as you cast ~" (anywhere else "controlled" would say a time the engine does not track).
    const past = pastControlled(ctx, head.pos);
    if (past !== null) {
      return {
        ok: true,
        value: {
          kind: 'aggregate',
          how,
          stat: stat === 'mana value' ? 'manaValue' : (stat as 'power' | 'toughness'),
          of: past.noun,
          asCast: true as const,
          span: { start: pos, end: past.pos },
        },
        pos: past.pos,
      };
    }
    // Ulamog, the Defiler (CR 202.3, 406.1): "the greatest mana value among cards in exile", every player's exiled cards (a face-down one has no mana value, CR 406.3).
    const exiled = pattern(/cards in exile(?![\p{L}\p{N}])(?!\s+(?:with|you|from)\b)/iu)(
      ctx,
      head.pos,
    );
    if (exiled.ok && how === 'greatest' && stat === 'mana value') {
      return {
        ok: true,
        value: {
          kind: 'aggregate',
          how,
          stat: 'manaValue',
          of: {
            kind: 'noun',
            det: 'each',
            filter: { zone: 'exile', card: true, raw: 'cards in exile' },
            upTo: false,
            plural: true,
            other: false,
            span: { start: head.pos, end: exiled.pos },
            rule,
          },
          span: { start: pos, end: exiled.pos },
        },
        pos: exiled.pos,
      };
    }
    const of = group(ctx, head.pos);
    if (!of.ok) return of;
    // Dragon Man (CR 202.3): "the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard": a second group, of cards in another zone.
    const also =
      how === 'greatest' && stat === 'mana value'
        ? optional(
            map(sequence(literal(' and '), group), ([, g]) => g),
            null,
          )(ctx, of.pos)
        : null;
    if (also?.ok && also.value !== null) {
      return {
        ok: true,
        value: {
          kind: 'aggregate',
          how,
          stat: 'manaValue',
          of: of.value,
          also: also.value,
          span: { start: pos, end: also.pos },
        },
        pos: also.pos,
      };
    }
    // " as you cast ~" (stage P32, D-147, CR 601.2d): the total of a divided damage is read once, as the spell is cast.
    const cast = optional(quiet(literal(' as you cast ~')), null)(ctx, of.pos);
    if (!cast.ok) return cast;
    return {
      ok: true,
      value: {
        kind: 'aggregate',
        how,
        stat: stat === 'mana value' ? 'manaValue' : (stat as 'power' | 'toughness'),
        of: of.value,
        ...(cast.value === null ? {} : { asCast: true as const }),
        span: { start: pos, end: cast.pos },
      },
      pos: cast.pos,
    };
  };
};

/**
 * "the number of counters among creatures target player controls" (Ferrafor, Young Yew; CR 122.1, 608.2c): the counters of every kind on the objects a group names, added together.
 * The engine's `aggregate` of the stat `counters`. The group is plural, as in a count of objects; "counters" has no kind of its own (the total of every kind).
 */
export const COUNTERS_AMONG = (rule: string): Parser<IrAmount> => {
  const group = counted(rule, true);
  return (ctx, pos) => {
    // "The number of time counters among permanents you control" (Kate Stewart): only that kind of counter.
    const head = spanned(pattern(/the number of (time )?counters among /iu))(ctx, pos);
    if (!head.ok) return head;
    const of = group(ctx, head.pos);
    if (!of.ok) return of;
    return {
      ok: true,
      value: {
        kind: 'aggregate',
        how: 'total',
        stat: 'counters',
        ...(head.value.value[1] === undefined ? {} : { counter: 'time' }),
        of: of.value,
        span: { start: pos, end: of.pos },
      },
      pos: of.pos,
    };
  };
};

/** "your devotion to black", "your devotion to white and blue" (CR 700.5): the colors, as the words write them. */
export const DEVOTION: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    sequence(
      literal('your devotion to '),
      satisfy(
        separatedBy1(
          map(COLOR_WORD, (m) => (m[1] ?? '').toLowerCase()),
          choice(literal(', and '), literal(', '), literal(' and ')),
        ),
        (colors) => new Set(colors).size === colors.length,
      ),
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: { kind: 'devotion', colors: r.value.value[1], span: r.value.span },
    pos: r.pos,
  };
};

/** "the number of colors in your commanders' color identity" (CR 903.4: the commanders' colors together). */
const COMMANDER_COLORS: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(/the number of colors in your commanders['’] color identity(?![\p{L}\p{N}])/iu),
  )(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'commanderColors', span: r.value.span }, pos: r.pos }
    : r;
};

/**
 * "the greatest power among those creatures" (CR 508.1, 603.2): the creatures an `attackBatch` trigger ("whenever you attack with one or more creatures") declared. Only the
 * words "those creatures": the group the text names after "among" stays with `AGGREGATE`; whether the ability is such a trigger is the engine's check (`validateCard`).
 */
const ATTACKERS_GREATEST_POWER: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(/the greatest power among (?:those|the) creatures(?![\p{L}\p{N}'’])/iu),
  )(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'attackersGreatestPower', span: r.value.span }, pos: r.pos }
    : r;
};

/**
 * "the greatest power among creatures sacrificed this way" (Shadowgrange Archfiend, CR 701.21a, 608.2h) and "the total power of the creatures sacrificed this way" (Reign of the Pit):
 * the creatures the `sacrifice` instructions earlier in the same text made players sacrifice, as they last were. Only after a sacrifice: whether one came before is the engine's check
 * (`validateCard`). Power or toughness; "creatures" and "this way" are the words.
 */
const GREATEST_AMONG_SACRIFICED: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /(?:the greatest (power|toughness) among creatures|the total (power|toughness) of (?:the )?creatures) sacrificed this way(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const total = r.value.value[2] !== undefined;
  const stat =
    (r.value.value[1] ?? r.value.value[2] ?? '').toLowerCase() === 'toughness'
      ? 'toughness'
      : 'power';
  return {
    ok: true,
    value: {
      kind: 'greatestAmongSacrificed',
      stat,
      ...(total ? { total: true as const } : {}),
      span: r.value.span,
    },
    pos: r.pos,
  };
};

/** "the number of opponents you have" (CR 102.2, 102.3: the opponents still in the game; Rot Hulk's "where X is the number of opponents you have"). */
const OPPONENT_COUNT: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the number of opponents you have(?![\p{L}\p{N}'’])/iu))(ctx, pos);
  return r.ok ? { ok: true, value: { kind: 'opponentCount', span: r.value.span }, pos: r.pos } : r;
};

/** "the number of cards you've drawn this turn" (CR 121.1, 608.2h: the cards the controller has drawn so far this turn, `cardsDrawnThisTurn`; Knowledge Is Power's "where X is ..."). */
const CARDS_DRAWN_THIS_TURN: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(/the number of cards you(?:['’]ve| have) drawn this turn(?![\p{L}\p{N}'’])/iu),
  )(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'cardsDrawnThisTurn', span: r.value.span }, pos: r.pos }
    : r;
};

/** "the greatest number of cards an opponent has drawn this turn" (Thought Sponge, CR 121.1: the cards each other player has drawn so far this turn, the most of them; `greatestCardsDrawnByAnOpponent`). Not read: "a player", "you've drawn", "the number of cards", another turn. */
const GREATEST_CARDS_DRAWN_BY_AN_OPPONENT: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(/the greatest number of cards an opponent has drawn this turn(?![\p{L}\p{N}'’])/iu),
  )(ctx, pos);
  return r.ok
    ? {
        ok: true,
        value: { kind: 'greatestCardsDrawnByAnOpponent', span: r.value.span },
        pos: r.pos,
      }
    : r;
};

/**
 * "the greatest amount of damage dealt by a source to a permanent or player this turn" (Impact Resonance, CR 120.3: for each source and each permanent or player it dealt damage to this turn,
 * the damage dealt, the greatest of them; `greatestDamageThisTurn`). Not read: another turn, only creatures, "the total amount".
 */
const GREATEST_DAMAGE_THIS_TURN: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /the greatest amount of damage dealt by a source to a permanent or player this turn(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'greatestDamageThisTurn', span: r.value.span }, pos: r.pos }
    : r;
};

/** "the number of opponents you attacked this turn" (CR 508.1b, 508.6: each opponent attacked as a player once; Korok, Liberated Rage's "where X is ..."). */
const OPPONENTS_ATTACKED_THIS_TURN: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the number of opponents you attacked this turn(?![\p{L}\p{N}'’])/iu))(
    ctx,
    pos,
  );
  return r.ok
    ? { ok: true, value: { kind: 'opponentsAttackedThisTurn', span: r.value.span }, pos: r.pos }
    : r;
};

/**
 * "the number of times ~ was kicked" (Marshal's Anthem: "return up to X target creature cards ..., where X is the number of times ~ was kicked", CR 702.33c, 702.33d): the kicks of the
 * spell the permanent came from, read as `timesKicked` is for "for each time it was kicked". The lowering decides which object "it" is.
 */
const NUMBER_OF_TIMES_KICKED: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the number of times (it|~) was kicked(?![\p{L}\p{N}'’])/iu))(ctx, pos);
  if (!r.ok) return r;
  const who = r.value.value[1] === '~' ? ('self' as const) : ('it' as const);
  return { ok: true, value: { kind: 'timesKicked', who, span: r.value.span }, pos: r.pos };
};

/**
 * "the number of opponents who control more creatures than you", "the number of opponents who control more lands than you" (Priest of the Blessed Graf), "the number of opponents who have more
 * life than you" (CR 102.2, 608.2c; Limit Break deck, Heidegger, Shinra Executive): the same
 * count as `amount.for-each-opponent` ("for each opponent who controls more creatures than you"): the opponents still in the game whose total is greater (or, with "fewer", smaller) than the
 * controller's, now. The verb goes with its stat ("controls" creatures, "has" life or cards in hand).
 */
const NUMBER_OF_OPPONENTS_WITH_MORE: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /the number of opponents who (?:(?:has|have|controls?) (more|fewer) (life|cards in hand|creatures|lands)) than you(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const word = (r.value.value[2] ?? '').toLowerCase();
  const fewer = (r.value.value[1] ?? '').toLowerCase() === 'fewer';
  const verb = /(has|have|controls?)/i.exec(r.value.value[0] ?? '')?.[1]?.toLowerCase();
  if ((word === 'creatures' || word === 'lands') !== (verb === 'control' || verb === 'controls'))
    return fail(ctx, pos);
  const stat =
    word === 'life'
      ? 'life'
      : word === 'creatures'
        ? 'creatures'
        : word === 'lands'
          ? 'lands'
          : 'cardsInHand';
  return {
    ok: true,
    value: {
      kind: 'opponentsWithMore',
      stat,
      ...(fewer ? { fewer: true as const } : {}),
      span: r.value.span,
    },
    pos: r.pos,
  };
};

/** "the greatest mana value among your commanders" (stage P32, D-147, CR 903.3, 202.3): the controller's commanders, in any zone. */
const COMMANDER_MANA_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /the greatest mana value among (your commanders|commanders you control)(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  return r.ok
    ? {
        ok: true,
        value: {
          kind: 'commanderManaValue',
          // Command Chair (CR 903.3): "commanders you control" are the permanents of any player's commanders that the controller controls, not the commanders they own.
          ...(r.value.value[1]?.toLowerCase() === 'commanders you control'
            ? { controlled: true as const }
            : {}),
          span: r.value.span,
        },
        pos: r.pos,
      }
    : r;
};

/**
 * "the greatest mana value of a commander you own on the battlefield or in the command zone" (Visions of Glory, CR 903.3, 108.3, 202.3): the commanders of the controller that are on the
 * battlefield or in the command zone now; one anywhere else does not count. Read as the engine's `commanderManaValue` with `zones`.
 */
const COMMANDER_IN_PLAY_MANA_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /the (greatest )?mana value of a commander (you|they) own on the battlefield or in the command zone(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  return r.ok
    ? {
        ok: true,
        value: {
          kind: 'commanderManaValue',
          zones: ['battlefield', 'command'],
          // Without "greatest" (Stinging Study) the controller chooses the commander whose mana value it is (CR 608.2d).
          ...(r.value.value[1] === undefined ? { chosen: true as const } : {}),
          // Imposing Grandeur: "a commander they own": the player a "may" sentence asks, read by the lowering only where that player is the one acting.
          ...(r.value.value[2]?.toLowerCase() === 'they' ? { theirs: true as const } : {}),
          span: r.value.span,
        },
        pos: r.pos,
      }
    : r;
};

/**
 * "the result" (Galadriel deck group 3, CR 706.2, 706.3b): the natural result of the die the text rolled before ("Roll a d4. Scry X, where X is the result."). Only the
 * words "the result" followed by the end of the phrase; whether a die was rolled is the lowering's check.
 */
const DIE_RESULT: Parser<IrAmount> = (ctx, pos) => {
  // "that result" (Reckless Endeavor): the result the controller chose of the two dice rolled before.
  const r = spanned(pattern(/(?:the|that) result(?![\p{L}\p{N}'’])/iu))(ctx, pos);
  return r.ok ? { ok: true, value: { kind: 'dieResult', span: r.value.span }, pos: r.pos } : r;
};

/** "the other result" (Reckless Endeavor, CR 706.3): the result of the two dice rolled before that was not chosen. */
const OTHER_DIE_RESULT: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the other result(?![\p{L}\p{N}'’])/iu))(ctx, pos);
  return r.ok ? { ok: true, value: { kind: 'otherDieResult', span: r.value.span }, pos: r.pos } : r;
};

/**
 * "the life paid as ~ entered" (Phyrexian Processor, CR 119.4, 614.12): the life the permanent paid as it entered, which it remembers. Only the words themselves; that the card
 * pays life as it enters is the lowering's and `validateCard`'s check.
 */
const LIFE_PAID_AS_ENTERED: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the life paid as ~ entered(?![\p{L}\p{N}'’])/iu))(ctx, pos);
  return r.ok
    ? { ok: true, value: { kind: 'lifePaidAsEntered', span: r.value.span }, pos: r.pos }
    : r;
};

/**
 * "the number of charge counters removed this way" (Geometric Nexus, CR 602.2b, 122.1): the counters the cost "Remove all charge counters from ~" of the ability took off. Only the
 * words themselves, with a plural kind of counter; that the cost removes counters of that kind is the lowering's and `validateCard`'s check.
 */
const COST_COUNTERS_REMOVED_THIS_WAY: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(
    pattern(
      /the number of ([+-]\d+\/[+-]\d+|[a-z]+) counters removed this way(?![\p{L}\p{N}'’])/iu,
    ),
  )(ctx, pos);
  return r.ok
    ? {
        ok: true,
        value: {
          kind: 'countersRemovedAsCost',
          counter: (r.value.value[1] ?? '').toLowerCase(),
          span: r.value.span,
        },
        pos: r.pos,
      }
    : r;
};

/**
 * "the power of the exiled card" (Redemptor Dreadnought, CR 607.2a, 208.1, 608.2h): the card a linked exile of the permanent with the ability holds ("if a card is exiled with it"), which the
 * lowering reads only after that condition. The order of words differs from `STAT_OF`'s "the exiled card's power", which names the card an instruction before it exiled.
 */
const LINKED_EXILED_STAT: Parser<IrAmount> = (ctx, pos) => {
  const m = spanned(pattern(/the (power|toughness) of the exiled card(?![\p{L}\p{N}'’])/iu))(
    ctx,
    pos,
  );
  if (!m.ok) return m;
  const of: IrNoun = {
    kind: 'noun',
    det: 'linkedExile',
    filter: { raw: 'the exiled card' },
    upTo: false,
    plural: false,
    other: false,
    span: m.value.span,
    rule: 'amount.value',
  };
  const kind = (m.value.value[1] ?? '').toLowerCase() === 'power' ? 'powerOf' : 'toughnessOf';
  return { ok: true, value: { kind, of, span: m.value.span }, pos: m.pos };
};

/**
 * "the power of the creature that died" (Death's Presence, CR 608.2h, 603.10a): the creature the dies trigger is about, as it last existed on the battlefield. The trigger's subject,
 * not "that creature" (which in an ability with a target of its own would be the target); the lowering reads it only in a dies trigger.
 */
const DIED_CREATURE_STAT: Parser<IrAmount> = (ctx, pos) => {
  const m = spanned(
    pattern(/the (power|toughness) of the (creature|permanent) that died(?![\p{L}\p{N}'’])/iu),
  )(ctx, pos);
  if (!m.ok) return m;
  const of: IrNoun = {
    kind: 'noun',
    det: 'triggerSubject',
    filter: { raw: `the ${m.value.value[2] ?? 'creature'} that died` },
    upTo: false,
    plural: false,
    other: false,
    span: m.value.span,
    rule: 'amount.value',
  };
  const kind = (m.value.value[1] ?? '').toLowerCase() === 'power' ? 'powerOf' : 'toughnessOf';
  return { ok: true, value: { kind, of, span: m.value.span }, pos: m.pos };
};

const STAT_OF_HEAD =
  /(its|that (?:creature|permanent)['’]s|the sacrificed (?:creature|permanent)['’]s|the exiled (?:card|creature)['’]s|~['’]s) (power|toughness)(?![\p{L}\p{N}])/iu;

/**
 * "its power", "that creature's toughness", "~'s power": a number read from one object (CR 208.1). The object is a
 * pronoun or `~`, left to the binding pass.
 */
const STAT_OF =
  (rule: string): Parser<IrAmount> =>
  (ctx, pos) => {
    const m = pattern(STAT_OF_HEAD)(ctx, pos);
    if (!m.ok) return m;
    const head = m.value[1] ?? '';
    // "The sacrificed creature's power" (stage P29, D-133): what the cost of the ability sacrificed (CR 602.2c, 113.7a).
    const sacrificed = head.toLowerCase().startsWith('the sacrificed');
    // "The exiled card's power" (stage P37, D-180, CR 400.7j, 608.2h): the card the instruction before it exiled, which is "that card" to the
    // binding pass (the most recent object the text named).
    const exiled = head.toLowerCase().startsWith('the exiled card');
    // "The exiled creature's power" (Yannik, Scavenging Sentinel, CR 608.2h, 113.7a): the permanent the exile before the reflexive ability chose, as it last was on the battlefield. The
    // lowering reads it only there (`ctx.exiledCreature`), so the binding pass has nothing to find for it.
    const exiledCreature = head.toLowerCase().startsWith('the exiled creature');
    const of: IrNoun = exiledCreature
      ? {
          kind: 'noun',
          det: 'exiledCreature',
          filter: { raw: head.slice(0, head.length - 2) },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + head.length - 2 },
          rule,
        }
      : exiled
        ? {
            kind: 'noun',
            det: 'anaphor',
            filter: { raw: 'that card' },
            upTo: false,
            plural: false,
            other: false,
            span: { start: pos, end: pos + head.length - 2 },
            rule,
          }
        : sacrificed
          ? {
              kind: 'noun',
              det: 'sacrificed',
              filter: { raw: head.slice(0, head.length - 2) },
              upTo: false,
              plural: false,
              other: false,
              span: { start: pos, end: pos + head.length - 2 },
              rule,
            }
          : head.startsWith('~')
            ? {
                kind: 'noun',
                det: 'self',
                filter: { raw: '~' },
                upTo: false,
                plural: false,
                other: false,
                span: { start: pos, end: pos + 1 },
                rule,
              }
            : possessedNoun(rule, head, pos);
    const span = { start: pos, end: m.pos };
    const kind = (m.value[2] ?? '').toLowerCase() === 'power' ? 'powerOf' : 'toughnessOf';
    return { ok: true, value: { kind, of, span }, pos: m.pos };
  };

/**
 * "its loyalty", "~'s loyalty" (Compel Brutality): the loyalty of a planeswalker on the battlefield, which is the number of loyalty counters on it (CR 306.5c), the engine's count of the
 * counters of that kind on the object. The object is a pronoun or `~`, left to the binding pass.
 */
const LOYALTY_OF =
  (rule: string): Parser<IrAmount> =>
  (ctx, pos) => {
    const m = pattern(/(its|~['’]s) loyalty(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (!m.ok) return m;
    const head = m.value[1] ?? '';
    const of: IrNoun = head.startsWith('~')
      ? {
          kind: 'noun',
          det: 'self',
          filter: { raw: '~' },
          upTo: false,
          plural: false,
          other: false,
          span: { start: pos, end: pos + 1 },
          rule,
        }
      : possessedNoun(rule, head, pos);
    return {
      ok: true,
      value: { kind: 'countersOn', of, counter: 'loyalty', span: { start: pos, end: m.pos } },
      pos: m.pos,
    };
  };

const MANA_VALUE_OF_HEAD =
  /(its|that (?:creature|permanent|card|spell|enchantment|saga|artifact|land|planeswalker)['’]s|the sacrificed (?:creature|permanent|artifact|enchantment)['’]s|the discarded card['’]s|the exiled creature['’]s) mana value(?![\p{L}\p{N}])/iu;

/** "its mana value", "that card's mana value" (CR 202.3). */
const MANA_VALUE_OF =
  (rule: string): Parser<IrAmount> =>
  (ctx, pos) => {
    // "the mana value of the sacrificed permanent" (Shadow, Mysterious Assassin; CR 202.3, 113.7a): the same value, as the permanent last existed on the battlefield.
    const lead = pattern(
      /the mana value of (the sacrificed (?:creature|permanent|artifact|enchantment))(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (lead.ok) {
      const name = lead.value[1] ?? '';
      const of: IrNoun = {
        kind: 'noun',
        det: 'sacrificed',
        filter: { raw: name },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: lead.pos },
        rule,
      };
      return {
        ok: true,
        value: { kind: 'manaValueOf', of, span: { start: pos, end: lead.pos } },
        pos: lead.pos,
      };
    }
    // "the mana value of that card" (Yuna's Whistle, CR 202.3, 608.2h): the possessive written the other way round.
    const ofThat = pattern(
      /the mana value of (that (?:creature|permanent|card|spell))(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (ofThat.ok) {
      const of = possessedNoun(
        rule,
        `${ofThat.value[1] ?? ''}'s`,
        pos + 'the mana value of '.length,
      );
      return {
        ok: true,
        value: { kind: 'manaValueOf', of, span: { start: pos, end: ofThat.pos } },
        pos: ofThat.pos,
      };
    }
    // "the mana value of the permanent exiled this way" (Ruinous Intrusion, CR 202.3, 608.2c, 608.2h): the target an exile instruction before it exiled, as it last was on the
    // battlefield. The binding pass names it (`Antecedent.exiled`); the words are the anaphor's text.
    const exiledWay = pattern(
      /the mana value of (the (?:permanent|card|creature|artifact|enchantment|land|planeswalker) exiled this way)(?![\p{L}\p{N}'’])/iu,
    )(ctx, pos);
    if (exiledWay.ok) {
      const start = pos + 'the mana value of '.length;
      const of: IrNoun = {
        kind: 'noun',
        det: 'anaphor',
        filter: { raw: (exiledWay.value[1] ?? '').toLowerCase() },
        upTo: false,
        plural: false,
        other: false,
        span: { start, end: exiledWay.pos },
        rule,
      };
      return {
        ok: true,
        value: { kind: 'manaValueOf', of, span: { start: pos, end: exiledWay.pos } },
        pos: exiledWay.pos,
      };
    }
    const m = pattern(MANA_VALUE_OF_HEAD)(ctx, pos);
    if (!m.ok) return m;
    const head = m.value[1] ?? '';
    // "The sacrificed permanent's mana value" (Boast, CR 202.3, 602.2c, 113.7a): what the cost of the ability sacrificed, as it last was.
    // "The discarded card's mana value" (Mercurial Chemister, CR 602.2b, 701.9a): what the cost of the ability discarded.
    // "The exiled creature's mana value" (Food Chain, CR 202.3, 113.7a): the creature the cost of the mana ability exiled; only that lowering reads it (and the reflexive ones).
    if (head.toLowerCase().startsWith('the exiled creature')) {
      const creature: IrNoun = {
        kind: 'noun',
        det: 'exiledCreature',
        filter: { raw: head.slice(0, head.length - 2) },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + head.length - 2 },
        rule,
      };
      return {
        ok: true,
        value: { kind: 'manaValueOf', of: creature, span: { start: pos, end: m.pos } },
        pos: m.pos,
      };
    }
    const of: IrNoun =
      head.toLowerCase().startsWith('the sacrificed') ||
      head.toLowerCase().startsWith('the discarded')
        ? {
            kind: 'noun',
            det: head.toLowerCase().startsWith('the discarded') ? 'discardedCost' : 'sacrificed',
            filter: { raw: head.slice(0, head.length - 2) },
            upTo: false,
            plural: false,
            other: false,
            span: { start: pos, end: pos + head.length - 2 },
            rule,
          }
        : possessedNoun(rule, head, pos);
    return {
      ok: true,
      value: { kind: 'manaValueOf', of, span: { start: pos, end: m.pos } },
      pos: m.pos,
    };
  };

/** "your life total" (CR 119.1: a player's life total, read as the instruction runs; D-626). */
const LIFE_TOTAL =
  (rule: string): Parser<IrAmount> =>
  (ctx, pos) => {
    const r = spanned(pattern(/your life total(?![\p{L}\p{N}'’])/iu))(ctx, pos);
    if (!r.ok) return r;
    const of: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: r.value.span,
      rule,
    };
    return { ok: true, value: { kind: 'lifeTotalOf', of, span: r.value.span }, pos: r.pos };
  };

/**
 * "the number of creature cards exiled this way" (Grey Host Reinforcements, CR 608.2c, 404.1): the creature cards an `exile` before it exiled, from a graveyard or anywhere else, which the
 * engine counts as `thisWay` `exiledCreatureCards` (a token is not a card). The lowering refuses it unless the same text exiled before.
 */
const CREATURE_CARDS_EXILED_THIS_WAY: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the number of creature cards exiled this way(?![\p{L}\p{N}])/iu))(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      kind: 'thisWay',
      what: 'exiledCreatureCards',
      words: ['creature'],
      span: r.value.span,
    },
    pos: r.pos,
  };
};

/**
 * "the number of counters removed this way" (Eventide's Shadow, CR 122.1, 608.2c): the counters the `removeChosenCounters` before it took off, which the engine counts as `thisWay`
 * `countersRemoved`. The lowering refuses it unless the same text removed counters before.
 */
const COUNTERS_REMOVED_THIS_WAY: Parser<IrAmount> = (ctx, pos) => {
  const r = spanned(pattern(/the number of counters removed this way(?![\p{L}\p{N}])/iu))(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: { kind: 'thisWay', what: 'countersRemoved', words: ['counter'], span: r.value.span },
    pos: r.pos,
  };
};

/**
 * "the difference between that creature's power and its toughness" (Jaws of Defeat, CR 608.2c): the positive gap between two numbers read from objects (`STAT_OF`), the engine's
 * `difference`. Only two stats of objects, joined by " and ".
 */
const DIFFERENCE = (rule: string): Parser<IrAmount> => {
  const stat = STAT_OF(rule);
  return (ctx, pos) => {
    const r = spanned(sequence(literal('the difference between '), stat, literal(' and '), stat))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const [, first, , second] = r.value.value;
    return {
      ok: true,
      value: { kind: 'difference', of: [first, second], span: r.value.span },
      pos: r.pos,
    };
  };
};

/** One number read from the game: what "plus", "half" and "twice" combine. */
const ATOM = (rule: string): Parser<IrAmount> =>
  choice(
    COMMANDER_IN_PLAY_MANA_VALUE,
    DIFFERENCE(rule),
    HISTORY_VALUE,
    // Stage P44 (D-195): "the number of profit votes" (the words "votes" end it, so no count of objects is mistaken for it).
    VOTES_AMOUNT,
    // CR 205.2a: "the number of card types among cards in your graveyard" (before the count of objects, which reads no "card types").
    CARD_TYPES_AMONG_VALUE,
    DIFFERENT_POWERS_VALUE,
    CARD_TYPES_AMONG_THOSE_VALUE,
    // CR 122.1: "the number of different kinds of counters among permanents you control", before the count of objects.
    COUNTER_KINDS_AMONG_VALUE,
    // CR 205.3i (Domain): "the number of basic land types among lands you control", before the count of objects.
    BASIC_LAND_TYPES_AMONG_VALUE,
    // CR 205.3j (Tam, the Possibility): "the number of planeswalker types among planeswalkers you control", before the count of objects.
    PLANESWALKER_TYPES_AMONG_VALUE,
    // CR 700.8: "the number of creatures in your party", before the count of objects, which reads no "in your party".
    PARTY_SIZE_VALUE,
    // CR 702.33c (Marshal's Anthem): "the number of times ~ was kicked".
    TIMES_KICKED_VALUE,
    // CR 702.140c, 730.2 (Insatiable Hemophage): "the number of times ~ has mutated", before the count of objects.
    TIMES_MUTATED_VALUE,
    // CR 105.2 (Vivid): "the number of colors among permanents you control", before the count of objects, which reads no "colors among".
    COLORS_AMONG_VALUE,
    NUMBER_OF_ANY_COUNTERS(rule),
    NUMBER_OF_COUNTERS(rule),
    NUMBER_OF_COUNTERS_ON_GROUP(rule),
    // Scions & Spellcraft deck, group A: "the number of your opponents who were dealt combat damage by ~ this turn", before the count of objects.
    NUMBER_OF_PLAYERS_WHO,
    COUNTERS_REMOVED_THIS_WAY,
    CREATURE_CARDS_EXILED_THIS_WAY,
    COUNTERS_AMONG(rule),
    // Mana Cannons (CR 105.2): "the number of colors that spell is", before the count of objects.
    SPELL_COLORS_AMOUNT,
    // Strange new worlds (CR 201.2): "the number of differently named lands you control", before the count of objects.
    DIFFERENT_NAMES_COUNT,
    NUMBER_OF(rule),
    GREATEST_SHARED_CREATURE_TYPE(rule),
    GREATEST_COUNT_OF_AN_OPPONENT(rule),
    GREATEST_AMONG_SACRIFICED,
    AGGREGATE(rule),
    ATTACKERS_GREATEST_POWER,
    DEVOTION,
    COMMANDER_COLORS,
    OPPONENT_COUNT,
    CARDS_DRAWN_THIS_TURN,
    GREATEST_CARDS_DRAWN_BY_AN_OPPONENT,
    GREATEST_DAMAGE_THIS_TURN,
    OPPONENTS_ATTACKED_THIS_TURN,
    NUMBER_OF_TIMES_KICKED,
    // Limit Break deck, group 4 (Heidegger, Shinra Executive): "the number of opponents who control more creatures than you".
    NUMBER_OF_OPPONENTS_WITH_MORE,
    // Counter Blitz deck, group C (Summon: Yojimbo): "the number of opponents who control a creature with power 4 or greater".
    NUMBER_OF_OPPONENTS_WHO_CONTROL,
    // Corrupted (Glissa's Retriever): "the number of opponents who have three or more poison counters".
    NUMBER_OF_OPPONENTS_WITH_POISON,
    // Wolfcaller's Howl: "the number of your opponents with four or more cards in hand".
    NUMBER_OF_OPPONENTS_WITH_CARDS_IN_HAND,
    // Hordewing Skaab (CR 603.2c): "the number of opponents dealt damage this way".
    NUMBER_OF_OPPONENTS_DEALT_DAMAGE_THIS_WAY,
    COMMANDER_MANA_VALUE,
    LINKED_EXILED_STAT,
    DIED_CREATURE_STAT,
    STAT_OF(rule),
    LOYALTY_OF(rule),
    MANA_VALUE_OF(rule),
    LIFE_TOTAL(rule),
    // Stage P39 (D-184): "the amount of mana spent to cast it".
    MANA_SPENT_AMOUNT,
    // Stage P68 (D-230): "the amount of damage ~ dealt to that player".
    DAMAGE_DEALT_AMOUNT,
    // Galadriel deck group 3 (CR 706.2): "the result" of a die rolled earlier in the text.
    DIE_RESULT,
    OTHER_DIE_RESULT,
    // Phyrexian Processor (CR 119.4, 614.12): "the life paid as ~ entered".
    LIFE_PAID_AS_ENTERED,
    COST_COUNTERS_REMOVED_THIS_WAY,
    // Death Toll deck, group D (CR 202.3, 608.2h): "the total mana value of permanents destroyed this way".
    DESTROYED_VALUE_AMOUNT,
    // Blame Game deck (Havoc Eater, CR 701.15a): "the total power of creatures goaded this way".
    GOADED_POWER_AMOUNT,
    // Undead Unleashed deck (Stitcher Geralf, CR 208.1, 608.2c): "the total power of the cards exiled this way".
    MOVED_TOTAL_AMOUNT,
    // Surrounded by Orcs (CR 701.47a, 701.47b): "the amassed Army's power".
    AMASSED_ARMY_POWER,
    // Fall of Cair Andros (CR 120.10): "that excess damage".
    EXCESS_DAMAGE_OF_TRIGGER,
    // Razorfield Ripper (CR 107.14, 122.1): "the amount of {E} you have".
    ENERGY_YOU_HAVE,
    // Azlask, the Swelling Scourge (issue 115, CR 122.1): "the number of experience counters you have".
    EXPERIENCE_YOU_HAVE,
    // Notorious Throng (CR 120.3, 102.2): "the damage dealt to your opponents this turn".
    DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN,
    // Vault 12: The Necropolis (CR 122.1i, 728.1): "the total number of rad counters among players".
    RAD_COUNTERS_VALUE,
  );

/** "half <atom>, rounded down" (CR 107.1a: the text always says how it rounds). */
const HALF = (rule: string): Parser<IrAmount> => {
  const atom = ATOM(rule);
  return (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('half '),
        atom,
        map(
          pattern(/, rounded (down|up)(?![\p{L}\p{N}])/iu),
          (m) => (m[1] ?? '').toLowerCase() as 'down' | 'up',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of, round] = r.value.value;
    return { ok: true, value: { kind: 'half', of, round, span: r.value.span }, pos: r.pos };
  };
};

const TIMES_WORDS: Readonly<Record<string, number>> = {
  twice: 2,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

/** "twice <atom>", "three times <atom>": a whole number of 2 or more times an amount. */
const MULTIPLE = (rule: string): Parser<IrAmount> => {
  const atom = ATOM(rule);
  const head = map(
    pattern(/(twice|two times|three times|four times|five times) /i),
    (m) => TIMES_WORDS[(m[1] ?? '').toLowerCase().split(' ')[0] ?? ''] ?? 0,
  );
  return (ctx, pos) => {
    const r = spanned(sequence(head, atom))(ctx, pos);
    if (!r.ok) return r;
    const [factor, of] = r.value.value;
    if (factor < 2) return fail(ctx, pos);
    return { ok: true, value: { kind: 'multiple', factor, of, span: r.value.span }, pos: r.pos };
  };
};

/** "<atom> plus <atom> ...": the sum of two or more; a single atom is just that amount. */
const SUM_OR_ATOM = (rule: string): Parser<IrAmount> => {
  const atom = ATOM(rule);
  return (ctx, pos) => {
    // D-638 (Prismari deck group 1): "one plus the number of instant and sorcery spells you've cast this turn": a plain 1 more than the amount that follows.
    const one = literal('one plus ')(ctx, pos);
    // Issue 144 (Broadside Bombardiers): "2 plus the sacrificed permanent's mana value": a plain whole number of digits more than the amount that follows.
    const digits = pattern(/([1-9][0-9]*) plus /u)(ctx, pos);
    const lead = one.ok
      ? { pos: one.pos, value: 1 }
      : digits.ok
        ? { pos: digits.pos, value: Number(digits.value[1]) }
        : null;
    const first = atom(ctx, lead === null ? pos : lead.pos);
    if (!first.ok) return first;
    const parts: IrAmount[] =
      lead === null
        ? [first.value]
        : [{ kind: 'number', value: lead.value, span: { start: pos, end: lead.pos } }, first.value];
    let at = first.pos;
    for (;;) {
      const plus = literal(' plus ')(ctx, at);
      if (!plus.ok) break;
      const next = atom(ctx, plus.pos);
      if (!next.ok) {
        // Sea Gate Restoration (CR 107.1, 608.2c): "the number of cards in your hand plus one": a plain whole number added to the amounts before it.
        const plain = pattern(/(one|[1-9][0-9]*)(?![\p{L}\p{N}/])/iu)(ctx, plus.pos);
        if (!plain.ok) break;
        const word = (plain.value[1] ?? '').toLowerCase();
        parts.push({
          kind: 'number',
          value: word === 'one' ? 1 : Number(word),
          span: { start: plus.pos, end: plain.pos },
        });
        at = plain.pos;
        continue;
      }
      parts.push(next.value);
      at = next.pos;
    }
    if (parts.length === 1) return first;
    return {
      ok: true,
      value: { kind: 'sum', of: parts, span: { start: pos, end: at } },
      pos: at,
    };
  };
};

/**
 * "<atom or sum> minus 4" (D-321, CR 107.1b: a calculation that would be negative uses 0): a whole number of 1 or more taken away, in digits as the
 * cards write it ("the number of cards in your hand minus 4"). Without the suffix it is the atom or the sum itself.
 */
const MINUS_OR_SUM = (rule: string): Parser<IrAmount> => {
  const base = SUM_OR_ATOM(rule);
  return (ctx, pos) => {
    const first = base(ctx, pos);
    if (!first.ok) return first;
    // "minus one" is written as a word (Proft's Eidetic Memory, CR 107.1).
    const minus = pattern(/ minus ([1-9][0-9]*|one)(?![\p{L}\p{N}])/u)(ctx, first.pos);
    if (!minus.ok) {
      // Mr. Foxglove (CR 107.1b): "the number of cards in defending player's hand minus the number of cards in your hand": an amount taken away, the result floored at 0.
      const word = literal(' minus ')(ctx, first.pos);
      if (!word.ok) return first;
      const second = base(ctx, word.pos);
      if (!second.ok) return first;
      return {
        ok: true,
        value: {
          kind: 'difference',
          of: [first.value, second.value],
          ordered: true,
          span: { start: pos, end: second.pos },
        },
        pos: second.pos,
      };
    }
    return {
      ok: true,
      value: {
        kind: 'minus',
        of: first.value,
        by: minus.value[1] === 'one' ? 1 : Number(minus.value[1]),
        span: { start: pos, end: minus.pos },
      },
      pos: minus.pos,
    };
  };
};

/**
 * "<value> or <value>, whichever is greater" (CR 608.2c, 107.1: both are worked out as the instruction runs and the greater, or with "less" the lesser, is
 * used): two amounts of the kinds `MINUS_OR_SUM` reads, joined by "or" and closed by the "whichever" clause the text always carries. Without the clause
 * the words are not read (an "or" alone chooses between things, not numbers).
 */
const EXTREME = (rule: string): Parser<IrAmount> => {
  const part = MINUS_OR_SUM(rule);
  return (ctx, pos) => {
    const first = part(ctx, pos);
    if (!first.ok) return first;
    const or = literal(' or ')(ctx, first.pos);
    if (!or.ok) return or;
    const second = part(ctx, or.pos);
    if (!second.ok) return second;
    const tail = pattern(/, whichever is (greater|less)(?![\p{L}\p{N}])/u)(ctx, second.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'extreme',
        pick: tail.value[1] === 'greater' ? 'greater' : 'lesser',
        of: [first.value, second.value],
        span: { start: pos, end: tail.pos },
      },
      pos: tail.pos,
    };
  };
};

/**
 * "the greatest number of artifacts an opponent controls" (Cavern-Hoard Dragon, CR 109.4, 608.2c): the most of a plural kind of permanent any one opponent controls, the engine's
 * `greatestCountOfAnOpponent`. The kind is a plural type phrase with no controller of its own. Not read: "the greatest number of artifacts" alone, "your opponents control", "you control",
 * a singular kind, "among".
 */
const GREATEST_COUNT_OF_AN_OPPONENT = (rule: string): Parser<IrAmount> => {
  const phrase = sequence(literal('the greatest number of '), permanentPhrase(true, 'all'));
  return (ctx, pos) => {
    const r = spanned(phrase)(ctx, pos);
    if (!r.ok) return r;
    const [, filter] = r.value.value;
    // The phrase reads " an opponent controls" as the controller `opponent`; "your opponents control" is the same controller, so the words are checked.
    // Investigator's Journal (CR 109.4): "the greatest number of creatures a player controls" has no controller in the phrase; the words " a player controls" follow it.
    const anyPlayer = filter.controller === undefined;
    const tail = anyPlayer ? literal(' a player controls')(ctx, r.pos) : null;
    if (anyPlayer ? tail === null || !tail.ok : filter.controller !== 'opponent') {
      return fail(ctx, pos);
    }
    if (!anyPlayer && !/ an opponent controls$/iu.test(ctx.text.slice(pos, r.pos))) {
      return fail(ctx, pos);
    }
    const end = tail?.ok === true ? tail.pos : r.pos;
    const { controller: _opponent, ...kind } = filter;
    const of: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...kind, raw: ctx.text.slice(pos + 'the greatest number of '.length, r.pos) },
      upTo: false,
      plural: true,
      other: false,
      span: r.value.span,
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'greatestCountOfAnOpponent',
        of,
        span: { start: r.value.span.start, end },
        ...(anyPlayer ? { anyPlayer: true as const } : {}),
      },
      pos: end,
    };
  };
};

/**
 * "the greatest number of creatures you control that have a creature type in common" (Skemfar Shadowsage, CR 205.3m, 608.2c): the most creatures of a group that share one creature type,
 * the engine's `greatestSharedCreatureType`. The kind is a plural creature phrase that names its controller. Not read: a singular kind, "a creature type" other than "in common", a group
 * of cards in a zone outside the battlefield.
 */
const GREATEST_SHARED_CREATURE_TYPE = (rule: string): Parser<IrAmount> => {
  const phrase = sequence(
    literal('the greatest number of '),
    permanentPhrase(true, 'all'),
    literal(' that have a creature type in common'),
  );
  return (ctx, pos) => {
    const r = spanned(phrase)(ctx, pos);
    if (!r.ok) return r;
    const filter = r.value.value[1];
    if (filter.controller === undefined || filter.types?.includes('creature') !== true) {
      return fail(ctx, pos);
    }
    const of: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...filter,
        raw: ctx.text.slice(pos + 'the greatest number of '.length, r.pos),
      },
      upTo: false,
      plural: true,
      other: false,
      span: r.value.span,
      rule,
    };
    return {
      ok: true,
      value: { kind: 'greatestSharedCreatureType', of, span: r.value.span },
      pos: r.pos,
    };
  };
};

/** Any value phrase: arithmetic first, then the atoms (and their sums, less a number). */
export const VALUE = (rule: string): Parser<IrAmount> =>
  choice(HALF(rule), MULTIPLE(rule), EXTREME(rule), MINUS_OR_SUM(rule));

/** The kinds the older "equal to ..." rules read, which `amount.equal-to` leaves to them. */
const OLDER_EQUAL_KINDS: ReadonlySet<string> = new Set([
  'countOf',
  'powerOf',
  'manaValueOf',
  'lifeLostThisWay',
]);

/**
 * `amount.equal-to`: "equal to the greatest power among creatures you control", "equal to that creature's
 * toughness", "equal to your devotion to black", "equal to half the number of Zombies you control, rounded down",
 * "equal to the number of Zombies you control plus the number of lands you control", "equal to the number of
 * colors in your commanders' color identity": the value phrases that `amount.number-of`, `amount.power-of` and
 * `amount.mana-value-of` do not read (CR 107.1, 208.1, 700.5, 903.4, 608.2c: the amount is worked out as the
 * instruction runs). After "gain life", "lose life", "draw cards", "mill", "deals damage" and the like.
 */
export const AMOUNT_EQUAL_TO = defineRule<IrAmount>({
  id: 'amount.equal-to',
  family: 'amount',
  leading: ['equal'],
  cites: [
    'CR 107.1a (Numbers and Symbols)',
    'CR 208.1 (Power/Toughness)',
    'CR 700.5 (Devotion)',
    'CR 903.4 (Commander)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'equal to the amount of life you gained this turn',
    'equal to the number of creatures in your party',
    'equal to the number of nontoken creatures you had enter the battlefield under your control this turn',
    'equal to the number of creatures that entered the battlefield under your control this turn',
    'equal to the greatest power among creatures you control',
    'equal to the total power of creatures you control',
    // CR 105.2 (Vivid): the colors the permanents you control have between them, each once.
    'equal to the number of colors among permanents you control',
    'equal to the greatest mana value among artifacts you control',
    "equal to that creature's toughness",
    'equal to its toughness',
    // Compel Brutality (CR 306.5c): the loyalty counters on the planeswalker the text named.
    'equal to its loyalty',
    "equal to ~'s loyalty",
    // Issue 1052 (Study the Classics, CR 122.1): the counters of one kind on the creature the text named, "that creature".
    'equal to the number of +1/+1 counters on that creature',
    // CR 608.2c: the positive gap between two numbers.
    "equal to the difference between that creature's power and its toughness",
    "equal to the sacrificed creature's power",
    'equal to your devotion to black',
    'equal to your devotion to black and red',
    'equal to half the number of creatures you control, rounded down',
    'equal to the number of cards in your hand plus the number of lands you control minus 1',
    // Sea Gate Restoration (CR 107.1, 608.2c): a plain whole number added to the amount.
    'equal to the number of cards in your hand plus one',
    'equal to the number of creatures you control plus 2',
    'equal to half the number of cards in your hand, rounded up',
    'equal to the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards',
    'equal to the number of colors in your commanders’ color identity',
    'equal to the number of opponents you have',
    'equal to the mana value of the sacrificed permanent',
    'equal to the mana value of the sacrificed creature',
    'equal to the mana value of the sacrificed enchantment',
    // Mercurial Chemister (CR 602.2b, 701.9a): the card the cost of the ability discarded.
    "equal to the discarded card's mana value",
    'equal to twice the number of creatures you control',
    'equal to the number of +1/+1 counters on ~',
    // Toph, the Blind Bandit (CR 122.1): the counters of a kind on the permanents of a group.
    'equal to the number of +1/+1 counters on lands you control',
    // CR 608.2c: the creature cards an exile before it exiled (Grey Host Reinforcements).
    'equal to the number of creature cards exiled this way',
    // Stage P44 (D-195, CR 701.38a): the votes for one option of the vote earlier in the text.
    'equal to the number of profit votes',
    'equal to twice the number of security votes',
    'equal to the number of profit votes plus the number of security votes',
    'equal to half the number of gold votes, rounded down',
    // CR 608.2c: the greater (or the lesser) of two amounts.
    'equal to the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater',
    'equal to the number of creatures you control or the number of cards in your hand, whichever is less',
    // Thought Sponge (CR 121.1): the most cards one other player has drawn so far this turn.
    'equal to the greatest number of cards an opponent has drawn this turn',
  ],
  rejects: [
    'equal to the number of Zombies you control or the number of Zombie cards in your graveyard',
    'equal to the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is smaller',
    'equal to the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater and',
    'equal to the number of Zombies you control, whichever is greater',
    'equal to the number of +1/+1 counters on lands',
    'equal to the number of +1/+1 counters on land you control',
    'equal to the number of counters on lands you control',
    'equal to the number of lands counters on lands you control',
    'equal to the number of lands you control',
    'equal to the number of opponents',
    'equal to the number of opponents you control',
    'equal to its power',
    "equal to the difference between that creature's power",
    "equal to the difference between that creature's power and its",
    "equal to the difference between that creature's power and its toughness and",
    "equal to that creature's power",
    'equal to its mana value',
    'equal to the mana value of the sacrificed',
    'equal to the mana value of the sacrificed land',
    'equal to the mana value of a sacrificed permanent',
    'equal to the total life lost this way',
    'equal to the number of creature cards exiled',
    'equal to the number of creature cards exiled this',
    'equal to the number of creatures exiled this way',
    'equal to the greatest power among creatures',
    'equal to the greatest power of creatures you control',
    'equal to the total power',
    'equal to your devotion to',
    'equal to your devotion to black and black',
    'equal to half the number of creatures you control',
    'equal to half the number of creatures you control, rounded',
    'equal to the number of creatures you control plus',
    'equal to the number of creatures you control plus 1/+1',
    'equal to the number of cards in your hand plus the number of lands you control minus',
    'equal to the number of cards in your hand plus the number of lands you control minus 0',
    'equal to one times the number of creatures you control',
    'equal to its',
    'equal to its loyalty counters',
    'equal to the loyalty',
    'the greatest power among creatures you control',
    'equal to the number of votes',
    'equal to the number of profit vote',
    'equal to the number of your votes',
    'equal to the number of all votes',
    'equal to the number of profit or security votes',
    'equal to the number of profit votes for',
    'equal to the number of Profit votes cast',
    'equal to the greatest number of cards a player has drawn this turn',
    "equal to the greatest number of cards you've drawn this turn",
    'equal to the greatest number of cards an opponent has drawn',
    'equal to the number of cards an opponent has drawn this turn',
  ],
  // Read quietly: a value this rule does not read stops where the older "equal to ..." rules stop, as it did before it.
  parse: quiet((ctx, pos) => {
    const head = literal('equal to ')(ctx, pos);
    if (!head.ok) return head;
    const value = VALUE('amount.equal-to')(ctx, head.pos);
    if (!value.ok) return value;
    // "equal to the sacrificed creature's power" (CR 602.2c, 113.7a): the older rules read only "its" and "that creature's", so this one reads the sacrificed object.
    const sacrificedStat =
      (value.value.kind === 'powerOf' || value.value.kind === 'manaValueOf') &&
      (value.value.of.det === 'sacrificed' || value.value.of.det === 'discardedCost');
    if (OLDER_EQUAL_KINDS.has(value.value.kind) && !sacrificedStat) return fail(ctx, pos);
    return value;
  }),
});

/**
 * `amount.where-x`: "where X is the number of Zombies you control", "where X is the greatest power among
 * creatures you control", "where X is that creature's power", "where X is your devotion to black", "where X is half
 * the number of Zombies you control, rounded down" (CR 107.3c: the text defines X, and "that's the value of X while
 * that spell or ability is on the stack": it is read wherever the sentence says X, as that instruction runs, so it
 * may change between two instructions). It ends a sentence after a comma, and the node it makes is the amount X
 * stands for.
 */
export const AMOUNT_WHERE_X = defineRule<IrAmount>({
  id: 'amount.where-x',
  family: 'amount',
  leading: ['where'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 107.3 (Numbers and Symbols)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'where X is the number of Zombies you control',
    // CR 102.2: the opponents still in the game.
    'where X is the number of opponents you have',
    // CR 121.1 (Knowledge Is Power): the cards the controller has drawn this turn.
    "where X is the number of cards you've drawn this turn",
    // CR 702.33c: the kicks of a permanent's spell (Marshal's Anthem).
    'where X is the number of times ~ was kicked',
    'where X is the number of Zombies you control or the number of Zombie cards in your graveyard, whichever is greater',
    'where X is the number of creatures on the battlefield',
    'where X is the number of creatures they control of the chosen type',
    'where X is the number of creatures in your party',
    // Tam, the Possibility (CR 205.3j): each planeswalker type once.
    'where X is the number of planeswalker types among planeswalkers you control',
    // Cruel Calculations (CR 404.1, 701.17): a target player's cards milled, or put there from their library, this turn.
    "where X is the number of cards that were put into target player's graveyard from their library this turn",
    // CR 201.2 (Deep Space Scan): each name of the lands once.
    'where X is the number of differently named lands you control',
    'where X is the number of creatures attacking you',
    'where X is the greatest power among creatures you control',
    'where X is the total power of creatures you control',
    "where X is that creature's power",
    "where X is that creature's toughness",
    // Death's Presence (CR 608.2h): the creature a dies trigger is about, as it last existed.
    'where X is the power of the creature that died',
    'where X is the toughness of the permanent that died',
    'where X is the sacrificed creature’s power',
    'where X is its power',
    'where X is your devotion to black',
    'where X is half the number of Zombies you control, rounded down',
    // Issue 25 (D-321, CR 107.1b): a number taken away, a negative result counting as 0.
    'where X is the number of cards in your hand minus 4',
    // Realm Seekers (CR 402.1): the cards in the hands of every player.
    "where X is the total number of cards in all players' hands",
    'where X is the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards',
    'where X is the number of +1/+1 counters on ~',
    // A card the text names by a person's pronoun (Kes, Evolving Telepath).
    'where X is the number of time counters on her',
    'where X is the number of +1/+1 counters on him',
    'where X is that card’s mana value',
    'where X is the mana value of that card',
    // Ride the Avalanche (CR 202.3, 603.7c): the spell that caused a delayed cast trigger, the possessive written the other way round.
    'where X is the mana value of that spell',
    // Prismari deck, group 2 (D-646, CR 202.3): the spell that caused a cast trigger.
    "where X is that spell's mana value",
    'where X is the amount of mana spent to cast that spell',
    "where X is the greatest mana value among instant and sorcery spells you've cast this turn",
    // Mana Cannons (CR 105.2, 601.2i): how many colors the spell that caused a cast trigger has.
    'where X is the number of colors that spell is',
    // Wolfcaller's Howl (CR 402.1, 102.2): the opponents with a hand of a size.
    'where X is the number of your opponents with four or more cards in hand',
    'where X is the number of opponents who have one or fewer cards in hand',
    // Stage P39 (D-184, CR 601.2h): the mana spent to cast the spell the ability is on.
    'where X is the amount of mana spent to cast it',
    // Issue 310 (Converge, CR 105.1): how many of the five colors the mana spent had.
    'where X is the number of colors of mana spent to cast it',
    'where X is the number of colors of mana spent to cast ~',
    // Stage P37 (D-180): the card an earlier instruction exiled.
    "where X is the exiled card's power",
    // Yannik, Scavenging Sentinel (CR 608.2h, 113.7a): the creature the exile before the reflexive ability chose, as it last was on the battlefield.
    "where X is the exiled creature's power",
    // Redemptor Dreadnought (CR 607.2a): the card a linked exile of the permanent holds.
    'where X is the power of the exiled card',
    // Stage P32 (D-147): the commanders' mana value, and a total read as the spell is cast.
    'where X is the greatest mana value among your commanders',
    // Command Chair (CR 903.3): the commanders of any player that the controller controls.
    'where X is the greatest mana value among commanders you control',
    // CR 903.3, 108.3: the commanders you own that are on the battlefield or in the command zone (Visions of Glory).
    'where X is the greatest mana value of a commander you own on the battlefield or in the command zone',
    // Stinging Study (CR 608.2d): without "greatest", the controller chooses the commander.
    'where X is the mana value of a commander you own on the battlefield or in the command zone',
    // Imposing Grandeur (CR 903.3, 101.4): the player of an "each player may" sentence, who acts as "you".
    'where X is the greatest mana value of a commander they own on the battlefield or in the command zone',
    'where X is the greatest power among creatures you control as you cast ~',
    // Impact Resonance (CR 120.3): the most one source has dealt one permanent or player this turn.
    'where X is the greatest amount of damage dealt by a source to a permanent or player this turn',
    // Galadriel deck group 3 (CR 706.2): the die rolled before.
    'where X is the result',
    // CR 205.2a: the card types of the cards of a graveyard.
    'where X is the number of card types among cards in your graveyard',
    // CR 702.33c (Marshal's Anthem): the kicks of the spell the permanent came from.
    'where X is the number of times ~ was kicked',
    // CR 105.2 (Vivid): the colors the permanents you control have between them, each once.
    'where X is the number of colors among permanents you control',
    // Death Toll deck, group D (CR 202.3, 608.2h): what a destroy before it in the text destroyed.
    'where X is the total mana value of permanents destroyed this way',
    // CR 109.4, 608.2c: the permanents of the player a target before it names.
    'where X is the greatest power among creatures they control',
    // Cavern-Hoard Dragon (CR 109.4): the most of a kind of permanent one opponent controls.
    'where X is the greatest number of artifacts an opponent controls',
    // Skemfar Shadowsage (CR 205.3m): the most creatures that share one creature type.
    'where X is the greatest number of creatures you control that have a creature type in common',
    // CR 119.9: the life of the gain a "whenever you gain life" trigger is about.
    'where X is the amount of life you gained',
    // Elminster (CR 701.22): the cards looked at by the scry that caused the trigger.
    'where X is the number of cards looked at while scrying this way',
    // The Wise Mothman (CR 701.17a, 603.2c): the cards of the kind the trigger names that were milled.
    'where X is the number of nonland cards milled this way',
    'where X is the number of cards put into their graveyard from anywhere this turn',
    // CR 120.2a: the opponents a source dealt combat damage to this turn.
    'where X is the number of your opponents who were dealt combat damage by ~ or a Dragon this turn',
    'where X is the number of opponents that were dealt combat damage this turn',
    'where X is the number of players who control more lands than you',
    'where X is the number of players who control at least two more lands than you',
    // Priest of the Blessed Graf (CR 102.2): the other players, who are opponents.
    'where X is the number of opponents who control more lands than you',
    // Surrounded by Orcs (CR 701.47a, 701.47b, 208.1): the Army the amass before it chose.
    "where X is the amassed Army's power",
    'where X is the amassed Army’s power',
    // Fall of Cair Andros (CR 120.10): the excess of the damage the trigger is about.
    'where X is that excess damage',
    // Demon of Fate's Design (CR 202.3, 602.2c, 113.7a): the enchantment the cost of the ability sacrificed.
    "where X is the sacrificed enchantment's mana value",
    // Razorfield Ripper (CR 107.14, 122.1): the energy counters the controller has.
    'where X is the amount of {E} you have',
    // Azlask, the Swelling Scourge (issue 115, CR 122.1): the experience counters the controller has.
    'where X is the number of experience counters you have',
    // Rowan, Scion of War (CR 119.3): the life the controller lost this turn.
    'where X is the amount of life you lost this turn',
    // Greven, Predator Captain (CR 119.3): the same, said "you've lost".
    "where X is the amount of life you've lost this turn",
    'where X is the amount of life you’ve lost this turn',
  ],
  rejects: [
    'where X is the greatest amount of damage dealt by a source to a creature this turn',
    "where X is the amount of life you've lost",
    "where X is the amount of life you've lost this turns",
    'where X is the amount of life your opponents have lost this turn',
    'where X is the power of the creature that dies',
    'where X is the power of the creature',
    "where X is the amassed Army's toughness",
    'where X is the amassed Army',
    "where X is the amassed creature's power",
    'where X is that excess',
    'where X is the excess damage',
    'where X is the total mana value of creatures destroyed this way',
    'where X is the total mana value of permanents destroyed',
    'where X is the greatest mana value of permanents destroyed this way',
    'where X is the results',
    'where X is the number of colors among permanents',
    'where X is the number of colors among permanents your opponents control',
    'where X is the greatest number of artifacts your opponents control',
    'where X is the greatest number of artifacts you control',
    'where X is the greatest number of artifact an opponent controls',
    'where X is the greatest number of artifacts',
    'where X is the result of',
    'where X is',
    'where X is 3',
    'where X is the number of creatures',
    'where X is the number of times that creature was kicked',
    'where X is the number of times it was cast',
    'where X is the number of opponents',
    'where X is the number of opponents you control',
    'where X is the number of times ~ was',
    'where X is the number of times you were kicked',
    'where Y is the number of Zombies you control',
    'where x is the number of Zombies you control',
    'where X is half the number of Zombies you control',
    'where X is the greatest power among creatures you control as you cast it',
    'where X is the greatest mana value among commanders',
    'where X is the greatest mana value of a commander you own on the battlefield',
    'where X is the greatest mana value of a commander you own in the command zone',
    'where X is the greatest mana value of a commander an opponent owns on the battlefield or in the command zone',
    'where X is the number of Zombies you control.',
    'where X is the number of cards in your hand minus',
    'where X is the number of cards an opponent has drawn this turn',
    "where X is the number of cards you've drawn",
    'where X is the number of cards in your hand minus 0',
    'where X is the number of cards in your hand minus four',
    'where X is the number of cards in your hand minus X',
    'X is the number of Zombies you control',
    'where X is the amount of mana spent',
    'where X is the mana spent to cast it',
    'where X is your life',
    'where X is the amount of life you gain',
    'where X is the number of opponents that were dealt damage this turn',
    'where X is the number of your opponents who was dealt combat damage by ~ this turn',
    'where X is the number of your opponents who were dealt combat damage by ~ or a Dragon',
    'where X is the number of creatures who lost life this turn',
    'where X is the amount of life you gained last turn',
    'where X is the number of cards looked at while scrying',
    'where X is the amount of {E} an opponent has',
    'where X is the number of {E} you have',
    'where X is the amount of {E}{E} you have',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/where X is /)(ctx, pos);
    if (!head.ok) return head;
    return VALUE('amount.where-x')(ctx, head.pos);
  },
});

/**
 * `amount.where-x-as-activated`: "where X is the number of Bobbleheads you control as you activate this ability" (Endurance Bobblehead; CR 107.3c, 602.2b): the same values as
 * `amount.where-x`, read as the ability is activated, as the number of targets "up to X target creatures" has to be. The lowering reads it only there (an `asActivated` amount is refused
 * anywhere else). Not read: "as you cast", "as it resolves", another ending, no value before the words.
 */
export const AMOUNT_WHERE_X_AS_ACTIVATED = defineRule<IrAmount>({
  id: 'amount.where-x-as-activated',
  family: 'amount',
  leading: ['where'],
  cites: [
    'CR 107.3c (Numbers and Symbols)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 603.3d (Handling Triggered Abilities)',
  ],
  examples: [
    'where X is the number of Bobbleheads you control as you activate this ability',
    'where X is the number of creatures you control as you activate this ability',
    'where X is the number of Zombies you control as you activate this ability',
  ],
  rejects: [
    'where X is the number of Bobbleheads you control as you cast this spell',
    'where X is the number of Bobbleheads you control as you activate it',
    'where X is the number of Bobbleheads you control',
    'where X is as you activate this ability',
    'where X is the number of Bobbleheads you control as you activate this abilities',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/where X is /)(ctx, pos);
    if (!head.ok) return head;
    const value = VALUE('amount.where-x-as-activated')(ctx, head.pos);
    if (!value.ok) return value;
    const tail = pattern(/ as you activate this ability(?![\p{L}\p{N}])/iu)(ctx, value.pos);
    if (!tail.ok) return tail;
    return {
      ok: true,
      value: {
        kind: 'asActivated',
        of: value.value,
        span: { start: pos, end: tail.pos },
      },
      pos: tail.pos,
    };
  },
});

const SINGLE_TYPE = '(?:creature|permanent|artifact|enchantment|land|planeswalker)';

/**
 * `amount.for-each-counter`: "for each +1/+1 counter on ~", "for each charge counter on it" (CR 122.1: the counters
 * of one kind an object has, now). After a quantity ("Angel spells you cast cost {1} less to cast for each ...",
 * "draw a card for each ..."): the quantity is the count, as for `amount.for-each`.
 */
export const AMOUNT_FOR_EACH_COUNTER = defineRule<IrAmount>({
  id: 'amount.for-each-counter',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each +1/+1 counter on ~',
    'for each charge counter on it',
    'for each -1/-1 counter on ~',
    // Twitching Doll (CR 122.1): a counter of no kind is every counter the object has, of every kind added together.
    'for each counter on ~',
    'for each counter on it',
  ],
  rejects: [
    'for each +1/+1 counter',
    'for each +1/+1 counters on ~',
    'for each +1/+1 counter on target creature',
    'for each creature on ~',
    'for each counters on ~',
    'for each counter on target creature',
    'for each +1/+1 counter on ~ you control',
  ],
  // Quiet: a "for each" this rule does not read stops where `amount.for-each` stops.
  parse: quiet(
    choice(
      anyCounterOn('amount.for-each-counter'),
      countersOn('amount.for-each-counter', literal('for each '), false),
    ),
  ),
});

/** "for each counter on ~", "for each counter on it" (CR 122.1): the counters of every kind the object has, added together (`countersOn` with no kind). */
function anyCounterOn(rule: string): Parser<IrAmount> {
  return (ctx, pos) => {
    const r = spanned(sequence(literal('for each counter on '), selfOrIt(rule)))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'countersOn', of: r.value.value[1], span: r.value.span },
      pos: r.pos,
    };
  };
}

/**
 * `amount.for-each-counter-among`: "for each quest counter among permanents you control" (Moira Brown, Guide Author; CR 122.1, 608.2c, 613.4c: the counters of one kind on the
 * battlefield permanents a plural group names, added together). After a quantity, as `amount.for-each-counter` is. Not read: a counter of no kind ("for each counter among ..."), a
 * singular or "on" group, "among" with no group, a word that is no counter ("for each creature among ...").
 */
export const AMOUNT_FOR_EACH_COUNTER_AMONG = defineRule<IrAmount>({
  id: 'amount.for-each-counter-among',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each quest counter among permanents you control',
    'for each +1/+1 counter among creatures you control',
    'for each charge counter among artifacts you control',
  ],
  rejects: [
    'for each counter among permanents you control',
    'for each quest counters among permanents you control',
    'for each quest counter among',
    'for each quest counter among permanent you control',
    'for each quest counter on permanents you control',
    'for each creature among permanents you control',
    'for each quest counter among permanents you control you control',
  ],
  // Quiet: a "for each" this rule does not read stops where `amount.for-each` stops.
  parse: quiet((ctx, pos) => {
    const head = spanned(sequence(literal('for each '), COUNTER_NAME, literal(' counter among ')))(
      ctx,
      pos,
    );
    if (!head.ok) return head;
    const name = head.value.value[1][0];
    if (!/^[+-]/.test(name) && /^(?:creatures?|cards?|permanents?|lands?|counters?)$/i.test(name)) {
      return fail(ctx, pos);
    }
    const of = counted('amount.for-each-counter-among', true)(ctx, head.pos);
    if (!of.ok) return of;
    return {
      ok: true,
      value: {
        kind: 'countersOnGroup',
        of: of.value,
        counter: name.toLowerCase(),
        span: { start: pos, end: of.pos },
      },
      pos: of.pos,
    };
  }),
});

/**
 * `amount.for-each-opponent`: "for each opponent who has more cards in hand than you", "for each opponent who has
 * more life than you", "for each opponent who controls more creatures than you" (CR 102.2: the opponents still in
 * the game; the engine counts those whose total is greater than yours, now).
 */
export const AMOUNT_FOR_EACH_OPPONENT = defineRule<IrAmount>({
  id: 'amount.for-each-opponent',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 102.2 (Players)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'for each opponent who has more cards in hand than you',
    'for each opponent who has more life than you',
    'for each opponent who controls more creatures than you',
    // Issue 160 (D-626): the opponents with less.
    'for each opponent who controls fewer creatures than you',
    'for each opponent who has fewer cards in hand than you',
    // Great Unclean One: life is "less", not "fewer".
    'for each opponent who has less life than you',
  ],
  rejects: [
    'for each opponent',
    'for each opponent who has more cards in hand',
    'for each opponent who has more cards in hand than each other player',
    'for each opponent who has more lands than you',
    'for each opponent who has fewer lands than you',
    'for each player who has more life than you',
    'for each opponent who controls more creatures',
    'for each opponent who has more creatures than you',
    'for each opponent who controls more life than you',
    'for each opponent who has less cards in hand than you',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each opponent who (?:(?:has|controls) (more|fewer|less) (life|cards in hand|creatures)) than you(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (r.value.value[2] ?? '').toLowerCase();
    // "less" is only said of life ("has less life than you", Great Unclean One), "fewer" of the others; both are the opponents with less.
    const comparison = (r.value.value[1] ?? '').toLowerCase();
    if (comparison === 'less' && word !== 'life') return fail(ctx, pos);
    const fewer = comparison !== 'more';
    // "has more life", "has more cards in hand", "controls more creatures" (and "fewer"): the verb goes with its stat.
    const verb = /(has|controls)/i.exec(r.value.value[0] ?? '')?.[1]?.toLowerCase();
    if ((word === 'creatures') !== (verb === 'controls')) return fail(ctx, pos);
    const stat = word === 'life' ? 'life' : word === 'creatures' ? 'creatures' : 'cardsInHand';
    return {
      ok: true,
      value: {
        kind: 'opponentsWithMore',
        stat,
        ...(fewer ? { fewer: true as const } : {}),
        span: r.value.span,
      },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-this-way`: "for each creature sacrificed this way", "for each creature destroyed this way", "for
 * each opponent who drew a card this way" (CR 608.2c: what the instructions before it in the same text did). The
 * lowering checks that an instruction of that kind comes before it and says what the words name.
 */
export const AMOUNT_FOR_EACH_THIS_WAY = defineRule<IrAmount>({
  id: 'amount.for-each-this-way',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.21 (Sacrifice)',
    'CR 701.8 (Destroy)',
  ],
  examples: [
    'for each creature sacrificed this way',
    'for each permanent sacrificed this way',
    'for each card exiled this way',
    'for each creature card exiled this way',
    // Declaration in Stone (CR 608.2c): a creature that is a card (never a token) the exile before it exiled.
    'for each nontoken creature exiled this way',
    'for each card discarded this way',
    'for each counter removed this way',
    'for each creature destroyed this way',
    'for each opponent who drew a card this way',
    'for each player who drew a card this way',
    'for each creature card put into a graveyard this way',
    'for each land card milled this way',
    // Necron Monolith (CR 701.17a): the same count of creature cards, said "milled".
    'for each creature card milled this way',
    'for each card returned this way',
    // Communal Brewing (CR 121.1, 608.2c): the cards a draw before it drew.
    'for each card drawn this way',
    'for each creature that phased out this way',
  ],
  rejects: [
    'for each card returned',
    'for each creature returned this way',
    'for each cards returned this way',
    'for each card put into a graveyard this way',
    'for each creature put into a graveyard this way',
    'for each creature cards put into a graveyard this way',
    'for each creature card put into a graveyard',
    'for each creature sacrificed',
    'for each creature exiled this way',
    'for each nontoken creatures exiled this way',
    'for each nontoken creature exiled',
    'for each opponent who drew this way',
    'for each opponent who drew a card',
    'for each creatures sacrificed this way',
    'for each cards drawn this way',
    'for each card drawn',
    'for each card discarded',
    'for each counter removed',
    'for each counters removed this way',
    'for each cards discarded this way',
    'for each creature card discarded this way',
    'for each opponent who discarded a card this way',
  ],
  parse: (ctx, pos) => {
    const exiled = pattern(/for each card exiled this way(?![\\p{L}\\p{N}])/iu)(ctx, pos);
    if (exiled.ok) {
      return {
        ok: true,
        value: { kind: 'exiledAsCost', span: { start: pos, end: exiled.pos } },
        pos: exiled.pos,
      };
    }
    // The Binding of the Titans (CR 608.2c, 404.1): "for each creature card exiled this way": the creature cards (never tokens) the `exile` before it exiled.
    const exiledCreatureCards = pattern(
      /for each (?:creature card|nontoken creature) exiled this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (exiledCreatureCards.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'exiledCreatureCards',
          words: ['creature'],
          span: { start: pos, end: exiledCreatureCards.pos },
        },
        pos: exiledCreatureCards.pos,
      };
    }
    // Canoptek Scarab Swarm (CR 608.2c, 404.1): "for each artifact or land card exiled this way": the artifact and land cards (never tokens) the `exile` before it exiled.
    const exiledArtifactOrLand = pattern(
      /for each artifact or land card exiled this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (exiledArtifactOrLand.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'exiledArtifactOrLandCards',
          words: ['artifact', 'land'],
          span: { start: pos, end: exiledArtifactOrLand.pos },
        },
        pos: exiledArtifactOrLand.pos,
      };
    }
    // Communal Brewing (CR 121.1, 608.2c): "for each card drawn this way": the cards the draws before it drew, whoever drew them.
    const drawn = pattern(/for each card drawn this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (drawn.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'cardsDrawn',
          words: ['card'],
          span: { start: pos, end: drawn.pos },
        },
        pos: drawn.pos,
      };
    }
    // Issue 244 (Syphon Mind, CR 701.9, 608.2c): "for each card discarded this way": the cards the discard before it made players discard.
    const discarded = pattern(/for each card discarded this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (discarded.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'discarded',
          words: ['card'],
          span: { start: pos, end: discarded.pos },
        },
        pos: discarded.pos,
      };
    }
    // Nexus Mentality (CR 122.1, 608.2c): "for each counter removed this way": the counters the `remove all counters` before it took off. Issue 114 (Coalition Relic):
    // "for each charge counter removed this way", the kind in the words, which the lowering matches with the kind the removal names.
    const removed = pattern(
      /for each (?:([+-]\d+\/[+-]\d+|(?!counter(?![\p{L}\p{N}]))[a-z]+) )?counter removed this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (removed.ok) {
      const kind = removed.value[1]?.toLowerCase();
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'countersRemoved',
          words: kind === undefined ? ['counter'] : [kind, 'counter'],
          span: { start: pos, end: removed.pos },
        },
        pos: removed.pos,
      };
    }
    // Revival Experiment (CR 608.2c): "for each card returned this way": the cards the return before it put onto the battlefield.
    const returned = pattern(/for each card returned this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (returned.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'returned',
          words: ['card'],
          span: { start: pos, end: returned.pos },
        },
        pos: returned.pos,
      };
    }
    // The Eagles Are Coming! (CR 608.2c, 111.7): "for each creature returned to your hand this way": the creatures the return before it put into the hand, tokens included.
    const toHand = pattern(/for each creature returned to your hand this way(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (toHand.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'returnedToHand',
          words: ['creature'],
          span: { start: pos, end: toHand.pos },
        },
        pos: toHand.pos,
      };
    }
    // Dread Summons (CR 701.17a, 608.2c): "for each creature card put into a graveyard this way": the creature cards the mill before it put there.
    const milled = pattern(
      /for each creature card (?:put into a graveyard|milled) this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (milled.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'milledCreature',
          words: ['creature'],
          span: { start: pos, end: milled.pos },
        },
        pos: milled.pos,
      };
    }
    // Dune Chanter (CR 701.17a, 608.2c): "for each land card milled this way": the land cards the mill before it put into a graveyard.
    const milledLand = pattern(/for each land card milled this way(?![\p{L}\p{N}])/iu)(ctx, pos);
    if (milledLand.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'milledLand',
          words: ['land'],
          span: { start: pos, end: milledLand.pos },
        },
        pos: milledLand.pos,
      };
    }
    // Eumidian Wastewaker (CR 701.9, 701.21, 608.2c): "for each land card put into a graveyard this way": the land cards the discards and sacrifices before it put there.
    const landsToGraveyard = pattern(
      /for each land card put into a graveyard this way(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (landsToGraveyard.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'landCardsToGraveyard',
          words: ['land'],
          span: { start: pos, end: landsToGraveyard.pos },
        },
        pos: landsToGraveyard.pos,
      };
    }
    // Out of Time (CR 702.26a, 608.2c): "for each creature that phased out this way": the creatures the phasing before it phased out.
    const phased = spanned(
      pattern(new RegExp(`for each creature that phased out this way${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (phased.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'phasedOutCreatures',
          words: ['creature'],
          span: phased.value.span,
        },
        pos: phased.pos,
      };
    }
    // Devout Invocation (CR 701.26a, 608.2c): "for each creature tapped this way": the permanents the `tap` of a chosen set before it tapped.
    const tapped = spanned(
      pattern(new RegExp(`for each (${SINGLE_TYPE}) tapped this way${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (tapped.ok) {
      return {
        ok: true,
        value: {
          kind: 'thisWay',
          what: 'tapped',
          words: [(tapped.value.value[1] ?? '').toLowerCase()],
          span: tapped.value.span,
        },
        pos: tapped.pos,
      };
    }
    const r = spanned(
      pattern(
        new RegExp(
          `for each (?:(${SINGLE_TYPE}) (sacrificed|destroyed)|(opponent|player) who drew a card) this way${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const m = r.value.value;
    const span = r.value.span;
    if (m[3] !== undefined) {
      const who = (m[3] ?? '').toLowerCase() === 'opponent' ? 'opponent' : 'player';
      return {
        ok: true,
        value: { kind: 'thisWay', what: 'playersDrew', words: [], who, span },
        pos: r.pos,
      };
    }
    const what = (m[2] ?? '').toLowerCase() === 'sacrificed' ? 'sacrificed' : 'destroyed';
    return {
      ok: true,
      value: { kind: 'thisWay', what, words: [(m[1] ?? '').toLowerCase()], span },
      pos: r.pos,
    };
  },
});

export const VALUE_AMOUNT_RULES = [AMOUNT_EQUAL_TO, AMOUNT_WHERE_X_AS_ACTIVATED, AMOUNT_WHERE_X];
export const FOR_EACH_VALUE_RULES = [
  AMOUNT_FOR_EACH_COUNTER,
  AMOUNT_FOR_EACH_COUNTER_AMONG,
  AMOUNT_FOR_EACH_COUNTER_KIND,
  AMOUNT_FOR_EACH_OPPONENT,
  AMOUNT_FOR_EACH_THIS_WAY,
];
