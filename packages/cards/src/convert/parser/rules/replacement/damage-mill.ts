/**
 * Replacement rules of the milling instead of damage: the Undead Unleashed deck (Undead Alchemist) and, of the Devour for Power deck, Szadek. Alchemist: "If a Zombie you control would deal combat damage to a player, instead that player mills that many
 * cards." (CR 614.1a: "instead" makes it a replacement effect of the permanent; CR 120.3: the damage is not dealt, so nothing it would do happens; CR 701.17a: mill).
 */
import { fail, literal, pattern } from '../../combinators';
import type { IrAbility, IrClause, IrFilter, IrNoun } from '../../ir/types';
import { readCreatureType } from '../noun/creature-types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.damage-mill`: "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards." (CR 614.1a, 120.3, 510.2, 701.17a): the
 * engine's `damageMill` of the creatures of that creature type the controller controls, for combat damage dealt to any player. Not read: a source of another player or of no player
 * ("a Zombie would deal ..."), a source that is not a creature type ("a red source"), a plural ("Zombies you control"), damage that is not combat damage, other recipients ("to an
 * opponent", "to a permanent"), another number of cards ("mills two cards"), the draw or the loss of life in its place, and a missing period.
 */
export const REPLACEMENT_DAMAGE_MILL = defineRule<IrAbility>({
  id: 'replacement.damage-mill',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 510.2 (Combat Damage Step)',
    'CR 701.17a (Mill)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
  ],
  examples: [
    'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards.',
    'If a Vampire you control would deal combat damage to a player, instead that player mills that many cards.',
  ],
  rejects: [
    'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards',
    'If a Zombie would deal combat damage to a player, instead that player mills that many cards.',
    'If a Zombie an opponent controls would deal combat damage to a player, instead that player mills that many cards.',
    'If a red source you control would deal combat damage to a player, instead that player mills that many cards.',
    'If Zombies you control would deal combat damage to a player, instead that player mills that many cards.',
    'If a Zombie you control would deal damage to a player, instead that player mills that many cards.',
    'If a Zombie you control would deal combat damage to an opponent, instead that player mills that many cards.',
    'If a Zombie you control would deal combat damage to a creature, instead that player mills that many cards.',
    'If a Zombie you control would deal combat damage to a player, instead that player mills two cards.',
    'If a Zombie you control would deal combat damage to a player, instead that player draws that many cards.',
    'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-mill';
    const head = literal('if a')(ctx, pos);
    if (!head.ok) return head;
    const typed = pattern(
      /n? ([A-Z][\p{L}'’-]*) you control would deal combat damage to a player, instead that player mills that many cards\./u,
    )(ctx, head.pos);
    if (!typed.ok) return typed;
    const reading = readCreatureType(typed.value[1] ?? '');
    if (reading === undefined || reading.plural === true) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: typed.pos };
    const noun = { start: head.pos, end: typed.pos };
    const filter: IrFilter = { raw: reading.type, subtypes: [reading.type], controller: 'you' };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: noun,
      rule: id,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageMill',
      args: { sources },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: typed.pos };
  },
});

/**
 * `replacement.damage-mill-self`: "If ~ would deal combat damage to a player, instead put that many +1/+1 counters on ~ and that player mills that many cards." (Szadek, Lord of
 * Secrets; CR 614.1a, 120.3, 510.2, 122.6, 701.17a): the engine's `damageMill` of the permanent itself that also puts the counters on it. Not read: another source than `~`, damage
 * that is not combat damage, another recipient, another kind of counter or number of them, "mills" with no counters and a missing period.
 */
export const REPLACEMENT_DAMAGE_MILL_SELF = defineRule<IrAbility>({
  id: 'replacement.damage-mill-self',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 510.2 (Combat Damage Step)',
    'CR 122.6 (Counters)',
    'CR 701.17a (Mill)',
  ],
  examples: [
    'If ~ would deal combat damage to a player, instead put that many +1/+1 counters on ~ and that player mills that many cards.',
  ],
  rejects: [
    'If ~ would deal combat damage to a player, instead put that many +1/+1 counters on ~ and that player mills that many cards',
    'If ~ would deal damage to a player, instead put that many +1/+1 counters on ~ and that player mills that many cards.',
    'If ~ would deal combat damage to a creature, instead put that many +1/+1 counters on ~ and that player mills that many cards.',
    'If ~ would deal combat damage to a player, instead put that many -1/-1 counters on ~ and that player mills that many cards.',
    'If ~ would deal combat damage to a player, instead put a +1/+1 counter on ~ and that player mills that many cards.',
    'If ~ would deal combat damage to a player, instead put that many +1/+1 counters on ~ and that player mills two cards.',
    'If ~ would deal combat damage to a player, instead put that many +1/+1 counters on ~.',
    'If a creature would deal combat damage to a player, instead put that many +1/+1 counters on ~ and that player mills that many cards.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.damage-mill-self';
    const r = pattern(
      /if ~ would deal combat damage to a player, instead put that many \+1\/\+1 counters on ~ and that player mills that many cards\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'damageMill',
      args: { itself: { kind: 'flag', value: true, span, rule: id } },
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const DAMAGE_MILL_REPLACEMENT_RULES = [
  REPLACEMENT_DAMAGE_MILL,
  REPLACEMENT_DAMAGE_MILL_SELF,
].map(quietly);
