/**
 * Trigger rule of the Aura "Whenever enchanted land is tapped for mana, its controller adds an additional one mana of any color." (CR 106.12, 605.1b, 303.4):
 * `trigger.enchanted-tapped-for-mana`.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.enchanted-tapped-for-mana';

/**
 * `trigger.enchanted-tapped-for-mana`: "enchanted land is tapped for mana" (CR 106.12: to tap a permanent for mana is to activate a mana ability of it with {T} in its cost;
 * CR 605.1b: an ability that triggers from it and adds mana is a mana ability; CR 303.4: the Aura's controller need not control the land it enchants). The land is
 * the permanent the Aura is attached to, tapped by whoever controls it. Not read: another permanent type than one word ("enchanted creature"), "for {G}" (a type of mana), "this
 * land", "a land", "enchanted lands", "you tap enchanted land".
 */
export const TRIGGER_ENCHANTED_TAPPED_FOR_MANA = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['enchanted'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)', 'CR 303.4 (Auras)'],
  examples: ['enchanted land is tapped for mana', 'enchanted Forest is tapped for mana'],
  rejects: [
    'enchanted creature is tapped for mana',
    'enchanted land is tapped for {G}',
    'enchanted land is tapped',
    'enchanted lands are tapped for mana',
    'enchanted land taps for mana',
    'a land is tapped for mana',
    'you tap enchanted land for mana',
    'enchanted land is tapped for mana and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('enchanted '),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      pattern(/ is tapped for mana(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, kind] = r.value;
    // Only a land (or a land type): the permanent type the mana abilities of the Aura's host belong to.
    if (!kind.value.types?.includes('land') && !kind.value.subtypes?.length) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tappedForMana',
        subject: makeNoun(ID, kind.span, 'a', kind.value),
        enchantedTapped: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const LINKED_ID = 'trigger.linked-name-tapped-for-mana';

/**
 * `trigger.linked-name-tapped-for-mana`: "a land with the same name as the exiled card is tapped for mana" (Extraplanar Lens; CR 106.12, 605.1b, 201.2, 607.2a): any player's land whose name
 * is that of the card the permanent exiled with its linked ability. Not read: another permanent type, "cards", a name other than the exiled card's.
 */
export const TRIGGER_LINKED_NAME_TAPPED_FOR_MANA = defineRule<IrTrigger>({
  id: LINKED_ID,
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 106.12 (Mana)', 'CR 201.2 (Name)', 'CR 607.2a (Linked Abilities)'],
  examples: ['a land with the same name as the exiled card is tapped for mana'],
  rejects: [
    'a creature with the same name as the exiled card is tapped for mana',
    'a land with the same name as ~ is tapped for mana',
    'a land with the same name as the exiled card is tapped for {G}',
    'a land with the same name as the exiled card enters',
    'a land with the same name as the exiled cards is tapped for mana',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/a land/iu)),
      pattern(/ with the same name as the exiled card is tapped for mana(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [land] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tappedForMana',
        subject: makeNoun(LINKED_ID, land.span, 'a', { raw: 'land', types: ['land'] }),
        linkedNameTapped: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: LINKED_ID,
      },
      pos: r.pos,
    };
  },
});

const BASIC_ID = 'trigger.basic-land-tapped-for-chosen-color';

/**
 * `trigger.basic-land-tapped-for-chosen-color`: "a basic land is tapped for mana of the chosen color" (Gauntlet of Power; CR 106.12, 605.1b, 205.4c, 607.2d): any player's basic
 * land that makes mana of the color the permanent with the ability chose as it entered. The engine's `tappedForMana` by the tapper with `chosenColor`. Not read: a land that
 * needn't be basic, another permanent, "of any color", "you tap".
 */
export const TRIGGER_BASIC_LAND_TAPPED_FOR_CHOSEN_COLOR = defineRule<IrTrigger>({
  id: BASIC_ID,
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 106.12 (Mana)', 'CR 605.1b (Mana Abilities)', 'CR 607.2d (Linked Abilities)'],
  examples: ['a basic land is tapped for mana of the chosen color'],
  rejects: [
    'a land is tapped for mana of the chosen color',
    'a basic land is tapped for mana',
    'a basic land is tapped for mana of the chosen colors',
    'a basic creature is tapped for mana of the chosen color',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/a basic land is tapped for mana of the chosen color(?![\p{L}\p{N}])/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tappedForMana',
        subject: makeNoun(BASIC_ID, span, 'a', {
          types: ['land'],
          supertypes: ['basic'],
          raw: 'basic land',
        }),
        chosenColor: true as const,
        anyTapper: true as const,
        args: {},
        span,
        rule: BASIC_ID,
      },
      pos: r.pos,
    };
  },
});

export const ENCHANTED_MANA_TRIGGER_RULES = [
  TRIGGER_BASIC_LAND_TAPPED_FOR_CHOSEN_COLOR,
  TRIGGER_ENCHANTED_TAPPED_FOR_MANA,
  TRIGGER_LINKED_NAME_TAPPED_FOR_MANA,
].map(quietly);
