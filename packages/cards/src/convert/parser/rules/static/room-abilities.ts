/**
 * Static ability rule: "Room abilities of dungeons you own trigger an additional time." (Hama Pashar, Ruin Seeker; CR 603.2d, 309.4c), the engine's `roomAbilitiesTriggerAgain`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const RULE = 'static.room-abilities-trigger-again';

/**
 * `static.room-abilities-trigger-again`: "Room abilities of dungeons you own trigger an additional time." (CR 603.2d: the room ability of the room the controller's venture marker
 * moves into triggers once more; CR 309.4c: the room abilities of the dungeon the controller owns in the command zone). Not read: another number of times, another owner, a condition,
 * more words after it.
 */
export const STATIC_ROOM_ABILITIES_TRIGGER_AGAIN = defineRule<IrStatic>({
  id: RULE,
  family: 'static',
  leading: ['room'],
  cites: ['CR 603.2d (Handling Triggered Abilities)', 'CR 309.4c (Dungeons)'],
  examples: ['Room abilities of dungeons you own trigger an additional time.'],
  rejects: [
    'Room abilities of dungeons you own trigger an additional time',
    'Room abilities of dungeons you own trigger two additional times.',
    'Room abilities of dungeons your opponents own trigger an additional time.',
    'Room abilities of dungeons you own trigger an additional time and you draw a card.',
    'Triggered abilities of dungeons you own trigger an additional time.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      spanned(pattern(/room abilities of dungeons you own/iu)),
      pattern(/ trigger an additional time/iu),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [read] = r.value;
    return {
      ok: true,
      value: staticOf(
        RULE,
        subjectNoun('you', 'room abilities', read.span, RULE),
        [{ kind: 'roomAbilitiesTriggerAgain' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const ROOM_ABILITIES_STATIC_RULES = [STATIC_ROOM_ABILITIES_TRIGGER_AGAIN].map(quietly);
