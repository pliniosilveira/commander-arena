/**
 * Static rules of group B of the Veloci-Ramp-Tor deck (issue 137): damage prevented before it is dealt to the other permanents of a kind that the controller controls.
 */
import { fail, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrFilter, IrStatic } from '../../ir/types';
import { WHAT_IT_IS } from '../condition/recursion';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { SCOPE_WORDS, scopeOf } from './angels';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.prevent-all-but-to-other`: "If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage." (Temple Altisaur; CR 615.1, 120.3, 109.4, 604.1):
 * the damage of every event whose recipient is a permanent the controller controls, other than this one, that the words describe, is prevented but for the number of points named. The
 * engine's `preventDamageAround` with `dealtToYourOther` and `keep`. Not read: "all but 0", "a Dinosaur" (this one included), "you control" left out, a player, "this turn", a trailing word.
 */
export const STATIC_PREVENT_ALL_BUT_TO_OTHER = defineRule<IrStatic>({
  id: 'static.prevent-all-but-to-other',
  family: 'static',
  leading: ['if'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 120.3 (Damage)',
    'CR 109.4 (Objects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage.',
    'If a source would deal damage to another creature you control, prevent all but 2 of that damage.',
  ],
  rejects: [
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage',
    'If a source would deal damage to a Dinosaur you control, prevent all but 1 of that damage.',
    'If a source would deal damage to another Dinosaur, prevent all but 1 of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all but 0 of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all of that damage.',
    'If a source would deal damage to another Dinosaur you control, prevent all but 1 of that damage this turn.',
    'If a source would deal damage to you or a planeswalker you control, prevent all but 1 of that damage.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(
        sequence(
          literal('if a source would deal damage to another '),
          WHAT_IT_IS,
          literal(' you control, prevent all but '),
          pattern(/([1-9]\d*)(?![\p{L}\p{N}])/u),
          literal(' of that damage'),
        ),
      ),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [found] = r.value;
    const [, recipients, , keepWords] = found.value;
    return {
      ok: true,
      value: staticOf(
        'static.prevent-all-but-to-other',
        subjectNoun('self', '~', found.span, 'static.prevent-all-but-to-other'),
        [
          {
            kind: 'preventDamageAround',
            scope: 'all',
            events: 'dealtToYourOther',
            recipients,
            keep: Number(keepWords[1]),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const PERIOD = literal('.');

/**
 * `static.prevent-damage-to-your-group`: "Prevent all combat damage that would be dealt to attacking artifact creatures you control." (Losheel, Clockwork Scholar; CR 615.1, 120.2, 611.2c,
 * 604.1; "other creatures you control" of Crystal Barricade leaves this permanent out, `dealtToYourOther`): all the damage of the kind named whose recipient is a permanent the controller controls (this one too) that the words describe as the damage would be dealt, so "attacking" is read
 * then ("creature tokens you control" too, Emmara Tandris). The engine's `preventDamageAround` with `dealtToYour`. Not read: another controller, "you control" left out, a player, a number, a source, "this turn", a trailing word.
 */
export const STATIC_PREVENT_DAMAGE_TO_YOUR_GROUP = defineRule<IrStatic>({
  id: 'static.prevent-damage-to-your-group',
  family: 'static',
  leading: ['prevent'],
  cites: [
    'CR 615.1 (Prevention Effects)',
    'CR 120.2 (Damage)',
    'CR 611.2c (Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Prevent all combat damage that would be dealt to attacking artifact creatures you control.',
    'Prevent all combat damage that would be dealt to attacking creatures you control.',
    'Prevent all damage that would be dealt to artifact creatures you control.',
    'Prevent all noncombat damage that would be dealt to Dinosaurs you control.',
    // Emmara Tandris (issue 205): the recipients are tokens.
    'Prevent all damage that would be dealt to creature tokens you control.',
    // Crystal Barricade (CR 615.1): the permanent itself is left out.
    'Prevent all noncombat damage that would be dealt to other creatures you control.',
  ],
  rejects: [
    'Prevent all damage that would be dealt to creature tokens your opponents control.',
    'Prevent all damage that would be dealt to creature tokens.',
    'Prevent all combat damage that would be dealt to attacking artifact creatures you control',
    'Prevent all combat damage that would be dealt to attacking artifact creatures.',
    'Prevent all combat damage that would be dealt to attacking artifact creatures your opponents control.',
    'Prevent all combat damage that would be dealt to attacking artifact creatures you control this turn.',
    'Prevent all combat damage that would be dealt to attacking artifact creatures you control and draw a card.',
    'Prevent the next 3 damage that would be dealt to attacking creatures you control.',
    'Prevent all combat damage that would be dealt to you.',
    'Prevent all combat damage that would be dealt to creatures you control or lands you control.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.prevent-damage-to-your-group';
    const r = sequence(
      pattern(new RegExp(`prevent ${SCOPE_WORDS} that would be dealt to `, 'iu')),
      spanned(
        sequence(
          optional(literal('attacking '), null),
          optional(literal('other '), null),
          map(permanentPhrase(true, 'all', true), withoutZone),
        ),
      ),
      PERIOD,
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, phrase] = r.value;
    const [attacking, other, base] = phrase.value;
    if (base.controller !== 'you' || base.anyOf !== undefined) return fail(ctx, pos);
    // The controller is the event's to say (the permanent's controller, as the damage would be dealt), so the filter does not carry it.
    const { controller: _you, ...rest } = base;
    const recipients: IrFilter = { ...rest, ...(attacking === null ? {} : { attacking: true }) };
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', phrase.span, id),
        [
          {
            kind: 'preventDamageAround',
            scope: scopeOf(head[1]),
            events: other === null ? 'dealtToYour' : 'dealtToYourOther',
            recipients,
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const VELOCI_B_STATIC_RULES = [
  quietly(STATIC_PREVENT_ALL_BUT_TO_OTHER),
  quietly(STATIC_PREVENT_DAMAGE_TO_YOUR_GROUP),
];
