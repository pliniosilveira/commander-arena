/**
 * Static abilities that apply "as long as" a condition holds (stage P29, D-133, CR 611.3a): "As long as you control your
 * commander, ~ gets +2/+2 and creatures you control have vigilance.", "~ gets +3/+3 as long as you have 30 or more
 * life.", "~ has hexproof as long as it's untapped.", "You may cast this card from your graveyard as long as you control
 * a Zombie." The condition comes first with "As long as ..., " or after the statement with " as long as ...", and applies
 * to every effect of the statement; the statements are the unconditional ones of `grants.ts` (one subject and what it
 * gets, has or can't do) and the whole lines of `play-rules.ts` that take a condition. Which conditions the engine reads in
 * a static ability is its business (`validateCard`): the grammar reads the ones the condition family has.
 */
import { choice, fail, literal, type Parser, pattern, sequence } from '../../combinators';
import type { IrCondition, IrNoun, IrStatic, IrStaticPart } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, family } from '../registry';
import { OTHER_PERMANENTS_ENTER_UNIT } from './archelos';
import { SELF_BECOMES_UNIT } from './dragons';
import { EQUIPMENT_TRIGGERS_AGAIN_UNIT } from './edhrec';
import { FOR_EACH_ASSIGN_AS_UNBLOCKED_UNIT } from './for-each-unblocked';
import { endsInQuote, predicate, type StaticUnit, unit } from './grants';
import { DAMAGE_NO_LIFE_LOSS_UNIT } from './hashaton-group-2';
import { SELF_ISNT_CREATURE_UNIT } from './hofri';
import { OPPONENTS_CANT_CAST_UNIT } from './korvold';
import { PREVENT_CREATURE_COMBAT_UNIT } from './prevent-n';

/** The conditions a static ability reads: counts of permanents, a commander, the life total, this permanent's tapped status. */
const STATIC_CONDITIONS = [
  // Arvinox, the Mind Flail: "you control three or more permanents you don't own", before the plain count whose phrase is a prefix of it.
  'condition.control-at-least-not-owned',
  // Ahoy Mateys deck, group 8: "as long as you control three or more tapped Pirates and/or Vehicles", before the plain count whose phrase is a prefix of it.
  'condition.control-at-least-subtypes',
  // Augur of Autumn (coven): "you control three or more creatures with different powers".
  'condition.control-different-powers',
  'condition.control-at-least',
  'condition.control-a',
  'condition.control-at-most',
  'condition.control-none',
  'condition.control-land-type',
  'condition.control-commander',
  // Galactus (CR 201.2): "you control a creature named X".
  'condition.control-named',
  'condition.control-your-commander',
  // Blood Baron of Vizkopa: both halves of one condition, before the single one, whose words are its start.
  'condition.life-totals-both',
  'condition.life-total',
  // Blame Game deck, counting group (Anya, Merciless Angel).
  'condition.life-below-half-starting',
  'condition.opponent-poison-at-least',
  // Black Scarab, Wu Admiral (CR 109.4, 611.3a): "an opponent controls a black permanent", some opponent's permanent, counted on its own.
  'condition.opponent-controls-a',
  // Soaring Thought-Thief (CR 404.1, 102.2, 611.3a): "an opponent has eight or more cards in their graveyard", some opponent's graveyard, counted on its own.
  'condition.opponent-cards-in-graveyard',
  // Guul Draz Specter (CR 402.1, 102.2, 611.3a): "an opponent has no cards in hand", some opponent's hand, counted on its own.
  'condition.opponent-has-cards-in-hand',
  'condition.this-tapped',
  // Siege Behemoth (CR 506.4): "~ is attacking".
  'condition.this-attacking',
  // Tromokratis (CR 506.4): "it's attacking or blocking".
  'condition.this-attacking-or-blocking',
  // Sanwell, Avenger Ace (CR 506.4, 615.1): "an artifact creature you control is attacking", read where the damage would be dealt.
  'condition.your-permanent-is-attacking',
  'condition.designation',
  // Nightkin Ambusher (CR 122.1i, 728.1, 508.5): "~ can't be blocked as long as defending player has a rad counter".
  'condition.has-rad-counter',
  // Hooded Horror (CR 508.5, 509.1b): "defending player controls the most creatures or is tied for the most".
  'condition.defending-player-most-creatures',
  // Bouncing Beebles (CR 508.5, 509.1b): "~ can't be blocked as long as defending player controls an artifact".
  'condition.defending-player-controls',
  // Stage P34 (D-152): the permanents that entered this turn.
  'condition.entered-this-turn',
  // Stage P37 (D-180): "~ is attached to a creature".
  'condition.attached-to',
  // Stage P68 (D-229): "there are fewer than eight cards in your graveyard".
  'condition.cards-in-graveyard',
  // Issue 1052 (Comforting Counsel, CR 122.1, 611.3a): "there are five or more growth counters on ~", before the plain count whose phrase is a prefix of it.
  'condition.there-are-counters-on-self',
  // "there are seven or more cards in your graveyard" (CR 404.1, 611.3a): lowered to the engine's `cardsInGraveyard` when it counts no kind of card (`lowerCondition`).
  'condition.amount-count',
  // New Perspectives (CR 402.1): "you have seven or more cards in hand", the engine's `amountIs` of the hand.
  'condition.you-have-many-cards-in-hand',
  // CR 205.2a (delirium): "there are four or more card types among cards in your graveyard".
  'condition.card-types-among',
  // Issue 25 (D-331): "there are no cards in your library".
  'condition.cards-in-library',
  // D-286 (CR 702.95b): "~ is paired with another creature".
  'condition.paired',
  // Sting, the Glinting Dagger (CR 506.4, 509.1g): "it's blocking or blocked by a Goblin or Orc".
  'condition.blocking-or-blocked-by',
  // Security Bypass (CR 506.5): "enchanted creature is attacking alone".
  'condition.attacking-alone',
  // Ace's Baseball Bat (CR 508.1): "equipped creature is attacking".
  'condition.host-is-attacking',
  // Dog Umbra (CR 303.4e, 613.1b): "another player controls enchanted creature".
  'condition.another-player-controls-host',
  // D-427 (Danitha group 3): "enchanted creature is green", "another Aura is attached to enchanted creature", "~ entered this turn".
  'condition.host-is-color',
  'condition.host-is-either-creature-type',
  // Butcher's Cleaver (CR 301.5a, 205.3m): "equipped creature is a Human", read as the permanent the Equipment is attached to (`hostOfTest` below).
  'condition.it-matches',
  'condition.other-attached-to-host',
  // Issue 139 (Virtue and Valor): "enchanted permanent is a creature", "~ is enchanted by exactly one Aura".
  'condition.host-is-creature',
  'condition.this-enchanted-by-count',
  // Brass Knuckles (CR 301.5): "two or more Equipment are attached to it".
  'condition.equipment-attached-to-it',
  'condition.this-entered-this-turn',
  // Fleecemane Lion (CR 701.37b): "~ is monstrous".
  'condition.this-monstrous',
  // Honored Hierarch (CR 702.112b): "~ is renowned".
  'condition.this-renowned',
  // Lyse Hext (CR 601.2i, 611.3a): "you've cast two or more noncreature spells this turn", a read of the turn log.
  'condition.spells-cast-this-turn',
  // Captain Mar-Vell (CR 601.2i, 102.2): "an opponent has cast a spell this turn", a read of the turn log.
  'condition.opponent-cast-spell-this-turn',
  // Fortune Teller's Talent (CR 601.2i): "you've cast a spell this turn".
  'condition.cast-a-spell-this-turn',
  // Arixmethes, Slumbering Isle: "~ has a slumber counter on it", a plain test of the layer 4 effect that makes it a land.
  'condition.this-has-counter',
  // Orochi Merge-Keeper (CR 700.9): "~ is modified"; Kosei, Penitent Warlord: "~ is enchanted, equipped, and has a counter on it".
  'condition.its-modified',
  'condition.this-enchanted-equipped-counter',
  // Fledgling Osprey (CR 303.4): "it's enchanted".
  'condition.its-enchanted',
  // Primordial Hydra: "~ has ten or more +1/+1 counters on it".
  'condition.this-has-counter-count',
  // Quest for the Goblin Lord (CR 122.1, 611.3a): "~ has five or more quest counters on it".
  // Issue 145 (Voice of the Blessed): "~ has four or more +1/+1 counters on it".
  'condition.this-counter-count',
  // CR 700.8c (Multiclass Baldric): "you have a full party".
  'condition.full-party',
  // Kianne, Corrupted Memory: "as long as ~'s power is even".
  'condition.this-power-parity',
  // Mogis, God of Slaughter (CR 700.5): "your devotion to black and red is less than seven".
  'condition.devotion',
  // Oathsworn Vampire (CR 119.3, 611.3a): "You may cast this card from your graveyard if you gained life this turn."
  'condition.life-gained-this-turn',
  'condition.you-lost-life-this-turn',
  // Agent Frank Horrigan (CR 508.1): "it attacked this turn".
  'condition.self-attacked-this-turn',
  // Sword of the Paruns (CR 301.5a, 701.26): "As long as equipped creature is tapped, ...", a read of the permanent the source is attached to.
  'condition.host-is-tapped',
  // Beast, Erudite Aerialist (CR 122.6, 611.3a): "you've put one or more +1/+1 counters on ~ this turn", a read of the turn log.
  'condition.you-put-counters-on-self-this-turn',
] as const;

