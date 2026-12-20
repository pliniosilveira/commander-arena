/**
 * Static rule of Tinybones, Bauble Burglar: "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those
 * spells." (CR 108.3: owner, CR 122.1: counters, CR 601.2a and 305.1: playing a card, CR 609.4b: mana of any type, CR 611.3a: during your turn).
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'static.play-not-owned-exiled-with-counters';

/**
 * `static.play-not-owned-exiled-with-counters`: "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those
 * spells." (CR 108.3, 122.1, 601.2a, 305.1, 609.4b, 611.3a): while it is the controller's turn, they may play each card in exile they do not own that has a counter of the named kind (one word)
 * on it, whoever exiled it (the Scryfall ruling of 2024-11-08: a card any Tinybones exiled counts), a land as a land play and a spell of any kind at the timing of its type, paying its cost
 * with mana of any type. The engine's `playFromExiledByYou` with `notOwned`, `anySpell` and `anyManaType`, under the condition `yourTurn`. Not read: a missing "During your turn", another
 * turn, "cards you own", "cast" for "play", the permission without the rider, "any color" for "any type", a counter with no kind or with a symbol in its name ("+1/+1"), a singular "a stash
 * counter", another zone, a missing comma or period, and a line with more text.
 */
export const STATIC_PLAY_NOT_OWNED_EXILED_WITH_COUNTERS = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['during'],
  cites: [
    'CR 108.3 (Card Ownership)',
    'CR 122.1 (Counters)',
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 609.4b (Effects That Modify How Mana Is Spent)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.",
    "During your turn, you may play cards you don't own with void counters on them from exile, and mana of any type can be spent to cast those spells.",
  ],
  rejects: [
    "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells",
    "During your turn, you may play cards you don't own with stash counters on them from exile.",
    "During an opponent's turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.",
    "You may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.",
    'During your turn, you may play cards you own with stash counters on them from exile, and mana of any type can be spent to cast those spells.',
    "During your turn, you may cast cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.",
    "During your turn, you may play cards you don't own with stash counters on them from exile, and you may spend mana as though it were mana of any color to cast those spells.",
    "During your turn, you may play cards you don't own with counters on them from exile, and mana of any type can be spent to cast those spells.",
    "During your turn, you may play cards you don't own with +1/+1 counters on them from exile, and mana of any type can be spent to cast those spells.",
    "During your turn, you may play cards you don't own with a stash counter on it from exile, and mana of any type can be spent to cast that spell.",
    "During your turn, you may play cards you don't own with stash counters on them from your graveyard, and mana of any type can be spent to cast those spells.",
    "During your turn you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.",
    "During your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells. Draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /during your turn, you may play cards you don[’']t own with ([a-z]+) counters on them from exile, and mana of any type can be spent to cast those spells\.(?!\s*\S)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = (r.value[1] ?? '').toLowerCase();
    // "no" and "any" are not a kind of counter.
    if (counter === '' || counter === 'no' || counter === 'any') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const lead = 'during your turn, '.length;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos + lead, end: pos + lead + 3 },
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'playFromExiledByYou', counter, notOwned: true }],
        condition: {
          kind: 'condition',
          test: { kind: 'yourTurn' },
          span: { start: pos, end: pos + 'during your turn'.length },
          rule: ID,
        },
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const STASH_PLAY_STATIC_RULES = [STATIC_PLAY_NOT_OWNED_EXILED_WITH_COUNTERS];
