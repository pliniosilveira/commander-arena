/**
 * "If a creature would die, instead exile it" (stage P29, D-133, CR 614.1a, 700.4): a replacement effect of a permanent on the
 * battlefield that changes where a creature goes when it would be put into a graveyard from the battlefield, with the
 * tokens its controller creates in its place. The kind of creature is any permanent phrase of the noun family ("a nontoken
 * creature an opponent controls", "a Zombie you control", "a creature"), so the rule names no type.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type {
  IrAbility,
  IrAmount,
  IrClause,
  IrCost,
  IrCounterSpec,
  IrNoun,
  IrToken,
} from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { replacement } from './shared';

/** The word that names a counter ("blood"): letters only, so a "+1/+1" counter or a number of counters is not read. */
const counterWord = map(pattern(/[a-z]+(?= counter on it)/u), (m) => m[0]);

/**
 * `replacement.would-die`: "If a nontoken creature an opponent controls would die, instead exile that card and create a
 * 2/2 black Zombie creature token.", "If a creature would die, instead exile that card.", "If a Zombie you control would die,
 * exile it instead." (CR 614.1a: "instead" replaces the event; CR 700.4: "dies" is a battlefield-to-graveyard move; CR
 * 614.12: the permanent with the ability replaces the deaths of creatures that die at the same time as it). The creature
 * is exiled and never dies; the controller of the permanent creates the token. "Exile that card with a blood counter on it instead" (Rayami, First of the Fallen; CR 122.1) puts the
 * counter on the card. Only a creature "would die": a permanent
 * that is not a creature, a different zone and "would be put into a graveyard" are other events.
 */