const STATIC_CONDITION_READ: Parser<IrCondition> = family<IrCondition>('condition', {
  only: STATIC_CONDITIONS,
});

/**
 * "equipped creature is a Human" is read by `condition.it-matches` as a test of the object the attachment is on; in a static ability that object is the permanent the Aura or
 * Equipment is attached to, which the engine reads as it is now (`attachedTo`, CR 303.4b, 301.5a, 611.3a). Any other test that rule reads stays as it is read.
 */
function hostOfTest(condition: IrCondition): IrCondition {
  const { test } = condition;
  if (condition.rule !== 'condition.it-matches' || test.kind !== 'objectMatches') return condition;
  const det = test.who.det;
  if (det !== 'equipped' && det !== 'enchanted') return condition;
  return { ...condition, test: { kind: 'attachedTo', filter: test.filter, via: det } };
}

export const STATIC_CONDITION: Parser<IrCondition> = (ctx, pos) => {
  const read = STATIC_CONDITION_READ(ctx, pos);
  return read.ok ? { ...read, value: hostOfTest(read.value) } : read;
};

/** The subjects of a group statement. */
const GROUP = [
  'noun.plain-permanents',
  'noun.other-permanents',
  'noun.other-subtype-permanents',
  'noun.subtype-union',
  'noun.all-permanents',
  // Sylvan Advocate: "~ and land creatures you control get +2/+2".
  'noun.self-and-group',
];

/** `~` alone, with what it gets or has; a group; each permanent of a kind. */
const SELF_UNIT = unit(['noun.self'], 'selfGrant');
const GROUP_UNIT = unit(GROUP, 'plural');
const EACH_UNIT = unit(['noun.each-permanent'], 'each');
// D-286 (CR 702.95b): "each of those creatures has ..." of a soulbond card; the verb is singular, as the one of "each".
const PAIR_UNIT = unit(['noun.paired-creatures'], 'each');
// Wingcrafter (CR 702.95b): "both creatures have ...", the same pair with a plural verb.
const PAIR_PLURAL_UNIT = unit(['noun.both-paired-creatures'], 'plural');

// D-427 (Danitha group 3, CR 303.4b, 301.5a): "enchanted creature has hexproof", what an Aura gives while a condition holds.
const ATTACHED_UNIT = unit(['noun.attached-permanent'], 'attached');

/**
 * "you may play lands and cast spells from the top of your library" (CR 305.1, 601.3, 401.5; The Reality Chip): both permissions of the controller, the engine's
 * `playLandsFromTopOfLibrary` and `castFromTopOfLibrary` of every spell, said as one unit with no period. Only read after a condition ("As long as ~ is attached to a creature, ...").
 */
const PLAY_FROM_TOP_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(
    /you may play (?:lands and cast spells|cards) from the top of your library(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'You' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 3 },
        rule: 'static.conditional-prefix',
      },
      effects: [
        { kind: 'playLandsFromTopOfLibrary' },
        { kind: 'castFromTop', spells: { raw: 'spells' }, gainsHaste: false },
      ],
    },
    pos: r.pos,
  };
};

/**
 * "you may cast creature spells from the top of your library" (Summoning Materia; CR 601.3, 401.5): the controller's permission to cast the top card of their library when it is a
 * spell of a kind the words name (the engine's `castFromTopOfLibrary`). Only read after a condition ("As long as ~ is attached to a creature, ..."), where the lowering gives the
 * permission that condition. The kind is a single card type in the plural ("creature spells", "artifact spells"); no other quality of the spell is read.
 */
const CAST_TYPE_FROM_TOP_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(
    /you may cast (artifact|creature|enchantment|instant|sorcery|planeswalker) spells from the top of your library(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  const type = (r.value[1] ?? '').toLowerCase();
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'You' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 3 },
        rule: 'static.conditional-prefix',
      },
      effects: [
        {
          kind: 'castFromTop',
          spells: { types: [type], raw: `${type} spells` },
          gainsHaste: false,
        },
      ],
    },
    pos: r.pos,
  };
};

/**
 * "you may cast noncreature spells as though they had flash" (Kianne, Corrupted Memory; CR 601.3b, 702.8a): the controller's permission to cast the spells the words name at the timing of an
 * instant, said as one unit with no period. Only read after a condition ("As long as ~'s power is even, ..."), where the lowering gives the permission that condition. The spells are the
 * phrase `static.cast-as-though-flash` reads; "any player" is not.
 */
const CAST_AS_THOUGH_FLASH_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = sequence(
    literal('you may cast '),
    spellPhrase(true),
    literal(' as though they had flash'),
  )(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'You' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 3 },
        rule: 'static.conditional-prefix',
      },
      effects: [{ kind: 'castAsThoughFlash', spells: r.value[1] }],
    },
    pos: r.pos,
  };
};

