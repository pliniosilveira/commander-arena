/**
 * `effect.put-library`: "put ~ on top of its owner's library", "put target creature card from your
 * graveyard on top of your library", "put target card from a graveyard on top of its owner's
 * library" (CR 401.1: a card put into a library goes to its owner's library, CR 401.3: on top or
 * on the bottom when the effect says so). A card from a graveyard goes to its owner's library
 * (CR 404.1, 400.3), so "your library" is read only for a card of your own graveyard; a permanent
 * goes to its owner's. The same phrases that return a card to a hand, for a library.
 */
import {
  choice,
  fail,
  literal,
  many,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  satisfy,
  sequence,
} from '../../combinators';
import type {
  IrAmount,
  IrArg,
  IrFilter,
  IrFlag,
  IrNoun,
  IrNounList,
  IrZoneSpec,
} from '../../ir/types';
import { VALUE } from '../amount/value';
import { CREATURE_TYPES } from '../noun/creature-types';
import { PERMANENT_CARD_TYPES, PERMANENT_TYPES, typeWords } from '../noun/phrases';
import { OTHER_SUBTYPES, SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';
import {
  type Clauses,
  GRAVEYARD_OPERANDS,
  operands,
  PERMANENT_OPERANDS,
  type Restriction,
  single,
  UNDER_CONTROL,
} from './operands';

const RULE = 'effect.put-library';

/** " on top of" and " on the bottom of": where in the library (CR 401.3). */
const POSITION: Parser<'top' | 'bottom'> = choice(
  map(literal(' on top of '), () => 'top' as const),
  map(literal(' on the bottom of '), () => 'bottom' as const),
);

const OWNERS_LIBRARY = pattern(/(?:its|their) owner['’]s library/i);

/** A card put into "your library" must come from your own graveyard (CR 400.3). */
const OWN_GRAVEYARD_ONLY: Restriction = {
  accept: (noun) => noun.filter.controller === 'you',
  locate: (noun, text) => text.indexOf(' from ', noun.span.start),
};

/** A permanent put into "your library" must be one you own (CR 108.3, 401.1: it goes to its owner's library). */
const OWNED_BY_YOU_ONLY: Restriction = {
  accept: (noun) => noun.filter.ownedByYou === true,
  locate: (noun, text) => text.indexOf(' on the bottom of ', noun.span.start),
};

interface Put {
  readonly objects: IrNoun | IrNounList;
  readonly to: IrZoneSpec;
}

function zone(
  position: 'top' | 'bottom',
  whose: 'you' | 'owner',
  span: IrZoneSpec['span'],
): IrZoneSpec {
  return { kind: 'zoneSpec', zone: 'library', position, whose, span, rule: RULE };
}

const PUT_LIBRARY: Parser<Put> = choice(
  // A permanent, or ~, or "it" (the card a permanent became when the trigger is about its own death, CR 400.7) to its owner's library.
  map(
    sequence(
      literal('put '),
      operands(['noun.self', 'noun.it', ...PERMANENT_OPERANDS], RULE),
      spanned(sequence(POSITION, OWNERS_LIBRARY)),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: zone(where.value[0], 'owner', where.span),
    }),
  ),
  // Reality Scramble (CR 108.3, 401.1): "target permanent you own" to "your library": the library of its owner, who is you.
  map(
    sequence(
      literal('put '),
      operands(['noun.target-permanent-you-own'], RULE, OWNED_BY_YOU_ONLY),
      spanned(sequence(literal(' on the bottom of your library'))),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: zone('bottom', 'owner', where.span),
    }),
  ),
  // Time Reaper (CR 406.3, 108.3): a face-up exiled card of the player, to the bottom of that player's library, which is its owner's.
  map(
    sequence(
      literal('put '),
      operands(['noun.target-face-up-card-they-own-in-exile'], RULE),
      spanned(sequence(literal(' on the bottom of their library'))),
    ),
    ([, objects, where]): Put => ({ objects, to: zone('bottom', 'owner', where.span) }),
  ),
  // Bow of Nylea (CR 401.4): cards from your own graveyard to the bottom of your library "in any order": you arrange them there.
  map(
    sequence(
      literal('put '),
      operands(GRAVEYARD_OPERANDS, RULE, OWN_GRAVEYARD_ONLY),
      spanned(sequence(literal(' on the bottom of your library'), literal(' in any order'))),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: { ...zone('bottom', 'you', where.span), anyOrder: true },
    }),
  ),
  // A card from your own graveyard, to your library. Monastery Messenger (CR 205.2a): "up to one target noncreature, nonland card from your graveyard".
  map(
    sequence(
      literal('put '),
      operands(
        [
          ...GRAVEYARD_OPERANDS,
          // Footbottom Feast (CR 401.4): any number of the cards of your graveyard.
          'noun.any-number-target-graveyard-cards',
          'noun.target-nonmatching-graveyard-card',
        ],
        RULE,
        OWN_GRAVEYARD_ONLY,
      ),
      spanned(sequence(POSITION, literal('your library'))),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: zone(where.value[0], 'you', where.span),
    }),
  ),
  // A card from any graveyard, to its owner's library.
  map(
    sequence(
      literal('put '),
      operands(GRAVEYARD_OPERANDS, RULE),
      spanned(sequence(POSITION, OWNERS_LIBRARY)),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: zone(where.value[0], 'owner', where.span),
    }),
  ),
  // A group of permanents ("all creatures") to the bottom of their owners' libraries: each owner arranges the cards that reach theirs (CR 401.4).
  map(
    sequence(
      literal('put '),
      satisfy(
        operands(['noun.all-permanents'], RULE),
        (objects) => objects.kind === 'noun' && objects.det === 'each',
      ),
      spanned(sequence(literal(' on the bottom of '), pattern(/their owners['’] libraries/i))),
    ),
    ([, objects, where]): Put => ({
      objects,
      to: { ...zone('bottom', 'owner', where.span), owners: true },
    }),
  ),
);

export const EFFECT_PUT_LIBRARY = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 401.1 (Library)',
    'CR 401.3 (Library)',
    'CR 401.4 (Library)',
    'CR 400.3 (General)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    "put ~ on top of its owner's library",
    "put ~ on the bottom of its owner's library",
    "put it on the bottom of its owner's library",
    "put it on top of its owner's library",
    "put target creature on top of its owner's library",
    'put target creature card from your graveyard on top of your library',
    'put target artifact card from your graveyard on top of your library',
    "put target card from a graveyard on top of its owner's library",
    "put target creature card from an opponent's graveyard on the bottom of its owner's library",
    'put target face-up card they own in exile on the bottom of their library',
    "put all creatures on the bottom of their owners' libraries",
    'put all artifacts on the bottom of their owners’ libraries',
    // Bow of Nylea (CR 401.4): the owner arranges the cards at the bottom.
    'put up to four target cards from your graveyard on the bottom of your library in any order',
    'put up to one target noncreature, nonland card from your graveyard on top of your library',
    // Reality Scramble (CR 108.3): a permanent you own goes to your library, as its owner's.
    'put target permanent you own on the bottom of your library',
    'put target creature you own on the bottom of your library',
    // Footbottom Feast (CR 401.4): any number of cards, their owner orders them on top.
    'put any number of target creature cards from your graveyard on top of your library',
  ],
  rejects: [
    'put target permanent you own on top of your library',
    'put target permanent you control on the bottom of your library',
    'put target permanent on the bottom of your library',
    'put target permanent you own on the bottom of your library in any order',
    "put all creatures on top of their owners' libraries",
    "put target creature on the bottom of their owners' libraries",
    "put ~ on the bottom of their owners' libraries",
    "put all creatures on the bottom of their owners' libraries in a random order",
    "put all creatures on the bottom of their owners' library",
    'put ~ on top of your library',
    'put it on the bottom of your library',
    "put it on the bottom of its owner's library and draw a card",
    'put target creature on top of your library',
    'put target card from a graveyard on top of your library',
    "put target creature card from an opponent's graveyard on top of your library",
    'put target creature card from your graveyard on top of its owner’s library and draw a card',
    'put ~ into its owner’s library',
    "put ~ on top of its owner's library third from the top",
    'put target creature card from your graveyard on top of the library',
    'put a +1/+1 counter on ~',
    'put up to four target cards from your graveyard on top of your library in any order',
    "put target card from a graveyard on the bottom of its owner's library in any order",
  ],
  parse: single(RULE, PUT_LIBRARY, ({ objects, to }) => ({
    verb: 'putLibrary',
    args: { objects, to },
  })),
});

