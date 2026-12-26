/**
 * Static rule of Evendo Brushrazer: "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~." (CR 607.2a: linked abilities, CR 601.2a,
 * 305.1: playing a card, CR 604.1: static abilities).
 */
import { literal, optional, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';

/**
 * `static.play-linked-exile`: "During your turn, as long as <condition>, you may play cards exiled with ~." (CR 607.2a, 601.2a, 305.1): while it is the controller's turn and the condition holds,
 * the controller may play the cards the permanent exiled with its linked ability. The engine's `playFromLinkedExile` with the condition of the turn and the one of the words (`and`), read
 * where the card is played. The condition is one the grammar reads after "as long as" (a read of the turn log, which no layer changes). Not read: a missing "During your turn", another
 * turn, a card with no condition, "cast" for "play", a card exiled with another permanent ("exiled with target creature"), "a card" for "cards", a missing comma or period, any other
 * word after "play".
 */
export const STATIC_PLAY_LINKED_EXILE = defineRule<IrStatic>({
  id: 'static.play-linked-exile',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~.",
    'During your turn, as long as you have sacrificed a creature this turn, you may play cards exiled with ~.',
  ],
  rejects: [
    "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~",
    "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may cast cards exiled with ~.",
    "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play a card exiled with ~.",
    "During your turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with target creature.",
    "During an opponent's turn, as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~.",
    "During your turn as long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~.",
    "As long as you've sacrificed a nontoken permanent this turn, you may play cards exiled with ~.",
    'During your turn, you may play cards exiled with ~.',
    "During your turn, as long as you've sacrificed a nontoken permanent this turn you may play cards exiled with ~.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('during your turn, as long as '),
      family<IrCondition>('condition', { only: ['condition.sacrificed-this-turn'] }),
      literal(', you may play cards exiled with ~.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, condition] = r.value;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: 'static.play-linked-exile',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay' }],
        // "During your turn" and the condition after "as long as": both must hold.
        condition: {
          kind: 'condition',
          test: {
            kind: 'and',
            terms: [
              {
                kind: 'condition',
                test: { kind: 'yourTurn' },
                span: { start: pos, end: pos + 'during your turn'.length },
                rule: 'static.play-linked-exile',
              },
              condition,
            ],
          },
          span,
          rule: 'static.play-linked-exile',
        },
        span,
        rule: 'static.play-linked-exile',
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-linked-exile-for-life`: "During your turn, you may play cards exiled with ~. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost."
 * (Valgavoth, Terror Eater; CR 607.2a, 601.2a, 305.1, 118.9, 119.4): the engine's `playFromLinkedExile` with `lifeForMana` and the condition of the turn. Not read: a missing "During your
 * turn" or second sentence, another cost, "cast" for "play".
 */
export const STATIC_PLAY_LINKED_EXILE_FOR_LIFE = defineRule<IrStatic>({
  id: 'static.play-linked-exile-for-life',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 601.2a (Casting Spells)',
    'CR 118.9 (Costs)',
    'CR 119.4 (Life)',
  ],
  examples: [
    'During your turn, you may play cards exiled with ~. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
  ],
  rejects: [
    'During your turn, you may play cards exiled with ~.',
    'You may play cards exiled with ~. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
    'During your turn, you may cast cards exiled with ~. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost.',
    'During your turn, you may play cards exiled with ~. If you cast a spell this way, pay life equal to its mana value.',
    'During your turn, you may play cards exiled with ~. If you cast a spell this way, pay {E} equal to its mana value rather than pay its mana cost.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-linked-exile-for-life';
    const r = pattern(
      /during your turn, you may play cards exiled with ~\. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay', lifeForMana: true }],
        condition: {
          kind: 'condition',
          test: { kind: 'yourTurn' },
          span: { start: pos, end: pos + 'during your turn'.length },
          rule: id,
        },
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-linked-exile-lands-and-spells`: "During your turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~." (Theater of Horrors;
 * CR 607.2a, 601.2a, 305.1, 604.1): the same permission as `static.play-linked-exile`, worded as the two actions that playing a card is (a land as a land play, a spell cast), under "During
 * your turn" and an "if" condition read where the card is played. Not read: a missing "During your turn", "as long as" for "if", "cast spells" alone, "play cards", a card exiled with another
 * permanent, a missing comma or period, any condition but the one of a player's life lost this turn.
 */
export const STATIC_PLAY_LINKED_EXILE_LANDS_AND_SPELLS = defineRule<IrStatic>({
  id: 'static.play-linked-exile-lands-and-spells',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'During your turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~.',
    'During your turn, if a player lost life this turn, you may play lands and cast spells from among cards exiled with ~.',
  ],
  rejects: [
    'During your turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~',
    'During your turn, if an opponent lost life this turn, you may cast spells from among cards exiled with ~.',
    'During your turn, if an opponent lost life this turn, you may play cards exiled with ~.',
    'During your turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with target creature.',
    'During your turn, as long as an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~.',
    'If an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~.',
    'During your turn, if an opponent lost life this turn you may play lands and cast spells from among cards exiled with ~.',
    "During an opponent's turn, if an opponent lost life this turn, you may play lands and cast spells from among cards exiled with ~.",
    "During your turn, if you've sacrificed a creature this turn, you may play lands and cast spells from among cards exiled with ~.",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('during your turn, if '),
      family<IrCondition>('condition', { only: ['condition.a-player-lost-life-this-turn'] }),
      literal(', you may play lands and cast spells from among cards exiled with ~.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, condition] = r.value;
    const span = { start: pos, end: r.pos };
    const id = 'static.play-linked-exile-lands-and-spells';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay' }],
        condition: {
          kind: 'condition',
          test: {
            kind: 'and',
            terms: [
              {
                kind: 'condition',
                test: { kind: 'yourTurn' },
                span: { start: pos, end: pos + 'during your turn'.length },
                rule: id,
              },
              condition,
            ],
          },
          span,
          rule: id,
        },
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-linked-exile-each-turn`: "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of
 * any color to cast that spell. When they do, exile the top card of their library." (Share the Spoils; CR 607.2a, 601.2a, 305.1, 609.4b, 604.1): the player whose turn it is may play one land or
 * cast one spell from among the cards the permanent exiled with its linked ability, whoever controls it. The engine's `playFromLinkedExile` with `turnPlayer`, and for the last sentence a
 * `playsCard` trigger whose `triggerPlayer` exiles the top card of their own library. Not read: "your turn", "each opponent's turn", "a player's turn", "may play a land and cast a spell", "play
 * cards", "cast spells", a card exiled with another permanent, another mana rider, a last sentence that is not the reflexive one, "your library" for "their library", a missing comma or period.
 */
export const STATIC_PLAY_LINKED_EXILE_EACH_TURN = defineRule<IrStatic>({
  id: 'static.play-linked-exile-each-turn',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 609.4b (Effects That Modify How Mana Is Spent)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell. When they do, exile the top card of their library.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell.",
  ],
  rejects: [
    'During your turn, you may play a land or cast a spell from among cards exiled with ~, and you may spend mana as though it were mana of any color to cast that spell.',
    "During each opponent's turn, that player may play a land or cast a spell from among cards exiled with ~.",
    "During a player's turn, that player may play a land or cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play a land and cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play cards exiled with ~.",
    "During each player's turn, that player may cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with target creature.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~",
    "During each player's turn that player may play a land or cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any type to cast that spell.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell. When they do, exile the top card of your library.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~. When they do, draw a card.",
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~. When they do, exile the top card of their library",
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-linked-exile-each-turn';
    const r = sequence(
      literal(
        "during each player's turn, that player may play a land or cast a spell from among cards exiled with ~",
      ),
      optional(
        literal(', and they may spend mana as though it were mana of any color to cast that spell'),
        null,
      ),
      literal('.'),
      optional(literal(' when they do, exile the top card of their library.'), null),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, anyColor, , reflexive] = r.value;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'eachPlayer',
      filter: { raw: 'each player' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'linkedExilePlayEachTurn',
            anyManaColor: anyColor !== null,
            thenExileTop: reflexive !== null,
          },
        ],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-linked-exile-any-color`: "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells." (the emblem of Tibalt, Cosmic
 * Impostor; CR 607.2a, 601.2a, 305.1, 609.4b, 114.4, unchecked): the controller may play the cards the permanent exiled with its linked abilities, and the mana to cast them may be spent as
 * though of any color. The engine's `playFromLinkedExile` with `anyManaColor`. Not read: a condition or a turn, "cast" for "play", a card exiled with another permanent, "a card" for "cards",
 * another mana rider ("any type"), "that spell" for "those spells", a missing comma or period.
 */
export const STATIC_PLAY_LINKED_EXILE_ANY_COLOR = defineRule<IrStatic>({
  id: 'static.play-linked-exile-any-color',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 609.4b (Effects That Modify How Mana Is Spent)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells.',
  ],
  rejects: [
    'You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells',
    'You may play cards exiled with ~.',
    'You may cast cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play a card exiled with ~, and you may spend mana as though it were mana of any color to cast that spell.',
    'You may play cards exiled with target creature, and you may spend mana as though it were mana of any color to cast those spells.',
    'You may play cards exiled with ~, and you may spend mana as though it were mana of any type to cast those spells.',
    'You may play cards exiled with ~ and you may spend mana as though it were mana of any color to cast those spells.',
    'During your turn, you may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.play-linked-exile-any-color';
    const r = literal(
      'you may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay', anyManaColor: true }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.play-linked-exile-lands` and `static.play-linked-exile-spells`: "You may play lands from among cards exiled with ~." and "You may cast spells from among cards exiled with ~.
 * You can't cast more than one spell this way each turn." (Hedonist's Trove; CR 607.2a, 601.2a, 305.1, 604.1): the controller may play the lands among the cards the permanent exiled
 * with its linked ability, and may cast the spells among them, one a turn when the second sentence says so. The engine's `playFromLinkedExile` with `what` (and `onceEachTurn`). The
 * second sentence follows only the sentence about spells. Not read: another permanent's cards, "a land" or "a spell", "play spells", "cast lands", "play cards", a missing period, another
 * limit ("two spells", "each turn" missing), the sentence about the limit alone or after the lands.
 */
function playLinkedExileRule(what: 'lands' | 'spells'): ReturnType<typeof defineRule<IrStatic>> {
  const id = `static.play-linked-exile-${what}`;
  const lead = what === 'lands' ? 'you may play lands' : 'you may cast spells';
  const limit = pattern(/ you can['’]t cast more than one spell this way each turn\./iu);
  const body = `${lead} from among cards exiled with ~.`;
  const sample = what === 'lands' ? 'You may play lands' : 'You may cast spells';
  return defineRule<IrStatic>({
    id,
    family: 'static',
    leading: ['you'],
    cites: [
      'CR 607.2a (Linked Abilities)',
      'CR 601.2a (Casting Spells)',
      'CR 305.1 (Lands)',
      'CR 604.1 (Handling Static Abilities)',
    ],
    examples:
      what === 'lands'
        ? [`${sample} from among cards exiled with ~.`]
        : [
            `${sample} from among cards exiled with ~.`,
            `${sample} from among cards exiled with ~. You can't cast more than one spell this way each turn.`,
            `${sample} from among cards exiled with ~. You can’t cast more than one spell this way each turn.`,
          ],
    rejects: [
      `${sample} from among cards exiled with ~`,
      `${sample} exiled with ~.`,
      `${sample} from among cards exiled with target creature.`,
      `${sample} from among the cards exiled with ~.`,
      `${sample.replace('lands', 'a land').replace('spells', 'a spell')} from among cards exiled with ~.`,
      `${what === 'lands' ? 'You may cast lands' : 'You may play spells'} from among cards exiled with ~.`,
      'You may play cards from among cards exiled with ~.',
      `${sample} from among cards exiled with ~. You can't cast more than one spell this way each turn`,
      `${sample} from among cards exiled with ~. You can't cast more than two spells this way each turn.`,
      `${sample} from among cards exiled with ~. You can't cast more than one spell each turn.`,
      ...(what === 'lands'
        ? [
            `${sample} from among cards exiled with ~. You can't cast more than one spell this way each turn.`,
          ]
        : []),
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal(body),
        what === 'spells'
          ? optional(limit, null)
          : (_ctx, p) => ({ ok: true, value: null, pos: p }),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, once] = r.value;
      const span = { start: pos, end: r.pos };
      const subject: IrNoun = {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'you' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: id,
      };
      return {
        ok: true,
        value: {
          kind: 'static',
          subject,
          effects: [
            {
              kind: 'linkedExilePlay',
              what,
              ...(once === null ? {} : { onceEachTurn: true as const }),
            },
          ],
          span,
          rule: id,
        },
        pos: r.pos,
      };
    },
  });
}

export const STATIC_PLAY_LINKED_EXILE_LANDS = playLinkedExileRule('lands');
export const STATIC_PLAY_LINKED_EXILE_SPELLS = playLinkedExileRule('spells');

/**
 * `static.each-player-play-exiled-by-them`: "Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards." (Shared Fate; CR 607.2a, 406.3,
 * 601.2a, 305.1, 604.1): each player, whoever controls the permanent, may play the cards they exiled with it. The engine's `playFromLinkedExile` with `byExiler` (the looking is the exile's
 * own `lookers`). Not read: a condition, only the controller, "cast" for "play", a card exiled with another permanent, a mana rider, a limit.
 */
export const STATIC_EACH_PLAYER_PLAY_EXILED_BY_THEM = defineRule<IrStatic>({
  id: 'static.each-player-play-exiled-by-them',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 406.3 (Exile)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards.',
  ],
  rejects: [
    'Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards',
    'Each player may look at cards they exiled with ~.',
    'You may look at cards you exiled with ~, and you may play lands and cast spells from among those cards.',
    'Each player may look at cards they exiled with target creature, and they may play lands and cast spells from among those cards.',
    'Each player may look at cards they exiled with ~, and they may play lands from among those cards.',
    'Each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards without paying their mana costs.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.each-player-play-exiled-by-them';
    const r = literal(
      'each player may look at cards they exiled with ~, and they may play lands and cast spells from among those cards.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'eachPlayer',
      filter: { raw: 'each player' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay', byExiler: true }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.look-and-play-linked-exile`: "You may look at cards exiled with ~, and you may play lands and cast spells from among those cards." (Kheru Mind-Eater; CR 607.2a, 406.3, 601.2a,
 * 305.1, 604.1): the controller may look at the cards the permanent exiled with its linked ability, face down or not, and may play them. The engine's `playFromLinkedExile` with `mayLook`.
 * Not read: a condition, another player, "cast" for "play", cards exiled with another permanent, a mana rider, a limit, only lands or only spells.
 */
export const STATIC_LOOK_AND_PLAY_LINKED_EXILE = defineRule<IrStatic>({
  id: 'static.look-and-play-linked-exile',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 406.3 (Exile)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
  ],
  examples: [
    'You may look at cards exiled with ~, and you may play lands and cast spells from among those cards.',
  ],
  rejects: [
    'You may look at cards exiled with ~, and you may play lands and cast spells from among those cards',
    'You may look at cards exiled with ~.',
    'You may look at cards exiled with target creature, and you may play lands and cast spells from among those cards.',
    'You may look at cards exiled with ~, and you may play lands from among those cards.',
    'Each player may look at cards exiled with ~, and they may play lands and cast spells from among those cards.',
    'You may look at cards exiled with ~, and you may play lands and cast spells from among those cards without paying their mana costs.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.look-and-play-linked-exile';
    const r = literal(
      'you may look at cards exiled with ~, and you may play lands and cast spells from among those cards.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'linkedExilePlay', mayLook: true }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/** The number of counters of `static.cast-linked-exile-creatures-removing-counters`, as a word (Oracle text writes words here). */
const COUNTER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

/**
 * `static.cast-linked-exile-creatures-removing-counters`: "During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among
 * creatures you control in addition to paying their other costs." (Dawnhand Dissident; CR 607.2a, 108.3, 601.2a, 601.2b, 118.8, 122.1): while it is the controller's turn, they may cast the
 * creature cards they own among the cards the permanent exiled with its linked ability, each removing that many counters of any kind from among the creatures they control as an additional
 * cost. Not read: another turn or none, "play" or "spells" for "creature spells", cards a player doesn't own, "a counter" or a number in digits, a kind of counter named, other permanents than
 * "creatures you control", "its other costs", a missing comma or period.
 */
export const STATIC_CAST_LINKED_EXILE_CREATURES_REMOVING_COUNTERS = defineRule<IrStatic>({
  id: 'static.cast-linked-exile-creatures-removing-counters',
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 108.3 (Cards)',
    'CR 601.2b (Casting Spells)',
    'CR 118.8 (Costs)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing two counters from among creatures you control in addition to paying their other costs.',
  ],
  rejects: [
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs',
    "During an opponent's turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.",
    'You may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may play cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three +1/+1 counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing 3 counters from among creatures you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among permanents you control in addition to paying their other costs.',
    'During your turn, you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying its other costs.',
    'During your turn you may cast creature spells from among cards you own exiled with ~ by removing three counters from among creatures you control in addition to paying their other costs.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.cast-linked-exile-creatures-removing-counters';
    const r = sequence(
      literal(
        'during your turn, you may cast creature spells from among cards you own exiled with ~ by removing ',
      ),
      pattern(/(one|two|three|four|five) counters/iu),
      literal(' from among creatures you control in addition to paying their other costs.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = COUNTER_WORDS[(r.value[1][1] ?? '').toLowerCase()] ?? 0;
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          { kind: 'linkedExilePlay', what: 'spells', creatureSpellsRemovingCounters: count },
        ],
        condition: {
          kind: 'condition',
          test: { kind: 'yourTurn' },
          span: { start: pos, end: pos + 'during your turn'.length },
          rule: id,
        },
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const LINKED_EXILE_PLAY_STATIC_RULES = [
  STATIC_EACH_PLAYER_PLAY_EXILED_BY_THEM,
  STATIC_LOOK_AND_PLAY_LINKED_EXILE,
  STATIC_PLAY_LINKED_EXILE_LANDS,
  STATIC_PLAY_LINKED_EXILE_SPELLS,
  STATIC_PLAY_LINKED_EXILE_ANY_COLOR,
  STATIC_PLAY_LINKED_EXILE,
  STATIC_PLAY_LINKED_EXILE_FOR_LIFE,
  STATIC_PLAY_LINKED_EXILE_LANDS_AND_SPELLS,
  STATIC_PLAY_LINKED_EXILE_EACH_TURN,
  STATIC_CAST_LINKED_EXILE_CREATURES_REMOVING_COUNTERS,
];