/**
 * "you may pay {0} rather than pay cycling costs" (New Perspectives; CR 702.29a, 118.9): the controller's alternative cost for cycling, said as one unit with no period. Only read
 * after a condition ("As long as you have seven or more cards in hand, ..."), where the lowering gives the replacement that condition.
 */
const CYCLING_REPLACEMENT_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(/you may pay \{(\d+)\} rather than pay cycling costs(?![\p{L}\p{N}])/iu)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'you',
        filter: { raw: 'You' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 3 },
        rule: 'static.conditional-prefix',
      },
      effects: [{ kind: 'cyclingCostReplacement', cost: [r.value[1] ?? '0'] }],
    },
    pos: r.pos,
  };
};

/** "~ has umbra armor" (Dog Umbra, CR 702.89a, 613.1f): an Aura's own umbra armor, given by its own static ability. Read only as what applies "otherwise". */
const SELF_UMBRA_ARMOR_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(/~ has umbra armor(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'self',
        filter: { raw: '~' },
        upTo: false,
        plural: false,
        other: false,
        span: { start: pos, end: pos + 1 },
        rule: 'static.conditional-prefix',
      },
      effects: [{ kind: 'grantUmbraArmor' }],
    },
    pos: r.pos,
  };
};

const ANY_UNIT: Parser<StaticUnit> = choice(
  SELF_BECOMES_UNIT,
  // Stage P68 (D-229): "~ isn't a creature".
  SELF_ISNT_CREATURE_UNIT,
  // Cloud, Midgar Mercenary (CR 603.2d): its own and its Equipment's triggered abilities trigger again.
  EQUIPMENT_TRIGGERS_AGAIN_UNIT,
  SELF_UNIT,
  GROUP_UNIT,
  EACH_UNIT,
  // Siege Behemoth (CR 510.1c): "for each creature you control, you may have that creature assign its combat damage as though it weren't blocked".
  FOR_EACH_ASSIGN_AS_UNBLOCKED_UNIT,
  PAIR_UNIT,
  PAIR_PLURAL_UNIT,
  // Stage P37 (D-180): "your opponents can't cast spells during your turn".
  OPPONENTS_CANT_CAST_UNIT,
  // Archon of Coronation (CR 120.3a): "damage doesn't cause you to lose life".
  DAMAGE_NO_LIFE_LOSS_UNIT,
  ATTACHED_UNIT,
  PLAY_FROM_TOP_UNIT,
  CAST_TYPE_FROM_TOP_UNIT,
  CAST_AS_THOUGH_FLASH_UNIT,
  CYCLING_REPLACEMENT_UNIT,
  // Archelos, Lagoon Mystic (CR 614.12): "other permanents enter tapped".
  OTHER_PERMANENTS_ENTER_UNIT,
  // Thunderstaff (CR 615.1): "if a creature would deal combat damage to you, prevent 1 of that damage".
  PREVENT_CREATURE_COMBAT_UNIT,
);

/**
 * "it" after a condition about the permanent an Aura or an Equipment is attached to ("As long as enchanted creature is green, it gets +1/+1 and has indestructible."): the
 * same permanent as the condition names, the host (D-427). `via` is the word of the condition ("enchanted" for an Aura, "equipped" for an Equipment): it makes the noun the
 * one `noun.attached-permanent` makes, so the lowering needs the same kind of attachment on the face. A pronoun with no such condition before it is not read.
 */
function hostPronounUnit(via: 'enchanted' | 'equipped'): Parser<StaticUnit> {
  const body = predicate('attached');
  return (ctx, pos) => {
    const it = pattern(/it(?= )/iu)(ctx, pos);
    if (!it.ok) return it;
    const r = body(ctx, it.pos);
    if (!r.ok) return r;
    const keys = r.value.map((e) => JSON.stringify(e));
    if (keys.some((k, i) => keys.indexOf(k) !== i)) return fail(ctx, r.pos);
    const noun: IrNoun = {
      kind: 'noun',
      det: via,
      filter: { raw: 'it' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: it.pos },
      rule: 'static.conditional-prefix',
    };
    return { ok: true, value: { noun, effects: r.value }, pos: r.pos };
  };
}

/**
 * "it" after a condition about the counters on `~` ("As long as ~ has four or more +1/+1 counters on it, it has flying and vigilance."): the same permanent as the condition names
 * (issue 145). A pronoun with no such condition before it is not read.
 */
const SELF_PRONOUN_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  // Beast, Erudite Aerialist: a card the text calls by a person's pronoun ("he has flying").
  const it = pattern(/(?:it|he|she)(?= )/iu)(ctx, pos);
  if (!it.ok) return it;
  const r = predicate('selfGrant')(ctx, it.pos);
  if (!r.ok) return r;
  const noun: IrNoun = {
    kind: 'noun',
    det: 'self',
    filter: { raw: 'it' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: it.pos },
    rule: 'static.conditional-prefix',
  };
  return { ok: true, value: { noun, effects: r.value }, pos: r.pos };
};

/**
 * "it's a land" after a condition about the counters on `~` (Arixmethes, Slumbering Isle; CR 613.1d, 205.1a): the card types of the permanent are replaced by the one named
 * (layer 4), so it is no longer a creature. The reminder "(It's not a creature.)" is not part of the Oracle rules text read here.
 */
const SELF_PRONOUN_IS_TYPE_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(/it['’]s an? (artifact|creature|enchantment|land)(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  const noun: IrNoun = {
    kind: 'noun',
    det: 'self',
    filter: { raw: 'it' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: pos + 2 },
    rule: 'static.conditional-prefix',
  };
  return {
    ok: true,
    value: {
      noun,
      effects: [
        { kind: 'replaceTypes', cardTypes: [(r.value[1] ?? '').toLowerCase()], subtypes: [] },
      ],
    },
    pos: r.pos,
  };
};

/** The word a condition about the permanent an attachment is on says ("enchanted", "equipped"), or undefined for any other condition. */
function hostWordOf(condition: IrCondition | undefined): 'enchanted' | 'equipped' | undefined {
  const test = condition?.test;
  return test?.kind === 'attachedTo' ||
    test?.kind === 'otherAttachedToHost' ||
    test?.kind === 'attackingAlone' ||
    test?.kind === 'hostAttacking' ||
    test?.kind === 'attachedControlledByAnother'
    ? test.via
    : undefined;
}