const BATTLEFIELD_RULE = 'effect.put-battlefield';

/**
 * " onto the battlefield", then "tapped", the control and "with a corpse counter on it" when the text says them, in that order. The counter is one counter of a kind the words name
 * (CR 122.6, 614.1c: the permanent enters with it), as "put each creature card exiled with ~ onto the battlefield under your control with a flying counter on it" reads it.
 */
const ONTO_THE_BATTLEFIELD: Parser<IrZoneSpec> = map(
  spanned(
    sequence(
      literal(' onto the battlefield'),
      optional(literal(' tapped'), null),
      optional(UNDER_CONTROL, null),
      optional(
        pattern(/ with an? ([+\-\p{L}/0-9]+(?: \p{L}+)?) counter on it(?![\p{L}\p{N}])/iu),
        null,
      ),
    ),
  ),
  ({ value: [, tapped, whose, counter], span }): IrZoneSpec => ({
    kind: 'zoneSpec',
    zone: 'battlefield',
    ...(tapped === null ? {} : { tapped: true }),
    ...(whose === null ? {} : { whose }),
    ...(counter === null
      ? {}
      : { counters: { counter: (counter[1] ?? '').toLowerCase(), count: 1 } }),
    span,
    rule: BATTLEFIELD_RULE,
  }),
);

/**
 * `effect.put-battlefield`: "Put target creature card from a graveyard onto the battlefield under
 * your control." (CR 400.7: the card is a new object; CR 110.2a: it enters under the control of the
 * player performing the effect unless the text says otherwise). The same instruction as "return
 * target creature card from a graveyard to the battlefield", which the engine runs as a move to the
 * battlefield, so it reads to the same `return` clause. Only a card of a graveyard: a card put onto
 * the battlefield from a hand or a library, or "it", is another gap.
 */
