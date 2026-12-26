/**
 * Static units of the Hofri Ghostforge deck (stage P68, D-229): "~ isn't a creature" (CR 613.1d, 205.1a), a unit of `static.conditional-prefix`
 * ("As long as there are fewer than eight cards in your graveyard, ~ isn't a creature.").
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
import type { IrAmount, IrFilter, IrNoun, IrQuotedAbility, IrStatic } from '../../ir/types';
import { NUMBER_OF_COUNTERS } from '../amount/value';
import { CREATURE_TYPES, readCreatureType } from '../noun/creature-types';
import {
  CARD_TYPES,
  comparisonSuffix,
  SUBTYPE_WORD,
  typeChoice,
  typeWords,
  withComparison,
} from '../noun/phrases';
import { defineRule, family, quietly } from '../registry';
import type { StaticUnit } from './grants';
import { readQuotedAbility } from './quoted';

/** `~ isn't a creature` and `~ is not a creature`: the permanent itself loses the creature card type. Not read: another subject, another type, "is a". */
export const SELF_ISNT_CREATURE_UNIT: Parser<StaticUnit> = (ctx, pos) => {
  const self = quiet(family<IrNoun>('noun', { only: ['noun.self'] }))(ctx, pos);
  if (!self.ok) return self;
  const tail = map(
    choice(
      literal(" isn't a creature"),
      literal(' isn’t a creature'),
      literal(' is not a creature'),
    ),
    () => null,
  )(ctx, self.pos);
  if (!tail.ok) return tail;
  return {
    ok: true,
    value: { noun: self.value, effects: [{ kind: 'loseTypes', cardTypes: ['creature'] }] },
    pos: tail.pos,
  };
};

/**
 * The subtypes only a permanent that is not a land can have (CR 205.3g artifact types, 205.3h enchantment types): "an Aura or Equipment spell" (D-401, Danitha). A subtype of
 * an instant or a sorcery (CR 205.3k) or of a land is not one, as the spell has to be something the permission can cast.
 */
const PERMANENT_SPELL_SUBTYPES: ReadonlySet<string> = new Set([
  'Aura',
  'Curse',
  'Equipment',
  'Fortification',
  'Saga',
  'Shrine',
  'Vehicle',
]);

/** "Aura", "Aura or Equipment", "Aura, Equipment, or Vehicle": one or more subtypes of `PERMANENT_SPELL_SUBTYPES`, each once. */
const SPELL_SUBTYPES: Parser<string[]> = (ctx, pos) => {
  const several = typeChoice(SUBTYPE_WORD, true)(ctx, pos);
  const words = several.ok
    ? several
    : map(pattern(new RegExp(`${SUBTYPE_WORD}(?![\\p{L}\\p{N}])`, 'u')), (m): string[] => [m[0]])(
        ctx,
        pos,
      );
  if (!words.ok) return words;
  return words.value.every((w) => PERMANENT_SPELL_SUBTYPES.has(w)) ? words : fail(ctx, pos);
};

/** What a graveyard permission's spell words name: card types (or "permanent"), or subtypes of permanents. */
interface Named {
  readonly types: string[];
  readonly subtypes?: string[];
  /** A creature type before "creature" ("a Zombie creature spell", Gisa and Geralf, issue 159): the spell is a creature of that type. */
  readonly creatureType?: string;
}

/**
 * The spells a graveyard permission names, "an artifact spell", "a permanent spell with mana value 3 or less", "an Aura or Equipment spell": an article, the card types or
 * "permanent" (a card type of a permanent: not an instant, a sorcery or a land) or subtypes of permanents (D-401), "spell", and a comparison of the card.
 */