export const REPLACEMENT_WOULD_DIE = defineRule<IrAbility>({
  id: 'replacement.would-die',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 700.4 (General)',
    'CR 614.12 (Replacement Effects)',
    'CR 111.2 (Tokens)',
  ],
  examples: [
    'If a creature an opponent controls would die, instead exile it and put a number of +1/+1 counters equal to that creature’s power on ~.',
    "If a creature an opponent controls would die, instead exile it and put a number of +1/+1 counters equal to that creature's power on ~.",
    'If a nontoken creature an opponent controls would die, instead exile that card and create a 2/2 black Zombie creature token.',
    'If a creature would die, instead exile that card.',
    'If a Zombie you control would die, instead exile that card and create a 1/1 white Spirit creature token with flying.',
    'If a creature would die, exile it instead.',
    'If a nontoken Time Lord would die, instead exile that card.',
    'If a nontoken creature an opponent controls would die, instead exile that card and create two 2/2 black Zombie creature tokens.',
    // The Darkness Crystal (CR 614.1a, 119.1): the controller of the permanent gains life as the creature is exiled.
    'If a nontoken creature an opponent controls would die, instead exile it and you gain 2 life.',
    // Valentin, Dean of the Vein (CR 603.12): the reflexive offer to pay for a token.
    'If a nontoken creature an opponent controls would die, exile it instead. When you do, you may pay {2}. If you do, create a 1/1 black and green Pest creature token with "When ~ dies, you gain 1 life."',
    // Rayami, First of the Fallen (CR 122.1): the card is exiled with a counter on it.
    'If a nontoken creature would die, exile that card with a blood counter on it instead.',
    'If a nontoken creature would die, instead exile that card with a blood counter on it.',
  ],
  rejects: [
    'If a creature an opponent controls would die, instead exile it and put a number of +1/+1 counters equal to that creature’s toughness on ~.',
    'If a creature an opponent controls would die, instead exile it and put a number of +1/+1 counters equal to that creature’s power on target creature.',
    'If a creature an opponent controls would die, instead exile it and put a number of -1/-1 counters equal to that creature’s power on ~.',
    'If a creature an opponent controls would die, instead exile it and put a number of +1/+1 counters equal to that creature’s power on ~',
    'If a creature an opponent controls would die, exile it and put a number of +1/+1 counters equal to that creature’s power on ~ instead.',
    'If a nontoken creature would die, exile that card with a blood counter on it instead',
    'If a nontoken creature would die, exile that card with a blood counter on it.',
    'If a nontoken creature would die, exile that card with two blood counters on it instead.',
    'If a nontoken creature would die, exile that card with a +1/+1 counter on it instead.',
    'If a nontoken creature would die, exile that card with a blood counter on it instead and draw a card.',
    'If a nontoken creature would die, exile that card with a blood counter on it instead. Draw a card.',
    'If a nontoken creature would die, exile that card with a blood counter instead.',
    'If a nontoken creature would die, return that card to its owner’s hand with a blood counter on it instead.',
    'If a nontoken creature an opponent controls would die, instead exile that card and create a 2/2 black Zombie creature token',
    'If a creature would die, instead exile that card and create a Treasure token for each creature you control.',
    'If a creature would die, instead return it to its owner’s hand.',
    'If a land would die, instead exile that card.',
    'If a creature would be put into a graveyard from the battlefield, instead exile that card.',
    'If a creature would die, instead exile that card and draw a card.',
    'If creatures would die, instead exile them.',
    'If a creature would die, instead exile that card. Draw a card.',
    'If ~ would die, instead exile that card.',
    'If a creature would die, exile that card instead and create a 2/2 black Zombie creature token.',
    'If you would die, instead exile that card.',
    'If a nontoken creature an opponent controls would die, instead exile it and you gain 0 life.',
    'If a nontoken creature an opponent controls would die, instead exile it and you gain life.',
    'If a nontoken creature an opponent controls would die, instead exile it and target player gains 2 life.',
    'If a nontoken creature an opponent controls would die, instead exile it and you gain 2 life',
    'If a nontoken creature an opponent controls would die, exile it instead. When you do, you may pay {2}.',
    'If a nontoken creature an opponent controls would die, exile it instead. When you do, you may pay {2}. If you do, draw a card.',
    'If a nontoken creature an opponent controls would die, exile it instead. When you do, you may pay {X}. If you do, create a 1/1 white Spirit creature token.',
    'If a nontoken creature an opponent controls would die, exile it instead. If you do, you may pay {2}. If you do, create a 1/1 white Spirit creature token.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.would-die';
    const head = sequence(
      literal('if '),
      pattern(/an? /i),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      literal(' would die, '),
    )(ctx, pos);
    if (!head.ok) return head;
    const { value: filter, span: nounSpan } = head.value[2];
    // A creature: a "creature" or a creature type of the table; a land or an Equipment does not die (CR 700.4).
    const creature =
      filter.anyOf === undefined &&
      ((filter.types?.length === 1 && filter.types[0] === 'creature') ||
        ((filter.types?.length ?? 0) === 0 &&
          (filter.subtypes ?? []).length > 0 &&
          (filter.subtypes ?? []).every((t) => CREATURE_TYPES.has(t))));
    if (!creature) return fail(ctx, pos);
    // Valentin, Dean of the Vein (CR 603.12, 614.1a): "exile it instead. When you do, you may pay {2}. If you do, create a 1/1 ... token ...": the reflexive offer after the replacement.
    const offered = sequence(
      literal('exile it instead. When you do, you may pay '),
      spanned(family<IrCost>('cost', { only: ['cost.mana'] })),
      literal('. If you do, create '),
      family<IrToken>('token', { only: ['token.predefined', 'token.custom'] }),
    )(ctx, head.pos);
    if (offered.ok) {
      const [, cost, , token] = offered.value;
      const offeredSpan = { start: pos, end: offered.pos };
      const nounHere: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter,
        upTo: false,
        plural: false,
        other: false,
        span: nounSpan,
        rule: id,
      };
      const clause: IrClause = {
        kind: 'clause',
        verb: 'wouldDie',
        args: {
          objects: nounHere,
          mayPayCost: { kind: 'costList', costs: [cost.value], span: cost.span, rule: id },
          mayPayToken: token,
        },
        optional: false,
        span: offeredSpan,
        rule: id,
      };
      return { ok: true, value: replacement(id, offeredSpan, clause), pos: offered.pos };
    }
    // Ravenous Slime (CR 614.1a, 608.2h, 122.1): "instead exile it and put a number of +1/+1 counters equal to that creature's power on ~": the permanent with the ability gets them.
    const grows = pattern(
      /instead exile it and put a number of \+1\/\+1 counters equal to that creature['’]s power on ~\./u,
    )(ctx, head.pos);
    if (grows.ok) {
      const growsSpan = { start: pos, end: grows.pos };
      const nounHere: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter,
        upTo: false,
        plural: false,
        other: false,
        span: nounSpan,
        rule: id,
      };
      const clause: IrClause = {
        kind: 'clause',
        verb: 'wouldDie',
        args: {
          objects: nounHere,
          powerCounters: { kind: 'counterSpec', name: '+1/+1', span: growsSpan, rule: id },
        },
        optional: false,
        span: growsSpan,
        rule: id,
      };
      return { ok: true, value: replacement(id, growsSpan, clause), pos: grows.pos };
    }
    const tail = sequence(
      choice<IrToken | IrAmount | IrCounterSpec | null>(
        // Rayami (before the plain "instead exile that card", whose prefix it shares), First of the Fallen: "exile that card with a blood counter on it instead" (CR 122.1).
        map(
          choice(
            map(
              sequence(
                literal('exile that card with a '),
                counterWord,
                literal(' counter on it instead'),
              ),
              ([, name]) => name,
            ),
            map(
              sequence(
                literal('instead exile that card with a '),
                counterWord,
                literal(' counter on it'),
              ),
              ([, name]) => name,
            ),
          ),
          (name): IrCounterSpec => ({
            kind: 'counterSpec',
            name,
            span: { start: pos, end: pos },
            rule: id,
          }),
        ),
        map(
          sequence(
            literal('instead exile that card'),
            optional(
              map(
                sequence(
                  literal(' and create '),
                  family<IrToken>('token', { only: ['token.predefined', 'token.custom'] }),
                ),
                ([, token]) => token,
              ),
              null,
            ),
          ),
          ([, token]) => token,
        ),
        map(literal('exile it instead'), () => null),
        // The Darkness Crystal: "instead exile it and you gain 2 life".
        map(
          sequence(
            literal('instead exile it and you gain '),
            satisfy(
              family<IrAmount>('amount', { only: ['amount.number'] }),
              (amount) => amount.kind === 'number' && amount.value >= 1,
            ),
            literal(' life'),
          ),
          ([, life]) => life,
        ),
      ),
      literal('.'),
    )(ctx, head.pos);
    if (!tail.ok) return tail;
    const [said] = tail.value;
    const token = said === null || said.kind !== 'token' ? null : said;
    const life = said === null || said.kind !== 'number' ? null : said;
    const counter = said === null || said.kind !== 'counterSpec' ? null : said;
    const span = { start: pos, end: tail.pos };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: nounSpan,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldDie',
      args:
        token !== null
          ? { objects, token }
          : life !== null
            ? { objects, life }
            : counter !== null
              ? { objects, counter }
              : { objects },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: tail.pos };
  },
});

