/**
 * The static ability of a melded face that the engine runs (D-282, CR 101.2, 601.2, 604.1, 202.3): "Your opponents can't cast spells with mana value 3 or less."
 * (the combined face of the pair of Bruna, the Fading Light and Gisela, the Broken Blade). One whole line.
 */
import { fail, pattern } from '../../combinators';
import type { IrComparison, IrFilter, IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

/** The words that say how a mana value compares: "or less" is at most, "or greater" and "or more" at least, none is equal. */
const COMPARE_WORDS: Readonly<Record<string, IrComparison['cmp']>> = {
  less: 'atMost',
  lower: 'atMost',
  fewer: 'atMost',
  greater: 'atLeast',
  more: 'atLeast',
  higher: 'atLeast',
};

/**
 * `static.opponents-cant-cast-spells`: "Your opponents can't cast spells with mana value 3 or less." (CR 101.2: "can't" beats "can"; CR 604.1; CR 202.3: the
 * mana value of a spell, with the X of its cost as announced, CR 202.3e). While the permanent has the ability no opponent of its controller can cast a spell with that
 * mana value, by any means. The subject is the controller. Not read: another subject ("each opponent", "players"), a spell of a card type ("creature spells"), no
 * number ("spells with the highest mana value"), a time ("during your turn" has its own rule), "or activate abilities", and a number written in words.
 */
export const STATIC_OPPONENTS_CANT_CAST_SPELLS = defineRule<IrStatic>({
  id: 'static.opponents-cant-cast-spells',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 101.2 (The Magic Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 601.2 (Casting Spells)',
    'CR 202.3 (Mana Cost and Color)',
    'CR 202.3e (Mana Cost and Color)',
  ],
  examples: [
    "Your opponents can't cast spells with mana value 3 or less.",
    'Your opponents can’t cast spells with mana value 3 or less.',
    "Your opponents can't cast spells with mana value 4 or greater.",
    "Your opponents can't cast spells with mana value 0.",
    // Void Winnower (CR 202.3: a mana value is odd or even, zero being even).
    "Your opponents can't cast spells with even mana values.",
    'Your opponents can’t cast spells with odd mana values.',
  ],
  rejects: [
    "Your opponents can't cast spells with mana value 3 or less",
    "Your opponents can't cast spells.",
    "Your opponents can't cast spells during your turn.",
    "Each opponent can't cast spells with mana value 3 or less.",
    "Your opponents can't cast creature spells with mana value 3 or less.",
    "Your opponents can't cast spells with mana value three or less.",
    "Your opponents can't cast spells with mana value 3 or less or activate abilities.",
    "Your opponents can't cast spells with mana value 3 or less during your turn.",
    "You can't cast spells with mana value 3 or less.",
    "Your opponents can't cast spells with mana value X or less.",
    "Your opponents can't cast spells with mana value 3 or less and you draw a card.",
    "Your opponents can't cast spells with even mana values and you draw a card.",
    "Your opponents can't cast spells with even mana value.",
    "Your opponents can't cast creature spells with even mana values.",
    "Your opponents can't cast spells with even mana values during your turn.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /your opponents can['’]t cast spells with (?:mana value (\d+)(?: or (less|lower|fewer|greater|more|higher))?|(odd|even) mana values)\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const parity = (r.value[3] ?? '').toLowerCase();
    const value = Number(r.value[1]);
    if (parity === '' && !Number.isSafeInteger(value)) return fail(ctx, pos);
    const cmp = COMPARE_WORDS[(r.value[2] ?? '').toLowerCase()] ?? 'equal';
    const id = 'static.opponents-cant-cast-spells';
    const span = { start: pos, end: r.pos };
    const spells: IrFilter =
      parity === ''
        ? { manaValue: { cmp, value }, raw: ctx.text.slice(pos, r.pos) }
        : {
            manaValueParity: parity === 'odd' ? 'odd' : 'even',
            raw: ctx.text.slice(pos, r.pos),
          };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'opponentsCantCastSpells', spells }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.opponents-cant-cast-during-combat`: "Your opponents can't cast spells during combat." (Marisi, Breaker of the Coil; CR 101.2, 500.1, 506.1, 604.1): while the permanent has the
 * ability no opponent of its controller can cast a spell in the combat phase of any turn, by any means; abilities and lands are not spells. The subject is the controller. The engine's
 * `opponentsCantCastSpells` of every spell with `during: 'combat'`. Not read: another subject ("each opponent", "players"), another time ("during your turn" has its own rule, "during
 * combat on your turn"), a kind of spell, "or activate abilities", no period.
 */
export const STATIC_OPPONENTS_CANT_CAST_DURING_COMBAT = defineRule<IrStatic>({
  id: 'static.opponents-cant-cast-during-combat',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 101.2 (The Magic Golden Rules)',
    'CR 500.1 (Beginning of Turn)',
    'CR 506.1 (Combat Phase)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Your opponents can't cast spells during combat.",
    'Your opponents can’t cast spells during combat.',
  ],
  rejects: [
    "Your opponents can't cast spells during combat",
    "Each opponent can't cast spells during combat.",
    "Your opponents can't cast spells.",
    "Your opponents can't cast spells during your turn.",
    "Your opponents can't cast creature spells during combat.",
    "Your opponents can't cast spells or activate abilities during combat.",
    "Your opponents can't cast spells during combat on your turn.",
    "You can't cast spells during combat.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/your opponents can['’]t cast spells during combat\./iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.opponents-cant-cast-during-combat';
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'opponentsCantCastSpells', spells: { raw: 'spells' }, during: 'combat' }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.players-cant-cast-more-than-one-noncreature-spell`: "Each player can't cast more than one noncreature spell each turn." (Deafening Silence; CR 101.2: "can't" beats
 * "can"; CR 604.1; CR 601.2: casting a spell). While the permanent has the ability no player (each counted on their own, whoever controls it) can cast a noncreature spell once
 * they have cast one this turn, counting the whole turn. The engine's `castLimitPerTurn` with `notOfTypes: ['creature']` and `max: 1`; with no "noncreature" every spell counts (Rule of Law, Archon of Emeria) and it has no card type. Not read: another subject ("your
 * opponents", "you"), another number or kind ("more than two", "creature spells", "non-Phyrexian"), another time ("each combat"), "or activate abilities", no period.
 */
export const STATIC_PLAYERS_CANT_CAST_MORE_THAN_ONE_NONCREATURE_SPELL = defineRule<IrStatic>({
  id: 'static.players-cant-cast-more-than-one-noncreature-spell',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 101.2 (The Magic Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 601.2 (Casting Spells)',
  ],
  examples: [
    "Each player can't cast more than one noncreature spell each turn.",
    'Each player can’t cast more than one noncreature spell each turn.',
    "Each player can't cast more than one spell each turn.",
    "Each player who has cast a nonartifact spell this turn can't cast additional nonartifact spells.",
  ],
  rejects: [
    "Each player who has cast a nonartifact spell this turn can't cast additional noncreature spells.",
    "Each player who has cast a nonartifact spell this turn can't cast additional spells.",
    "Each player who has cast an artifact spell this turn can't cast additional artifact spells.",
    "Each player can't cast more than one noncreature spell each turn",
    "Each player can't cast more than two noncreature spells each turn.",
    "Each player can't cast more than one creature spell each turn.",
    "Each player can't cast more than one non-Phyrexian spell each turn.",
    "Each opponent can't cast more than one noncreature spell each turn.",
    "Your opponents can't cast more than one noncreature spell each turn.",
    "You can't cast more than one noncreature spell each turn.",
    "Each player can't cast more than one noncreature spell each combat.",
    "Each player can't cast more than one noncreature spell each turn or activate abilities.",
    "Each player can't cast more than one noncreature spell each turn and you draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each player (?:can['’]t cast more than one (noncreature )?spell each turn|who has cast a (nonartifact|noncreature) spell this turn can['’]t cast additional \2 spells)\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    // Ethersworn Canonist (CR 101.2, 601.2): the second wording is the same limit of one spell of that description each turn.
    const excluded = r.value[2] ?? ((r.value[1] ?? '') !== '' ? 'noncreature' : '');
    const not =
      excluded === '' ? null : excluded.toLowerCase() === 'nonartifact' ? 'artifact' : 'creature';
    const id = 'static.players-cant-cast-more-than-one-noncreature-spell';
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'player' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 11 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          not === null
            ? { kind: 'castLimitPerTurn', max: 1 }
            : { kind: 'castLimitPerTurn', notOfTypes: [not], max: 1 },
        ],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.players-cant-cast-spells-of-the-chosen-type`: "Players can't cast spells of the chosen type." (Archon of Valor's Reach; CR 101.2: "can't" beats "can"; CR 604.1; CR 601.2:
 * whether a spell can be cast is decided before its costs are paid; CR 607.2d: "the chosen type" is what the permanent chose as it entered, here a card type, CR 205.2a). While the
 * permanent has the ability no player at all, its controller included, can cast a spell of that card type. The engine's `playersCantCastSpells` of `chosenCardType`; the lowering
 * refuses it, as the engine's validator does, unless the face also chooses a card type as it enters. Not read: another subject ("your opponents", "each opponent", "you"), another
 * description of the spells ("creature spells", "noncreature spells"), another time ("during combat", "during your turn"), "or activate abilities", no period.
 */
export const STATIC_PLAYERS_CANT_CAST_SPELLS_OF_THE_CHOSEN_TYPE = defineRule<IrStatic>({
  id: 'static.players-cant-cast-spells-of-the-chosen-type',
  family: 'static',
  leading: ['players'],
  cites: [
    'CR 101.2 (The Magic Golden Rules)',
    'CR 604.1 (Handling Static Abilities)',
    'CR 601.2 (Casting Spells)',
    'CR 607.2d (Linked Abilities)',
    'CR 205.2a (Card Types)',
  ],
  examples: [
    "Players can't cast spells of the chosen type.",
    'Players can’t cast spells of the chosen type.',
  ],
  rejects: [
    "Players can't cast spells of the chosen type",
    "Players can't cast spells.",
    "Players can't cast creature spells of the chosen type.",
    "Your opponents can't cast spells of the chosen type.",
    "Each opponent can't cast spells of the chosen type.",
    "You can't cast spells of the chosen type.",
    "Players can't cast spells of the chosen type during combat.",
    "Players can't cast spells of the chosen type or activate abilities.",
    "Players can't cast spells of the chosen type and you draw a card.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/players can['’]t cast spells of the chosen type\./iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.players-cant-cast-spells-of-the-chosen-type';
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'player' },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: pos + 7 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'playersCantCastSpells', chosenCardType: true }],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.enchanted-player-cant-cast-more-than-one-spell`: "Enchanted player can't cast more than one spell each turn." (Curse of Exhaustion; CR 101.2: "can't" beats "can"; CR 303.4m:
 * the player an Aura enchants; CR 601.2). While the Aura is attached to a player, that player alone can't cast a spell once they have cast one this turn, counting the whole turn. The
 * engine's `castLimitPerTurn` with `players: 'enchantedPlayer'` and `max: 1`; the lowering refuses a face that is no Aura. Not read: another number or kind ("more than two",
 * "noncreature spell"), another time ("each combat"), "enchanted opponent", "or activate abilities", no period.
 */
export const STATIC_ENCHANTED_PLAYER_CANT_CAST_MORE_THAN_ONE_SPELL = defineRule<IrStatic>({
  id: 'static.enchanted-player-cant-cast-more-than-one-spell',
  family: 'static',
  leading: ['enchanted'],
  cites: ['CR 101.2 (The Magic Golden Rules)', 'CR 303.4m (Auras)', 'CR 601.2 (Casting Spells)'],
  examples: [
    "Enchanted player can't cast more than one spell each turn.",
    'Enchanted player can’t cast more than one spell each turn.',
  ],
  rejects: [
    "Enchanted player can't cast more than one spell each turn",
    "Enchanted player can't cast more than two spells each turn.",
    "Enchanted player can't cast more than one noncreature spell each turn.",
    "Enchanted player can't cast more than one spell each combat.",
    "Enchanted opponent can't cast more than one spell each turn.",
    "Enchanted creature can't cast more than one spell each turn.",
    "Enchanted player can't cast more than one spell each turn or activate abilities.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/enchanted player can['’]t cast more than one spell each turn\./iu)(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.enchanted-player-cant-cast-more-than-one-spell';
    const subject: IrNoun = {
      kind: 'noun',
      det: 'enchantedPlayer',
      filter: { raw: 'enchanted player' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 16 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'castLimitPerTurn', max: 1 }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.opponents-cant-cast-outside-hand`: "Your opponents can't cast spells from anywhere other than their hands." (Drannith Magistrate; CR 101.2: "can't" beats "can";
 * CR 601.2a: a spell is cast from the zone it is in; CR 604.1): while the permanent has the ability no opponent of its controller can cast a spell from the command zone, a
 * graveyard, exile, a library or another player's hand, by any means; lands are played, not cast, and a copy that is not cast is not stopped. The subject is the controller.
 * The engine's `opponentsCantCastSpells` of every spell with `fromOutsideOwnHand`. Not read: another subject, a zone named, a kind of spell, no period.
 */
export const STATIC_OPPONENTS_CANT_CAST_OUTSIDE_HAND = defineRule<IrStatic>({
  id: 'static.opponents-cant-cast-outside-hand',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 101.2 (The Magic Golden Rules)',
    'CR 601.2a (Casting Spells)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: [
    "Your opponents can't cast spells from anywhere other than their hands.",
    'Your opponents can’t cast spells from anywhere other than their hands.',
  ],
  rejects: [
    "Your opponents can't cast spells from anywhere other than their hands",
    "Your opponents can't cast spells from graveyards.",
    "Your opponents can't cast spells from anywhere other than their hands during your turn.",
    "Your opponents can't cast creature spells from anywhere other than their hands.",
    "Players can't cast spells from anywhere other than their hands.",
    "Your opponents can't cast spells from anywhere other than their hands or activate abilities.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /your opponents can['’]t cast spells from anywhere other than their hands\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.opponents-cant-cast-outside-hand';
    const span = { start: pos, end: r.pos };
    const subject: IrNoun = {
      kind: 'noun',
      det: 'you',
      filter: { raw: 'you' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          { kind: 'opponentsCantCastSpells', spells: { raw: 'spells' }, fromOutsideOwnHand: true },
        ],
        span,
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const MELD_STATIC_RULES = [
  STATIC_PLAYERS_CANT_CAST_SPELLS_OF_THE_CHOSEN_TYPE,
  STATIC_PLAYERS_CANT_CAST_MORE_THAN_ONE_NONCREATURE_SPELL,
  STATIC_ENCHANTED_PLAYER_CANT_CAST_MORE_THAN_ONE_SPELL,
  STATIC_OPPONENTS_CANT_CAST_SPELLS,
  STATIC_OPPONENTS_CANT_CAST_DURING_COMBAT,
  STATIC_OPPONENTS_CANT_CAST_OUTSIDE_HAND,
];