const GRAVEYARD_SPELL: Parser<IrFilter> = (ctx, pos) => {
  const r = sequence(
    pattern(/an? /iu),
    choice(
      map(literal('permanent'), (): Named => ({ types: ['permanent'] })),
      map(typeWords(CARD_TYPES, false), (types): Named => ({ types })),
      map(SPELL_SUBTYPES, (subtypes): Named => ({ types: [], subtypes })),
      // Issue 159: "a Zombie creature spell": a creature type, then "creature".
      map(
        sequence(pattern(new RegExp(`(${SUBTYPE_WORD})(?= creature )`, 'u')), literal(' creature')),
        ([m]): Named => ({ types: ['creature'], creatureType: m[1] ?? '' }),
      ),
    ),
    literal(' spell'),
    optional(
      map(comparisonSuffix(['manaValue']), (c) => c),
      undefined,
    ),
  )(ctx, pos);
  if (!r.ok) return r;
  const [, what, , compared] = r.value;
  const { types } = what;
  if (what.creatureType !== undefined && PERMANENT_SPELL_SUBTYPES.has(what.creatureType)) {
    return fail(ctx, pos);
  }
  const permanent = types.length === 1 && types[0] === 'permanent';
  if (!permanent && types.some((t) => t === 'land' || t === 'instant' || t === 'sorcery')) {
    return fail(ctx, pos);
  }
  const raw = ctx.text.slice(pos, r.pos);
  const base: IrFilter = what.creatureType
    ? { types: ['creature'], subtypes: [what.creatureType], raw }
    : what.subtypes
      ? {
          // The spell is an Aura or an Equipment (each member one subtype), as a spell of any of the card types is (CR 205.3).
          anyOf: what.subtypes.map((w): IrFilter => ({ subtypes: [w], raw: w })),
          raw,
        }
      : {
          ...(permanent
            ? {
                anyOf: ['artifact', 'creature', 'enchantment', 'planeswalker', 'battle'].map(
                  (t): IrFilter => ({ types: [t], raw: t }),
                ),
              }
            : { types }),
          raw,
        };
  return { ok: true, value: withComparison(base, compared), pos: r.pos };
};

/** The card types of a permanent a spell of a graveyard permission can be named by in a list with a creature type ("an artifact or Human spell"). */
const LISTED_CARD_TYPES: ReadonlySet<string> = new Set([
  'artifact',
  'creature',
  'enchantment',
  'planeswalker',
  'battle',
]);

/**
 * Arcade Gannon (CR 205.2a, 205.3m): "an artifact or Human spell", "a Human or artifact spell": two or three words, each a card type of a permanent (lower case) or a creature type
 * (capitalised), with at least one of each kind and none twice; the spell is one of any of them. A list of card types alone, or of subtypes of permanents alone, is `GRAVEYARD_SPELL`'s.
 */