/**
 * `replacement.exile-instead-of-opponent-graveyard`: "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it." (issue 102, Dauthi
 * Voidwalker; CR 614.1a, 400.3, 122.1): a replacement effect of the permanent on the battlefield for every card that would go to the graveyard of an opponent of its controller. The
 * engine's `exileInsteadOfOpponentGraveyard`. Not read: another counter word, your own graveyard, "a creature card", a zone other than anywhere, another result than exile.
 */
export const REPLACEMENT_EXILE_INSTEAD_OF_OPPONENT_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.exile-instead-of-opponent-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 400.3 (General)', 'CR 122.1 (Counters)'],
  examples: [
    "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it.",
    'If a card would be put into an opponent’s graveyard from anywhere, instead exile it with a void counter on it.',
  ],
  rejects: [
    "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it",
    "If a card would be put into an opponent's graveyard from anywhere, instead exile it.",
    'If a card would be put into your graveyard from anywhere, instead exile it with a void counter on it.',
    "If a creature card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it.",
    "If a card would be put into an opponent's graveyard from the battlefield, instead exile it with a void counter on it.",
    "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a time counter on it.",
    "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it and draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-instead-of-opponent-graveyard';
    const r = spanned(
      pattern(
        /if a card would be put into an opponent['’]s graveyard from anywhere, instead exile it with a void counter on it\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileInsteadOfOpponentGraveyard',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.exile-linked-instead-of-opponent-graveyard`: "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead." (Valgavoth, Terror
 * Eater; CR 614.1a, 400.3, 607.2a). The engine's `exileLinkedInsteadOfOpponentGraveyard`. Not read: "a card" alone, a counter, your graveyard, a zone other than anywhere.
 */
export const REPLACEMENT_EXILE_LINKED_INSTEAD_OF_OPPONENT_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.exile-linked-instead-of-opponent-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 400.3 (General)', 'CR 607.2a (Linked Abilities)'],
  examples: [
    "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead.",
    'If a card you didn’t control would be put into an opponent’s graveyard from anywhere, exile it instead.',
  ],
  rejects: [
    "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead",
    "If a card you didn't own would be put into an opponent's graveyard from anywhere, exile it instead.",
    "If a card you didn't control would be put into your graveyard from anywhere, exile it instead.",
    "If a creature you didn't control would be put into an opponent's graveyard from anywhere, exile it instead.",
    "If a card you didn't control would be put into an opponent's graveyard from the battlefield, exile it instead.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-linked-instead-of-opponent-graveyard';
    const r = spanned(
      pattern(
        /if a card you didn['’]t control would be put into an opponent['’]s graveyard from anywhere, exile it instead\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileLinkedInsteadOfOpponentGraveyard',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.exile-instead-of-own-graveyard`: "If ~ would be put into a graveyard from anywhere, exile it instead." (issue 839, Luminous Phantom; CR 614.1a, 614.6, 400.3): the
 * replacement effect of the object itself, for the card going to a graveyard from any zone. The engine's `exileInsteadOfGraveyard`. Not read: another object ("a creature", "a card"), a
 * zone other than anywhere, "instead exile it" with a counter or another clause, a missing end.
 */
export const REPLACEMENT_EXILE_INSTEAD_OF_OWN_GRAVEYARD = defineRule<IrAbility>({
  id: 'replacement.exile-instead-of-own-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.6 (Replacement Effects)',
    'CR 400.3 (General)',
  ],
  examples: [
    'If ~ would be put into a graveyard from anywhere, exile it instead.',
    'If ~ would be put into a graveyard from anywhere, instead exile it.',
  ],
  rejects: [
    'If ~ would be put into a graveyard from anywhere, exile it instead',
    'If a creature would be put into a graveyard from anywhere, exile it instead.',
    'If ~ would be put into a graveyard from the battlefield, exile it instead.',
    'If ~ would be put into your graveyard from anywhere, exile it instead.',
    'If ~ would be put into a graveyard from anywhere, exile it instead and draw a card.',
    'If ~ would be put into a graveyard from anywhere, return it to your hand instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-instead-of-own-graveyard';
    const r = spanned(
      pattern(
        /if ~ would be put into a graveyard from anywhere, (?:exile it instead|instead exile it)\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileSelfInsteadOfGraveyard',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

/**
 * `replacement.exile-uncycled-cycling-card-instead-of-graveyard`: "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it
 * instead." (Abandoned Sarcophagus; CR 614.1a, 702.29a, 400.3): a replacement effect of the permanent on the battlefield for the cards of its controller. The engine's
 * `exileUncycledCyclingCardInsteadOfGraveyard`. Not read: another keyword, an opponent's graveyard, a zone other than anywhere, another result than exile.
 */
export const REPLACEMENT_EXILE_UNCYCLED_CYCLING_CARD = defineRule<IrAbility>({
  id: 'replacement.exile-uncycled-cycling-card-instead-of-graveyard',
  family: 'replacement',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 702.29a (Cycling)', 'CR 400.3 (General)'],
  examples: [
    "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead.",
    'If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn’t cycled, exile it instead.',
  ],
  rejects: [
    "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead",
    "If a card that has a flashback ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead.",
    "If a card that has a cycling ability would be put into an opponent's graveyard from anywhere and it wasn't cycled, exile it instead.",
    "If a card that has a cycling ability would be put into your graveyard from the battlefield and it wasn't cycled, exile it instead.",
    "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead and draw a card.",
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.exile-uncycled-cycling-card-instead-of-graveyard';
    const r = spanned(
      pattern(
        /if a card that has a cycling ability would be put into your graveyard from anywhere and it wasn['’]t cycled, exile it instead\./iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const span = r.value.span;
    const event: IrClause = {
      kind: 'clause',
      verb: 'wouldExileUncycledCyclingCardInsteadOfGraveyard',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const DIE_REPLACEMENT_RULES = [
  REPLACEMENT_WOULD_DIE,
  REPLACEMENT_EXILE_INSTEAD_OF_OPPONENT_GRAVEYARD,
  REPLACEMENT_EXILE_LINKED_INSTEAD_OF_OPPONENT_GRAVEYARD,
  REPLACEMENT_EXILE_INSTEAD_OF_OWN_GRAVEYARD,
  REPLACEMENT_EXILE_UNCYCLED_CYCLING_CARD,
];
