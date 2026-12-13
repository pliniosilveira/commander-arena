/**
 * Trigger rules of the Necron Dynasties deck: "another nontoken artifact creature or Vehicle you control enters" (Canoptek Spyder).
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrFilter, IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

const TYPE_WORD = /^(?:artifact|creature|enchantment|land|planeswalker)$/;

/**
 * `trigger.enters-kind-or-subtype`: "another nontoken artifact creature or Vehicle you control enters" (CR 603.6a, 205.2a, 205.3g, 111.1): a permanent that enters under your control and is
 * either of a card type (or a pair of them, "artifact creature") or of a subtype named with a capital letter ("Vehicle" is an artifact type). The engine's `entersBattlefield` of a filter with
 * `anyOf`; "nontoken" is the filter's `token: false`. Not read: another controller, a second subtype, a lower-case word for the type, a third alternative, "enters tapped".
 */
export const TRIGGER_ENTERS_KIND_OR_SUBTYPE = defineRule<IrTrigger>({
  id: 'trigger.enters-kind-or-subtype',
  family: 'trigger',
  leading: ['another', 'a', 'an'],
  cites: [
    'CR 603.6a (Handling Triggered Abilities)',
    'CR 205.2a (Card Types)',
    'CR 205.3g (Subtypes)',
    'CR 111.1 (Tokens)',
  ],
  examples: [
    'another nontoken artifact creature or Vehicle you control enters',
    'another artifact creature or Vehicle you control enters',
    'a nontoken creature or Vehicle you control enters',
    'an artifact creature or Vehicle you control enters',
  ],
  rejects: [
    'another nontoken artifact creature or Vehicle enters',
    'another nontoken artifact creature or Vehicle an opponent controls enters',
    'another nontoken artifact creature or vehicle you control enters',
    'another nontoken artifact creature or Vehicle or Equipment you control enters',
    'another nontoken artifact creature or Vehicle you control enters tapped',
    'another nontoken artifact creature or Vehicle you control dies',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      choice(
        map(literal('another '), () => true),
        map(pattern(/an? /iu), () => false),
      ),
      pattern(
        /(nontoken )?((?:artifact |enchantment |land )?(?:artifact|creature|enchantment|land|planeswalker)) or ([A-Z][a-z]+) you control enters(?: the battlefield)?(?![\p{L}\p{N}])(?! tapped)/u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [other, m] = r.value;
    const types = (m[2] ?? '').split(' ').filter((w) => TYPE_WORD.test(w));
    const subtype = m[3] ?? '';
    if (types.length === 0 || subtype === '') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const filter: IrFilter = {
      controller: 'you',
      ...(m[1] === undefined ? {} : { token: false }),
      anyOf: [
        { types, raw: m[2] ?? '' },
        { subtypes: [subtype], raw: subtype },
      ],
      raw: ctx.text.slice(pos, r.pos),
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'enters',
        subject: makeNoun('trigger.enters-kind-or-subtype', span, 'a', filter, other),
        args: {},
        span,
        rule: 'trigger.enters-kind-or-subtype',
      },
      pos: r.pos,
    };
  },
});

export const NECRON_TRIGGER_RULES = [TRIGGER_ENTERS_KIND_OR_SUBTYPE];
