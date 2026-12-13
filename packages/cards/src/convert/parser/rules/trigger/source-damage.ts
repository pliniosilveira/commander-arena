/**
 * Trigger rules for damage dealt by a source of a color the controller controls (Ghyrson Starn, Kelermorph; The Red Terror): "another source you control deals exactly 1 damage to a
 * permanent or player" (CR 120.2, 603.2c: once for each source and each recipient) and "a red source you control deals damage to one or more permanents and/or players" (CR 603.2c: once
 * for each source, for all the damage it deals at the same time). The engine's `sourceDealsDamage`; any object can be the source, so the rule names whose source it is, its color and
 * "another", not a permanent filter.
 */
import { choice, map, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';

/**
 * `trigger.your-source-deals-damage`: "[another | a | a white|blue|black|red|green] source you control deals [exactly N] damage to a permanent or player" and "... deals damage to one or more
 * permanents and/or players". Not read: a permanent as the source ("a creature you control deals damage"), a source an opponent controls or no one ("a source deals damage"), damage of
 * a kind ("combat damage", "noncombat damage"), an amount that is not "exactly N" with a digit string, an exact amount with "one or more", a recipient of another kind ("to a
 * player", "to an opponent", "to a creature"), a plural source.
 */
export const TRIGGER_SOURCE_DEALS_DAMAGE = quietly(
  defineRule<IrTrigger>({
    id: 'trigger.your-source-deals-damage',
    family: 'trigger',
    leading: ['a', 'another'],
    cites: [
      'CR 120.2 (Damage)',
      'CR 603.2c (Handling Triggered Abilities)',
      'CR 603.2g (Handling Triggered Abilities)',
    ],
    examples: [
      'another source you control deals exactly 1 damage to a permanent or player',
      'a red source you control deals damage to one or more permanents and/or players',
      'a source you control deals damage to a permanent or player',
      'a white source you control deals exactly 2 damage to a permanent or player',
      'another red source you control deals damage to one or more permanents and/or players',
    ],
    rejects: [
      'a source deals damage to a permanent or player',
      'a creature you control deals damage to a permanent or player',
      'a source an opponent controls deals damage to a permanent or player',
      'a red source you control deals combat damage to a permanent or player',
      'a red source you control deals noncombat damage to a permanent or player',
      'a red source you control deals exactly one damage to a permanent or player',
      'a red source you control deals exactly 0 damage to a permanent or player',
      'a red source you control deals exactly 1 damage to one or more permanents and/or players',
      'a red source you control deals damage to a player',
      'a red source you control deals damage to an opponent',
      'a red source you control deals damage to a creature',
      'a red source you control deals damage to one or more players',
      'red sources you control deal damage to a permanent or player',
      'a red source you control deals damage to a permanent or player.',
      'a red source you control deal damage to a permanent or player',
      'a red source you control deals damage',
      'a source you control deals exactly 1 damage',
      'a purple source you control deals damage to a permanent or player',
    ],
    parse: (ctx, pos) => {
      const id = 'trigger.your-source-deals-damage';
      const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';
      const head = sequence(
        choice(
          map(pattern(/another /iu), () => true),
          map(pattern(/a /iu), () => false),
        ),
        choice(
          map(pattern(/(white|blue|black|red|green) /iu), (m) => m[1]?.toLowerCase()),
          map(pattern(/(?=source )/iu), () => undefined),
        ),
        pattern(/source you control deals /iu),
      )(ctx, pos);
      if (!head.ok) return head;
      const [another, sourceColor] = head.value;
      const tail = choice(
        map(
          pattern(
            new RegExp(
              `(?:exactly ([1-9]\\d*) )?damage to a permanent or player${NOT_IN_WORD}`,
              'iu',
            ),
          ),
          (m) => ({ exactly: m[1] === undefined ? undefined : Number(m[1]), batch: false }),
        ),
        map(
          pattern(
            new RegExp(`damage to one or more permanents and/or players${NOT_IN_WORD}`, 'iu'),
          ),
          () => ({ exactly: undefined, batch: true }),
        ),
      )(ctx, head.pos);
      if (!tail.ok) return tail;
      const { exactly, batch } = tail.value;
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event: 'sourceDealsDamage',
          by: 'you',
          ...(another ? { another: true as const } : {}),
          ...(sourceColor === undefined ? {} : { sourceColor }),
          ...(exactly === undefined ? {} : { damageExactly: exactly }),
          ...(batch ? { batch: true as const } : {}),
          args: {},
          span: { start: pos, end: tail.pos },
          rule: id,
        },
        pos: tail.pos,
      };
    },
  }),
);

export const SOURCE_DAMAGE_TRIGGER_RULES = [TRIGGER_SOURCE_DEALS_DAMAGE];
