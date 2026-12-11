/**
 * Trigger rule of the reveal as a card is drawn (Inquisitor Eisenhorn; CR 701.20a, 603.2): "whenever you reveal an instant or sorcery card this way". What the engine can run is the
 * lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrTrigger } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.reveal-drawn';
const KINDS = 'artifact|battle|creature|enchantment|land|planeswalker|instant|sorcery';

/**
 * `trigger.reveal-drawn`: "you reveal a card this way", "you reveal an instant or sorcery card this way", "an opponent reveals a creature card this way" (CR 701.20a: to reveal is to show the
 * card to all players; the ability is linked to the one that lets the player reveal a card as they draw it). Once each time the player reveals a card of the kind. The kind is one card type
 * or two joined by "or" (any of them). Not read: "non" kinds, "and/or", more than two kinds, a verb that does not agree with its subject, "this way" left out, "cards", "one or more".
 */
export const TRIGGER_REVEAL_DRAWN = defineRule<IrTrigger>({
  id: 'trigger.reveal-drawn',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 701.20a (Reveal)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you reveal a card this way',
    'you reveal an instant or sorcery card this way',
    'you reveal a creature card this way',
    'an opponent reveals a land card this way',
    'a player reveals an artifact or creature card this way',
  ],
  rejects: [
    'you reveal an instant or sorcery card',
    'you reveals a card this way',
    'an opponent reveal a card this way',
    'you reveal a instant card this way',
    'you reveal an creature card this way',
    'you reveal a nonland card this way',
    'you reveal an instant and/or sorcery card this way',
    'you reveal an instant, sorcery or land card this way',
    'you reveal cards this way',
    'you reveal one or more cards this way',
    'you reveal a card this way and',
    'you revealed a card this way',
    'each opponent reveals a card this way',
    'you reveal a card from your hand this way',
    'you',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `(you|an opponent|a player) (reveals?) (an?) (?:(${KINDS})(?: or (${KINDS}))? )?card this way${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const who = (r.value[1] ?? '').toLowerCase();
    const verb = (r.value[2] ?? '').toLowerCase();
    const article = (r.value[3] ?? '').toLowerCase();
    const first = r.value[4]?.toLowerCase();
    const second = r.value[5]?.toLowerCase();
    // The verb agrees with its subject, and the article with the next word.
    if (verb !== (who === 'you' ? 'reveal' : 'reveals')) return fail(ctx, pos);
    if (article !== (/^[aeiou]/u.test(first ?? 'card') ? 'an' : 'a')) return fail(ctx, pos);
    // Another phrase follows it ("... this way and ..."): not this one.
    if (/^ (?:and|or)\b/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const det = who === 'you' ? 'you' : who === 'a player' ? 'eachPlayer' : 'eachOpponent';
    const actor = makeNoun(ID, { start: pos, end: pos + who.length }, det, { raw: who });
    const start = pos + who.length + 1 + verb.length + 1 + article.length + 1;
    const kinds = first === undefined ? [] : second === undefined ? [first] : [first, second];
    // One kind is its type; two are a disjunction ("instant or sorcery": the card has one of them, never both).
    const filter: IrFilter =
      kinds.length === 0
        ? { raw: 'card' }
        : kinds.length === 1
          ? { types: kinds, raw: 'card' }
          : { anyOf: kinds.map((kind) => ({ types: [kind], raw: kind })), raw: 'card' };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'revealsDrawn',
        actor,
        subject: makeNoun(ID, { start, end: r.pos }, 'a', filter),
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const REVEAL_DRAWN_TRIGGER_RULES = [TRIGGER_REVEAL_DRAWN].map(quietly);
