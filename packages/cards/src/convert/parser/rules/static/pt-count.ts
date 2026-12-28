/**
 * Static abilities whose power and toughness come from a count (stage P20, D-109, D-115): "Equipped
 * creature gets +1/+1 for each land you control." (a bonus that follows the board, CR 611.3a, 613.4c)
 * and "~'s power and toughness are each equal to the number of cards in your hand." (a
 * characteristic-defining ability, CR 604.3, 613.4a). The counted words are the amounts of stage P13
 * (`amount.for-each`, `amount.number-of`): permanents on the battlefield and cards in your hand or
 * graveyard. The lowering refuses what the engine's static count does not read (a power or toughness in
 * the counted filter, CR 613.8; another player's objects).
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
import type { IrAmount, IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family } from '../registry';

/** "+1/+1", "-1/-1", "+1/+0": the change for each object counted. Never X, and never "+0/+0". */
export const STEP: Parser<{ power: number; toughness: number }> = (ctx, pos) => {
  const m = pattern(/([+-])(\d+)\/([+-])(\d+)(?![\p{L}\p{N}/])/u)(ctx, pos);
  if (!m.ok) return m;
  const signed = (sign: string | undefined, digits: string | undefined) =>
    (sign === '-' ? -Number(digits) : Number(digits)) + 0;
  const power = signed(m.value[1], m.value[2]);
  const toughness = signed(m.value[3], m.value[4]);
  if (power === 0 && toughness === 0) return fail(ctx, pos);
  return { ok: true, value: { power, toughness }, pos: m.pos };
};

export const PERIOD = literal('.');
// Stage P37 (D-180): "for each color among permanents you control" counts colors, not objects.
export const FOR_EACH = family<IrAmount>('amount', {
  only: [
    'amount.for-each-and-each',
    // Strata Scythe (CR 201.2, 607.2a): tried before the plain count, which would read "for each land on the battlefield" and leave the rest.
    'amount.for-each-same-name-as-exiled',
    'amount.for-each',
    // The Third Doctor (CR 111.1): "for each noncreature token you control", the tokens of a controller, which `amount.for-each` does not read.
    'amount.for-each-token',
    'amount.for-each-color',
    'amount.for-each-commander-cast',
    // Anya, Merciless Angel (CR 119.1, 903.7): the opponents below half the starting life total.
    'amount.for-each-opponent-below-half-life',
    // Rampant Frogantua (CR 104.3, 800.4a): the players who have lost the game.
    'amount.for-each-player-lost',
    // Master's Councillors (CR 404.1): the graveyards that hold a number of cards.
    'amount.for-each-graveyard-with-cards',
    // Dark Matter Manipulator (CR 107.1a): the whole groups of a number of objects.
    'amount.for-every-n',
    // Mycosynth Fiend (CR 122.1, 102.2): the poison counters the opponents have between them.
    'amount.for-each-opponents-poison',
    // Kelsien, the Plague (CR 122.1): the experience counters the controller has.
    'amount.for-each-experience-counter',
    // Blazing Sunsteel (CR 102.2, 102.3): the opponents of the controller still in the game.
    'amount.for-each-opponent-you-have',
    // Moira Brown, Guide Author (CR 122.1, 613.4c): the counters of one kind among the permanents of a group.
    'amount.for-each-counter-among',
  ],
});

// Heroes' Podium (issue 165, CR 613.4c): "Each legendary creature you control gets +1/+1 for each other legendary creature you control."
const SINGULAR_SUBJECTS = ['noun.self', 'noun.attached-permanent', 'noun.each-permanent'];
const PLURAL_SUBJECTS = [
  'noun.plain-permanents',
  'noun.other-permanents',
  'noun.other-subtype-permanents',
  'noun.all-permanents',
];