const MIXED_TYPE_SPELL: Parser<IrFilter> = (ctx, pos) => {
  const r = pattern(/an? ([A-Za-z]+(?:, [A-Za-z]+)*,? or [A-Za-z]+) spell(?![\p{L}\p{N}])/u)(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  const words = (r.value[1] ?? '').split(/,? or |, /u);
  const members: IrFilter[] = [];
  let hasType = false;
  let hasSubtype = false;
  for (const word of words) {
    if (LISTED_CARD_TYPES.has(word)) {
      hasType = true;
      members.push({ types: [word], raw: word });
    } else if (CREATURE_TYPES.has(word) && !PERMANENT_SPELL_SUBTYPES.has(word)) {
      hasSubtype = true;
      members.push({ subtypes: [word], raw: word });
    } else {
      return fail(ctx, pos);
    }
  }
  if (!hasType || !hasSubtype || new Set(words).size !== words.length) return fail(ctx, pos);
  return { ok: true, value: { anyOf: members, raw: r.value[0] }, pos: r.pos };
};

/** Kess, Dissident Mage (CR 205.2a): "an instant or sorcery spell", a spell of either type; the permission only reads a spell the graveyard can hold. */
const INSTANT_OR_SORCERY_SPELL: Parser<IrFilter> = (ctx, pos) => {
  const r = pattern(/an instant or sorcery spell(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      anyOf: ['instant', 'sorcery'].map((t): IrFilter => ({ types: [t], raw: t })),
      raw: r.value[0],
    },
    pos: r.pos,
  };
};

const ANY_SPELL_WORDS = 'a spell';

/** Raul, Trouble Shooter: "a spell", a spell of any kind; read only where the words after it say which cards of the graveyard it is cast from (`milled this turn`). */
const ANY_SPELL: Parser<IrFilter> = (ctx, pos) => {
  const r = pattern(/a spell(?![\p{L}\p{N}])/iu)(ctx, pos);
  if (!r.ok) return r;
  return { ok: true, value: { raw: ANY_SPELL_WORDS }, pos: r.pos };
};

/** The rest of The Eighth Doctor's permission, after "it gains ": the ability that exiles the permanent if it would leave the battlefield. */
function historicPlay(ctx: Parameters<Parser<IrStatic>>[0], pos: number, at: number) {
  const id = 'static.graveyard-play-once-each-turn';
  const quoted = pattern(
    /["“]If (?:this permanent|~) would leave the battlefield, exile it instead of putting it anywhere else\.["”]\.?/iu,
  )(ctx, at);
  if (!quoted.ok) return quoted;
  const subject: IrNoun = {
    kind: 'noun',
    det: 'you',
    filter: { raw: 'You' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: pos },
    rule: id,
  };
  const permanents = ['artifact', 'creature', 'enchantment', 'planeswalker', 'battle'];
  const value: IrStatic = {
    kind: 'static',
    subject,
    effects: [
      {
        kind: 'graveyardPlay',
        cast: {
          anyOf: permanents.map((t): IrFilter => ({ types: [t], raw: t })),
          historic: true,
          raw: 'a historic permanent spell',
        },
        land: true,
        lands: { types: ['land'], historic: true, raw: 'a historic land' },
        entersTapped: false,
        exileIfLeaves: true,
      },
    ],
    span: { start: pos, end: quoted.pos },
    rule: id,
  };
  return { ok: true as const, value, pos: quoted.pos };
}

/**
 * `static.graveyard-play-once-each-turn`: "Once during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from
 * your graveyard. If you do, it gains "When this permanent is put into a graveyard from the battlefield, exile it and you gain 2 life."" (Serra Paragon) and "Once during each
 * of your turns, you may cast an artifact spell from your graveyard. If you cast a spell this way, that artifact enters tapped." (Edgar, Master Machinist; CR 601.2a, 305.1,
 * 113.6, 604.1: while the permanent is on the battlefield its controller may, in their own turn and once each turn, play a land card or cast a spell from their graveyard;
 * a land or a spell has to be what the text says). The engine's `playFromGraveyardOnceEachTurn`. Not read: another zone or player, "any number of times", an
 * ability the permanent gains that is not triggered, the rider of the artifact for a spell that is not an artifact, a land and a spell with a rider that says "that artifact".
 */
export const STATIC_GRAVEYARD_PLAY = defineRule<IrStatic>({
  id: 'static.graveyard-play-once-each-turn',
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 113.6 (Abilities)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on ~.',
    'Once during each of your turns, you may cast a Human or artifact spell from your graveyard.',
    'Once during each of your turns, you may cast an artifact spell from your graveyard. If you cast a spell this way, that artifact enters tapped.',
    'Once during each of your turns, you may play a land from your graveyard or cast a permanent spell with mana value 3 or less from your graveyard. If you do, it gains "When ~ is put into a graveyard from the battlefield, exile it and you gain 2 life."',
    'Once during each of your turns, you may cast a creature spell from your graveyard.',
    'Once during each of your turns, you may play a historic land or cast a historic permanent spell from your graveyard. If you do, it gains "If this permanent would leave the battlefield, exile it instead of putting it anywhere else."',
    // Grave Danger (issue 159, Gisa and Geralf): a creature type before "creature".
    'Once during each of your turns, you may cast a Zombie creature spell from your graveyard.',
    'Once during each of your turns, you may play a land from your graveyard.',
    // D-401 (Danitha, group 1b): subtypes of permanents.
    'Once during each of your turns, you may cast an Aura or Equipment spell from your graveyard.',
    'Once during each of your turns, you may cast an Aura spell from your graveyard.',
    'Once during each of your turns, you may cast an Aura, Equipment, or Vehicle spell from your graveyard.',
    // Issue 102 (Kotis, Sibsig Champion): the spell cast exiles other cards of the graveyard as an additional cost.
    'Once during each of your turns, you may cast a creature spell from your graveyard by exiling three other cards from your graveyard in addition to paying its other costs.',
    // Exploration Broodship: the spell cast sacrifices a land as an additional cost.
    'Once during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a land in addition to paying its other costs.',
    // Issue 97 (Banon, the Returners' Leader): only the cards put there this turn from anywhere but the battlefield.
    'Once during each of your turns, you may cast a creature spell from among cards in your graveyard that were put there from anywhere other than the battlefield this turn.',
    // Kess, Dissident Mage: an instant or sorcery, exiled instead of going to the graveyard.
    'Once during each of your turns, you may cast an instant or sorcery spell from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    // Raul, Trouble Shooter (CR 701.17a): only the cards milled this turn.
    'Once during each of your turns, you may cast a spell from among cards in your graveyard that were milled this turn.',
    'Once during each of your turns, you may cast a creature spell from among cards in your graveyard that were milled this turn.',
  ],
  rejects: [
    'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on ~',
    'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to 3.',
    'Once during each of your turns, you may cast an artifact or Human spell from your graveyard with mana value less than or equal to the number of quest counters on target creature.',
    'Once during each of your turns, you may cast a Human or Elf spell from your graveyard.',
    'Once during each of your turns, you may cast an artifact or artifact spell from your graveyard.',
    'Once during each of your turns, you may cast an artifact or Human spell from an opponent’s graveyard.',
    'Once during each of your turns, you may cast an artifact or Human spell from your hand with mana value less than or equal to the number of quest counters on ~.',
    'Once during each of your turns, you may cast a spell from your graveyard.',
    'Once during each of your turns, you may cast a spell from among cards in your graveyard that were milled this turn',
    'Once during each of your turns, you may cast a spell from among cards in your graveyard that were milled.',
    'Once during each of your turns, you may cast a spell from among cards in an opponent’s graveyard that were milled this turn.',
    'Once during each of your turns, you may play a land from among cards in your graveyard that were milled this turn.',
    'Once during each of your turns, you may cast a spell from among cards in your graveyard that were milled this turn and put there from anywhere other than the battlefield this turn.',
    'Once during each of your turns, you may play a land from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'Once during each of your turns, you may cast an instant or sorcery spell from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead',
    'Once during each of your turns, you may cast an instant or sorcery spell from your graveyard. If a spell cast this way would be put into a graveyard, exile it instead.',
    'Once during each of your turns, you may cast an instant or sorcery spell from your hand.',
    'Once during each of your turns, you may cast a creature spell from among cards in your graveyard that were put there from the battlefield this turn.',
    'Once during each of your turns, you may cast a creature spell from among cards in your graveyard that were put there from anywhere other than the battlefield this turn',
    'Once during each of your turns, you may play a land from among cards in your graveyard that were put there from anywhere other than the battlefield this turn.',
    'Once during each of your turns, you may cast an artifact spell from your graveyard',
    'Once during each of your turns, you may cast an artifact spell from your hand.',
    'Once during each of your turns, you may cast an artifact spell from an opponent’s graveyard.',
    'Once during each of your turns, you may cast an artifact spell from your graveyard. If you cast a spell this way, that artifact enters untapped.',
    'Once during each of your turns, you may cast a creature spell from your graveyard. If you cast a spell this way, that artifact enters tapped.',
    'Once during each of your turns, you may cast an instant spell from your graveyard.',
    'Once during each of your turns, you may play a land from your graveyard or cast an artifact spell from your graveyard. If you cast a spell this way, that artifact enters tapped.',
    'Once during each of your turns, you may play a land from your graveyard or cast a permanent spell from your graveyard. If you do, it gains flying.',
    'Once each turn, you may cast an artifact spell from your graveyard.',
    'Once during each of your turns, you may play lands from your graveyard.',
    'Once during each of your turns, you may cast artifact spells from your graveyard.',
    'Once during each of your turns, you may cast an Aura or Equipment spell from your hand.',
    'Once during each of your turns, you may cast an Aura or Equipment spell from an opponent’s graveyard.',
    'Once during each of your turns, you may cast an Aura or Equipment spell from your graveyard. If you cast a spell this way, that artifact enters tapped.',
    'Once during each of your turns, you may cast an Aura or Arcane spell from your graveyard.',
    'Once during each of your turns, you may cast an Aura or Forest spell from your graveyard.',
    'Once during each of your turns, you may cast a Zombie spell from your graveyard.',
    'Once during each of your turns, you may cast a Zombie creature spell from your hand.',
    'Once during each of your turns, you may cast an Aura creature spell from your graveyard.',
    'Once during each of your turns, you may cast an Aura or Banana spell from your graveyard.',
    'Once during each of your turns, you may cast an Aura or Aura spell from your graveyard.',
    'Once during each of your turns, you may cast Aura or Equipment spells from your graveyard.',
    'Once during each of your turns, you may cast an Aura and Equipment spell from your graveyard.',
    'Once during each of your turns, you may cast a creature spell from your graveyard by exiling three other cards from your graveyard.',
    'Once during each of your turns, you may cast a creature spell from your graveyard by exiling three other cards from your hand in addition to paying its other costs.',
    'Once during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a land.',
    'Once during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a land in addition to paying its other costs',
    'Once during each of your turns, you may cast a permanent spell from your graveyard by sacrificing a creature in addition to paying its other costs.',
    'Once during each of your turns, you may play a land from your graveyard by sacrificing a land in addition to paying its other costs.',
    'Once during each of your turns, you may cast a creature spell from your graveyard by exiling one other card from your graveyard in addition to paying its other costs.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.graveyard-play-once-each-turn';
    const head = literal('once during each of your turns, you may ')(ctx, pos);
    if (!head.ok) return head;
    // The Eighth Doctor (CR 700.6): "play a historic land or cast a historic permanent spell from your graveyard. If you do, it gains ...".
    const historic = literal(
      'play a historic land or cast a historic permanent spell from your graveyard. If you do, it gains ',
    )(ctx, head.pos);
    if (historic.ok) return historicPlay(ctx, pos, historic.pos);
    const land = literal('play a land from your graveyard')(ctx, head.pos);
    let at = head.pos;
    let hasLand = false;
    let cast: IrFilter | undefined;
    let exileOthers: number | undefined;
    let sacrifice: IrFilter | undefined;
    let putElsewhere = false;
    let milled = false;
    let manaValueAtMost: IrAmount | undefined;
    if (land.ok) {
      hasLand = true;
      at = land.pos;
      const or = literal(' or cast ')(ctx, at);
      if (or.ok) {
        const spell = GRAVEYARD_SPELL(ctx, or.pos);
        if (!spell.ok) return spell;
        cast = spell.value;
        at = spell.pos;
        const yard = literal(' from your graveyard')(ctx, at);
        if (!yard.ok) return yard;
        at = yard.pos;
      }
    } else {
      const verb = literal('cast ')(ctx, at);
      if (!verb.ok) return verb;
      const spell = choice(
        INSTANT_OR_SORCERY_SPELL,
        GRAVEYARD_SPELL,
        MIXED_TYPE_SPELL,
        ANY_SPELL,
      )(ctx, verb.pos);
      if (!spell.ok) return spell;
      cast = spell.value;
      // CR 404.1 (Banon): "from among cards in your graveyard that were put there from anywhere other than the battlefield this turn".
      const among = literal(
        ' from among cards in your graveyard that were put there from anywhere other than the battlefield this turn',
      )(ctx, spell.pos);
      // Raul, Trouble Shooter (CR 701.17a, 404.1): "from among cards in your graveyard that were milled this turn".
      const milledAmong = literal(' from among cards in your graveyard that were milled this turn')(
        ctx,
        spell.pos,
      );
      const yard = among.ok
        ? among
        : milledAmong.ok
          ? milledAmong
          : literal(' from your graveyard')(ctx, spell.pos);
      if (!yard.ok) return yard;
      // "a spell" names no kind of card: the permission has to say which cards of the graveyard it reads.
      if (spell.value.raw === ANY_SPELL_WORDS && !milledAmong.ok) return fail(ctx, pos);
      putElsewhere = among.ok;
      milled = milledAmong.ok;
      at = yard.pos;
      // Arcade Gannon (CR 202.3, 122.1): "from your graveyard with mana value less than or equal to the number of quest counters on ~", an amount read as the spell is cast.
      const limitHead = literal(' with mana value less than or equal to ')(ctx, at);
      if (limitHead.ok && !among.ok && !milledAmong.ok && spell.value.manaValue === undefined) {
        const limit = NUMBER_OF_COUNTERS(id)(ctx, limitHead.pos);
        if (!limit.ok) return limit;
        manaValueAtMost = limit.value;
        at = limit.pos;
      }
      // Issue 102 (Kotis, CR 601.2f): "by exiling three other cards from your graveyard in addition to paying its other costs".
      const extra = pattern(
        /by exiling (two|three|four|five) other cards from your graveyard in addition to paying its other costs/iu,
      )(ctx, at + 1);
      if (extra.ok && ctx.text[at] === ' ') {
        exileOthers = { two: 2, three: 3, four: 4, five: 5 }[(extra.value[1] ?? '').toLowerCase()];
        at = extra.pos;
      }
      // Exploration Broodship (CR 601.2b, 118.8): "by sacrificing a land in addition to paying its other costs".
      const sac = literal(' by sacrificing a land in addition to paying its other costs')(ctx, at);
      if (sac.ok && exileOthers === undefined) {
        sacrifice = { types: ['land'], raw: 'a land' };
        at = sac.pos;
      }
    }
    const stop = literal('.')(ctx, at);
    if (!stop.ok) return stop;
    at = stop.pos;
    let entersTapped = false;
    let gains: IrQuotedAbility | undefined;
    // Kess, Dissident Mage (CR 614.1a): "If a spell cast this way would be put into your graveyard, exile it instead."
    const exile = literal(
      ' If a spell cast this way would be put into your graveyard, exile it instead.',
    )(ctx, at);
    let exileInstead = false;
    const tapped = literal(' If you cast a spell this way, that artifact enters tapped.')(ctx, at);
    const gain = literal(' If you do, it gains ')(ctx, at);
    if (exile.ok) {
      // The rider is of a spell cast from the graveyard: a land played this way is no spell.
      if (hasLand || cast === undefined) return fail(ctx, at);
      exileInstead = true;
      at = exile.pos;
    } else if (tapped.ok) {
      // "that artifact" says the spells are artifacts and nothing else is played this way.
      const onlyArtifacts =
        !hasLand &&
        cast?.types?.length === 1 &&
        cast.types[0] === 'artifact' &&
        cast.anyOf === undefined;
      if (!onlyArtifacts) return fail(ctx, at);
      entersTapped = true;
      at = tapped.pos;
    } else if (gain.ok) {
      // "it" is the land or the spell the permission was used for: both are named by the text.
      if (!hasLand || cast === undefined) return fail(ctx, at);
      const quoted = readQuotedAbility(ctx, gain.pos, { mana: false });
      if (!quoted.ok) return quoted;
      const end = literal('.')(ctx, quoted.pos);
      gains = quoted.value;
      at = quoted.pos;
      if (end.ok) at = end.pos;
    }
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'graveyardPlay',
            ...(cast === undefined ? {} : { cast }),
            land: hasLand,
            entersTapped,
            ...(gains === undefined ? {} : { gains }),
            ...(exileOthers === undefined ? {} : { exileOthers }),
            ...(sacrifice === undefined ? {} : { sacrifice }),
            ...(putElsewhere ? { putElsewhereThisTurn: true as const } : {}),
            ...(milled ? { milledThisTurn: true as const } : {}),
            ...(exileInstead ? { exileInstead: true as const } : {}),
            ...(manaValueAtMost === undefined ? {} : { manaValueAtMost }),
          },
        ],
        span: { start: pos, end: at },
        rule: id,
      },
      pos: at,
    };
  },
});

