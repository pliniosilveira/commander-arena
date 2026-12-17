/**
 * Trigger rule of Myth Unbound (issue 206): "Whenever your commander is put into the command zone from anywhere" (CR 903.9, 903.9a, 903.9b, 603.2, 400.7).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `trigger.commander-put-into-command-zone`: "your commander is put into the command zone from anywhere" (CR 903.9: a commander may return to the command zone from a graveyard or
 * exile as a state-based action, or from a hand or library instead of going there; CR 400.7: it is a new object). The engine's `commanderToCommandZone`: one of the commanders of the
 * controller of the ability, from any zone, once for each commander. Not read: a commander of another player, "a commander", one zone only, the past tense, a battlefield zone, more words.
 */
export const TRIGGER_COMMANDER_PUT_INTO_COMMAND_ZONE = defineRule<IrTrigger>({
  id: 'trigger.commander-put-into-command-zone',
  family: 'trigger',
  leading: ['your'],
  cites: [
    'CR 903.9 (Commander)',
    'CR 903.9a (Commander)',
    'CR 903.9b (Commander)',
    'CR 400.7 (General)',
  ],
  examples: ['your commander is put into the command zone from anywhere'],
  rejects: [
    'a commander is put into the command zone from anywhere',
    "an opponent's commander is put into the command zone from anywhere",
    'your commander is put into the command zone',
    'your commander is put into the command zone from the battlefield',
    'your commander is put into your hand from anywhere',
    'your commander was put into the command zone from anywhere',
    'your commanders are put into the command zone from anywhere',
    'your commander is put into the command zone from anywhere and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /your commander is put into the command zone from anywhere(?![\p{L}\p{N}])(?!\s+and)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'commanderToCommandZone',
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.commander-put-into-command-zone',
      },
      pos: r.pos,
    };
  },
});

export const COMMANDER_ZONE_TRIGGER_RULES = [TRIGGER_COMMANDER_PUT_INTO_COMMAND_ZONE];
