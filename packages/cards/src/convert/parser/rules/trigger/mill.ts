/**
 * Trigger rule of the Mind Flayarrrs deck, group 4: "whenever a player mills one or more creature cards" (Zellix, Sanity Flayer; CR 701.17a, 603.2c). Says what the text says; what
 * the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrFilter, IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

const CARD_KINDS = 'artifact|battle|creature|enchantment|land|planeswalker|instant|sorcery';

/**
 * `trigger.milled`: "you mill one or more cards", "a player mills one or more creature cards", "an opponent mills one or more nonland cards" (CR 701.17a, 603.2c: the cards one
 * player mills in one instruction are one event, and the ability triggers once however many). A kind of card is a filter on the cards milled: at least one of them must match. Not
 * read: "a card" (each card would trigger on its own, which the engine does not count), a card of two kinds, the past tense, a number of cards, "one or more" with no cards.
 */
export const TRIGGER_MILLED = defineRule<IrTrigger>({
  id: 'trigger.milled',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 701.17a (Mill)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: [
    'you mill one or more cards',
    'a player mills one or more creature cards',
    'an opponent mills one or more nonland cards',
    'a player mills one or more cards',
  ],
  rejects: [
    'a player mills a card',
    'a player mills a creature card',
    'a player mills two cards',
    'a player mills one or more',
    'a player mills one or more creature or land cards',
    'a player mills one or more Zombie cards',
    'a player milled one or more cards',
    'a player mill one or more cards',
    'you mills one or more cards',
    'each opponent mills one or more cards',
    'a player mills one or more card',
    'a player mills one or more cards or',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.milled';
    const r = pattern(
      new RegExp(
        `(you mill|an opponent mills|a player mills) one or more (?:(non)?(${CARD_KINDS}) )?cards(?![\\p{L}\\p{N}])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^ (?:or|and)\b|^,/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [whole, who, non, kind] = r.value;
    const subject = (who ?? '').toLowerCase();
    const det =
      subject === 'you mill' ? 'you' : subject === 'a player mills' ? 'eachPlayer' : 'eachOpponent';
    const raw = (whole ?? '').slice((whole ?? '').indexOf('one or more ') + 'one or more '.length);
    const filter: IrFilter =
      kind === undefined
        ? { raw }
        : non === undefined
          ? { types: [kind.toLowerCase()], raw }
          : { notTypes: [kind.toLowerCase()], raw };
    const actorWords = subject.slice(0, subject.lastIndexOf(' '));
    const actor = makeNoun(id, { start: pos, end: pos + actorWords.length }, det, {
      raw: actorWords,
    });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'milled',
        actor,
        subject: makeNoun(id, { start: pos, end: r.pos }, 'a', filter),
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.milled-each-card`: "a player mills a nonland card", "an opponent mills a nonland card" (Glowing One, Infesting Radroach; CR 701.17a, 603.2c): each card one player mills that
 * the kind names is an event of its own, so the ability triggers once for each (the engine's `milled` with `perCard`). The kind is optional; "a card" is any card. Not read: "one or
 * more" (`trigger.milled`), "you" with the verb of another person, a card of two kinds, the past tense, a number of cards.
 */
export const TRIGGER_MILLED_EACH_CARD = defineRule<IrTrigger>({
  id: 'trigger.milled-each-card',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 701.17a (Mill)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: [
    'a player mills a nonland card',
    'an opponent mills a nonland card',
    'you mill a creature card',
    'a player mills a card',
  ],
  rejects: [
    'a player mills one or more nonland cards',
    'a player mills two nonland cards',
    'a player mills a nonland card or',
    'a player mills a nonland',
    'a player mills a creature or land card',
    'a player mills a Zombie card',
    'a player milled a nonland card',
    'you mills a nonland card',
    'each opponent mills a nonland card',
    'a player mills an nonland card',
    'a player mills a nonland cards',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.milled-each-card';
    const r = pattern(
      new RegExp(
        `(you mill|an opponent mills|a player mills) an? (?:(non)?(${CARD_KINDS}) )?card(?![\\p{L}\\p{N}])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^ (?:or|and)\b|^,/iu.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [whole, who, non, kind] = r.value;
    // "an nonland card" is no English: the article agrees with the next word.
    const article = /^(?:you mill|an opponent mills|a player mills) (an?) /iu.exec(
      whole ?? '',
    )?.[1];
    const next = (kind ?? 'card').toLowerCase();
    const first = non === undefined ? next : 'nonland';
    if ((article?.toLowerCase() === 'an') !== /^[aeiou]/u.test(first)) return fail(ctx, pos);
    const subject = (who ?? '').toLowerCase();
    const det =
      subject === 'you mill' ? 'you' : subject === 'a player mills' ? 'eachPlayer' : 'eachOpponent';
    const raw = (whole ?? '').slice(subject.length + 1);
    const filter: IrFilter =
      kind === undefined
        ? { raw }
        : non === undefined
          ? { types: [kind.toLowerCase()], raw }
          : { notTypes: [kind.toLowerCase()], raw };
    const actorWords = subject.slice(0, subject.lastIndexOf(' '));
    const actor = makeNoun(id, { start: pos, end: pos + actorWords.length }, det, {
      raw: actorWords,
    });
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'milled',
        actor,
        subject: makeNoun(id, { start: pos, end: r.pos }, 'a', filter),
        perCard: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.milled-together`: "one or more nonland cards are milled" (Mirelurk Queen, Screeching Scorchbeast, The Wise Mothman; CR 701.17a, 603.2c): the cards milled by every player
 * together, whoever's library they came from, make one event, so the ability triggers once however many (the engine's `milled` of `any` with `together`). The kind is optional. Not
 * read: a player who mills ("mills one or more", `trigger.milled`), a card of two kinds, the singular, the active voice, a number of cards.
 */
export const TRIGGER_MILLED_TOGETHER = defineRule<IrTrigger>({
  id: 'trigger.milled-together',
  family: 'trigger',
  leading: ['one'],
  cites: ['CR 701.17a (Mill)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: [
    'one or more nonland cards are milled',
    'one or more creature cards are milled',
    'one or more cards are milled',
  ],
  rejects: [
    'one or more nonland cards is milled',
    'one or more nonland card are milled',
    'one or more nonland cards were milled',
    'one or more nonland cards are milled or',
    'one or more creature or land cards are milled',
    'one or more Zombie cards are milled',
    'two or more nonland cards are milled',
    'one or more nonland cards are put into a graveyard',
    'one or more are milled',
    'one or more nonland cards are milled this turn',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.milled-together';
    const r = pattern(
      new RegExp(`one or more (?:(non)?(${CARD_KINDS}) )?cards are milled(?![\\p{L}\\p{N}])`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    if (/^ (?:or|and|this)\b|^,\s*(?:or|and)\b/iu.test(ctx.text.slice(r.pos))) {
      return fail(ctx, pos);
    }
    const [whole, non, kind] = r.value;
    const raw = (whole ?? '').slice('one or more '.length, (whole ?? '').indexOf(' are milled'));
    const filter: IrFilter =
      kind === undefined
        ? { raw }
        : non === undefined
          ? { types: [kind.toLowerCase()], raw }
          : { notTypes: [kind.toLowerCase()], raw };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'milled',
        actor: makeNoun(id, { start: pos, end: pos }, 'eachPlayer', { raw: '' }),
        subject: makeNoun(id, { start: pos, end: r.pos }, 'a', filter),
        together: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const MILL_TRIGGER_RULES = [
  TRIGGER_MILLED,
  TRIGGER_MILLED_EACH_CARD,
  TRIGGER_MILLED_TOGETHER,
];
