/**
 * Prevention that also does something (CR 615.5, 615.8, 609.7, 614.9): the spells of the Blame Game deck whose shield or redirection has a second sentence.
 *
 * - `effect.prevent-all-reflect-creature` (Comeuppance): a shield for all damage from the sources of the other players, and the damage the spell deals back to that creature, or to the
 *   controller of a source that is not a creature. Three sentences that `segment.ts` keeps together.
 * - `effect.prevent-next-source-of-choice` (Deflecting Palm): the next damage a source of the player's choice would deal to the player is prevented, and the spell deals that much damage
 *   to the controller of that source. Two sentences.
 * - `effect.choose-redirect-damage` (Gideon's Sacrifice): a creature or planeswalker of the player is chosen, and the damage that would be dealt to the player and their permanents
 *   this turn is dealt to it instead. Two sentences.
 */
import { fail, pattern } from '../../combinators';
import type { IrClause, IrColorSpec, IrDuration } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const COMEUPPANCE = 'effect.prevent-all-reflect-creature';
const PALM = 'effect.prevent-next-source-of-choice';
const SACRIFICE = 'effect.choose-redirect-damage';

/**
 * `effect.prevent-all-reflect-creature`: "Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. If damage from a creature
 * source is prevented this way, ~ deals that much damage to that creature. If damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller."
 * (Comeuppance, CR 615.5, 609.7b, 120.3). The shield is any `effect.prevent-all` one (the recipients and the sources it names); the engine's `preventDamage` with `reflect`.
 * Not read: a prevention of another kind first, the two riders in another order or with other words, "a source" for the controller, a third rider.
 */
export const EFFECT_PREVENT_ALL_REFLECT_CREATURE = quietly(
  defineRule<Clauses>({
    id: COMEUPPANCE,
    family: 'effect',
    leading: ['prevent'],
    cites: [
      'CR 615.5 (Prevention Effects)',
      'CR 609.7b (Effects)',
      'CR 120.3 (Damage)',
      'CR 514.2 (Cleanup Step)',
    ],
    examples: [
      "prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. if damage from a creature source is prevented this way, ~ deals that much damage to that creature. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller",
      'Prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don’t control. If damage from a creature source is prevented this way, ~ deals that much damage to that creature. If damage from a noncreature source is prevented this way, ~ deals that much damage to the source’s controller',
    ],
    rejects: [
      "prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. if damage from a creature source is prevented this way, ~ deals that much damage to that creature",
      "prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller. if damage from a creature source is prevented this way, ~ deals that much damage to that creature",
      "prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. if damage from a creature source is prevented this way, ~ deals that much damage to you. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller",
      "prevent all damage that would be dealt to you and planeswalkers you control this turn by sources you don't control. if damage from a creature source is prevented this way, ~ deals that much damage to that creature. if damage from a noncreature source is prevented this way, ~ deals that much damage to you",
      "prevent the next 3 damage that would be dealt to you this turn. if damage from a creature source is prevented this way, ~ deals that much damage to that creature. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller",
      "prevent all damage that would be dealt to you this turn. if damage from a creature source is prevented this way, ~ deals that much damage to that creature. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source's controller. draw a card",
    ],
    parse: (ctx, pos) => {
      const shield = family<Clauses>('effect', { only: ['effect.prevent-all'] })(ctx, pos);
      if (!shield.ok) return shield;
      const [only, ...more] = shield.value;
      if (only === undefined || more.length > 0) return fail(ctx, pos);
      const tail = pattern(
        /\. if damage from a creature source is prevented this way, ~ deals that much damage to that creature\. if damage from a noncreature source is prevented this way, ~ deals that much damage to the source['’]s controller(?![\p{L}\p{N}])/iu,
      )(ctx, shield.pos);
      if (!tail.ok) return fail(ctx, pos);
      const clause: IrClause = {
        ...only,
        verb: 'preventDamageReflectCreature',
        span: { start: pos, end: tail.pos },
        rule: COMEUPPANCE,
      };
      return { ok: true, value: [clause], pos: tail.pos };
    },
  }),
);

/** " this turn" inside the first sentence: the shield lasts until the cleanup step (CR 514.2). */
const THIS_TURN = (rule: string, start: number, end: number): IrDuration => ({
  kind: 'duration',
  scope: 'thisTurn',
  span: { start, end },
  rule,
});

/**
 * `effect.prevent-next-source-of-choice`: "The next time a source of your choice would deal damage to you this turn, prevent that damage. If damage is prevented this way, ~ deals that
 * much damage to that source's controller." (Deflecting Palm, CR 615.8, 609.7a, 615.5, 120.3): as the spell resolves its controller chooses a source, a permanent or a spell on the stack;
 * the next damage that source would deal to the controller this turn is prevented, and the spell deals that much damage to the controller of the source. The engine's `chooseObjects`
 * of a damage source, then a `preventDamage` with `once` and `reflect`. "When damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards"
 * (New Way Forward, CR 603.12, 603.7): the additional effect is a triggered ability (`preventDamage.whenPrevented`), the clause `preventDamageSourceChoiceTrigger`. Not read: another recipient ("to target player"), a color or another property of the source, "the next N",
 * another duration, damage dealt back to someone else.
 */
export const EFFECT_PREVENT_NEXT_SOURCE_OF_CHOICE = defineRule<Clauses>({
  id: PALM,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 615.8 (Prevention Effects)',
    'CR 609.7a (Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller",
    'The next time a source of your choice would deal damage to you this turn, prevent that damage. If damage is prevented this way, ~ deals that much damage to that source’s controller',
    // New Way Forward (CR 603.12): a triggered ability that also draws that many cards.
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. when damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards",
  ],
  rejects: [
    'the next time a source of your choice would deal damage to you this turn, prevent that damage',
    "the next time a red source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller",
    "the next time a source of your choice would deal damage to target player this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller",
    "the next time a source of your choice would deal damage to you, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller",
    'the next time a source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to you',
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller. draw a card",
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. when damage is prevented this way, ~ deals that much damage to that source's controller",
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards",
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. when damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards. draw a card",
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /the next time a source of your choice would deal damage to you this turn, prevent that damage\. (?:if damage is prevented this way, ~ deals that much damage to that source['’]s controller|(when) damage is prevented this way, ~ deals that much damage to that source['’]s controller and you draw that many cards)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    // New Way Forward (CR 603.12): "when damage is prevented this way" is a triggered ability, not the additional effect of the prevention itself.
    const verb =
      head.value[1] === undefined
        ? 'preventDamageSourceChoice'
        : 'preventDamageSourceChoiceTrigger';
    const clause: IrClause = {
      ...makeClause(PALM, verb, {}, span),
      duration: THIS_TURN(PALM, span.start, span.end),
    };
    return { ok: true, value: [clause], pos: head.pos };
  },
});

