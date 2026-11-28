/**
 * Trigger rule of Trouble in Pairs: "an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn" (CR 603.2, 603.2c,
 * 508.1b, 121.1, 601.2i). One opponent as the subject of three events of different words, joined as a list: each event triggers the ability on its own and they share the effect, as
 * for `trigger.or`.
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.opponent-attacks-draws-casts';

const WORDS = ['two', 'three', 'four', 'five'];
const ORDINALS = ['second', 'third', 'fourth'];

/**
 * `trigger.opponent-attacks-draws-casts`: "an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn" (CR 508.1b: a
 * creature attacks "you" when it is declared attacking the player, so the creatures counted are those that attack the controller of the ability as a player; CR 121.1, 601.2i: the
 * nth card drawn, the nth spell cast, in a turn by the same opponent; CR 603.2c: each event triggers the ability, so one turn may trigger it several times). The engine's
 * `attackBatch` of an opponent with `attackedYou` and `atLeast`, `drawn` and `castSpell` with `nth`, an ability each. Not read: another group ("a player"), a count of one ("one or more"),
 * another order of the events, a missing "or" or "each turn", a kind of spell, two events only.
 */
export const TRIGGER_OPPONENT_ATTACKS_DRAWS_CASTS = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['an'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 508.1b (Declare Attackers Step)',
    'CR 121.1 (Drawing a Card)',
    'CR 601.2i (Casting Spells)',
  ],
  examples: [
    'an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn',
  ],
  rejects: [
    'an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell',
    'an opponent attacks you with two or more creatures, draws their second card each turn, casts their second spell each turn',
    'an opponent attacks you with two or more creatures, draws their second card each turn',
    'an opponent attacks you with one or more creatures, draws their second card each turn, or casts their second spell each turn',
    'an opponent attacks you with two or more creatures, draws your second card each turn, or casts their second spell each turn',
    'an opponent attacks you with two or more creatures, casts their second spell each turn, or draws their second card each turn',
    'a player attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn',
    'an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second creature spell each turn',
    'an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /an opponent attacks you with (\d+|two|three|four|five) or more creatures, draws their (second|third|fourth) card each turn, or casts their \2 spell each turn(?![\p{L}\p{N}'’])(?!\s+and\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const count = (r.value[1] ?? '').toLowerCase();
    const atLeast = WORDS.includes(count) ? WORDS.indexOf(count) + 2 : Number(count);
    const nth = ORDINALS.indexOf((r.value[2] ?? '').toLowerCase()) + 2;
    if (atLeast < 2 || nth < 2) return fail(ctx, pos);
    const text = r.value[0];
    const span = { start: pos, end: r.pos };
    // The one opponent of the sentence is the actor of all three events.
    const opponent = () =>
      makeNoun(ID, { start: pos, end: pos + 'an opponent'.length }, 'eachOpponent', {
        raw: 'an opponent',
      });
    const attack: IrTrigger = {
      kind: 'trigger',
      event: 'attackBatch',
      actor: opponent(),
      atLeast,
      attackedYou: true,
      args: {},
      span,
      rule: ID,
    };
    const draw: IrTrigger = {
      kind: 'trigger',
      event: 'drawn',
      actor: opponent(),
      nth,
      args: {},
      span,
      rule: ID,
    };
    const spellStart = pos + text.indexOf(' spell each turn');
    const cast: IrTrigger = {
      kind: 'trigger',
      event: 'cast',
      subject: makeNoun(ID, { start: spellStart + 1, end: spellStart + 6 }, 'a', {
        raw: 'spell',
        stackKind: 'spell',
      }),
      actor: opponent(),
      nth,
      args: {},
      span,
      rule: ID,
    };
    return { ok: true, value: { ...attack, alternatives: [draw, cast] }, pos: r.pos };
  },
});

export const OPPONENT_ATTACKS_DRAWS_CASTS_TRIGGER_RULES = [
  TRIGGER_OPPONENT_ATTACKS_DRAWS_CASTS,
].map(quietly);
