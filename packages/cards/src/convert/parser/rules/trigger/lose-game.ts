/**
 * Trigger rule of the loss of the game (Share the Spoils; CR 104.3): "whenever an opponent loses the game". What the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.lose-game`: "you lose the game", "an opponent loses the game", "a player loses the game", "enchanted player loses the game" (CR 303.4m, 104.3, 603.2: a player loses the game for any reason: conceding, life, poison,
 * an effect). Once each time the player loses. Not read: "win", the past tense, "a game", "one or more players", a verb that does not agree with its subject, the plural of a player, "lose
 * the game" with another phrase after it ("and", "or", "while"), "lose life".
 */
export const TRIGGER_LOSE_GAME = defineRule<IrTrigger>({
  id: 'trigger.lose-game',
  family: 'trigger',
  leading: ['you', 'an', 'a', 'enchanted'],
  cites: ['CR 104.3 (Losing the Game)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you lose the game',
    'an opponent loses the game',
    'a player loses the game',
    'enchanted player loses the game',
  ],
  rejects: [
    'you win the game',
    'you lost the game',
    'you loses the game',
    'an opponent lose the game',
    'an opponent loses a game',
    'an opponent loses life',
    'an opponent loses the game and',
    'an opponent loses the game or',
    'each opponent loses the game',
    'enchanted player lose the game',
    'enchanted opponent loses the game',
    'enchanted creature loses the game',
    'two or more players lose the game',
    'a player loses the game while',
    'you',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.lose-game';
    const r = pattern(
      new RegExp(`(you|an opponent|a player|enchanted player) (loses?) the game${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const who = (r.value[1] ?? '').toLowerCase();
    const verb = (r.value[2] ?? '').toLowerCase();
    // The verb agrees with its subject: "you lose", "an opponent loses".
    if (verb !== (who === 'you' ? 'lose' : 'loses')) return fail(ctx, pos);
    // Another phrase follows it ("... the game and ...", "... the game or ...", "... the game while ..."): not this one.
    if (/^ (?:and|or|while)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const enchanted = who === 'enchanted player';
    const det = who === 'you' ? 'you' : who === 'an opponent' ? 'eachOpponent' : 'eachPlayer';
    const actor = makeNoun(id, { start: pos, end: pos + who.length }, det, {
      raw: who,
      ...(enchanted ? { enchantedPlayer: true as const } : {}),
    });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'losesGame',
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const LOSE_GAME_TRIGGER_RULES = [TRIGGER_LOSE_GAME].map(quietly);