function countStatement(id: string): Parser<IrStatic> {
  const verb = (only: readonly string[], gets: string): Parser<[IrNoun, unknown]> =>
    sequence(quiet(family<IrNoun>('noun', { only })), pattern(new RegExp(` ${gets} `, 'i')));
  const singular = verb(SINGULAR_SUBJECTS, 'gets');
  const plural = verb(PLURAL_SUBJECTS, 'get');
  const subject = choice(singular, plural);
  // The space is read with a look-ahead for "for each", so a statement that goes on in another way stops
  // where the older static rules stop and keeps their `closestRule`.
  const head = sequence(STEP, pattern(/ (?=for (?:each|every) )/), FOR_EACH);
  // D-426 (Danitha group 3, Ethereal Armor): "... for each enchantment you control and has first strike": the keywords the subject has besides, in the verb of its number.
  const andHas = (plural: boolean): Parser<readonly IrStaticEffect[]> =>
    optional(
      map(
        sequence(literal(plural ? ' and have ' : ' and has '), KEYWORD_WORDS),
        ([, words]): readonly IrStaticEffect[] =>
          words.map((keyword): IrStaticEffect => ({ kind: 'grantKeyword', keyword })),
      ),
      [] as readonly IrStaticEffect[],
    );
  return (ctx, pos) => {
    const s = subject(ctx, pos);
    if (!s.ok) return s;
    const r = head(ctx, s.pos);
    if (!r.ok) return r;
    const [step, , count] = r.value;
    // For a group, "attached to it" is each permanent's own (static.pt-attached-to-affected), never the source's: not a count of the board.
    if (
      (s.value[0].plural || s.value[0].det === 'each') &&
      / attached to (?:it|them)(?![\p{L}])/iu.test(ctx.text.slice(s.pos, r.pos))
    ) {
      return fail(ctx, pos);
    }
    const has = andHas(s.value[0].plural)(ctx, r.pos);
    if (!has.ok) return has;
    const end = PERIOD(ctx, has.pos);
    if (!end.ok) return end;
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: s.value[0],
        effects: [
          { kind: 'ptCount', power: step.power, toughness: step.toughness, count },
          ...has.value,
        ],
        span: { start: pos, end: end.pos },
        rule: id,
      },
      pos: end.pos,
    };
  };
}

/**
 * `static.pt-count`: what a permanent or a group gets for each object counted: "Equipped creature
 * gets +1/+1 for each land you control.", "~ gets +1/+0 for each artifact you control.", "Enchanted
 * creature gets -1/-1 for each creature card in your graveyard.", "Other creatures you control get +1/+1
 * for each Elf you control." The bonus is worked out every time the permanent's characteristics are, so
 * it follows the board and is not locked in (CR 611.3a). It is one effect: "and has flying" after it, a
 * duration, a step of "+X" and a condition are not read.
 */
