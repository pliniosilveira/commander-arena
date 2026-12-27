/**
 * The count of a kicker that may be paid more than once (stage P17, the engine's `Amount`
 * `timesKicked`, D-110): "for each time it was kicked" (CR 702.33c, 702.33d). It follows a
 * quantity of one like `amount.for-each` does ("Draw a card for each time ~ was kicked."), so the
 * quantity is the count; the effect rules that take a counted amount take this one too.
 */
import { type Parser, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

// Batroc the Leaper (CR 109.1): a creature the text names by a person's pronoun, "he" or "she", is the same object "it" says.
const TIMES_KICKED = /for each time (it|he|she|~) was kicked(?![\p{L}\p{N}])/iu;
const NUMBER_OF_TIMES_KICKED = /the number of times (it|he|she|~) was kicked(?![\p{L}\p{N}])/iu;

/**
 * "the number of times ~ was kicked", read after "where X is" and "equal to" (`amount/value.ts`; Marshal's Anthem, CR 702.33c, 107.3c): the engine's `timesKicked`, the kicks of the
 * spell that is resolving or the permanent the ability is on. As for "for each time", the lowering decides which object "it" is. Not read: "the number of times that creature was
 * kicked", "the number of times it was cast", "the number of times".
 */
export const TIMES_KICKED_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const r = pattern(NUMBER_OF_TIMES_KICKED)(ctx, pos);
  if (!r.ok) return r;
  const who = r.value[1] === '~' ? ('self' as const) : ('it' as const);
  return {
    ok: true,
    value: { kind: 'timesKicked', who, span: { start: pos, end: r.pos } },
    pos: r.pos,
  };
};

/**
 * `amount.times-kicked`: "for each time it was kicked" and "for each time ~ was kicked" (a card's
 * own name, or "this spell" before normalization, is `~`). The engine counts how many times the
 * spell that is resolving, or the permanent the ability is on, was kicked (CR 702.33c: a spell
 * kicked once with Kicker counts 1, an unkicked one 0), also once it has left the battlefield (CR
 * 113.7a). Which object "it" is, is decided by the lowering, as for the condition "it was kicked":
 * the source only where the ability is about the source itself. "For each time" any other thing
 * happened, and a kicker that names its cost ("was kicked with its first kicker", CR 702.33f), are
 * not read.
 */
