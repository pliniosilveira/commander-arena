/**
 * Trigger rules of the Hashaton deck, group 1 (D-374): "whenever you cycle or discard another card". A card is cycled by discarding it to pay the
 * cost of its cycling ability (CR 702.29a), so cycling is discarding and the engine's `discarded` event is "cycle or discard"; the ability triggers
 * only once when a card is cycled (CR 702.29d).
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun, youNoun } from './subjects';

const NOT_IN_WORD = '(?![\\p{L}\\p{N}])';

/**
 * `trigger.cycled-or-discarded`: "you cycle or discard a card", "you cycle or discard another card" (CR 702.29a, 702.29d, 701.9a, 603.2: once for each
 * card, however it is discarded). "Another" leaves out the card with the ability itself. The card is "that card" of the ability, in the graveyard it
 * went to. Not read: a card of a kind ("a creature card"), "one or more cards", the past tense, "cycle this card" (`trigger.cycled`), and another
 * player ("an opponent cycles or discards a card").
 */
export const TRIGGER_CYCLED_OR_DISCARDED = defineRule<IrTrigger>({
  id: 'trigger.cycled-or-discarded',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 702.29d (Cycling)',
    'CR 701.9a (Discard)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['you cycle or discard a card', 'you cycle or discard another card'],
  rejects: [
    'you cycle or discard cards',
    'you cycle or discard one or more cards',
    'you cycle or discard a creature card',
    'you cycle or discard another creature card',
    'you cycled or discarded a card',
    'you cycle or discards a card',
    'you cycle or discard this card',
    'you cycle or discard another',
    'you cycle or discard a card or draw a card',
    'you discard another card',
    'you cycle another card',
    'an opponent cycles or discards a card',
    'you cycle or exile another card',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      youNoun('trigger.cycled-or-discarded'),
      literal(' cycle or discard '),
      spanned(
        choice(
          map(pattern(new RegExp(`another card${NOT_IN_WORD}`, 'iu')), () => true as const),
          map(pattern(new RegExp(`a card${NOT_IN_WORD}`, 'iu')), () => false as const),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , card] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'discarded',
        actor,
        // The card discarded is what "that card" of the ability means (CR 701.9a): the engine's `triggerSubject`.
        subject: makeNoun('trigger.cycled-or-discarded', card.span, 'a', { raw: 'card' }),
        ...(card.value ? { another: true as const } : {}),
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.cycled-or-discarded',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.cycles-a-card`: "you cycle a card", "you cycle another card", "a player cycles a card", "an opponent cycles a card", each with an optional
 * " for the first time each turn" (CR 702.29a, 702.29c, 603.2: once for each card cycled, that is, discarded to pay the cost of a cycling ability).
 * The card is "that card" of the ability, where it wound up. Not read: a card of a kind, "one or more cards", the past tense, "cycle this card"
 * (`trigger.cycled`), "cycle or discard" (`trigger.cycled-or-discarded`).
 */
export const TRIGGER_CYCLES_A_CARD = defineRule<IrTrigger>({
  id: 'trigger.cycles-a-card',
  family: 'trigger',
  leading: ['you', 'a', 'an'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 702.29c (Cycling)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: [
    'you cycle a card',
    'you cycle another card',
    'a player cycles a card',
    'an opponent cycles a card',
    'you cycle a card for the first time each turn',
    'you cycle another card for the first time each turn',
  ],
  rejects: [
    'you cycle cards',
    'you cycle one or more cards',
    'you cycle a creature card',
    'you cycled a card',
    'you cycle this card',
    'you cycle or discard a card',
    'a player cycle a card',
    'you cycle a card for the first time',
    'you cycle a card for the first time each turns',
  ],
  parse: (ctx, pos) => {
    const who = choice(
      map(sequence(youNoun('trigger.cycles-a-card'), literal(' cycle ')), ([actor]) => actor),
      map(spanned(literal('an opponent cycles ')), ({ span }) =>
        makeNoun(
          'trigger.cycles-a-card',
          { start: span.start, end: span.start + 'an opponent'.length },
          'eachOpponent',
          { raw: 'an opponent' },
        ),
      ),
      map(spanned(literal('a player cycles ')), ({ span }) =>
        makeNoun(
          'trigger.cycles-a-card',
          { start: span.start, end: span.start + 'a player'.length },
          'eachPlayer',
          { raw: 'a player' },
        ),
      ),
    );
    const r = sequence(
      who,
      spanned(
        choice(
          map(pattern(new RegExp(`another card${NOT_IN_WORD}`, 'iu')), () => true as const),
          map(pattern(new RegExp(`a card${NOT_IN_WORD}`, 'iu')), () => false as const),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, card] = r.value;
    const first = pattern(new RegExp(` for the first time each turn${NOT_IN_WORD}`, 'iu'))(
      ctx,
      r.pos,
    );
    const end = first.ok ? first.pos : r.pos;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'cyclesCard',
        actor,
        subject: makeNoun('trigger.cycles-a-card', card.span, 'a', { raw: 'card' }),
        ...(card.value ? { another: true as const } : {}),
        ...(first.ok ? { firstEachTurn: true as const } : {}),
        args: {},
        span: { start: pos, end },
        rule: 'trigger.cycles-a-card',
      },
      pos: end,
    };
  },
});

/**
 * `trigger.cycled-this-or-another`: "you cycle this card or cycle another card while ~ is on the battlefield" (Astral Drift; CR 702.29a, 702.29c, 603.2): two triggers with one body, the
 * card itself being cycled (it works from the graveyard it winds up in, CR 702.29c) or another card being cycled while the permanent is on the battlefield. The engine's `cycled` and
 * `cyclesCard` (`another`). Not read: another player, "a card", a different place, "this card or another" without the cycling verb twice, the past tense.
 */
export const TRIGGER_CYCLED_THIS_OR_ANOTHER = defineRule<IrTrigger>({
  id: 'trigger.cycled-this-or-another',
  family: 'trigger',
  leading: ['you'],
  cites: [
    'CR 702.29a (Cycling)',
    'CR 702.29c (Cycling)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['you cycle this card or cycle another card while ~ is on the battlefield'],
  rejects: [
    'you cycle this card or cycle another card',
    'you cycle this card or another card while ~ is on the battlefield',
    'you cycle this card or cycle a card while ~ is on the battlefield',
    'a player cycles this card or cycles another card while ~ is on the battlefield',
    'you cycle this card or cycle another card while ~ is in your graveyard',
    'you cycled this card or cycled another card while ~ is on the battlefield',
    'you cycle another card or cycle this card while ~ is on the battlefield',
    'you cycle this card or cycle another card while ~ is on the battlefield or',
  ],
  parse: (ctx, pos) => {
    const id = 'trigger.cycled-this-or-another';
    const r = sequence(
      youNoun(id),
      literal(' cycle '),
      spanned(pattern(/this card(?![\p{L}\p{N}])/iu)),
      pattern(
        new RegExp(
          `\\s+or cycle another card while ~ is on the battlefield${NOT_IN_WORD}(?!\\s+(?:or|and)${NOT_IN_WORD})`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [actor, , card] = r.value;
    const span = { start: pos, end: r.pos };
    const another: IrTrigger = {
      kind: 'trigger',
      event: 'cyclesCard',
      actor,
      subject: makeNoun(id, { start: r.pos - 'another card'.length, end: r.pos }, 'a', {
        raw: 'card',
      }),
      another: true,
      args: {},
      span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'cycled',
        subject: makeNoun(id, card.span, 'self', { raw: card.value[0] }),
        actor,
        alternatives: [another],
        args: {},
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const HASHATON_G1_TRIGGER_RULES = [
  TRIGGER_CYCLED_OR_DISCARDED,
  TRIGGER_CYCLES_A_CARD,
  TRIGGER_CYCLED_THIS_OR_ANOTHER,
];