export const STATIC_PT_COUNT = defineRule<IrStatic>({
  id: 'static.pt-count',
  family: 'static',
  leading: [],
  cites: [
    'CR 611.3a (Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    '~ gets +1/+0 for each artifact you control.',
    'Equipped creature gets +1/+1 for each land you control.',
    '~ gets +1/+1 for each creature card in your graveyard.',
    'Enchanted creature gets -1/-1 for each creature card in your graveyard.',
    'Equipped creature gets +2/+0 for each Elf you control.',
    '~ gets +1/+1 for each other creature you control.',
    // D-149 (First Flight): the count names a keyword, which the engine reads after layer 6 (CR 613.4c).
    '~ gets +1/+1 for each other creature you control with flying.',
    'Other creatures you control get +1/+1 for each Elf you control.',
    'Creatures you control get +1/+0 for each artifact you control.',
    // Stage P37 (D-180): the colors the permanents have between them.
    'Equipped creature gets +1/+1 for each color among permanents you control.',
    // D-426 (Danitha group 3, CR 303.4, 702.7): Auras attached to the permanent, Auras of yours on creatures, and keywords besides.
    '~ gets +2/+2 for each Aura attached to it.',
    'Enchanted creature gets +2/+2 for each Aura and Equipment attached to it.',
    "Enchanted creature gets +1/+1 for each Aura you control that's attached to a creature.",
    'Enchanted creature gets +1/+1 for each enchantment you control and has first strike.',
    'Creatures you control get +1/+1 for each artifact you control and have flying.',
    // CR 208.4b (Sword of the Squeak): the count names a base power or toughness, which the engine reads without the counted objects' counters and "+N/+N" effects.
    'Equipped creature gets +1/+1 for each creature you control with base power or toughness 1.',
    '~ gets +1/+1 for each creature you control with base power 1.',
    // Heroes' Podium (issue 165, CR 613.4c): "each" in the singular, "other" read for each creature of the group.
    'Each legendary creature you control gets +1/+1 for each other legendary creature you control.',
    'Each creature you control gets +1/+0 for each artifact you control.',
    // Master's Councillors (CR 404.1, 613.4c): the graveyards of every player that hold seven or more cards.
    '~ gets +2/+0 for each graveyard with seven or more cards in it.',
    // CR 107.1a (Dark Matter Manipulator): the whole groups of seven cards.
    // Strata Scythe (CR 201.2, 607.2a): the lands named as the card exiled with the permanent.
    'Equipped creature gets +1/+1 for each land on the battlefield with the same name as the exiled card.',
    '~ gets +2/+0 for every seven cards in your graveyard.',
  ],
  rejects: [
    '~ gets +1/+1 for every card in your graveyard.',
    '~ gets +1/+1 for each artifact you control',
    '~ gets +1/+1 for each artifact',
    '~ get +1/+1 for each artifact you control.',
    'Creatures you control gets +1/+1 for each artifact you control.',
    '~ gets +X/+X for each artifact you control.',
    '~ gets +0/+0 for each artifact you control.',
    '~ gets +1/+1 for each artifact you control until end of turn.',
    '~ gets +1/+1 until end of turn for each artifact you control.',
    '~ gets +1/+1 for each artifact you control and has flying and.',
    '~ gets +1/+1 for each artifact you control and have flying.',
    'Equipped creature gets +1/+1 for each creature you control with base power or toughness X.',
    'Equipped creature gets +1/+1 for each creature you control with base toughness 1.',
    'Creatures you control get +1/+1 for each artifact you control and has flying.',
    '~ gets +1/+1 for each artifact you control and has flying until end of turn.',
    '~ gets +1/+1 for each artifact you control and gains flying.',
    '~ gets +1/+1 for each artifact you control and can fly.',
    '~ gets +1/+1 for each burden counter on ~.',
    'Creatures you control get +1/+1.',
    'Target creature gets +1/+1 for each artifact you control.',
    'Each creature you control get +1/+1 for each artifact you control.',
    'Each creatures you control gets +1/+1 for each artifact you control.',
  ],
  parse: countStatement('static.pt-count'),
});

/** `~'s`: the permanent that defines its own power and toughness. */
function selfNoun(id: string, start: number): IrNoun {
  return {
    kind: 'noun',
    det: 'self',
    filter: { raw: '~' },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start + 1 },
    rule: id,
  };
}

