/**
 * Trigger rule of a library search (Archivist of Oghma; CR 701.23, 603.2): "whenever an opponent searches their library".
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.searches-library`: "an opponent searches their library", "a player searches their library" (the engine's `searchesLibrary`): once each time that player searches
 * their own library, also when they find nothing. Not read: the second person, another player's library, a search followed by another event of the same phrase.
 */
export const TRIGGER_SEARCHES_LIBRARY = defineRule<IrTrigger>({
  id: 'trigger.searches-library',
  family: 'trigger',
  leading: ['an', 'a'],
  cites: ['CR 701.23 (Search)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['an opponent searches their library', 'a player searches their library'],
  rejects: [
    'an opponent searches a library',
    "an opponent searches another player's library",
    'an opponent search their library',
    'each opponent searches their library',
    'an opponent searches their library for a card',
    'an opponent searches their library or',
    'an opponent searches their graveyard',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.searches-library';
    const r = pattern(new RegExp(`(an opponent|a player) searches their library${BOUNDARY}`, 'iu'))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    if (/^ (?:and|or|for)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const who = (r.value[1] ?? '').toLowerCase();
    const det = who === 'a player' ? 'eachPlayer' : 'eachOpponent';
    const actor = makeNoun(id, { start: pos, end: pos + who.length }, det, { raw: who });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'searchesLibrary',
        actor,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const SEARCHES_TRIGGER_RULES = [TRIGGER_SEARCHES_LIBRARY].map(quietly);
