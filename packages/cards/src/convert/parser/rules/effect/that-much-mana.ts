/**
 * Effect rule of Neheb, Dreadhorde Champion: the mana an earlier instruction counted.
 *
 * - `effect.add-that-much-mana`: "add that much {R}" (CR 106.1, 608.2c: "that much" is the number the instruction before it counted, here the cards discarded) with, as `segment.ts`
 *   keeps the two sentences together, "Until end of turn, you don't lose this mana as steps and phases end." (CR 500.5, 106.4). The engine's `addMana` of the fixed mana `times` that
 *   many, read as the effect resolves.
 */
import { fail, pattern } from '../../combinators';
import type { IrClause, IrManaSpec } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

export const EFFECT_ADD_THAT_MUCH_MANA = defineRule<Clauses>({
  id: 'effect.add-that-much-mana',
  family: 'effect',
  leading: ['add'],
  cites: [
    'CR 106.1 (Mana)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 500.5 (Beginning of Turn)',
    'CR 106.4 (Mana)',
  ],
  examples: [
    'add that much {R}',
    'Add that much {G}',
    'add that much {C}',
    "add that much {R}. until end of turn, you don't lose this mana as steps and phases end",
    'add that much {R}. until end of turn, you don’t lose this mana as steps and phases end',
  ],
  rejects: [
    'add that much',
    'add that much {X}',
    'add that much {R}{R}',
    'add that many {R}',
    'add that much mana',
    'add that much {R} or {G}',
    'add {R}',
    "add that much {R}. until your next turn, you don't lose this mana as steps and phases end",
    "add that much {R}. until end of turn, you don't lose this mana",
    "add that much {R}. until end of turn, you don't lose this mana as steps and phases end and draw a card",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.add-that-much-mana';
    const head = spanned(pattern(new RegExp(`add that much \\{([WUBRGC])\\}${BOUNDARY}`, 'iu')))(
      ctx,
      pos,
    );
    if (!head.ok) return fail(ctx, pos);
    const symbol = (head.value.value[1] ?? '').toUpperCase();
    const stays = spanned(
      pattern(
        new RegExp(
          `\\. until end of turn, you don['’]t lose this mana as steps and phases end${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, head.pos);
    const end = stays.ok ? stays.pos : head.pos;
    const span = { start: pos, end };
    const what: IrManaSpec['what'] = { kind: 'symbols', symbols: [symbol] };
    const clause: IrClause = makeClause(
      id,
      'addMana',
      {
        mana: { kind: 'manaSpec', what, span: head.value.span, rule: id },
        // "That much" counts what the instruction before it did, as "that many" does.
        times: {
          kind: 'thisWay',
          what: 'sacrificed',
          words: [],
          thatMany: true,
          span: head.value.span,
        },
        ...(stays.ok ? { stays: flag(id, true, stays.value.span) } : {}),
      },
      span,
    );
    return { ok: true, value: [clause], pos: end };
  },
});

export const THAT_MUCH_MANA_EFFECT_RULES = [EFFECT_ADD_THAT_MUCH_MANA];