const NEXT_PLAIN = 'effect.prevent-next-source-of-choice-plain';

/**
 * `effect.prevent-next-source-of-choice-plain`: "The next time a source of your choice would deal damage to you this turn, prevent that damage." (Invulnerability, Righteous Aura), "The next
 * time a white source of your choice would deal damage to you this turn, prevent that damage." (Circle of Protection: White, Rune of Protection: White) and "... You gain life equal to the damage
 * prevented this way." (Reverse Damage; CR 609.7a, 615.8, 615.5, 119.9, 105.1): the shield of `effect.prevent-next-source-of-choice` without the damage dealt back. A color word limits the sources
 * that can be chosen. The engine's `chooseObjects` of a damage source, then a `preventDamage` with `once` (and `gainPrevented`). Not read: another recipient ("to any target", "to target
 * creature", "to enchanted creature", "to you and/or creatures you control"), "half that damage", a type of source ("an artifact source"), "of the chosen color", another duration, another
 * additional effect.
 */
export const EFFECT_PREVENT_NEXT_SOURCE_OF_CHOICE_PLAIN = defineRule<Clauses>({
  id: NEXT_PLAIN,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 615.8 (Prevention Effects)',
    'CR 609.7a (Effects)',
    'CR 615.5 (Prevention Effects)',
    'CR 105.1 (Colors)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'the next time a source of your choice would deal damage to you this turn, prevent that damage',
    'The next time a white source of your choice would deal damage to you this turn, prevent that damage',
    'The next time a source of your choice would deal damage to you this turn, prevent that damage. You gain life equal to the damage prevented this way',
  ],
  rejects: [
    'the next time a source of your choice would deal damage to you, prevent that damage',
    'the next time a source of your choice would deal damage to any target this turn, prevent that damage',
    'the next time a source of your choice would deal damage to enchanted creature this turn, prevent that damage',
    'the next time a source of your choice would deal damage to you this turn, prevent half that damage, rounded down',
    'the next time an artifact source of your choice would deal damage to you this turn, prevent that damage',
    'the next time a source of your choice of the chosen color would deal damage to you this turn, prevent that damage',
    'the next time a white or blue source of your choice would deal damage to you this turn, prevent that damage',
    'the next time a source of your choice would deal damage to you this turn, prevent that damage. you gain 2 life',
    "the next time a source of your choice would deal damage to you this turn, prevent that damage. if damage is prevented this way, ~ deals that much damage to that source's controller",
    'the next time a source of your choice would deal damage to you this turn, prevent that damage. draw a card',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /the next time a (?:(white|blue|black|red|green) )?source of your choice would deal damage to you this turn, prevent that damage(?:\. (you gain life equal to the damage prevented this way))?(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    const args: Record<string, IrColorSpec | ReturnType<typeof flag>> = {};
    const color = head.value[1];
    if (color !== undefined) {
      args.colors = { kind: 'colorSpec', colors: [color.toLowerCase()], span, rule: NEXT_PLAIN };
    }
    if (head.value[2] !== undefined) args.gainLife = flag(NEXT_PLAIN, true, span);
    const clause: IrClause = {
      ...makeClause(NEXT_PLAIN, 'preventNextFromSourceOfChoice', args, span),
      duration: THIS_TURN(NEXT_PLAIN, span.start, span.end),
    };
    return { ok: true, value: [clause], pos: head.pos };
  },
});

