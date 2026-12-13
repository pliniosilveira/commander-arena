/**
 * Effect rule of the First Flight starter commander decks (Gideon Jura): "During target opponent's next turn, creatures that player controls attack ~ if able." (CR 508.1d).
 */
import { fail, pattern, satisfy, sequence } from '../../combinators';
import type { IrFlag, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, operands, single } from './operands';

/**
 * `effect.require-attack-source`: "during target opponent's next turn, creatures that player controls attack ~ if able" (CR 508.1d, 611.2a, 611.2c: a requirement on the creatures a
 * chosen player controls, which changes the rules and no characteristic, so it reaches creatures that arrive later; it covers the next turn of that player, CR 500.1). The
 * creatures are "creatures that player controls", the player a target ("target opponent", "target player"), and what they attack is the permanent with the ability, which `~` is.
 * Not read: another group of creatures, another object they attack, "each combat", a player who is not a target, another duration.
 */
export const EFFECT_REQUIRE_ATTACK_SOURCE = defineRule<Clauses>({
  id: 'effect.require-attack-source',
  family: 'effect',
  leading: ['during'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "during target opponent's next turn, creatures that player controls attack ~ if able",
    "During target opponent's next turn, creatures that player controls attack ~ if able",
    "during target player's next turn, creatures that player controls attack ~ if able",
  ],
  rejects: [
    "during target opponent's next turn, creatures that player controls attack ~",
    "during target opponent's next turn, creatures that player controls attack target creature if able",
    "during target opponent's next turn, creatures you control attack ~ if able",
    "during target opponent's next turn, creatures that player controls attack ~ each combat if able",
    "during target opponent's next turn, creature that player controls attacks ~ if able",
    "during target opponent's next turn, creatures that player controls attack ~ if able and draw a card",
    "during each opponent's next turn, creatures that player controls attack ~ if able",
    "during target opponent's turn, creatures that player controls attack ~ if able",
    'during your next turn, creatures that player controls attack ~ if able',
    "until target opponent's next turn, creatures that player controls attack ~ if able",
  ],
  parse: single(
    'effect.require-attack-source',
    sequence(
      pattern(/during /iu),
      satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det === 'target'),
      pattern(
        /['’]s next turn, creatures that player controls attack ~ if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      ),
    ),
    ([, player]) => ({ verb: 'requireAttackSource', args: { player } }),
  ),
});

/**
 * `effect.require-attack-player`: "during target player's next turn, each creature that player controls attacks if able" (CR 508.1d, 611.2a, 611.2c, 500.1; Rowan Kenrith): the same
 * requirement as `effect.require-attack-source` on the creatures a chosen player controls, but to attack at all, not to attack the permanent with the ability (the engine's
 * `requireAttackSource` with `anything`). Not read: "creatures" for "each creature", "attack" for "attacks", another group, "each combat", a player who is not a target, another duration.
 */
export const EFFECT_REQUIRE_ATTACK_PLAYER = defineRule<Clauses>({
  id: 'effect.require-attack-player',
  family: 'effect',
  leading: ['during'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "during target player's next turn, each creature that player controls attacks if able",
    "During target player's next turn, each creature that player controls attacks if able",
    "during target opponent's next turn, each creature that player controls attacks if able",
  ],
  rejects: [
    "during target player's next turn, each creature that player controls attacks",
    "during target player's next turn, each creature that player controls attack if able",
    "during target player's next turn, creatures that player controls attack if able",
    "during target player's next turn, each creature you control attacks if able",
    "during target player's next turn, each creature that player controls attacks each combat if able",
    "during target player's next turn, each creature that player controls attacks if able and draw a card",
    "during each opponent's next turn, each creature that player controls attacks if able",
    "during target player's turn, each creature that player controls attacks if able",
    'during your next turn, each creature that player controls attacks if able',
    "until target player's next turn, each creature that player controls attacks if able",
  ],
  parse: single(
    'effect.require-attack-player',
    sequence(
      pattern(/during /iu),
      satisfy(family<IrNoun>('noun', { only: ['noun.player'] }), (noun) => noun.det === 'target'),
      spanned(
        pattern(
          /['’]s next turn, each creature that player controls attacks if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
        ),
      ),
    ),
    ([, player, words]) => {
      const anything: IrFlag = {
        kind: 'flag',
        value: true,
        span: words.span,
        rule: 'effect.require-attack-player',
      };
      return { verb: 'requireAttackSource', args: { player, anything } };
    },
  ),
});

/**
 * `effect.require-creature-attacks-source`: "up to one target creature an opponent controls attacks ~ during its controller's next turn if able" (Gideon, Battle-Forged; CR 508.1d,
 * 611.2a, 611.2c, 500.1, unchecked): a requirement on the creature chosen, not on its controller's other creatures, for the next turn of its controller. The creature is a target of
 * the ability ("up to one target creature an opponent controls"); what it attacks is the permanent with the ability, which `~` is. The engine's `requireObjectsAttackSource`.
 * Not read: a group ("creatures"), "attack" for "attacks", another object attacked, "each combat", another duration ("this turn", "your next turn"), a second instruction.
 */
export const EFFECT_REQUIRE_CREATURE_ATTACKS_SOURCE = defineRule<Clauses>({
  id: 'effect.require-creature-attacks-source',
  family: 'effect',
  leading: ['target', 'up', 'one'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    "up to one target creature an opponent controls attacks ~ during its controller's next turn if able",
    "Up to one target creature an opponent controls attacks ~ during its controller's next turn if able",
    "target creature attacks ~ during its controller's next turn if able",
  ],
  rejects: [
    "up to one target creature an opponent controls attacks ~ during its controller's next turn",
    "up to one target creature an opponent controls attack ~ during its controller's next turn if able",
    "up to one target creature an opponent controls attacks target creature during its controller's next turn if able",
    'up to one target creature an opponent controls attacks ~ during your next turn if able',
    "up to one target creature an opponent controls attacks ~ during its controller's turn if able",
    "up to one target creature an opponent controls attacks ~ each combat during its controller's next turn if able",
    "up to one target creature an opponent controls attacks ~ during its controller's next turn if able and draw a card",
    "creatures an opponent controls attack ~ during their controllers' next turns if able",
    "it attacks ~ during its controller's next turn if able",
    "up to one target creature an opponent controls attacks during its controller's next turn if able",
  ],
  parse: single(
    'effect.require-creature-attacks-source',
    (ctx, pos) => {
      const subject = operands(['noun.target-permanent'], 'effect.require-creature-attacks-source')(
        ctx,
        pos,
      );
      if (!subject.ok) return subject;
      if (subject.value.kind !== 'noun' || subject.value.plural) return fail(ctx, pos);
      const words = pattern(
        / attacks ~ during its controller['’]s next turn if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      )(ctx, subject.pos);
      if (!words.ok) return words;
      return { ok: true, value: subject.value, pos: words.pos };
    },
    (objects) => ({ verb: 'requireObjectsAttackSource', args: { objects } }),
  ),
});

/**
 * `effect.require-creature-attacks-that-player`: "until the end of your next turn, target creature attacks that player each combat if able" (Silver Surfer, Galactus's Herald;
 * CR 508.1d, 611.2a, 611.2c, 500.1): a requirement on the creature chosen, in every combat through the end of the next turn of the controller of the ability. "That player" is the
 * player the trigger is about (the one the creature dealt combat damage to). The engine's `requireObjectsAttackPlayer`. Not read: a group, "attack" for "attacks", another player,
 * a missing "each combat", another duration ("this turn", "your next turn"), a second instruction.
 */
export const EFFECT_REQUIRE_CREATURE_ATTACKS_THAT_PLAYER = defineRule<Clauses>({
  id: 'effect.require-creature-attacks-that-player',
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 500.1 (Beginning Phase)',
  ],
  examples: [
    'until the end of your next turn, target creature attacks that player each combat if able',
    'Until the end of your next turn, target creature attacks that player each combat if able',
  ],
  rejects: [
    'until the end of your next turn, target creature attacks that player each combat',
    'until the end of your next turn, target creature attacks that player if able',
    'until the end of your next turn, target creatures attack that player each combat if able',
    'until the end of your next turn, target creature attacks you each combat if able',
    'until the end of your next turn, target creature attacks that player each combat if able and draw a card',
    'until the end of turn, target creature attacks that player each combat if able',
    'until your next turn, target creature attacks that player each combat if able',
    'target creature attacks that player each combat if able until the end of your next turn',
  ],
  parse: single(
    'effect.require-creature-attacks-that-player',
    (ctx, pos) => {
      const head = pattern(/until the end of your next turn, /iu)(ctx, pos);
      if (!head.ok) return head;
      const subject = operands(
        ['noun.target-permanent'],
        'effect.require-creature-attacks-that-player',
      )(ctx, head.pos);
      if (!subject.ok) return subject;
      if (subject.value.kind !== 'noun' || subject.value.plural) return fail(ctx, pos);
      const words = pattern(
        / attacks that player each combat if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      )(ctx, subject.pos);
      if (!words.ok) return words;
      return { ok: true, value: subject.value, pos: words.pos };
    },
    (objects) => ({ verb: 'requireObjectsAttackPlayer', args: { objects } }),
  ),
});

/**
 * `effect.require-creature-attacks-target-player`: "target creature attacks target opponent this turn if able" (Ravener; CR 508.1d, 611.2a, 611.2c, 514.2): a requirement on the creature
 * chosen, for this turn's combat only, to attack the player chosen, which are two targets of the same ability. The engine's `requireObjectsAttackPlayer` ending with the turn. The
 * creature is any creature (its controller attacks, CR 508.1d, if able). Not read: a group, "attack" for "attacks", a player who is not a target, a missing "this turn" or "if able",
 * another duration, a second instruction.
 */
export const EFFECT_REQUIRE_CREATURE_ATTACKS_TARGET_PLAYER = defineRule<Clauses>({
  id: 'effect.require-creature-attacks-target-player',
  family: 'effect',
  leading: ['target', 'up', 'one'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'target creature attacks target opponent this turn if able',
    'Target creature attacks target opponent this turn if able',
    'target creature attacks target player this turn if able',
    'target creature an opponent controls attacks target opponent this turn if able',
  ],
  rejects: [
    'target creature attacks target opponent this turn',
    'target creature attacks target opponent if able',
    'target creature attack target opponent this turn if able',
    'target creatures attack target opponent this turn if able',
    'target creature attacks that player this turn if able',
    'target creature attacks you this turn if able',
    'target creature attacks target opponent each combat if able',
    'target creature attacks target opponent this turn if able and draw a card',
    'target creature attacks target creature this turn if able',
    'target creature attacks target opponent next turn if able',
  ],
  parse: single(
    'effect.require-creature-attacks-target-player',
    (ctx, pos) => {
      const subject = operands(
        ['noun.target-permanent'],
        'effect.require-creature-attacks-target-player',
      )(ctx, pos);
      if (!subject.ok) return subject;
      if (subject.value.kind !== 'noun' || subject.value.plural) return fail(ctx, pos);
      const attacks = pattern(/ attacks /iu)(ctx, subject.pos);
      if (!attacks.ok) return attacks;
      const player = satisfy(
        family<IrNoun>('noun', { only: ['noun.player'] }),
        (noun) => noun.det === 'target' && !noun.plural,
      )(ctx, attacks.pos);
      if (!player.ok) return player;
      const words = pattern(
        / this turn if able(?![\p{L}\p{N}])(?!\s+(?:and|then)(?![\p{L}\p{N}]))/iu,
      )(ctx, player.pos);
      if (!words.ok) return words;
      return { ok: true, value: [subject.value, player.value] as const, pos: words.pos };
    },
    ([objects, player]) => ({ verb: 'requireObjectsAttackPlayer', args: { objects, player } }),
  ),
});

export const GIDEON_EFFECT_RULES = [
  EFFECT_REQUIRE_CREATURE_ATTACKS_TARGET_PLAYER,
  EFFECT_REQUIRE_CREATURE_ATTACKS_THAT_PLAYER,
  EFFECT_REQUIRE_ATTACK_SOURCE,
  EFFECT_REQUIRE_ATTACK_PLAYER,
  EFFECT_REQUIRE_CREATURE_ATTACKS_SOURCE,
];