/** "You may cast this card from your graveyard": the permission of the card itself (CR 113.6b), a unit with no period. */
const CAST_FROM_GRAVEYARD_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const r = pattern(
    /you may cast this card from your graveyard( or from exile)?(?![\p{L}\p{N}])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  // Squee, the Immortal (CR 113.6b): "... from your graveyard or from exile": the permission works in exile too, at the ordinary cost only.
  const orExile = r.value[1] !== undefined;
  // Haakon, Stromgald Scourge (CR 113.6b, 601.2a): "but not from anywhere else": the card is cast from the graveyard only; no other rider goes with it.
  const only = orExile
    ? null
    : pattern(/, but not from anywhere else(?![\p{L}\p{N}])/iu)(ctx, r.pos);
  if (only?.ok) {
    const at = { start: pos, end: pos + 'you may cast this card'.length };
    return {
      ok: true,
      value: {
        noun: {
          kind: 'noun',
          det: 'self',
          filter: { raw: 'this card' },
          upTo: false,
          plural: false,
          other: false,
          span: at,
          rule: 'static.cast-from-graveyard',
        },
        effects: [{ kind: 'castFromGraveyard', onlyFromGraveyard: true as const }],
      },
      pos: only.pos,
    };
  }
  // D-656 (Raffine's Guidance, CR 118.9): "... by paying {2}{W} rather than paying its mana cost": an alternative cost of the ability, mana only.
  const paying = pattern(
    /\s+by paying ((?:\{[^{}\s]+\})+) rather than paying its mana cost(?![\p{L}\p{N}])/iu,
  )(ctx, r.pos);
  const symbols = paying.ok
    ? [...(paying.value[1] ?? '').matchAll(/\{([^{}\s]+)\}/gu)].map((m) => m[1] ?? '')
    : undefined;
  // CR 702.152a (Sabin, Master Monk): "... from your graveyard using its blitz ability": the permission is to cast the card for its blitz cost only.
  const blitz = paying.ok
    ? paying
    : pattern(/\s+using its blitz ability(?![\p{L}\p{N}])/iu)(ctx, r.pos);
  const using = !paying.ok && blitz.ok ? ('blitz' as const) : undefined;
  // Dragon Man (CR 601.2b, 118.8): "... by discarding a card (two cards) in addition to paying its other costs": one card of the hand discarded as an additional cost.
  const discarding =
    !paying.ok && !blitz.ok
      ? pattern(
          /\s+by discarding (a card|two cards) in addition to paying its other costs(?![\p{L}\p{N}])/iu,
        )(ctx, r.pos)
      : null;
  // Me, the Immortal: two cards.
  const discard = discarding?.ok ? (/^two/iu.test(discarding.value[1] ?? '') ? 2 : 1) : undefined;
  // Helbrute (CR 601.2b, 118.8): "... by exiling another creature card from your graveyard in addition to paying its other costs".
  const exiling =
    !paying.ok && !blitz.ok && !discarding?.ok
      ? pattern(
          /\s+by exiling another creature card from your graveyard in addition to paying its other costs(?![\p{L}\p{N}])/iu,
        )(ctx, r.pos)
      : null;
  const exileCreatureCard = exiling?.ok ? true : undefined;
  // Quilled Greatwurm (CR 601.2b, 118.8, 122.1): "... by removing six counters from among creatures you control in addition to paying its other costs".
  const removing =
    !paying.ok && !blitz.ok && !discarding?.ok && !exiling?.ok
      ? pattern(
          /\s+by removing (two|three|four|five|six|seven) counters from among creatures you control in addition to paying its other costs(?![\p{L}\p{N}])/iu,
        )(ctx, r.pos)
      : null;
  const removeCounters = removing?.ok
    ? ['two', 'three', 'four', 'five', 'six', 'seven'].indexOf(
        (removing.value[1] ?? '').toLowerCase(),
      ) + 2
    : undefined;
  if (
    orExile &&
    (paying.ok ||
      blitz.ok ||
      discard !== undefined ||
      exileCreatureCard === true ||
      removeCounters !== undefined)
  ) {
    return fail(ctx, pos);
  }
  const span = { start: pos, end: pos + 'you may cast this card'.length };
  return {
    ok: true,
    value: {
      noun: {
        kind: 'noun',
        det: 'self',
        filter: { raw: 'this card' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: 'static.cast-from-graveyard',
      },
      effects: [
        {
          kind: 'castFromGraveyard',
          ...(symbols === undefined ? {} : { cost: symbols }),
          ...(using === undefined ? {} : { using }),
          ...(discard === undefined ? {} : { discard }),
          ...(exileCreatureCard === true ? { exileCreatureCard: true as const } : {}),
          ...(removeCounters === undefined ? {} : { removeCounters }),
          ...(orExile ? { orExile: true as const } : {}),
        },
      ],
    },
    pos: paying.ok
      ? paying.pos
      : using === 'blitz' && blitz.ok
        ? blitz.pos
        : discarding?.ok
          ? discarding.pos
          : exiling?.ok
            ? exiling.pos
            : removing?.ok
              ? removing.pos
              : r.pos,
  };
};

const PERIOD = pattern(/\./);

/**
 * The units of "As long as C, A and B.": the first, then each " and " unit that reads. A statement that ends in a quoted
 * ability is not followed by another (the quote ends it).
 */
function units(
  ctx: Parameters<typeof ANY_UNIT>[0],
  pos: number,
  any: Parser<StaticUnit> = ANY_UNIT,
) {
  const first = any(ctx, pos);
  if (!first.ok) return first;
  const parts: StaticUnit[] = [first.value];
  let at = first.pos;
  for (;;) {
    const joined = sequence(literal(' and '), any)(ctx, at);
    if (!joined.ok) break;
    parts.push(joined.value[1]);
    at = joined.pos;
  }
  return { ok: true as const, value: parts, pos: at };
}

function build(
  rule: string,
  start: number,
  end: number,
  condition: IrCondition | undefined,
  parts: readonly StaticUnit[],
): IrStatic | null {
  const [first, ...rest] = parts;
  if (first === undefined) return null;
  // CR 508.5 (Bouncing Beebles, Hooded Horror): "defending player" is the player the creature with the ability attacks, so these conditions only make sense for what bars blocking it.
  // "~ can't block if defending player controls ..." has no defending player (a blocker attacks nobody) and stays unread.
  const test = condition?.test.kind;
  if (
    (test === 'defendingPlayerControlsAtLeast' ||
      test === 'defendingPlayerControlsMostCreatures') &&
    !parts.every((p) =>
      p.effects.every(
        (e) =>
          e.kind === 'cantBeBlockedBy' ||
          (e.kind === 'restriction' && e.restriction === 'cantBeBlocked'),
      ),
    )
  ) {
    return null;
  }
  const also: IrStaticPart[] = rest.map((p) => ({ subject: p.noun, effects: p.effects }));
  return {
    kind: 'static',
    subject: first.noun,
    effects: first.effects,
    ...(condition === undefined ? {} : { condition }),
    ...(also.length > 0 ? { also } : {}),
    span: { start, end },
    rule,
  };
}

/**
 * `static.conditional-prefix`: "As long as you control your commander, ~ gets +2/+2 and creatures you control have
 * vigilance.", "As long as you have at least 7 life more than your starting life total, creatures you control get +1/+1.",
 * "As long as you control three or more artifacts, ~ has hexproof.", "As long as ~ is untapped, creatures can't attack you
 * or planeswalkers you control unless their controller pays {2} for each of those creatures." (CR 611.3a: the effect
 * applies only while the condition holds, which is looked at all the time). Each statement is one of the unconditional kinds
 * (a subject and what it gets or has: `~`, a group, each permanent of a kind; or the attack tax).
 */
export const STATIC_CONDITIONAL_PREFIX = defineRule<IrStatic>({
  id: 'static.conditional-prefix',
  family: 'static',
  leading: ['as'],
  cites: ['CR 611.3a (Continuous Effects)', 'CR 613.8 (Interaction of Continuous Effects)'],
  examples: [
    'As long as you control your commander, ~ gets +2/+2 and creatures you control have vigilance.',
    'As long as you have at least 7 life more than your starting life total, creatures you control get +1/+1.',
    'As long as you control three or more artifacts, ~ has hexproof.',
    'As long as you control a Zombie, other Zombies you control get +1/+1.',
    "As long as ~ is untapped, creatures can't attack you or planeswalkers you control unless their controller pays {2} for each of those creatures.",
    'As long as you have 30 or more life, ~ gets +3/+3 and has flying.',
    'As long as you have 30 or more life and an opponent has 10 or less life, ~ gets +6/+6 and has flying.',
    // Stage P34 (D-152): the ability of a card in its owner's graveyard, and what ~ is while permanents entered this turn.
    'As long as this card is in your graveyard and you control a Mountain, creatures you control have haste.',
    'As long as this card is in your graveyard, creatures you control get +1/+0.',
    // Dearly Departed (CR 113.6b, 614.12): a group that enters with counters, working from the graveyard.
    'As long as ~ is in your graveyard, each Human creature you control enters with an additional +1/+1 counter on it.',
    'As long as two or more nonland permanents entered the battlefield under your control this turn, ~ is a Dragon with base power and toughness 4/4, flying, and "{R}: Dragons you control get +1/+0 until end of turn."',
    'As long as a creature entered the battlefield under your control this turn, ~ is an Elf with base power and toughness 2/2.',
    // D-427 (Danitha group 3): what an Aura gives while the creature is of a color, while another Aura is on it, or the turn it entered.
    'As long as enchanted creature is green, it gets +1/+1 and has indestructible.',
    'As long as enchanted creature is white, it gets +1/+1 and has flying.',
    // Butcher's Cleaver, Silver-Inlaid Dagger (CR 301.5a, 205.3m, 613.4c): what the Equipment gives while the creature is of a type.
    'As long as equipped creature is a Human, it has lifelink.',
    'As long as equipped creature is a Human, it gets an additional +1/+0.',
    'As long as equipped creature is a Human or an Angel, it has vigilance.',
    'As long as another Aura is attached to enchanted creature, it has first strike and lifelink.',
    // Security Bypass (CR 506.5, 509.1b): the creature an Aura enchants can't be blocked while it is attacking alone.
    "As long as enchanted creature is attacking alone, it can't be blocked.",
    'As long as ~ entered this turn, enchanted creature has hexproof.',
    'As long as ~ has five or more quest counters on it, creatures you control get +2/+0.',
    // Issue 1052 (Comforting Counsel): the counters of one kind on ~, said with "there are".
    'As long as there are five or more growth counters on ~, creatures you control get +3/+3.',
    // Issue 145 (Voice of the Blessed): "it" is ~ after a condition about the counters on ~.
    'As long as ~ has four or more +1/+1 counters on it, it has flying and vigilance.',
    // The Reality Chip (CR 305.1, 601.3, 401.5): both permissions of the top card of the library, while ~ is attached to a creature.
    'As long as ~ is attached to a creature, you may play lands and cast spells from the top of your library.',
    // Verge Rangers: the permission to play lands from the top of the library while an opponent controls more lands.
    'As long as an opponent controls more lands than you, you may play lands from the top of your library.',
    // Fortune Teller's Talent (CR 305.1, 601.3, 601.2i): "play cards" is both permissions, while a spell was cast this turn.
    "As long as you've cast a spell this turn, you may play cards from the top of your library.",
    // Dog Umbra (CR 611.3a, 702.89a): what applies while the condition does not hold, after "Otherwise,".
    "As long as another player controls enchanted creature, it can't attack or block. Otherwise, ~ has umbra armor.",
    // Mirri, Weatherlight Duelist (CR 508.1c): a limit on attackers while the permanent is tapped.
    'As long as ~ is tapped, no more than one creature can attack you each combat.',
    // Archelos, Lagoon Mystic (CR 614.12): a replacement effect of the permanent while it is tapped or untapped.
    'As long as ~ is tapped, other permanents enter tapped.',
    'As long as ~ is untapped, other permanents enter untapped.',
    // Pristine Angel (CR 702.16g, 702.16h): "it" is ~ after a condition about its tapped status; two protections.
    'As long as ~ is untapped, it has protection from artifacts and from each color.',
    'As long as ~ is tapped, it has flying.',
    // Siege Behemoth (CR 506.4, 510.1c): while ~ is attacking, the permission of each creature its controller controls.
    "As long as ~ is attacking, for each creature you control, you may have that creature assign its combat damage as though it weren't blocked.",
  ],
  rejects: [
    'As long as this card is in your graveyard and you control a Mountain, ~ gets +2/+2',
    'As long as this card is in your graveyard, you control a Mountain, creatures you control have haste.',
    'As long as this card is in your hand, creatures you control have haste.',
    'As long as ~ is in your hand, each Human creature you control enters with an additional +1/+1 counter on it.',
    'As long as ~ is in your graveyard and you control a Mountain, each Human creature you control enters with an additional +1/+1 counter on it.',
    'As long as ~ is in your graveyard, each Human creature enters with an additional +1/+1 counter on it.',
    'As long as this card is in your graveyard or you control a Mountain, creatures you control have haste.',
    'As long as two or more nonland permanents entered the battlefield under your control this turn, ~ is a Dragon.',
    'As long as you control your commander, ~ gets +2/+2',
    'As long as you control your commander ~ gets +2/+2.',
    'As long as you control your commander, ~ gets +2/+2. Draw a card.',
    'As long as you control a banana, ~ gets +2/+2.',
    'As long as you control your commander, target creature gets +2/+2.',
    'As long as you control your commander, creatures you control get +1/+1 until end of turn.',
    'As long as you control your commander, you draw a card.',
    'As long as you control your commander and you have 30 or more life, ~ gets +2/+2.',
    'As long as ~ is untapped, ~ gets +2/+2 as long as you have 30 or more life.',
    // D-427: "it" names the creature only after a condition about the creature an attachment is on.
    'As long as you control your commander, it gets +2/+2.',
    'As long as enchanted creature is green, it gets +1/+1',
    'As long as enchanted creature is green or white, it gets +1/+1.',
    'As long as ~ entered this turn, it has hexproof.',
    'As long as it has four or more +1/+1 counters on it, it has flying.',
    "As long as it's untapped, it has flying.",
    'As long as ~ is untapped, it has protection from each color and from artifacts.',
    'As long as ~ is untapped, it has protection from artifacts and from each color that shares a color with it.',
    'As long as ~ has four or more +1/+1 counters on it, you draw a card.',
    'As long as ~ is attached to a creature, you may play lands and cast spells from the top of your library',
    'As long as ~ is attached to a creature, you may play lands and cast creature spells from the top of your library.',
    'As long as ~ is attached to a creature, you may play lands from the top of your library.',
    'As long as ~ is attached to a creature, you may play lands and cast spells from the top of your graveyard.',
    'As long as an opponent controls more lands than you, ~ gets +1/+1.',
    'As long as an opponent controls more lands than you, you may play lands from the top of your graveyard.',
    'As long as you control a Forest, you may play lands from the top of your library.',
    "As long as you've cast a spell this turn, you may play cards from the top of your library",
    "As long as you've cast a spell this turn, you may play cards from the top of your graveyard.",
  ],
  parse: (ctx, pos) => {
    const lead = literal('as long as ')(ctx, pos);
    if (!lead.ok) return lead;
    // Verge Rangers (CR 305.1, 401.5, 611.3a): "As long as an opponent controls more lands than you, you may play lands from the top of your library." The permission is read as
    // a land is played, so its condition may compare the lands of the players (`condition.opponent-has-more`), which a layer effect's condition may not.
    const compare = sequence(
      family<IrCondition>('condition', { only: ['condition.opponent-has-more'] }),
      literal(', '),
      family<IrStatic>('static', { only: ['static.play-lands-from-top'] }),
    )(ctx, lead.pos);
    if (compare.ok) {
      const [condition, , play] = compare.value;
      return {
        ok: true,
        value: {
          ...play,
          condition,
          span: { start: pos, end: compare.pos },
          rule: 'static.conditional-prefix',
        },
        pos: compare.pos,
      };
    }
    // "As long as this card is in your graveyard and you control a Mountain, ..." (stage P34, D-152, CR 113.6b): the ability works from the
    // graveyard, which the engine says as `functionsIn`; what follows "and" is the condition of the engine.
    const grave = pattern(/(?:this card|~) is in your graveyard/iu)(ctx, lead.pos);
    // "~" in place of "this card" is read only before the enters-with-counters group below; every other ability keeps its own words.
    const tildeGrave = grave.ok && ctx.text.slice(lead.pos, grave.pos).startsWith('~');
    let condition: IrCondition | undefined;
    let at: number;
    if (grave.ok) {
      const alone = literal(', ')(ctx, grave.pos);
      if (alone.ok) {
        at = alone.pos;
      } else {
        const more = sequence(literal(' and '), STATIC_CONDITION, literal(', '))(ctx, grave.pos);
        if (!more.ok) return more;
        condition = more.value[1];
        at = more.pos;
      }
    } else {
      const head = sequence(STATIC_CONDITION, literal(', '))(ctx, lead.pos);
      if (!head.ok) return head;
      condition = head.value[0];
      at = head.pos;
    }
    // Dearly Departed (CR 113.6b, 614.12): "As long as ~ is in your graveyard, each Human creature you control enters with an additional +1/+1 counter on it.": a group of permanents
    // that enter with counters, a replacement of the card that works from the graveyard (`functionsIn`).
    if (grave.ok && condition === undefined) {
      const enters = family<IrStatic>('static', { only: ['static.others-enter-with-counters'] })(
        ctx,
        at,
      );
      if (enters.ok) {
        return {
          ok: true,
          value: {
            ...enters.value,
            functionsIn: 'graveyard' as const,
            span: { start: pos, end: enters.pos },
            rule: 'static.conditional-prefix',
          },
          pos: enters.pos,
        };
      }
    }
    if (tildeGrave) return fail(ctx, at);
    // Mirri, Weatherlight Duelist (CR 508.1c, 604.2): "As long as ~ is tapped, no more than one creature can attack you each combat."
    const limit = family<IrStatic>('static', { only: ['static.combat-creature-limit'] })(ctx, at);
    if (limit.ok) {
      if (condition === undefined) return fail(ctx, at);
      return {
        ok: true,
        value: {
          ...limit.value,
          condition,
          span: { start: pos, end: limit.pos },
          rule: 'static.conditional-prefix',
        },
        pos: limit.pos,
      };
    }
    const tax = family<IrStatic>('static', { only: ['static.attack-tax'] })(ctx, at);
    if (tax.ok) {
      if (condition === undefined) return fail(ctx, at);
      return {
        ok: true,
        value: {
          ...tax.value,
          condition,
          span: { start: pos, end: tax.pos },
          rule: 'static.conditional-prefix',
        },
        pos: tax.pos,
      };
    }
    // Convergence of Dominion (CR 601.2f, 611.3a): "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less to activate. This effect can't reduce ...".
    const graveyardCost = family<IrStatic>('static', {
      only: ['static.graveyard-ability-cost-reduction-floor'],
    })(ctx, at);
    if (graveyardCost.ok) {
      if (condition === undefined) return fail(ctx, at);
      return {
        ok: true,
        value: {
          ...graveyardCost.value,
          condition,
          span: { start: pos, end: graveyardCost.pos },
          rule: 'static.conditional-prefix',
        },
        pos: graveyardCost.pos,
      };
    }
    // D-427: after a condition about the host of an attachment, "it" is that permanent.
    const via = hostWordOf(condition);
    // Issue 145: after a condition about the counters on ~, "it" is ~.
    // Issue 139 (Timber Paladin): after a condition about the Auras attached to ~, "it" is ~ too.
    const aboutSelfCounters =
      condition?.rule === 'condition.this-counter-count' ||
      condition?.rule === 'condition.there-are-counters-on-self' ||
      condition?.rule === 'condition.this-enchanted-by-count' ||
      // Fleecemane Lion: after "As long as ~ is monstrous", "it" is ~.
      condition?.rule === 'condition.this-monstrous' ||
      condition?.rule === 'condition.this-renowned' ||
      condition?.rule === 'condition.its-modified' ||
      condition?.rule === 'condition.this-enchanted-equipped-counter' ||
      condition?.rule === 'condition.its-enchanted' ||
      // Beast, Erudite Aerialist: after "As long as you've put one or more +1/+1 counters on ~ this turn", "he" (or "it") is ~.
      condition?.rule === 'condition.you-put-counters-on-self-this-turn' ||
      // Pristine Angel: after "As long as ~ is untapped", "it" is ~.
      (condition?.rule === 'condition.this-tapped' &&
        condition.test.kind === 'thisMatches' &&
        condition.test.who === 'self') ||
      (condition?.rule === 'condition.this-has-counter' &&
        condition.test.kind === 'thisMatches' &&
        condition.test.who === 'self');
    const read = units(
      ctx,
      at,
      via !== undefined
        ? choice(hostPronounUnit(via), ANY_UNIT)
        : aboutSelfCounters
          ? choice(SELF_PRONOUN_UNIT, SELF_PRONOUN_IS_TYPE_UNIT, ANY_UNIT)
          : ANY_UNIT,
    );
    if (!read.ok) return read;
    const last = read.value[read.value.length - 1];
    const end =
      last !== undefined && endsInQuote(last.effects)
        ? { ok: true as const, pos: read.pos }
        : PERIOD(ctx, read.pos);
    if (!end.ok) return end;
    const value = build('static.conditional-prefix', pos, end.pos, condition, read.value);
    if (value === null) return fail(ctx, pos);
    // Dog Umbra (CR 611.3a): "... Otherwise, ~ has umbra armor.": what applies while the condition does not hold, said of one subject.
    const otherwise =
      condition === undefined || grave.ok
        ? null
        : sequence(
            literal(' otherwise, '),
            choice(SELF_UMBRA_ARMOR_UNIT, ANY_UNIT),
            PERIOD,
          )(ctx, end.pos);
    if (otherwise?.ok === true) {
      const [, part] = otherwise.value;
      return {
        ok: true,
        value: {
          ...value,
          otherwise: { subject: part.noun, effects: part.effects },
          span: { start: pos, end: otherwise.pos },
        },
        pos: otherwise.pos,
      };
    }
    return {
      ok: true,
      value: grave.ok ? { ...value, functionsIn: 'graveyard' as const } : value,
      pos: end.pos,
    };
  },
});

/**
 * Balan, Wandering Knight: after "~ has double strike as long as two or more Equipment are attached to it", "it" is ~, not what an attachment is attached to.
 */
function ofSubject(condition: IrCondition, part: StaticUnit): IrCondition {
  const test = condition.test;
  if (part.noun.det !== 'self' || test.kind !== 'attachedCount' || test.onHost !== true) {
    return condition;
  }
  const { onHost: _, ...own } = test;
  return { ...condition, test: own };
}

/**
 * `static.conditional-suffix`: "~ gets +3/+3 as long as you have 30 or more life.", "~ has hexproof as long as it's
 * untapped.", "Dragons you control have flying as long as you control a Dragon.", "You may cast this card from your
 * graveyard as long as you control a Zombie." (CR 611.3a, 113.6b): one statement and its condition after it.
 */
export const STATIC_CONDITIONAL_SUFFIX = defineRule<IrStatic>({
  id: 'static.conditional-suffix',
  family: 'static',
  leading: [],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.8 (Interaction of Continuous Effects)',
    'CR 113.6b (Abilities That Function in Zones Other Than the Battlefield)',
  ],
  examples: [
    '~ gets +3/+3 as long as you have 30 or more life.',
    "~ has hexproof as long as it's untapped.",
    'Zombies you control get +1/+1 as long as you control three or more Zombies.',
    'You may cast this card from your graveyard as long as you control a Zombie.',
    // Oathsworn Vampire (CR 119.3): "if" in place of "as long as", with a condition read from the turn log.
    'You may cast this card from your graveyard if you gained life this turn.',
    '~ gets +1/+1 and has hexproof as long as you control your commander.',
    'Other Time Lords you control have flying as long as you control a Time Lord.',
    // Federation Fleet deck, group E: "if" in place of "as long as".
    "~ can't be blocked if you control a Spacecraft.",
    '~ has flying if you control an artifact.',
    // Tromokratis (CR 506.4, 611.3a): "unless" is "as long as" negated.
    "~ has hexproof unless it's attacking or blocking.",
    '~ has double strike as long as two or more Equipment are attached to it.',
    // Razorkin Needlehead: a keyword during the controller's turn.
    '~ has first strike during your turn.',
  ],
  rejects: [
    '~ has first strike during your turn',
    "~ has first strike during an opponent's turn.",
    '~ gets +1/+1 during your turn.',
    '~ gets +3/+3 if you control a banana.',
    '~ gets +3/+3 if you have 30 or more life and you control a Zombie.',
    '~ gets +3/+3 if you have 30 or more life',
    '~ gets +3/+3 as long as you have 30 or more life',
    '~ gets +3/+3 as long as',
    '~ gets +3/+3 as long as you have 30 or more life. Draw a card.',
    '~ gets +3/+3 as long as you control a banana.',
    '~ gets +3/+3 as long as you have 30 or more life and you control a Zombie.',
    'You may cast this card from your graveyard as long as you control a Zombie',
    'You may cast this card from your hand as long as you control a Zombie.',
    'You may cast this card as long as you control a Zombie.',
    'Draw a card as long as you control a Zombie.',
    '~ gets +3/+3 until end of turn as long as you have 30 or more life.',
    "~ has hexproof unless it's attacking or blocking",
    '~ has hexproof unless.',
  ],
  parse: (ctx, pos) => {
    const unit = choice(ANY_UNIT, CAST_FROM_GRAVEYARD_UNIT)(ctx, pos);
    if (!unit.ok) return unit;
    const part = unit.value;
    // Razorkin Needlehead (CR 611.3a): "~ has first strike during your turn.": the keyword only while its controller's turn goes on. Read only for keywords.
    const myTurn = sequence(literal(' during your turn'), PERIOD)(ctx, unit.pos);
    if (myTurn.ok && part.effects.every((e) => e.kind === 'grantKeyword')) {
      const yourTurn: IrCondition = {
        kind: 'condition',
        test: { kind: 'yourTurn' },
        span: { start: unit.pos, end: myTurn.pos - 1 },
        rule: 'static.conditional-suffix',
      };
      const value = build('static.conditional-suffix', pos, myTurn.pos, yourTurn, [part]);
      return value === null ? fail(ctx, pos) : { ok: true, value, pos: myTurn.pos };
    }
    // Federation Fleet deck, group E (Geordi La Forge): "~ can't be blocked if you control a Spacecraft." says the same as "as long as" (CR 611.3a).
    // Tromokratis (CR 611.3a): "unless X" is "as long as X is not so".
    const joined = choice(
      literal(' as long as '),
      literal(' if '),
      literal(' unless '),
    )(ctx, unit.pos);
    if (!joined.ok) return joined;
    const joiner = joined.value;
    // "unless" is read only for a keyword a permanent has (Tromokratis): the other statements it could follow ("can't block unless", "isn't a creature unless") are rules of their own.
    // Checked before the condition so a rejected line stops at the "unless", where it stopped before.
    if (joiner === ' unless ' && !part.effects.every((e) => e.kind === 'grantKeyword')) {
      return fail(ctx, unit.pos);
    }
    const read = STATIC_CONDITION(ctx, joined.pos);
    if (!read.ok) return read;
    const read_condition = read.value;
    const end = PERIOD(ctx, read.pos);
    if (!end.ok) return end;
    const condition: IrCondition =
      joiner === ' unless '
        ? {
            kind: 'condition',
            test: { kind: 'not', term: read_condition },
            span: read_condition.span,
            rule: 'static.conditional-suffix',
          }
        : read_condition;
    const value = build('static.conditional-suffix', pos, end.pos, ofSubject(condition, part), [
      part,
    ]);
    return value === null ? fail(ctx, pos) : { ok: true, value, pos: end.pos };
  },
});