/**
 * `effect.choose-redirect-damage`: "Choose a creature or planeswalker you control. All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent
 * instead." (Gideon's Sacrifice, CR 608.2d, 614.9, 616.1; the reminder "(if it's still on the battlefield)" is removed before reading). The engine's `chooseObjects` and `redirectDamageTo`.
 * Not read: another kind of permanent or another controller, a recipient other than "you and permanents you control", "next", another duration.
 */
export const EFFECT_CHOOSE_REDIRECT_DAMAGE = defineRule<Clauses>({
  id: SACRIFICE,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 614.9 (Replacement Effects)',
    'CR 616.1 (Interacting Replacement Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'choose a creature or planeswalker you control. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead',
    'Choose a creature or planeswalker you control. All damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead',
  ],
  rejects: [
    'choose a creature you control. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead',
    'choose a creature or planeswalker. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead',
    'choose a creature or planeswalker you control. all damage that would be dealt this turn to you is dealt to the chosen permanent instead',
    'choose a creature or planeswalker you control. all combat damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead',
    'choose a creature or planeswalker you control. all damage that would be dealt to you and permanents you control is dealt to the chosen permanent instead',
    'choose a creature or planeswalker you control. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead. draw a card',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /choose a creature or planeswalker you control\. all damage that would be dealt this turn to you and permanents you control is dealt to the chosen permanent instead(?: \(if it['’]s still on the battlefield\))?(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    const clause: IrClause = {
      ...makeClause(SACRIFICE, 'chooseRedirectDamage', {}, span),
      duration: THIS_TURN(SACRIFICE, span.start, span.end),
    };
    return { ok: true, value: [clause], pos: head.pos };
  },
});

const GRACE = 'effect.redirect-damage-to-enchanted';

/**
 * `effect.redirect-damage-to-enchanted`: "All damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead." (Saving Grace, CR 614.9,
 * 616.1, 514.2; the effect of an Aura's triggered ability): the redirection effect of a resolved ability, until end of turn, to the permanent the Aura is attached to as the ability
 * resolves. The engine's `redirectDamageTo` of `attached`. Not read: another recipient than "you and permanents you control", "next", "combat damage", another destination, a second
 * part.
 */
export const EFFECT_REDIRECT_DAMAGE_TO_ENCHANTED = defineRule<Clauses>({
  id: GRACE,
  family: 'effect',
  leading: ['all'],
  cites: [
    'CR 614.9 (Replacement Effects)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 514.2 (Cleanup Step)',
    'CR 303.4 (Auras)',
  ],
  examples: [
    'all damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead',
    'All damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead',
  ],
  rejects: [
    'all damage that would be dealt this turn to you is dealt to enchanted creature instead',
    'all combat damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead',
    'all damage that would be dealt to you and permanents you control is dealt to enchanted creature instead',
    'all damage that would be dealt this turn to you and permanents you control is dealt to enchanted creatures instead',
    'all damage that would be dealt this turn to you and permanents you control is dealt to target creature instead',
  ],
  parse: (ctx, pos) => {
    const head = pattern(
      /all damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!head.ok) return head;
    const span = { start: pos, end: head.pos };
    const clause: IrClause = {
      ...makeClause(GRACE, 'redirectDamageToEnchanted', {}, span),
      duration: THIS_TURN(GRACE, span.start, span.end),
    };
    return { ok: true, value: [clause], pos: head.pos };
  },
});

export const PREVENT_REFLECT_RULES = [
  EFFECT_REDIRECT_DAMAGE_TO_ENCHANTED,
  EFFECT_CHOOSE_REDIRECT_DAMAGE,
  EFFECT_PREVENT_NEXT_SOURCE_OF_CHOICE,
  EFFECT_PREVENT_NEXT_SOURCE_OF_CHOICE_PLAIN,
  EFFECT_PREVENT_ALL_REFLECT_CREATURE,
];