export const EFFECT_PUT_BATTLEFIELD = defineRule<Clauses>({
  id: BATTLEFIELD_RULE,
  family: 'effect',
  leading: ['put'],
  cites: ['CR 400.7 (General)', 'CR 110.2a (Permanents)', 'CR 404.1 (Graveyard)'],
  examples: [
    'put target creature card from a graveyard onto the battlefield under your control',
    'put target creature card from your graveyard onto the battlefield',
    'put target creature card from a graveyard onto the battlefield tapped under your control',
    "put target creature card from an opponent's graveyard onto the battlefield under your control",
    // Aberrant Return (CR 115.1, 601.2c): one, two or three cards of any graveyards.
    'put one, two, or three target creature cards from graveyards onto the battlefield under your control',
    "put target creature card from a graveyard onto the battlefield under its owner's control",
    'put all creature cards from your graveyard onto the battlefield',
    // Tato Farmer, The Master, Transcendent (CR 701.17a): a card of any graveyard that was milled this turn.
    'put target land card in a graveyard that was milled this turn onto the battlefield tapped under your control',
    'put target creature card in a graveyard that was milled this turn onto the battlefield under your control',
    // From the Catacombs (CR 122.6): the card enters with a counter on it.
    'put target creature card from a graveyard onto the battlefield under your control with a corpse counter on it',
    'put target creature card from a graveyard onto the battlefield with a +1/+1 counter on it',
  ],
  rejects: [
    'put target creature card from a graveyard onto the battlefield under his control',
    'put target creature card from a graveyard onto the battlefield under your control tapped',
    'put target creature card from a graveyard onto the battlefield at the beginning of the next end step',
    'put target creature card from a graveyard into your hand',
    'put target creature onto the battlefield',
    'put a creature card from your hand onto the battlefield',
    'put it onto the battlefield under your control',
    'put target creature card from a graveyard onto the battlefield with two +1/+1 counters on it',
    'put target creature card from a graveyard onto the battlefield with a corpse counter on it and draw a card',
    'put target creature card from a graveyard onto the battlefield with a corpse counter',
    'put target creature card in a graveyard that was milled this turn onto the battlefield with a corpse counter',
    'put target creature card in a graveyard onto the battlefield under your control',
  ],
  parse: single(
    BATTLEFIELD_RULE,
    map(
      sequence(
        literal('put '),
        operands(
          // Tato Farmer, The Master, Transcendent (CR 701.17a): one card of any graveyard that was milled this turn.
          [...GRAVEYARD_OPERANDS, 'noun.target-card-in-a-graveyard-milled'],
          BATTLEFIELD_RULE,
        ),
        ONTO_THE_BATTLEFIELD,
      ),
      ([, objects, to]) => ({ objects, to }),
    ),
    ({ objects, to }) => ({ verb: 'return', args: { objects, to } }),
  ),
});

const FROM_HAND_RULE = 'effect.put-from-hand';
/** The mana value limit of `effect.put-from-hand`: the X of the spell, the damage of the trigger (`true`), the mana value of the trigger's subject, or the power of an object (`powerLimit`). */
type PutLimit = IrArg | true | 'subject' | 'subjectBelow' | { readonly powerLimit: IrAmount };
/** Stands for "permanent" among the words read before the filter is built. */
const PERMANENT_MARK = 'permanent';
/** Starts the two types of "a creature or land card" (Composer of Spring): a card of either type, not of both. */
const EITHER_MARK = 'either:';
/** Starts the two subtypes of "an Aura or Equipment card" (Vault 101: Birthday Party): a card with either subtype, not both. */
const EITHER_SUBTYPES_MARK = 'eitherSubtypes:';

/**
 * `effect.put-from-hand`: "You may put an artifact card from your hand onto the battlefield.", "put a creature card from your hand onto
 * the battlefield tapped", "you may put a land card from your graveyard onto the battlefield" (stage P31, D-140, CR 400.7, 110.2a: the
 * card enters under the control of the player who puts it; CR 608.2d: the player chooses the card as the instruction runs). A permanent
 * card of the player's own hand or graveyard, chosen, not targeted; with "you may" the player may choose none (the words are read here,
 * so an activated ability's text has them too).
 */
