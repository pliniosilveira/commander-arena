/**
 * Trigger rules of the Vraska deck (stage P49, D-206): "whenever one or more other creatures and/or artifacts you control die" (a batch of deaths,
 * CR 603.10a, 603.2c) and "whenever you discard a card" (CR 701.9a). Each says what the text says; what the engine can run is the lowering's business
 * (`lower/triggers.ts`).
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  sequence,
} from '../../combinators';
import type { IrFilter, IrNoun, IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { makeNoun, youNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/**
 * `trigger.dies-batch`: "one or more other creatures and/or artifacts you control die", "one or more creatures you control die" (CR 603.10a,
 * 603.2c, 700.4: the permanents that die together are one event, and the ability triggers once for them). The permanents are a plural group of the
 * controller's, or of every player (D-466: "one or more other creatures die"); the engine's `diesBatch`, with the filter of the group as they were on the battlefield. "Dies" for one permanent is `trigger.dies`.
 */
export const TRIGGER_DIES_BATCH = defineRule<IrTrigger>({
  id: 'trigger.dies-batch',
  family: 'trigger',
  leading: ['one'],
  cites: [
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 700.4 (General)',
  ],
  examples: [
    'one or more other creatures and/or artifacts you control die',
    'one or more creatures you control die',
    'one or more other creatures you control die',
    'one or more artifacts you control die',
    // D-466 (Gisa deck, Morbid Opportunist): the permanents of every player, not only the controller's.
    'one or more other creatures die',
    'one or more creatures die',
    'one or more other creatures and/or artifacts die',
    // Spiteful Banditry: the permanents of the opponents.
    'one or more creatures your opponents control die',
  ],
  rejects: [
    'one or more creatures you control dies',
    'one or more creature you control die',
    'one or more creatures an opponent controls die',
    'one or more creatures you control die or',
    'one or more creatures you control deal combat damage to a player',
    'one or more creatures you control leave the battlefield',
    'two or more creatures you control die',
    'a creature you control dies',
  ],
  parse: (ctx, pos) => {
    // Quiet: "one or more creatures you control deal combat damage to a player" is another rule's, and stops where it always did.
    const r = quiet(
      sequence(
        literal('one or more '),
        optional(literal('other '), null),
        spanned(map(permanentPhrase(true, 'all'), withoutZone)),
        pattern(new RegExp(` die${NOT_IN_WORD}`, 'iu')),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, other, group] = r.value;
    // D-466: a group of the controller's ('you'), of the opponents' ("your opponents control", Spiteful Banditry) or of every player's (no controller); another controller is not read.
    const theirs = /your opponents control$/iu.test(
      ctx.text.slice(group.span.start, group.span.end),
    );
    if (group.value.controller !== undefined && group.value.controller !== 'you' && !theirs)
      return fail(ctx, pos);
    const subject: IrNoun = {
      ...makeNoun('trigger.dies-batch', group.span, 'a', group.value),
      plural: true,
      other: other !== null,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'diesBatch',
        subject,
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.dies-batch',
      },
      pos: r.pos,
    };
  },
});

const CARD_KINDS = 'artifact|battle|creature|enchantment|land|planeswalker|instant|sorcery';

/** One kind of card, one kind left out ("nonland") or two kinds left out ("noncreature, nonland": the card has neither type); four capture groups. */
const KIND_FILTER = `(?:(non)?(${CARD_KINDS})|non(${CARD_KINDS}), non(${CARD_KINDS}))`;

/** The filter a `KIND_FILTER` match names, from its four capture groups; none of them is a card of any kind. */
function kindFilter(
  raw: string,
  non: string | undefined,
  kind: string | undefined,
  first: string | undefined,
  second: string | undefined,
): IrFilter {
  if (first !== undefined && second !== undefined)
    return { notTypes: [first.toLowerCase(), second.toLowerCase()], raw };
  if (kind === undefined) return { raw };
  return non === undefined
    ? { types: [kind.toLowerCase()], raw }
    : { notTypes: [kind.toLowerCase()], raw };
}

/**
 * "a card", "a creature card", "an artifact card", "a nonland card", "a noncreature, nonland card": the card a discard names (CR 701.9a, 205.2: a card has the types of its card
 * kind). One kind, one kind left out ("non" and the kind) or two (Bone Miser); the article agrees with the next word as English has it, so "an creature card" and "a artifact
 * card" are not read. The filter has no zone: the card is read where it went.
 */
const DISCARDED_CARD: Parser<{ filter: IrFilter; batch: boolean }> = (ctx, pos) => {
  // Lorehold group 1 (CR 603.2c): "one or more cards", "one or more nonland cards": one trigger for the cards discarded together, whatever their number.
  const many = pattern(new RegExp(`one or more (?:${KIND_FILTER} )?cards${NOT_IN_WORD}`, 'iu'))(
    ctx,
    pos,
  );
  if (many.ok) {
    const [whole, non, kind, first, second] = many.value;
    const raw = whole.slice('one or more '.length);
    const filter = kindFilter(raw, non, kind, first, second);
    return { ok: true, value: { filter, batch: true }, pos: many.pos };
  }
  // Tergrid (CR 110.4a): "a permanent card" is a card of a permanent type, so neither an instant nor a sorcery card.
  const permanent = pattern(new RegExp(`a permanent card${NOT_IN_WORD}`, 'iu'))(ctx, pos);
  if (permanent.ok) {
    const filter: IrFilter = { raw: 'permanent card', notTypes: ['instant', 'sorcery'] };
    return { ok: true, value: { filter, batch: false }, pos: permanent.pos };
  }
  const r = pattern(new RegExp(`(an?) (?:${KIND_FILTER} )?card${NOT_IN_WORD}`, 'iu'))(ctx, pos);
  if (!r.ok) return r;
  const [whole, article, non, kind, first, second] = r.value;
  const raw = whole.slice(whole.indexOf(' ') + 1);
  const vowel = /^[aeiou]/iu.test(raw);
  if ((article ?? '').toLowerCase() === 'an' ? !vowel : vowel) return fail(ctx, pos);
  return {
    ok: true,
    value: { filter: kindFilter(raw, non, kind, first, second), batch: false },
    pos: r.pos,
  };
};

