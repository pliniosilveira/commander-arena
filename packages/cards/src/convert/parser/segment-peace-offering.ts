/**
 * The sentences of the Peace Offering deck (issue 112) that are one instruction, kept together by the segmenter (`segment.ts`) so that one rule reads them.
 *
 * - Tempt with Bunnies (CR 101.4, 608.2d): "Then each opponent may draw a card and create a 1/1 white Rabbit creature token. For each opponent who does, you draw a card and you create a 1/1
 *   white Rabbit creature token.": the second sentence counts the opponents the first one asked who accepted (`effect.opponents-may-for-each-who-does`).
 * - Tempt with Discovery (CR 701.23, 101.4): "Each opponent may search their library for a land card and put it onto the battlefield. For each opponent who searches a library this way, search
 *   your library for a land card and put it onto the battlefield. Then each player who searched a library this way shuffles.": the second counts the opponents who searched, the third
 *   shuffles every library searched (`effect.opponents-may-search-for-each-who-searches`).
 * - Selvala, Explorer Returned (CR 701.20a, 608.2c): "Each player reveals the top card of their library. For each nonland card revealed this way, add {G} and you gain 1 life. Then each
 *   player draws a card.": the second counts the cards the first revealed, and the third draws them (`effect.each-player-reveals-mana-life-then-draws`).
 * - Fisher's Talent (CR 701.20a, 608.2c): "Look at the top card of your library. You may reveal it if it's a land card. Create a 1/1 blue Fish creature token if you revealed it this
 *   way.": the second reveals the card the first looked at, and the third reads the reveal (`effect.look-top-may-reveal-create-if-revealed`).
 * - Tempt with Mayhem (CR 101.4, 707.10, 707.10c): "Choose target instant or sorcery spell. Each opponent may copy that spell and may choose new targets for the copy they control. You copy that
 *   spell once plus an additional time for each opponent who copied the spell this way. You may choose new targets for the copies you control.": the second counts the opponents who accepted and the
 *   third copies the spell for them, "that spell" being the target of the first (`effect.tempting-offer-copy-spell`).
 * - Illusionist's Gambit (CR 506.4, 500.8, 508.1c, 508.1d): "Remove all attacking creatures from combat and untap them. After this phase, there is an additional combat phase. Each of those
 *   creatures attacks that combat if able. They can't attack you or planeswalkers you control that combat.": the last two bind the creatures of the first in the combat of the second
 *   (`effect.remove-attackers-attack-again`).
 * - Tempt with Immortality (CR 101.4, 608.2d): "Return a creature card from your graveyard to the battlefield. Each opponent may return a creature card from their graveyard to the
 *   battlefield. For each opponent who does, return a creature card from your graveyard to the battlefield." (`effect.tempting-offer-return`).
 * - Order of Succession (CR 101.4, 613.1b): "Choose left or right. Starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player
 *   in that direction. Each player gains control of the creature they chose." (`effect.each-player-chooses-next-players-creature`).
 */

/** Two sentences that are one instruction. */
export const PEACE_OFFERING_PAIR_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:then )?each opponent may draw [^.]*\.$/i,
    /^for each opponent who does, you draw [^.]*\.$/i,
  ],
  // Tempt with Glory (`effect.tempting-offer-counters`, CR 101.4): the second sentence counts the opponents who accepted the offer of counters.
  [/^each opponent may put [^.]*\.$/i, /^for each opponent who does, put [^.]*\.$/i],
  // Step Between Worlds (`effect.each-player-may-shuffle-hand-graveyard-draws`, CR 101.4): the second sentence draws for the players who accepted the offer of the first.
  [
    /^each player may shuffle their hand and graveyard into their library\.$/i,
    /^each player who does draws [^.]*\.$/i,
  ],
  [
    /^up to one target opponent may also copy that spell\.$/i,
    /^they may choose new targets for that copy\.?$/i,
  ],
  // Breath of Fury (`effect.sacrifice-it-reattach`, CR 701.3): the second sentence happens only when the first did.
  [
    /sacrifice it and attach ~ to a creature you control\.$/i,
    /^if you do, untap all creatures you control and after this phase, there is an additional combat phase\.$/i,
  ],
  // Dance of the Dead (`effect.that-player-may-pay-untap`, CR 118.3): the second sentence happens when the first was paid.
  [/that player may pay [^.]*\.$/i, /^if the player does, untap that creature\.$/i],
  // Akiri, Fearless Voyager (`effect.unattach-then-protect`, CR 701.3d): the second sentence reads what the first took off.
  [
    /(?:^|: )you may unattach an equipment from a creature you control\.$/i,
    /^if you do, tap that creature and it gains indestructible until end of turn\.$/i,
  ],
  // Xander's Pact (`effect.may-cast-spells-among-pay-life`).
  [
    /^you may cast spells from among those cards this turn\.$/i,
    /^if you cast a spell this way, pay life equal to that spell['’]s mana value rather than pay its mana cost\.$/i,
  ],
];