export const EFFECT_PUT_FROM_HAND = defineRule<Clauses>({
  id: FROM_HAND_RULE,
  family: 'effect',
  leading: ['you', 'put'],
  cites: [
    'CR 400.7 (General)',
    'CR 110.2a (Permanents)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'you may put an artifact card from your hand onto the battlefield',
    'put a creature card from your hand onto the battlefield',
    'you may put a land card from your hand onto the battlefield tapped',
    // Composer of Spring: a creature card or a land card.
    'you may put a creature or land card from your hand onto the battlefield tapped',
    'you may put a creature card from your graveyard onto the battlefield',
    'you may put a permanent card from your hand onto the battlefield',
    'you may put a Dragon creature card from your hand onto the battlefield',
    // Issue 103 (Broodcaller Scourge): the limit is the damage of the trigger.
    'you may put a permanent card with mana value less than or equal to that damage from your hand onto the battlefield',
    // Strefan, Maurer Progenitor (CR 205.3m): a card named by a creature type alone.
    'you may put a Vampire card from your hand onto the battlefield tapped and attacking',
    'you may put a Dragon card from your hand onto the battlefield',
    // Stage P34 (D-152, CR 508.4): it enters attacking.
    'you may put a Dragon creature card from your hand onto the battlefield tapped and attacking',
    // Kaalia of the Vast (CR 205.3m, 508.4).
    'you may put an Angel, Demon, or Dragon creature card from your hand onto the battlefield tapped and attacking that opponent',
    // D-544: a card of the hand or of the graveyard.
    'you may put a land card from your hand or graveyard onto the battlefield',
    'put a creature card from your hand or graveyard onto the battlefield tapped',
    // CR 107.3a, 202.3: the mana value limit is the X of the spell.
    'you may put a permanent card with mana value X or less from your hand onto the battlefield tapped',
    'you may put a creature card with mana value X or less from your hand onto the battlefield',
    // Emergency Powers (CR 202.3): the mana value limit is a fixed number.
    'you may put a permanent card with mana value 7 or less from your hand onto the battlefield',
    // Issue 103 (Selvala's Stampede, CR 701.38b): up to one card for each vote for an option.
    'you may put a permanent card from your hand onto the battlefield for each free vote',
    // Vault 101: Birthday Party (CR 205.3g, 205.3h): a card with either of two subtypes.
    'you may put an Aura or Equipment card from your hand or graveyard onto the battlefield',
    'you may put an Equipment or Aura card from your hand onto the battlefield',
    // Federation Fleet deck, group E (Unification): a card of an artifact-only subtype.
    'you may put a Spacecraft card from your hand or graveyard onto the battlefield',
    'you may put a Vehicle card from your hand onto the battlefield',
    // Terrain Generator (CR 205.4): the supertype basic.
    'you may put a basic land card from your hand onto the battlefield tapped',
    // Kodama of the East Tree (CR 202.3): the mana value of the permanent the trigger is about.
    'you may put a permanent card with equal or lesser mana value from your hand onto the battlefield',
    // Next of Kin (CR 108.3, 202.3, 903.8): the cards the player owns, below the mana value of the creature that died, from the hand or the command zone.
    'you may put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield',
    // Minn, Wily Illusionist (CR 202.3, 208.1): the power of the creature the trigger is about.
    "you may put a permanent card with mana value less than or equal to that creature's power from your hand onto the battlefield",
    // Anticausal Vestige (CR 202.3): the number of lands the player controls.
    'you may put a permanent card with mana value less than or equal to the number of lands you control from your hand onto the battlefield tapped',
  ],
  rejects: [
    'you may put a basic card from your hand onto the battlefield',
    'you may put a creature or land or artifact card from your hand onto the battlefield',
    'you may put a creature or card from your hand onto the battlefield',
    'you may put an artifact card from your hand onto the battlefield under your control',
    'you may put an artifact from your hand onto the battlefield',
    'you may put two artifact cards from your hand onto the battlefield',
    "you may put an artifact card from an opponent's hand onto the battlefield",
    'you may put an instant card from your hand onto the battlefield',
    'you may put an artifact card from your library onto the battlefield',
    'you may put target artifact card from your graveyard onto the battlefield',
    'you may put a creature card from your hand onto the battlefield attacking',
    'you may put a creature card from your hand onto the battlefield tapped and attacking that player',
    'you may put a creature card from your hand onto the battlefield tapped that opponent',
    'you may put an Angel, Demon, or Dragon card from your hand onto the battlefield',
    'you may put an Angel, Demon, and Dragon creature card from your hand onto the battlefield',
    'you may put a creature card from your hand onto the battlefield tapped and attacking and draw a card',
    'you may put a land card from your graveyard or hand onto the battlefield',
    'you may put a land card from your hand or library onto the battlefield',
    'you may put a land card from your hand or your graveyard onto the battlefield',
    'you may put a land card from your hand or graveyard into your hand',
    'you may put a land card from your hand or graveyard onto the battlefield and draw a card',
    'you may put a permanent card with mana value 3 or more from your hand onto the battlefield',
    'you may put a permanent card with mana value 3 from your hand onto the battlefield',
    'you may put a permanent card with mana value x from your hand onto the battlefield',
    'you may put a permanent card with mana value x or more from your hand onto the battlefield',
    'you may put a permanent card with mana value y or less from your hand onto the battlefield',
    'you may put a permanent card with mana value less than or equal to that much from your hand onto the battlefield',
    "you may put a permanent card with mana value less than or equal to that creature's toughness from your hand onto the battlefield",
    'you may put a permanent card with mana value less than or equal to that damage from your library onto the battlefield',
    'you may put a permanent card from your hand onto the battlefield for each vote',
    'you may put a permanent card from your hand onto the battlefield for each free votes',
    'you may put a Spacecraft Dragon card from your hand onto the battlefield',
    'you may put an Aura or Equipment or Aura card from your hand onto the battlefield',
    'you may put an Aura or Dragon card from your hand onto the battlefield',
    'you may put a card from your hand onto the battlefield',
    'you may put a permanent card with equal or lesser mana value from your library onto the battlefield',
    'you may put a permanent card with equal or lesser mana values from your hand onto the battlefield',
    'you may put a permanent card with equal or less mana value from your hand onto the battlefield',
    'you may put a creature card you own with lesser mana value from your hand or the command zone onto the battlefield',
    'you may put a creature card you own with lesser mana value from your library or from the command zone onto the battlefield',
    'you may put a creature card you own with lesser mana value from your graveyard or from the command zone onto the battlefield',
    'you may put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield and draw a card',
  ],
  parse: single(
    FROM_HAND_RULE,
    (ctx, pos) => {
      // Quiet up to the card words: a line that starts "You may ..." or "Put ..." and is something else stops where it always did.
      const r = sequence(
        quiet(
          sequence(
            optional(literal('you may '), null),
            literal('put '),
            spanned(
              sequence(
                pattern(/an? /i),
                // CR 205.4 (Supertypes): "a basic land card" (Terrain Generator), the supertype basic.
                optional(literal('basic '), null),
                // Kaalia of the Vast (CR 205.3m): "an Angel, Demon, or Dragon creature card", a card with one of three or more creature types (two are `eitherSubtypes`).
                optional(
                  map(
                    sequence(
                      satisfy(
                        many(
                          map(
                            sequence(
                              satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
                              literal(', '),
                            ),
                            ([w]) => w.subtype,
                          ),
                        ),
                        (list) => list.length >= 2,
                      ),
                      literal('or '),
                      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
                      literal(' '),
                    ),
                    ([first, , last]) => [...first, last.subtype],
                  ),
                  null,
                ),
                many(
                  map(
                    sequence(
                      // Vault 101: "an Aura or Equipment card" is a card with either subtype, read below.
                      pattern(/(?!(?:Aura or Equipment|Equipment or Aura) card(?![\p{L}\p{N}]))/u),
                      satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
                      literal(' '),
                    ),
                    ([, w]) => w.subtype,
                  ),
                ),
                choice(
                  map(pattern(/permanent(?![\p{L}\p{N}])/iu), (): string[] => [PERMANENT_MARK]),
                  // Composer of Spring (CR 205.2a): "a creature or land card", a card with either type.
                  map(
                    pattern(
                      new RegExp(
                        `(?:${PERMANENT_TYPES}) or (?:${PERMANENT_TYPES})(?= card(?![\\p{L}\\p{N}]))`,
                        'iu',
                      ),
                    ),
                    (m): string[] => [`${EITHER_MARK}${m[0].toLowerCase().replace(' or ', ',')}`],
                  ),
                  // Vault 101: Birthday Party (CR 205.3g, 205.3h): "an Aura or Equipment card", a card with either of the two subtypes.
                  map(
                    pattern(/(?:Aura or Equipment|Equipment or Aura)(?= card(?![\p{L}\p{N}]))/u),
                    (m): string[] => [`${EITHER_SUBTYPES_MARK}${m[0].replace(' or ', ',')}`],
                  ),
                  typeWords(PERMANENT_TYPES, false),
                  // Federation Fleet deck, group E (Unification): "a Spacecraft card", a card named by one of the artifact-only subtypes alone (a creature type alone is read above, Strefan).
                  map(pattern(/(?=card(?![\p{L}\p{N}]))/u), (): string[] => []),
                ),
                // The space before "card" is the one the subtype words read when there is no type word ("a Spacecraft card").
                choice(
                  literal(' card'),
                  map(pattern(/card(?![\p{L}\p{N}])/u), () => 'card'),
                ),
                // Next of Kin (CR 108.3): "a creature card you own", the cards the player owns (whoever controlled them).
                optional(literal(' you own'), null),
                // CR 107.3a, 202.3: "with mana value X or less", the X of the spell (Mind into Matter); read as the effect resolves.
                // Issue 103 (CR 202.3, 603.2c): "with mana value less than or equal to that damage", the damage the trigger event carries (`true`).
                optional(
                  choice<PutLimit>(
                    map(
                      sequence(
                        literal(' with mana value '),
                        family<IrArg>('amount', { only: ['amount.x'] }),
                        literal(' or less'),
                      ),
                      ([, x]): PutLimit => x,
                    ),
                    // Emergency Powers (CR 202.3): "with mana value 7 or less", a fixed number.
                    map(
                      sequence(
                        literal(' with mana value '),
                        spanned(pattern(/\d+/u)),
                        literal(' or less'),
                      ),
                      ([, n]): PutLimit => ({
                        kind: 'number',
                        value: Number(n.value[0]),
                        span: n.span,
                      }),
                    ),
                    // Kodama of the East Tree (CR 202.3, 603.2c): "with equal or lesser mana value", the mana value of the permanent the trigger is about.
                    map(
                      pattern(/ with equal or lesser mana value(?![\p{L}\p{N}])/iu),
                      () => 'subject' as const,
                    ),
                    // Next of Kin (CR 202.3, 603.10a): "with lesser mana value", below the mana value of the permanent the trigger is about, as it last was.
                    map(
                      pattern(/ with lesser mana value(?![\p{L}\p{N}])/iu),
                      () => 'subjectBelow' as const,
                    ),
                    map(
                      pattern(
                        / with mana value less than or equal to that damage(?![\p{L}\p{N}])/iu,
                      ),
                      () => true as const,
                    ),
                    // Minn, Wily Illusionist (CR 202.3, 208.1, 608.2h): "with mana value less than or equal to that creature's power", the power of the permanent the trigger is about.
                    map(
                      sequence(
                        literal(' with mana value less than or equal to '),
                        // Anticausal Vestige (CR 202.3): "the number of lands you control", read the same way.
                        satisfy(
                          VALUE(FROM_HAND_RULE),
                          (a) => a.kind === 'powerOf' || a.kind === 'countOf',
                        ),
                      ),
                      ([, power]): PutLimit => ({ powerLimit: power }),
                    ),
                  ),
                  null,
                ),
                literal(' from your '),
                choice(
                  // D-544 (Galadriel deck, group 2): "from your hand or graveyard", the cards of both places together.
                  map(literal('hand or graveyard'), () => 'handOrGraveyard' as const),
                  // Next of Kin (CR 903.8, 408.1): "from your hand or from the command zone", the cards of the hand and of the command zone together.
                  map(literal('hand or from the command zone'), () => 'handOrCommand' as const),
                  map(literal('hand'), () => 'hand' as const),
                  map(literal('graveyard'), () => 'graveyard' as const),
                ),
              ),
            ),
            spanned(literal(' onto the battlefield')),
          ),
        ),
        spanned(optional(choice(literal(' tapped and attacking'), literal(' tapped')), null)),
        // Kaalia of the Vast (CR 508.4, 508.4a): "... tapped and attacking that opponent", the player the attack of the trigger was declared at.
        optional(
          map(
            sequence(literal(' '), family<IrNoun>('noun', { only: ['noun.that-player'] })),
            ([, whom]) => whom,
          ),
          null,
        ),
        // Issue 103 (CR 701.38b, 608.2c): "... onto the battlefield for each free vote", up to that many cards (Selvala's Stampede).
        optional(
          map(
            sequence(literal(' '), family<IrAmount>('amount', { only: ['amount.for-each-vote'] })),
            ([, votes]) => votes,
          ),
          null,
        ),
      )(ctx, pos);
      if (!r.ok) return r;
      const [[may, , card, onto], tapped, whom, votes] = r.value;
      // Only "attacking that opponent" names a player; "that player" or a player after "tapped" alone is not read.
      if (
        whom !== null &&
        (tapped.value?.toLowerCase() !== ' tapped and attacking' ||
          whom.filter.raw !== 'that opponent')
      ) {
        return fail(ctx, pos);
      }
      const where = {
        value: [null, tapped.value] as const,
        span: { start: onto.span.start, end: tapped.span.end },
      };
      const [, basic, anyOfThree, subtypes, typeWordsRead, , owned, limit, , zone] = card.value;
      // The list of three or more is only read before "creature".
      if (anyOfThree !== null && (typeWordsRead.join() !== 'creature' || subtypes.length > 0)) {
        return fail(ctx, pos);
      }
      // No type word: only the subtypes that belong to no creature ("a Spacecraft card"); otherwise the card words stop where they did before.
      // Strefan, Maurer Progenitor (CR 205.3m, 608.2d): "a Vampire card", a card named by creature types alone, is a card of any permanent type with those types (a Kindred instant of the type
      // could not be put onto the battlefield, so it is never offered).
      const creatureTypesOnly =
        typeWordsRead.length === 0 &&
        subtypes.length > 0 &&
        subtypes.every((name) => CREATURE_TYPES.has(name));
      if (
        typeWordsRead.length === 0 &&
        !creatureTypesOnly &&
        !(subtypes.length > 0 && subtypes.every((name) => OTHER_SUBTYPES.has(name)))
      ) {
        return fail(ctx, pos);
      }
      // "a permanent card" (CR 110.1, 400.1): a card of any permanent type, never an instant or a sorcery.
      const anyPermanent = creatureTypesOnly || typeWordsRead.includes(PERMANENT_MARK);
      const stat =
        limit !== null && typeof limit === 'object' && 'powerLimit' in limit
          ? limit.powerLimit
          : null;
      const atMostX =
        limit === true ||
        limit === 'subject' ||
        limit === 'subjectBelow' ||
        limit === null ||
        stat !== null
          ? null
          : (limit as IrArg);
      const eitherSubtypes = typeWordsRead.find((w) => w.startsWith(EITHER_SUBTYPES_MARK));
      const eitherSubtypeNames =
        eitherSubtypes === undefined
          ? []
          : eitherSubtypes.slice(EITHER_SUBTYPES_MARK.length).split(',');
      const either = typeWordsRead.find((w) => w.startsWith(EITHER_MARK));
      const eitherTypes = either === undefined ? [] : either.slice(EITHER_MARK.length).split(',');
      const types =
        anyPermanent || either !== undefined || eitherSubtypes !== undefined ? [] : typeWordsRead;
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          zone: zone === 'handOrGraveyard' || zone === 'handOrCommand' ? 'hand' : zone,
          ...(anyPermanent
            ? {
                anyOf: PERMANENT_CARD_TYPES.map((t): IrFilter => ({ types: [t], raw: t })),
              }
            : {}),
          ...(eitherTypes.length > 0
            ? { anyOf: eitherTypes.map((t): IrFilter => ({ types: [t], raw: t })) }
            : {}),
          ...(eitherSubtypeNames.length > 0
            ? { anyOf: eitherSubtypeNames.map((t): IrFilter => ({ subtypes: [t], raw: t })) }
            : {}),
          ...(types.length > 0 ? { types } : {}),
          ...(subtypes.length > 0 ? { subtypes } : {}),
          ...(anyOfThree === null
            ? {}
            : { anyOf: anyOfThree.map((t): IrFilter => ({ subtypes: [t], raw: t })) }),
          ...(basic === null ? {} : { supertypes: ['basic'] }),
          ...(anyPermanent
            ? {
                anyOf: PERMANENT_CARD_TYPES.map((t): IrFilter => ({ types: [t], raw: t })),
              }
            : {}),
          controller: 'you',
          card: true,
          ...(owned === null ? {} : { ownedByYou: true as const }),
          ...(limit !== true
            ? {}
            : {
                manaValueAtMostAmount: {
                  kind: 'triggerDamage' as const,
                  span: card.span,
                },
              }),
          // Minn, Wily Illusionist: the power of "that creature", which the binding pass resolves.
          ...(stat === null ? {} : { manaValueAtMostAmount: stat }),
          raw: ctx.text.slice(card.span.start, card.span.end),
        },
        upTo: false,
        plural: false,
        other: false,
        span: card.span,
        rule: FROM_HAND_RULE,
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        ...(where.value[1] === null ? {} : { tapped: true }),
        ...(where.value[1]?.toLowerCase() === ' tapped and attacking'
          ? { attacking: true as const }
          : {}),
        span: where.span,
        rule: FROM_HAND_RULE,
      };
      const flag: IrFlag = {
        kind: 'flag',
        value: may !== null,
        span: { start: pos, end: pos },
        rule: FROM_HAND_RULE,
      };
      const both: IrFlag = {
        kind: 'flag',
        value: zone === 'handOrGraveyard',
        span: { start: pos, end: pos },
        rule: FROM_HAND_RULE,
      };
      const subjectLimit: IrFlag = {
        kind: 'flag',
        value: limit === 'subject',
        span: card.span,
        rule: FROM_HAND_RULE,
      };
      const subjectBelow: IrFlag = {
        kind: 'flag',
        value: limit === 'subjectBelow',
        span: card.span,
        rule: FROM_HAND_RULE,
      };
      const command: IrFlag = {
        kind: 'flag',
        value: zone === 'handOrCommand',
        span: { start: pos, end: pos },
        rule: FROM_HAND_RULE,
      };
      return {
        ok: true,
        value: {
          objects,
          to,
          may: flag,
          both,
          votes,
          attackedPlayer: whom,
          atMostX,
          subjectLimit,
          subjectBelow,
          command,
        },
        pos: r.pos,
      };
    },
    ({
      objects,
      to,
      may,
      both,
      votes,
      attackedPlayer,
      atMostX,
      subjectLimit,
      subjectBelow,
      command,
    }) => ({
      verb: 'putFromZone',
      args: {
        objects,
        to,
        may,
        ...(attackedPlayer === null ? {} : { attackedPlayer }),
        ...(both.value ? { alsoGraveyard: both } : {}),
        ...(atMostX === null ? {} : { manaValueAtMost: atMostX }),
        ...(subjectLimit.value ? { manaValueAtMostSubject: subjectLimit } : {}),
        ...(subjectBelow.value ? { manaValueBelowSubject: subjectBelow } : {}),
        ...(command.value ? { alsoCommand: command } : {}),
        ...(votes === null ? {} : { count: votes }),
      },
    }),
  ),
});