/**
 * `trigger.discarded`: "you discard a card", "you discard a creature card", "an opponent discards a card", "a player discards a card" (CR 701.9a, 603.2: once for each card,
 * however it is discarded). The card is "that card" of the ability (in the graveyard it went to, or in exile for madness); a kind of card (a creature card, a nonland card) is a
 * filter on it (Hashaton, Scarab's Fist; D-383, provisional number). With Lorehold group 1 "one or more cards" and "one or more nonland cards" (CR 603.2c): one trigger for the cards
 * discarded together, whatever their number. Not read: "your first card each turn", a card of two kinds, the past tense, a number of cards ("two cards"), cards with no "one or more".
 */
export const TRIGGER_DISCARDED = defineRule<IrTrigger>({
  id: 'trigger.discarded',
  family: 'trigger',
  leading: ['you', 'an', 'a'],
  cites: ['CR 701.9a (Discard)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'you discard a card',
    'an opponent discards a card',
    'a player discards a card',
    'you discard a creature card',
    'you discard a land card',
    'an opponent discards a permanent card',
    'you discard an artifact card',
    'you discard a nonland card',
    'you discard a noncreature, nonland card',
    'you discard one or more noncreature, nonland cards',
    'a player discards an instant card',
    'you discard one or more cards',
    'you discard one or more nonland cards',
    'you discard one or more creature cards',
    'an opponent discards one or more cards',
    'a player discards one or more land cards',
    // Veronica, Dissident Scribe (CR 603.2c): the first batch of the turn.
    'you discard one or more nonland cards for the first time each turn',
    'you discard one or more cards for the first time each turn',
  ],
  rejects: [
    'you discard cards',
    'you discard one or more',
    'you discard one or more creature or land cards',
    'you discard one or more Zombie cards',
    'you discard one or more card',
    'you discard one or more nonlandcards',
    'you discard one or more cards or',
    'you discarded one or more cards',
    'you discard two or more cards',
    'you discard creature cards',
    'you discard a creature or land card',
    'you discard a Zombie card',
    'you discard an creature card',
    'you discard a artifact card',
    'you discard a nonlandcard',
    'you discard a noncreature nonland card',
    'you discard a noncreature, nonland, nonartifact card',
    'you discard an noncreature, nonland card',
    'you discard a noncreature, land card',
    'you discard your first card each turn',
    'you discarded a card',
    'an opponent discard a card',
    'each opponent discards a card',
    'you discard two cards',
    'you discard a card or draw a card',
    'you discard a nonland card for the first time each turn',
    'you discard one or more nonland cards for the first time',
    'you discard one or more nonland cards for the first time each turns',
  ],
  parse: (ctx, pos) => {
    const who = choice(
      map(sequence(youNoun('trigger.discarded'), literal(' discard ')), ([actor]) => actor),
      map(spanned(literal('an opponent discards ')), ({ span }) =>
        makeNoun(
          'trigger.discarded',
          { start: span.start, end: span.start + 'an opponent'.length },
          'eachOpponent',
          { raw: 'an opponent' },
        ),
      ),
      map(spanned(literal('a player discards ')), ({ span }) =>
        makeNoun(
          'trigger.discarded',
          { start: span.start, end: span.start + 'a player'.length },
          'eachPlayer',
          { raw: 'a player' },
        ),
      ),
    );
    const r = sequence(who, spanned(DISCARDED_CARD))(ctx, pos);
    if (!r.ok) return r;
    const [actor, card] = r.value;
    // Veronica, Dissident Scribe: " for the first time each turn" ends the batch of "one or more cards" (CR 603.2c), and no other form.
    const first = pattern(/ for the first time each turn(?![\p{L}\p{N}])/iu)(ctx, r.pos);
    if (first.ok && !card.value.batch) return fail(ctx, pos);
    const end = first.ok ? first.pos : r.pos;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'discarded',
        actor,
        // The card discarded is what "that card" of the ability means (CR 701.9a): the engine's `triggerSubject`.
        subject: makeNoun('trigger.discarded', card.span, 'a', card.value.filter),
        ...(card.value.batch ? { batch: true as const } : {}),
        ...(first.ok ? { firstEachTurn: true as const } : {}),
        args: {},
        span: { start: pos, end },
        rule: 'trigger.discarded',
      },
      pos: end,
    };
  },
});

export const VRASKA_TRIGGER_RULES = [TRIGGER_DIES_BATCH, TRIGGER_DISCARDED];