const DEFINES = pattern(
  /~['’]s (power and toughness are each|(?:base )?power is|(?:base )?toughness is) (?=equal to )/i,
);

const TOUGHNESS_PLUS = map(
  pattern(/ ?and its toughness is equal to that number plus ([1-9]\d*)(?=\.)/i),
  (m) => Number(m[1]),
);

/**
 * `static.defines-pt`: a characteristic-defining ability that counts (CR 604.3, 208.2a, 613.4a): "~'s
 * power and toughness are each equal to the number of lands you control.", "~'s power is equal to the
 * number of creatures you control.", "~'s toughness is equal to the number of cards in your hand." The
 * card prints `*` for what the line defines (the face conversion keeps a bare `*`; the engine's
 * `validateCard` refuses a line for a stat the card prints as a number and a `*` with no line). It
 * works in every zone (CR 604.3), which the engine runs. Since stage P28 (D-131) the count may be a sum of counts
 * ("each equal to the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards"). Not
 * read: a number added to a printed `*` that is not stated ("1 plus" is the whole number the printed `1+*` needs, CR 208.2a), a multiple of anything but one count ("twice your life total"), another player's objects, "the greatest power among", "the
 * number of card types among" and a power line and a toughness line joined in one sentence.
 */
export const STATIC_DEFINES_PT = defineRule<IrStatic>({
  id: 'static.defines-pt',
  family: 'static',
  leading: [],
  cites: [
    'CR 604.3 (Handling Static Abilities)',
    'CR 208.2a (Power/Toughness)',
    'CR 613.4a (Interaction of Continuous Effects)',
  ],
  examples: [
    "~'s power and toughness are each equal to the number of lands you control.",
    '~’s power and toughness are each equal to the number of cards in your hand.',
    "~'s power and toughness are each equal to the number of creatures you control.",
    "~'s power is equal to the number of creatures you control.",
    "~'s power is equal to the number of artifacts you control.",
    "~'s toughness is equal to the number of cards in your hand.",
    "~'s power and toughness are each equal to the number of creature cards in your graveyard.",
    "~'s power and toughness are each equal to the number of Swamps you control.",
    "~'s power and toughness are each equal to the number of Zombies on the battlefield plus the number of Zombie cards in all graveyards.",
    "~'s power is equal to the number of creatures you control plus the number of lands you control.",
    "~'s power and toughness are each equal to your life total.",
    "~'s power is equal to your life total.",
    "~'s power is equal to the number of creatures in your party.",
    // CR 122.1, 604.3 (Daxos the Returned's Spirit): the experience counters of the controller.
    "~'s power and toughness are each equal to the number of experience counters you have.",
    // CR 613.4b, 604.3a (Ms. Marvel, Kamala Khan): the base value, said of an ability a resolving effect gives.
    "~'s base power is equal to the number of cards in your hand.",
    "~'s base toughness is equal to the number of cards in your hand.",
    // CR 122.1, 604.3 (Toph, the Blind Bandit): the counters of a kind on the permanents of a group.
    "~'s power is equal to the number of +1/+1 counters on lands you control.",
    // CR 604.3, 108.3 (Crackling Drake): the cards you own in two zones, added.
    "~'s power is equal to the total number of instant and sorcery cards you own in exile and in your graveyard.",
    // CR 607.2a, 202.3, 604.3 (Living Lore): the mana value of the card the permanent exiled as it entered.
    "~'s power and toughness are each equal to the exiled card's mana value.",
    // CR 205.2a, 208.2a (Nighthawk Scavenger): the printed `1+*` is stated whole by "1 plus ...".
    "~'s power is equal to 1 plus the number of card types among cards in your opponents' graveyards.",
    // CR 208.2a (Lhurgoyf, Polygoyf): the printed `1+*` toughness is that number plus 1.
    "~'s power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 1.",
    "~'s power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.",
    // CR 604.3, 208.2a (Majestic Myriarch): a whole number of times a count.
    "~'s power and toughness are each equal to twice the number of creatures you control.",
    "~'s power and toughness are each equal to twice the number of lands you control.",
    "~'s toughness is equal to three times the number of cards in your hand.",
    // CR 107.1, 604.3: a plain whole number added to the count ("plus one", Sea Gate Restoration's amount grammar).
    "~'s power and toughness are each equal to the number of lands you control plus 1.",
  ],
  rejects: [
    "~'s power and toughness are each equal to the number of creatures you control plus half the number of lands you control.",
    "~'s power and toughness are each equal to the number of lands you control",
    "~'s power and toughness are each equal to the number of lands",
    "~'s power and toughness are equal to the number of lands you control.",
    "~'s power and toughness are each equal to twice the number of lands you control plus 1.",
    "~'s power and toughness are each equal to twice the number of creatures you control or the number of lands you control, whichever is greater.",
    "~'s power and toughness are each equal to twice your life total.",
    "~'s power is equal to the total number of instant and sorcery cards you own in exile.",
    "~'s power and toughness are each equal to its mana value.",
    "~'s power is equal to the number of creatures you control and its toughness is equal to the number of lands you control.",
    "~'s power and toughness are each equal to the greatest power among creatures you control.",
    "~'s power equals the number of lands you control.",
    "~'s base power and toughness are each equal to the number of cards in your hand.",
    "~'s base power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 1.",
    "Enchanted creature's power is equal to the number of lands you control.",
    '~ has power equal to the number of lands you control.',
    "~'s power and toughness are each equal to target player's life total.",
    "~'s power and toughness are each equal to its life total.",
    "~'s power and toughness are each equal to half your life total.",
    "~'s power is equal to the number of +1/+1 counters on lands.",
    "~'s power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 0.",
    "~'s power is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 1",
    "~'s toughness is equal to the number of creature cards in all graveyards and its toughness is equal to that number plus 1.",
  ],
  parse: (ctx, pos) => {
    const head = DEFINES(ctx, pos);
    if (!head.ok) return head;
    const count = family<IrAmount>('amount', {
      only: [
        'amount.equal-to',
        'amount.number-of',
        'amount.number-of-owned-in-zones',
        'amount.exiled-card-mana-value',
        'amount.number-of-different-names',
        'amount.greatest-noted',
      ],
    })(ctx, head.pos);
    if (!count.ok) return count;
    // The engine reads a count, or the sum of counts (stage P28: "... plus the number of Zombie cards in all
    // graveyards"); "twice", "half", a greatest power and the rest are other statements.
    // Issue 145 (Soul of Eternity, CR 119.1): "equal to your life total", the controller's.
    const lifeTotal = count.value.kind === 'lifeTotalOf' && count.value.of.det === 'you';
    // CR 208.2a (Lhurgoyf): "... and its toughness is equal to that number plus 1", the same count and a whole number.
    const said = (head.value[1] ?? '').toLowerCase();
    // CR 613.4b (Ms. Marvel, Kamala Khan): "~'s base power is equal to ...": the base value, as a resolving effect gives it. Said with no Lhurgoyf toughness clause.
    const base = said.startsWith('base ');
    const which = base ? said.slice('base '.length) : said;
    const plus = which === 'power is' && !base ? TOUGHNESS_PLUS(ctx, count.pos) : null;
    if (
      count.value.kind !== 'countOf' &&
      count.value.kind !== 'sum' &&
      // Majestic Myriarch (CR 604.3, 208.2a): "equal to twice the number of creatures you control", a whole number of 2 or more times one count.
      !(count.value.kind === 'multiple' && count.value.of.kind === 'countOf') &&
      count.value.kind !== 'devotion' &&
      count.value.kind !== 'partySize' &&
      // Daxos the Returned (CR 122.1, 604.3): "the number of experience counters you have".
      count.value.kind !== 'experienceCounters' &&
      // Lt. Arex (CR 201.2, 604.3): "the number of differently named lands you control".
      count.value.kind !== 'differentNamesAmong' &&
      // Bell Borca, Spectral Sergeant (CR 604.3): the greatest number the permanent noted this turn.
      count.value.kind !== 'greatestNoted' &&
      // Toph, the Blind Bandit (CR 122.1, 604.3): "the number of +1/+1 counters on lands you control".
      count.value.kind !== 'countersOnGroup' &&
      // Dragon Man (CR 202.3, 604.3): "the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard".
      !(
        count.value.kind === 'aggregate' &&
        count.value.how === 'greatest' &&
        count.value.stat === 'manaValue'
      ) &&
      // Living Lore (CR 607.2a, 202.3, 604.3): "the exiled card's mana value", the card the permanent exiled with its linked ability.
      !(count.value.kind === 'manaValueOf' && count.value.of.det === 'linkedExile') &&
      // CR 205.2a (Polygoyf): the card types among cards in all graveyards, with the toughness stated as that number plus a whole number.
      !(count.value.kind === 'cardTypesAmong' && plus?.ok) &&
      !lifeTotal
    )
      return fail(ctx, pos);
    const end = PERIOD(ctx, plus?.ok ? plus.pos : count.pos);
    if (!end.ok) return end;
    const stats = which.startsWith('power and')
      ? 'both'
      : which.startsWith('power')
        ? 'power'
        : 'toughness';
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: selfNoun('static.defines-pt', pos),
        effects: [
          {
            kind: 'definesPt',
            ...(base ? { base: true as const } : {}),
            stats,
            count: count.value,
            ...(plus?.ok ? { toughnessPlus: plus.value } : {}),
          },
        ],
        span: { start: pos, end: end.pos },
        rule: 'static.defines-pt',
      },
      pos: end.pos,
    };
  },
});

export const PT_COUNT_STATIC_RULES = [STATIC_PT_COUNT, STATIC_DEFINES_PT];