/**
 * `static.self-isnt-creature-unless`: "~ isn't a creature unless you control three or more permanents you don't own." (Arvinox, the Mind Flail; CR 613.1d, 205.1a, 611.3a): the permanent
 * loses the creature card type (layer 4) while the condition after "unless" does not hold, which is looked at all the time. The condition is the one of the static abilities that start
 * with "as long as", negated: the engine's `loseTypes` with the condition `not`. Not read: another subject, another type, "is a", "unless" without a condition the grammar knows, two conditions.
 */
export const STATIC_SELF_ISNT_CREATURE_UNLESS = defineRule<IrStatic>({
  id: 'static.self-isnt-creature-unless',
  family: 'static',
  leading: [],
  cites: [
    'CR 613.1d (Interaction of Continuous Effects)',
    'CR 205.1a (Type Line)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: [
    "~ isn't a creature unless you control three or more permanents you don't own.",
    "~ isn't a creature unless you control a legendary creature.",
  ],
  rejects: [
    "~ isn't a creature unless you control three or more permanents you don't own",
    "~ isn't a creature unless.",
    "~ isn't a creature unless you control a banana.",
    "~ isn't an artifact unless you control a legendary creature.",
    "~ isn't a creature unless you control a legendary creature and a Zombie.",
    "~ isn't a creature unless you control a legendary creature. Draw a card.",
    "Enchanted creature isn't a creature unless you control a legendary creature.",
  ],
  parse: (ctx, pos) => {
    const read = sequence(SELF_ISNT_CREATURE_UNIT, literal(' unless '), STATIC_CONDITION)(ctx, pos);
    if (!read.ok) return read;
    const [part, , condition] = read.value;
    const end = PERIOD(ctx, read.pos);
    if (!end.ok) return end;
    // "unless X" is "as long as X is not so".
    const negated: IrCondition = {
      kind: 'condition',
      test: { kind: 'not', term: condition },
      span: condition.span,
      rule: 'static.self-isnt-creature-unless',
    };
    const value = build('static.self-isnt-creature-unless', pos, end.pos, negated, [part]);
    return value === null ? fail(ctx, pos) : { ok: true, value, pos: end.pos };
  },
});