/**
 * `static.graveyard-play-unlimited`: "You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead."
 * (the emblem of Jaya Ballard; CR 601.2a, 404.1, 114.4, 614.1a): the controller may cast the instant and sorcery cards of their own graveyard in any turn, any number of times, and a
 * spell cast this way is exiled instead of going to the graveyard. The engine's `playFromGraveyardOnceEachTurn` with `unlimited` and `exileInstead`. Not read: another list of
 * types, "or", the singular, another zone or player's graveyard, the sentence without the exile rider, a rider that names a different graveyard, a land.
 */
export const STATIC_GRAVEYARD_PLAY_UNLIMITED = defineRule<IrStatic>({
  id: 'static.graveyard-play-unlimited',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 614.1a (Replacement Effects)',
    'CR 114.4 (Emblems)',
  ],
  examples: [
    'You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
  ],
  rejects: [
    'You may cast instant and sorcery spells from your graveyard.',
    'You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead',
    'You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into a graveyard, exile it instead.',
    'You may cast instant or sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'You may cast instant and sorcery spell from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'You may cast instant and sorcery spells from your hand. If a spell cast this way would be put into your graveyard, exile it instead.',
    "You may cast instant and sorcery spells from an opponent's graveyard. If a spell cast this way would be put into your graveyard, exile it instead.",
    'You may cast creature and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'You may cast instant, sorcery, and creature spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'You may play instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
    'Once during each of your turns, you may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.graveyard-play-unlimited';
    const r = pattern(
      /you may cast instant and sorcery spells from your graveyard\. if a spell cast this way would be put into your graveyard, exile it instead\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'graveyardPlay',
            cast: {
              anyOf: ['instant', 'sorcery'].map((t): IrFilter => ({ types: [t], raw: t })),
              raw: 'instant and sorcery spells',
            },
            land: false,
            entersTapped: false,
            exileInstead: true,
            unlimited: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.graveyard-cast-subtype-spells`: "As long as ~ is on the battlefield, you may cast Knight spells from your graveyard." (Haakon, Stromgald Scourge; CR 601.2a, 404.1, 604.1): the
 * permanent's controller may cast the Knight cards of their own graveyard, in any turn, any number of times. A static ability of a permanent works only while it is on the battlefield, so
 * the words "as long as ~ is on the battlefield" add nothing. The engine's `playFromGraveyardOnceEachTurn` with `unlimited` and the subtype. Not read: another condition, a list of types.
 */
export const STATIC_GRAVEYARD_CAST_SUBTYPE = defineRule<IrStatic>({
  id: 'static.graveyard-cast-subtype-spells',
  family: 'static',
  leading: ['as', 'you'],
  cites: [
    'CR 601.2a (Casting Spells)',
    'CR 404.1 (Graveyard)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    'As long as ~ is on the battlefield, you may cast Knight spells from your graveyard.',
    'You may cast Zombie spells from your graveyard.',
  ],
  rejects: [
    'As long as ~ is on the battlefield, you may cast Knight spells from your graveyard',
    'As long as ~ is in your graveyard, you may cast Knight spells from your graveyard.',
    'As long as ~ is on the battlefield, you may cast creature spells from your graveyard.',
    'You may cast Knight spells from your hand.',
    'You may play Knight spells from your graveyard.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.graveyard-cast-subtype-spells';
    const r = pattern(
      /(?:[Aa]s long as ~ is on the battlefield, y|[Yy])ou may cast ([A-Z][\p{L}'’-]*) spells from your graveyard\./u,
    )(ctx, pos);
    if (!r.ok) return r;
    const reading = readCreatureType(r.value[1] ?? '');
    if (reading === undefined || reading.plural === true) return fail(ctx, pos);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'graveyardPlay',
            cast: { subtypes: [reading.type], raw: `${reading.type} spells` },
            land: false,
            entersTapped: false,
            unlimited: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.graveyard-play-cycling-cards`: "You may cast spells that have a cycling ability from your graveyard." (Abandoned Sarcophagus; CR 601.2a, 702.29a, 404.1): the controller may cast
 * the cards of their own graveyard that have a cycling or typecycling ability, in any turn, any number of times, with no rider (what happens to the card afterwards is another ability).
 * The engine's `playFromGraveyardOnceEachTurn` with `unlimited` and a `hasCycling` filter. Not read: another keyword, "or" a land, the singular, another zone or player's graveyard.
 */
export const STATIC_GRAVEYARD_PLAY_CYCLING = defineRule<IrStatic>({
  id: 'static.graveyard-play-cycling-cards',
  family: 'static',
  leading: ['you'],
  cites: ['CR 601.2a (Casting Spells)', 'CR 702.29a (Cycling)', 'CR 404.1 (Graveyard)'],
  examples: ['You may cast spells that have a cycling ability from your graveyard.'],
  rejects: [
    'You may cast spells that have a cycling ability from your graveyard',
    'You may cast spells that have a flashback ability from your graveyard.',
    'You may cast spells that have a cycling ability from your hand.',
    "You may cast spells that have a cycling ability from an opponent's graveyard.",
    'You may cast a spell that has a cycling ability from your graveyard.',
    'Once during each of your turns, you may cast spells that have a cycling ability from your graveyard.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.graveyard-play-cycling-cards';
    const r = pattern(/you may cast spells that have a cycling ability from your graveyard\./iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'You' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'graveyardPlay',
            cast: { hasCycling: true, raw: 'spells that have a cycling ability' },
            land: false,
            entersTapped: false,
            unlimited: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const HOFRI_STATIC_RULES = [
  STATIC_GRAVEYARD_PLAY,
  STATIC_GRAVEYARD_PLAY_UNLIMITED,
  STATIC_GRAVEYARD_PLAY_CYCLING,
  STATIC_GRAVEYARD_CAST_SUBTYPE,
].map(quietly);