const UP_TO_X_RULE = 'effect.put-up-to-x-from-hand-graveyard';

/**
 * `effect.put-up-to-x-from-hand-graveyard`: "put up to X land cards from your hand and/or graveyard onto the battlefield tapped" (Worldsoul's Rage; CR 608.2d, 110.2a, 107.3a: the X
 * of the spell; the player chooses up to that many cards of the kind among the cards of their hand and of their graveyard together, "and/or" letting them take from either or both).
 * The same engine choice as `effect.put-from-hand` with both places (`alsoGraveyard`), for up to X cards. Not read: a number instead of X (another amount), "or" (that is one card),
 * another place, the library, "you may" (the words already say "up to"), an instant or a sorcery.
 */
export const EFFECT_PUT_UP_TO_X_FROM_HAND_GRAVEYARD = defineRule<Clauses>({
  id: UP_TO_X_RULE,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'put up to X land cards from your hand and/or graveyard onto the battlefield tapped',
    'put up to X creature cards from your hand and/or graveyard onto the battlefield',
  ],
  rejects: [
    'put up to two land cards from your hand and/or graveyard onto the battlefield tapped',
    'put up to X land cards from your hand or graveyard onto the battlefield tapped',
    'put up to X land cards from your hand onto the battlefield tapped',
    'put up to X land cards from your graveyard and/or library onto the battlefield tapped',
    'put up to X instant cards from your hand and/or graveyard onto the battlefield',
    'put up to X land cards from your hand and/or graveyard onto the battlefield under your control',
    'you may put up to X land cards from your hand and/or graveyard onto the battlefield tapped',
    'put up to X lands from your hand and/or graveyard onto the battlefield tapped',
  ],
  parse: single(
    UP_TO_X_RULE,
    (ctx, pos) => {
      const r = sequence(
        literal('put up to '),
        family<IrAmount>('amount', { only: ['amount.x'] }),
        literal(' '),
        spanned(typeWords(PERMANENT_TYPES, false)),
        literal(' cards from your hand and/or graveyard '),
        spanned(sequence(literal('onto the battlefield'), optional(literal(' tapped'), null))),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, count, , kind, , onto] = r.value;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          zone: 'hand',
          types: kind.value,
          controller: 'you',
          card: true,
          raw: ctx.text.slice(kind.span.start, kind.span.end),
        },
        upTo: true,
        plural: true,
        other: false,
        count,
        span: kind.span,
        rule: UP_TO_X_RULE,
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        ...(onto.value[1] === null ? {} : { tapped: true }),
        span: onto.span,
        rule: UP_TO_X_RULE,
      };
      const flag = (value: boolean): IrFlag => ({
        kind: 'flag',
        value,
        span: { start: pos, end: pos },
        rule: UP_TO_X_RULE,
      });
      return {
        ok: true,
        value: { noun, to, may: flag(true), both: flag(true), count },
        pos: r.pos,
      };
    },
    ({ noun, to, may, both, count }) => ({
      verb: 'putFromZone',
      args: { objects: noun, to, may, alsoGraveyard: both, count },
    }),
  ),
});