/**
 * `static.attacks-most-life-opponent-unless`: "~ attacks an opponent with the most life among your opponents each combat if able unless you control a creature named X." (Galactus, Elder of
 * Universes; CR 508.1d, 611.3a): the engine's `attacksOpponentWithMostLife` restriction of the permanent itself, in force while the condition after "unless" does not hold. Not read: another
 * subject, no "unless", another player choice ("an opponent"), two conditions.
 */
export const STATIC_ATTACKS_MOST_LIFE_OPPONENT_UNLESS = defineRule<IrStatic>({
  id: 'static.attacks-most-life-opponent-unless',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 611.3a (Continuous Effects)',
    'CR 603.4 (Triggered Abilities)',
  ],
  examples: [
    '~ attacks an opponent with the most life among your opponents each combat if able unless you control a Zombie.',
  ],
  rejects: [
    '~ attacks an opponent with the most life among your opponents each combat if able unless you control a Zombie',
    '~ attacks an opponent with the most life among your opponents each combat if able.',
    '~ attacks an opponent with the most life among your opponents each combat if able unless you control a banana.',
    '~ attacks an opponent each combat if able unless you control a Zombie.',
    'Enchanted creature attacks an opponent with the most life among your opponents each combat if able unless you control a Zombie.',
  ],
  parse: (ctx, pos) => {
    const read = sequence(
      family<IrNoun>('noun', { only: ['noun.self'] }),
      literal(
        ' attacks an opponent with the most life among your opponents each combat if able unless ',
      ),
      STATIC_CONDITION,
    )(ctx, pos);
    if (!read.ok) return read;
    const [noun, , condition] = read.value;
    const end = PERIOD(ctx, read.pos);
    if (!end.ok) return end;
    const negated: IrCondition = {
      kind: 'condition',
      test: { kind: 'not', term: condition },
      span: condition.span,
      rule: 'static.attacks-most-life-opponent-unless',
    };
    const value = build('static.attacks-most-life-opponent-unless', pos, end.pos, negated, [
      { noun, effects: [{ kind: 'restriction', restriction: 'attacksOpponentWithMostLife' }] },
    ]);
    return value === null ? fail(ctx, pos) : { ok: true, value, pos: end.pos };
  },
});

