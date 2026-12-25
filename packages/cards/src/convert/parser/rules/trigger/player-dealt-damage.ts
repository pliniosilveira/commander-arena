/**
 * Trigger rules of the Witherbloom Witchcraft deck, group B (issue 190, Sun Droplet): "whenever you're dealt damage" (CR 120.2, 120.3, 603.2c: damage of any kind from any
 * source, one occurrence for each source and each player it damages). The engine's `dealtDamageToPlayer`.
 */
import { choice, map, pattern } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.player-dealt-damage`: "you're dealt damage", "an opponent is dealt damage", "a player is dealt damage" (CR 120.2, 120.3, 603.2c, 603.2g: damage of any kind,
 * combat or not; damage that is entirely prevented is not dealt). "That much" is the damage that source dealt, and the player damaged is "that player" in the body. Not read:
 * "combat damage" or "noncombat damage" (a narrower event), damage by a named source ("is dealt damage by a creature"), "~" or a permanent (`trigger.dealt-damage`), "one or
 * more" (a batch), "each opponent", plural players, a past tense.
 */
export const TRIGGER_PLAYER_DEALT_DAMAGE = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.player-dealt-damage',
    family: 'trigger',
    leading: ["you're", 'you’re', 'an', 'a'],
    cites: [
      'CR 120.2 (Damage)',
      'CR 120.3 (Damage)',
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.2g (Handling Triggered Abilities)',
    ],
    examples: [
      "you're dealt damage",
      'you’re dealt damage',
      'an opponent is dealt damage',
      'a player is dealt damage',
    ],
    rejects: [
      "you're dealt combat damage",
      "you're dealt noncombat damage",
      "you're dealt damage by a creature",
      'you are dealt damage',
      "you're dealt",
      "you're dealt damage and",
      'an opponent is dealt combat damage',
      'an opponent is dealt damage by a creature',
      'a player is dealt damage by a source',
      'a creature is dealt damage',
      'each opponent is dealt damage',
      'opponents are dealt damage',
      'an opponent was dealt damage',
      "you've been dealt damage",
    ],
    parse: (ctx, pos) => {
      const id = 'trigger.player-dealt-damage';
      const who = spanned(
        choice(
          map(pattern(/you(?:'|’)re(?= dealt damage)/iu), () => 'you' as const),
          map(pattern(/an opponent is(?= dealt damage)/iu), () => 'opponent' as const),
          map(pattern(/a player is(?= dealt damage)/iu), () => 'player' as const),
        ),
      )(ctx, pos);
      if (!who.ok) return who;
      const tail = pattern(/ dealt damage(?![\p{L}\p{N}]| by )/iu)(ctx, who.pos);
      if (!tail.ok) return tail;
      const damaged = who.value.value;
      // The player damaged is the antecedent of "that player" in the body ("you" needs none).
      const recipient: IrNoun | undefined =
        damaged === 'you'
          ? undefined
          : makeNoun(id, who.value.span, damaged === 'player' ? 'eachPlayer' : 'eachOpponent', {
              raw: damaged === 'player' ? 'a player' : 'an opponent',
            });
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event: 'playerDealtDamage',
          damaged,
          ...(recipient === undefined ? {} : { recipient }),
          args: {},
          span: { start: pos, end: tail.pos },
          rule: id,
        },
        pos: tail.pos,
      };
    },
  }),
);

/**
 * `trigger.damage-dealt-to-chosen-player`: "damage is dealt to one of the chosen players" (Sower of Discord; CR 120.2, 120.3, 603.2c, 603.2g, 607.2d): damage of any kind, from any source,
 * to either of the two players the permanent chose as it entered ("As ~ enters, choose two players"), once for each source and each player it damages. "That much" is the damage that
 * source dealt, and the player damaged is the player of the event, whom "the other chosen player" is read against. The engine's `dealtDamageToPlayer` of `enteredChosenPlayers`. Not
 * read: "combat damage", "the chosen player" alone, "each of the chosen players", a past tense.
 */
export const TRIGGER_DAMAGE_DEALT_TO_CHOSEN_PLAYER = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.damage-dealt-to-chosen-player',
    family: 'trigger',
    leading: ['damage'],
    cites: [
      'CR 120.2 (Damage)',
      'CR 120.3 (Damage)',
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.2g (Handling Triggered Abilities)',
      'CR 607.2d (Linked Abilities)',
    ],
    examples: [
      'damage is dealt to one of the chosen players',
      'Damage is dealt to one of the chosen players',
    ],
    rejects: [
      'combat damage is dealt to one of the chosen players',
      'damage is dealt to the chosen player',
      'damage is dealt to each of the chosen players',
      'damage was dealt to one of the chosen players',
      'damage is dealt to one of the chosen creatures',
    ],
    parse: (ctx, pos) => {
      const id = 'trigger.damage-dealt-to-chosen-player';
      const r = pattern(/damage is dealt to one of the chosen players(?![\p{L}\p{N}'’])/iu)(
        ctx,
        pos,
      );
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event: 'playerDealtDamage',
          damaged: 'enteredChosenPlayers',
          args: {},
          span: { start: pos, end: r.pos },
          rule: id,
        },
        pos: r.pos,
      };
    },
  }),
);

/**
 * `trigger.source-deals-damage-to-you`: "a source an opponent controls deals damage to you" (Awaken the Sky Tyrant, CR 120.3, 603.2c, 113.7a): once for each source an opponent controls
 * that damages you. Not read: a source you control, a source of a kind, combat damage only, another player.
 */
export const TRIGGER_SOURCE_DEALS_DAMAGE_TO_YOU = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.source-deals-damage-to-you',
    family: 'trigger',
    leading: ['a'],
    cites: [
      'CR 120.3 (Damage)',
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 113.7a (Abilities)',
    ],
    examples: ['a source an opponent controls deals damage to you'],
    rejects: [
      'a source deals damage to you',
      'a source you control deals damage to you',
      'a source an opponent controls deals combat damage to you',
      'a source an opponent controls deals damage to you or a planeswalker you control',
      'a source an opponent controls deals damage to ~',
    ],
    parse: (ctx, pos) => {
      const id = 'trigger.source-deals-damage-to-you';
      const r = pattern(
        /a source an opponent controls deals damage to you(?![\p{L}\p{N}'’]| or\b| and\b)/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event: 'playerDealtDamage',
          damaged: 'you',
          opponentSource: true,
          args: {},
          span: { start: pos, end: r.pos },
          rule: id,
        },
        pos: r.pos,
      };
    },
  }),
);

export const PLAYER_DEALT_DAMAGE_TRIGGER_RULES = [
  TRIGGER_SOURCE_DEALS_DAMAGE_TO_YOU,
  TRIGGER_PLAYER_DEALT_DAMAGE,
  TRIGGER_DAMAGE_DEALT_TO_CHOSEN_PLAYER,
];