export const AMOUNT_TIMES_KICKED = defineRule<IrAmount>({
  id: 'amount.times-kicked',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 702.33c (Kicker)', 'CR 702.33d (Kicker)', 'CR 113.7a (Abilities)'],
  examples: [
    'for each time it was kicked',
    'for each time ~ was kicked',
    'For each time it was kicked',
    'for each time he was kicked',
    'for each time she was kicked',
  ],
  rejects: [
    'for each time',
    'for each time it was',
    'for each time it was cast',
    'for each time that creature was kicked',
    'for each time you were kicked',
    'for each time it was kicked.',
    'for each creature you control',
    'each time it was kicked',
    'for each time it was kickedx',
  ],
  parse: (ctx, pos) => {
    const r = pattern(TIMES_KICKED)(ctx, pos);
    if (!r.ok) return r;
    const who = r.value[1] === '~' ? ('self' as const) : ('it' as const);
    return {
      ok: true,
      value: { kind: 'timesKicked', who, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * The amounts a count of "for each" may be: objects counted, the times a spell was kicked, and (stage P28, D-131) the
 * counters on an object, the opponents who have more of something than you and what an earlier instruction of the
 * same text did ("for each creature sacrificed this way").
 */
export const FOR_EACH_AMOUNTS = [
  'amount.for-each',
  // Exit from Exile deck (Journey to the Lost City): the creature cards the exile before it exiled.
  'amount.for-each-creature-card-among-those-cards',
  'amount.for-each-counter',
  // Chromatic Orrery (CR 105.2): the colors among the permanents a group names.
  'amount.for-each-color',
  // Moira Brown, Guide Author (CR 122.1): the counters of one kind among the permanents a group names.
  'amount.for-each-counter-among',
  // Otharri, Suns' Glory (CR 122.1): the experience counters the controller has.
  'amount.for-each-experience-counter',
  // Mariposa Military Base (CR 122.1i, 728.1): the rad counters the controller has.
  'amount.for-each-rad-counter',
  'amount.for-each-counter-kind',
  'amount.for-each-opponent',
  // Rite of Ascension, Own the Day (CR 508.1b, 508.6): the opponents the controller attacked this turn.
  'amount.for-each-opponent-attacked',
  'amount.for-each-this-way',
  'amount.times-kicked',
  // Stage P34 (D-152): the cards an earlier instruction exiled that are still exiled.
  'amount.for-each-still-exiled',
  // Stage P39 (D-184): the mana spent to cast the spell, in all or from sources of a card type.
  'amount.for-each-mana-spent',
  // Stage P68 (D-230): the nontoken creatures of the controller that an earlier destroy destroyed.
  'amount.for-each-own-nontoken-destroyed',
  // Ahoy Mateys deck, group 5 (Blood Money): the nontoken creatures of any player that an earlier destroy destroyed.
  'amount.for-each-nontoken-destroyed',
  // Shellshock (CR 120.3): the creatures an earlier damage instruction dealt damage to.
  'amount.for-each-dealt-damage-this-way',
  // Blood Tyrant (CR 119.3): the life the `loseLife` instructions before it made players lose.
  'amount.for-each-life-lost-this-way',
  // Cradle of Vitality (CR 119.9, 603.2): the life of the gain the trigger is about.
  'amount.for-each-life-gained-event',
  // Feather deck group 1 (D-450): the cards the controller has drawn this turn.
  'amount.for-each-card-drawn',
  // Living Laser (CR 701.9a): the cards the controller has discarded this turn.
  'amount.for-each-card-discarded',
  // Excess (CR 510.2): the creatures the controller controlled as they dealt combat damage to a player this turn.
  'amount.for-each-creature-dealt-combat-damage',
  // Issue 145 (Aetherflux Reservoir): the spells the controller has cast this turn.
  'amount.for-each-spell-cast',
  'amount.for-each-spell-color',
  // Ahoy Mateys deck, group 1 (Malcolm): the opponents a group of sources dealt damage to in one event.
  'amount.for-each-opponent-dealt-damage',
  // She-Hulk, Wallbreaker (CR 509.1h): the creatures blocking the attacker the trigger is about.
  'amount.for-each-creature-blocking-it',
  // Scions & Spellcraft deck, group A: the players who lost life, or were dealt combat damage by a source, this turn.
  'amount.for-each-player-who',
  // Rose, Cutthroat Raider (CR 508.6): the opponents the controller attacked this turn.
  'amount.for-each-opponent-you-attacked',
  // Arterial Alchemy (CR 102.2): "for each opponent you have", the opponents still in the game.
  'amount.for-each-opponent-you-have',
  // Aclazotz, Deepest Betrayal (CR 101.3): the opponents an instruction before it could not be followed by.
  'amount.for-each-opponent-who-cant',
  // Counter Blitz deck, group C: the opponents who control a permanent of a kind.
  'amount.for-each-opponent-who-controls',
  // Sudden Salvation: the opponents who control one of the permanents an earlier return put onto the battlefield.
  'amount.for-each-opponent-who-controls-those',
  // Corrupted (Wurmquake, Glissa's Retriever): the opponents with three or more poison counters.
  'amount.for-each-opponent-with-poison',
  // Bandit's Talent: the opponents with one or fewer cards in hand.
  'amount.for-each-opponent-with-cards-in-hand',
  // Blame Game deck, counting group: the opponents with a count of cards drawn or lands entered this turn.
  'amount.for-each-opponent-with-count',
  // Blame Game deck, counting group (Anya, Merciless Angel): the opponents below half the starting life total.
  'amount.for-each-opponent-below-half-life',
  // Corrupting Influence deck, group 1 (CR 122.1): the poison counters the opponents have, or the controller of each creature affected has.
  'amount.for-each-opponents-poison',
  'amount.for-each-its-controller-poison',
  // Lock and Load (issue 121): the other instants and sorceries the controller has cast this turn.
  'amount.for-each-other-spell-cast',
  // D-654 (Hateful Eidolon): the Auras the controller controlled that were attached to the creature that died.
  'amount.for-each-aura-attached',
  // Oona, Queen of the Fae (issue 138): the cards of the chosen color an earlier exile exiled.
  'amount.for-each-chosen-color-exiled',
  // Pako, Arcane Retriever (CR 608.2c): the cards of an earlier exile that are not of a card type.
  'amount.for-each-non-type-card-exiled',
  // Vault 21: House Gambit (CR 202.3): the cards revealed this way that share a mana value with another.
  'amount.for-each-card-sharing-mana-value',
  // Lorehold Spirit deck group 2 (issue 86): the votes for one option of the vote the text made.
  'amount.for-each-vote',
  // CR 700.4: the creatures that died this turn (history, read from the turn log).
  'amount.for-each-died',
  // Neheb, the Eternal (CR 119.3): "for each 1 life your opponents have lost this turn".
  'amount.for-each-opponents-life-lost',
  // Anowon, the Ruin Thief (CR 120.3, 603.2c): "for each 1 damage dealt to them", the damage of the combat damage event of the trigger.
  'amount.for-each-damage-dealt-to-them',
  // Celeborn the Wise (CR 701.22): the cards looked at by the scry that caused the trigger.
  'amount.for-each-scried',
  // Issue 81 (Occult Epiphany): the different card types among the cards an earlier discard discarded.
  'amount.for-each-card-type-discarded',
  // CR 702.143c-d (Niko Defies Destiny): the foretold cards the controller owns in exile.
  'amount.for-each-foretold',
  // CR 205.2a: the card types among the cards of a graveyard.
  'amount.for-each-card-type',
  // CR 205.2a, 603.2c: the card types among the cards of a batch trigger ("those cards").
  'amount.for-each-card-type-among-those-cards',
  // Eris, Roar of the Storm (issue 121, CR 202.3): the distinct mana values among the cards of a zone.
  'amount.for-each-different-mana-value',
  // Valiant Changeling (CR 205.3m): the distinct creature types among the permanents of a group.
  'amount.for-each-creature-type',
  // Domain (CR 205.3i): the basic land types among the lands of a group.
  'amount.for-each-basic-land-type',
  // Golden Ratio (CR 208.1): the distinct powers among the permanents of a group.
  'amount.for-each-different-power',
  // Issue 144 (Glimpse the Impossible): the cards the instruction before it put into the controller's graveyard.
  'amount.for-each-card-put-into-your-graveyard',
  // CR 700.8: the creatures in the controller's party.
  'amount.for-each-party-creature',
  // Jyoti, Moag Ancient (CR 903.8): the times the controller cast their commander from the command zone this game.
  'amount.for-each-commander-cast',
  // Kaima, the Fractured Calm (CR 701.15a): the creatures an earlier goad goaded.
  'amount.for-each-goaded-this-way',
] as const;