/** Three sentences that are one instruction. */
export const PEACE_OFFERING_TRIPLE_JOINS: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  // Audacious Swap (`effect.owner-shuffles-exiles-top-land-else-cast`).
  [
    /^the owner of [^.]* shuffles it into their library, then exiles the top card of their library\.$/i,
    /^if it['’]s a land card, they put it onto the battlefield\.$/i,
    /^otherwise, they may cast it without paying its mana cost\.$/i,
  ],
  [
    /^each opponent may search their library for [^.]*\.$/i,
    /^for each opponent who searches a library this way, search your library for [^.]*\.$/i,
    /^then each player who searched a library this way shuffles\.$/i,
  ],
  [
    /^each player reveals the top card of their library\.$/i,
    /^for each nonland card revealed this way, add (?:\{[wubrgc]\})+ and you gain \d+ life\.$/i,
    /^then each player draws a card\.$/i,
  ],
  // Exterminator Magmarch (`effect.choose-one-copy-spell-targets-chosen`): the choice (the body of a trigger with an intervening "if"), the copy and what the copy targets.
  [
    /^choose one of those permanents\.$/i,
    /^copy that spell\.$/i,
    /^the copy targets the chosen permanent\.$/i,
  ],
  // Radiant Performer (`effect.copy-spell-or-ability-for-each-other-target`): the choice, the copies and what each copy targets.
  [
    /^choose target spell or ability that targets only a single permanent or player\.$/i,
    /^copy that spell or ability for each other permanent or player the spell or ability could target\.$/i,
    /^each copy targets a different one of those permanents and players\.$/i,
  ],
  // The War in Heaven (`effect.choose-targets-return-with-counter-artifacts`).
  [
    /^choose up to \w+ target creature cards with total mana value \d+ or less in your graveyard\.$/i,
    /^return each of them to the battlefield with an? [a-z]+ counter on it\.$/i,
    /^they['’]re artifacts in addition to their other types\.$/i,
  ],
  // Tempt with Immortality (`effect.tempting-offer-return`).
  [
    /^return a creature card from your graveyard to the battlefield\.$/i,
    /^each opponent may return a creature card from their graveyard to the battlefield\.$/i,
    /^for each opponent who does, return a creature card from your graveyard to the battlefield\.$/i,
  ],
  // Order of Succession (`effect.each-player-chooses-next-players-creature`).
  [
    /^choose left or right\.$/i,
    /^starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player in that direction\.$/i,
    /^each player gains control of the creature they chose\.$/i,
  ],
  // Fisher's Talent (`effect.look-top-may-reveal-create-if-revealed`).
  [
    /^look at the top card of your library\.$/i,
    /^you may reveal it if it['’]s an? [^.,]* card\.$/i,
    /^create [^.]* if you revealed it this way\.$/i,
  ],
];

/** Four sentences that are one instruction. */
export const PEACE_OFFERING_QUAD_JOINS: readonly (readonly [RegExp, RegExp, RegExp, RegExp])[] = [
  [
    /^remove all attacking creatures from combat and untap them\.$/i,
    /^after this phase, there is an additional combat phase\.$/i,
    /^each of those creatures attacks that combat if able\.$/i,
    /^they can['’]t attack you or planeswalkers you control that combat\.$/i,
  ],
  [
    /^choose target instant or sorcery spell\.$/i,
    /^each opponent may copy that spell and may choose new targets for the copy they control\.$/i,
    /^you copy that spell once plus an additional time for each opponent who copied the spell this way\.$/i,
    /^you may choose new targets for the copies you control\.$/i,
  ],
];