const UP_TO_X_HAND_RULE = 'effect.put-up-to-x-from-hand';

/**
 * `effect.put-up-to-x-from-hand`: "you may put up to X land cards from your hand onto the battlefield tapped" (Starfleet Communicator; CR 608.2d, 110.2a, 107.3: X is what the
 * sentence's ", where X is ..." says): the player chooses up to that many cards of the kind from their hand, as `effect.put-up-to-x-from-hand-graveyard` does for hand and graveyard
 * together. "You may" is read and adds nothing to "up to". Not read: a number instead of X (another amount), the graveyard or the library, "or", another place, an instant or a sorcery.
 */
export const EFFECT_PUT_UP_TO_X_FROM_HAND = defineRule<Clauses>({
  id: UP_TO_X_HAND_RULE,
  family: 'effect',
  leading: ['you', 'put'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 107.3a (Numbers and Symbols)',
  ],
  examples: [
    'put up to X land cards from your hand onto the battlefield tapped',
    'you may put up to X land cards from your hand onto the battlefield tapped',
    'put up to X creature cards from your hand onto the battlefield',
  ],
  rejects: [
    'put up to two land cards from your hand onto the battlefield tapped',
    'put up to X land cards from your hand or graveyard onto the battlefield tapped',
    'put up to X land cards from your graveyard onto the battlefield tapped',
    'put up to X land cards from your library onto the battlefield tapped',
    'put up to X instant cards from your hand onto the battlefield',
    'put up to X land cards from your hand onto the battlefield under your control',
    'put up to X lands from your hand onto the battlefield tapped',
    'you may put up to X land cards from your hand',
  ],
  parse: single(
    UP_TO_X_HAND_RULE,
    (ctx, pos) => {
      // Quiet up to "up to": a line that starts "You may ..." or "Put ..." and is something else stops where it always did.
      const r = sequence(
        quiet(sequence(optional(literal('you may '), null), literal('put up to '))),
        family<IrAmount>('amount', { only: ['amount.x'] }),
        literal(' '),
        spanned(typeWords(PERMANENT_TYPES, false)),
        literal(' cards from your hand '),
        spanned(sequence(literal('onto the battlefield'), optional(literal(' tapped'), null))),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, count, , kind, , onto] = r.value;
      const noun: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: {
          zone: 'hand',
          types: kind.value,
          controller: 'you',
          card: true,
          raw: ctx.text.slice(kind.span.start, kind.span.end),
        },
        upTo: true,
        plural: true,
        other: false,
        count,
        span: kind.span,
        rule: UP_TO_X_HAND_RULE,
      };
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        ...(onto.value[1] === null ? {} : { tapped: true }),
        span: onto.span,
        rule: UP_TO_X_HAND_RULE,
      };
      const flag = (value: boolean): IrFlag => ({
        kind: 'flag',
        value,
        span: { start: pos, end: pos },
        rule: UP_TO_X_HAND_RULE,
      });
      return {
        ok: true,
        value: { noun, to, may: flag(true), both: flag(false), count },
        pos: r.pos,
      };
    },
    ({ noun, to, may, both, count }) => ({
      verb: 'putFromZone',
      args: { objects: noun, to, may, alsoGraveyard: both, count },
    }),
  ),
});

export const PUT_RULES = [
  EFFECT_PUT_LIBRARY,
  EFFECT_PUT_BATTLEFIELD,
  EFFECT_PUT_FROM_HAND,
  EFFECT_PUT_UP_TO_X_FROM_HAND_GRAVEYARD,
  EFFECT_PUT_UP_TO_X_FROM_HAND,
];
