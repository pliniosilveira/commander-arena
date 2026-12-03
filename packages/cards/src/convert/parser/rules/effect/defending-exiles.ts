/**
 * Effect rule of the Eldrazi Unbound deck (issue 130, Bane of Bala Ged): "Whenever ~ attacks, defending player exiles two permanents they control." The engine's `moveToZone` of a `choose`
 * made by the defending player (`lower/defending-exiles.ts`); the words are the ones of annihilator (CR 702.86a) with "exiles" for "sacrifices".
 */
import { fail, pattern } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.defending-player-exiles-permanents';

const COUNTS: Readonly<Record<string, number>> = { two: 2, three: 3 };

/**
 * `effect.defending-player-exiles-permanents`: "defending player exiles two permanents they control" (CR 508.5: the defending player is the one the creature attacks, or the controller of the
 * planeswalker it attacks; CR 608.2d: the player who exiles chooses which; CR 406.1: exile). The number is two or three. The lowering reads it only in the triggered ability of an attacking
 * creature. Not read: "target player", "each opponent", one permanent, another number, a kind of permanent, "of their choice", another zone, a trailing instruction.
 */
export const EFFECT_DEFENDING_PLAYER_EXILES_PERMANENTS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['defending'],
  cites: [
    'CR 508.5 (Declare Attackers Step)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 406.1 (Exile)',
  ],
  examples: [
    'defending player exiles two permanents they control',
    'Defending player exiles three permanents they control',
  ],
  rejects: [
    'defending player exiles a permanent they control',
    'defending player exiles two permanents',
    'defending player exile two permanents they control',
    'defending player exiles four permanents they control',
    'defending player exiles two creatures they control',
    'defending player exiles two permanents they control and draws a card',
    'defending player exiles two permanents they control, then you draw a card',
    'defending players exile two permanents they control',
    'defending player sacrifices two permanents they control',
    'target player exiles two permanents they control',
    'each opponent exiles two permanents they control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /defending player exiles (two|three) permanents they control(?![\p{L}\p{N}]|,| and\b| then\b)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = COUNTS[(r.value.value[1] ?? '').toLowerCase()];
    if (count === undefined) return fail(ctx, pos);
    const args: Record<string, IrArg> = {
      count: { kind: 'number', value: count, span: r.value.span },
    };
    return {
      ok: true,
      value: [makeClause(ID, 'defendingPlayerExiles', args, r.value.span)],
      pos: r.pos,
    };
  },
});

export const DEFENDING_EXILES_EFFECT_RULES = [EFFECT_DEFENDING_PLAYER_EXILES_PERMANENTS].map(
  quietly,
);