/**
 * `static.cast-from-graveyard`: "You may cast this card from your graveyard." (stage P29, D-133, CR 113.6b, 601.2a): the
 * permission of the card itself while it is in its owner's graveyard, at the timing its type allows and for its ordinary
 * cost. With "as long as ..." it is `static.conditional-suffix`.
 */
export const STATIC_CAST_FROM_GRAVEYARD = defineRule<IrStatic>({
  id: 'static.cast-from-graveyard',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 113.6b (Abilities That Function in Zones Other Than the Battlefield)',
    'CR 601.2a (Casting Spells)',
  ],
  examples: [
    'You may cast this card from your graveyard.',
    'You may cast this card from your graveyard using its blitz ability.',
    // Dragon Man (CR 601.2b, 118.8): one card of the hand discarded as an additional cost.
    'You may cast this card from your graveyard by discarding a card in addition to paying its other costs.',
    // Helbrute (CR 601.2b, 118.8): another creature card of the graveyard exiled as an additional cost.
    'You may cast this card from your graveyard by exiling another creature card from your graveyard in addition to paying its other costs.',
    // Squee, the Immortal: the permission works in exile too.
    'You may cast this card from your graveyard or from exile.',
    'You may cast this card from your graveyard by discarding two cards in addition to paying its other costs.',
    // Quilled Greatwurm (CR 122.1): counters from among creatures as an additional cost.
    'You may cast this card from your graveyard by removing six counters from among creatures you control in addition to paying its other costs.',
  ],
  rejects: [
    'You may cast this card from your graveyard or from exile using its blitz ability.',
    'You may cast this card from your graveyard or from your hand.',
    'You may cast this card from your graveyard',
    'You may cast this card from your graveyard using its blitz ability',
    'You may cast this card from your graveyard using its flashback ability.',
    'You may cast this card from your graveyard using its blitz ability by paying {1}.',
    'You may cast this card from your hand.',
    'You may cast this card from your graveyard once each turn.',
    'You may cast ~ from your graveyard.',
    'You may cast target creature card from your graveyard.',
    'You may cast this card from your graveyard, then exile it.',
    'You may cast this card from a graveyard.',
    'You may cast this card from your graveyard by discarding a card in addition to paying its other costs',
    'You may cast this card from your graveyard by discarding three cards in addition to paying its other costs.',
    'You may cast this card from your graveyard by discarding a card.',
    'You may cast this card from your graveyard by exiling another creature card from your graveyard in addition to paying its other costs',
    'You may cast this card from your graveyard by exiling a creature card from your graveyard in addition to paying its other costs.',
    'You may cast this card from your graveyard by discarding a card in addition to paying its other costs and paying {1}.',
    'You may cast this card from your graveyard by removing six +1/+1 counters from among creatures you control in addition to paying its other costs.',
    'You may cast this card from your graveyard by removing six counters from among permanents you control in addition to paying its other costs.',
  ],
  parse: (ctx, pos) => {
    const read = sequence(CAST_FROM_GRAVEYARD_UNIT, PERIOD)(ctx, pos);
    if (!read.ok) return read;
    const [{ noun, effects }] = read.value;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: noun,
        effects,
        span: { start: pos, end: read.pos },
        rule: 'static.cast-from-graveyard',
      },
      pos: read.pos,
    };
  },
});

export const CONDITIONAL_STATIC_RULES = [
  STATIC_CONDITIONAL_PREFIX,
  STATIC_CONDITIONAL_SUFFIX,
  STATIC_SELF_ISNT_CREATURE_UNLESS,
  STATIC_ATTACKS_MOST_LIFE_OPPONENT_UNLESS,
  STATIC_CAST_FROM_GRAVEYARD,
];
