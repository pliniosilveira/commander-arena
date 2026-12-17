/**
 * Shared helpers for the AI tests: small decks built from the real engine fixtures, a seeded
 * deck-mix generator, and a driver that applies agent answers one step at a time so tests can
 * inspect the real state after every action.
 */
import {
  type Action,
  applyAction,
  type CardDefinition,
  createGame,
  type DamageRecipient,
  type DeckConfig,
  deckOf,
  FIXTURE_CARDS,
  type GameConfig,
  type GameEvent,
  type GameState,
  type GameView,
  getView,
  type PendingDecision,
  SYNTHETIC_CARDS,
  validateCard,
} from '@commander-arena/engine';
import type { Agent, DecideContext } from '../src/index';

export const COMMANDERS = ['Isamaru, Hound of Konda', 'Yargle, Glutton of Urborg'] as const;

/**
 * SYNTHETIC cards with triggered abilities, sacrifice effects and tokens (M5). They give the games
 * the decisions those need: choosePermanent, orderTriggers and confirmOptional. The Food and Clue
 * cards are not here (they have their own 'food' style, FOOD_CARD_NAMES): adding them would change
 * the pools, and so the seeded games, of every older test.
 */
export const TRIGGER_CARD_NAMES = [
  'SYNTHETIC Sacrifice Dragon',
  'SYNTHETIC Dies Treasure Creature',
  'SYNTHETIC Enters Draw Creature',
  'SYNTHETIC May Draw Creature',
  'SYNTHETIC Landfall Tokenmaker',
  'SYNTHETIC Make Treasures',
  'SYNTHETIC Edict',
  'SYNTHETIC Land Edict',
  'SYNTHETIC Fleeting Spirit',
  'SYNTHETIC Sacrifice Lifegainer',
  'SYNTHETIC Sacrifice Reader',
  'SYNTHETIC Creature Sacrifice Watcher',
  'SYNTHETIC Mourner',
  'SYNTHETIC Welcome Committee',
  'SYNTHETIC Dragon Roost',
  'SYNTHETIC Spite Watcher',
  'SYNTHETIC Upkeep Reader',
  'SYNTHETIC Each Upkeep Lifegainer',
  'SYNTHETIC End Step Reader',
  'SYNTHETIC Banner Bearer',
  'SYNTHETIC Spell Watcher',
  'SYNTHETIC Tap Watcher',
] as const;

/**
 * SYNTHETIC cards with flash, hexproof and shroud (CR 702.8, 702.11, 702.18) and a two-target
 * spell, with the real removal and burn that aims at them. Used by the 'keywords' deck style.
 */
export const KEYWORD_TARGET_NAMES = [
  'SYNTHETIC Flash Bear',
  'SYNTHETIC Flash Trinket',
  'SYNTHETIC Hexproof Bear',
  'SYNTHETIC Shroud Bear',
  'SYNTHETIC Flash Hexproof Wisp',
  'SYNTHETIC Twin Bolt',
] as const;

/**
 * SYNTHETIC mana and land cards (the mana and lands slice): a choice of two colors, pain lands (a
 * mana ability with damage), a Signet (a mana ability with a mana cost), lands that enter tapped
 * unless a condition holds, shock lands (a payment asked as the land enters), "no maximum hand
 * size". They give the games the `confirmOptional` of a shock land and the manual-pay paths.
 */
export const MANA_LAND_NAMES = [
  'SYNTHETIC Dual Land',
  'SYNTHETIC Tri Land',
  'SYNTHETIC Pain Land',
  'SYNTHETIC Gain Land',
  'SYNTHETIC Drain Land',
  'SYNTHETIC Basic Check Land',
  'SYNTHETIC Other Lands Land',
  'SYNTHETIC Crowd Land',
  'SYNTHETIC Shock Land',
] as const;
export const MANA_SPELL_NAMES = [
  'SYNTHETIC Signet',
  'SYNTHETIC Green Signet',
  'SYNTHETIC Shock Rock',
  'SYNTHETIC Reading Hat',
  'SYNTHETIC Land Recall',
] as const;

/**
 * SYNTHETIC library-search and discard cards: one or two basic lands onto the battlefield or into
 * the hand, a subtype search, a creature tutor with a reveal, searches with and without a shuffle,
 * a graveyard search, a trigger that searches, looting and discard spells. They give the games
 * the `chooseCards` decision for a search and for a discard, by either player.
 */
export const SEARCH_CARD_NAMES = [
  'SYNTHETIC Land Fetch',
  'SYNTHETIC Twin Land Fetch',
  'SYNTHETIC Forest Fetch',
  'SYNTHETIC Creature Tutor',
  'SYNTHETIC Quiet Land Search',
  'SYNTHETIC Graveyard Search',
  'SYNTHETIC Triple Fetch',
  'SYNTHETIC Scout Creature',
  'SYNTHETIC Loot',
  'SYNTHETIC Discard Three',
  'SYNTHETIC Each Player Discards',
  'SYNTHETIC Opponent Discards Two',
] as const;

const LAND_CANDIDATES = [
  'Plains',
  'Island',
  'Swamp',
  'Mountain',
  'Forest',
  'Command Tower',
  'SYNTHETIC Tapped Land',
  'SYNTHETIC Treasure Land',
  ...MANA_LAND_NAMES,
] as const;

const SPELL_CANDIDATES = [
  'Lightning Bolt',
  'Murder',
  'Unsummon',
  'Counterspell',
  'Divination',
  "Angel's Mercy",
  'Grizzly Bears',
  'Llanowar Elves',
  'Sol Ring',
  'SYNTHETIC Draw Three Gain Five',
  'SYNTHETIC Bolt Two',
  'SYNTHETIC Opponent Discards Two',
  'SYNTHETIC Wrath',
  'SYNTHETIC Pinger',
  'SYNTHETIC Flying Lifelinker',
  'SYNTHETIC Welcome Gain Three',
  ...TRIGGER_CARD_NAMES,
  ...MANA_SPELL_NAMES,
] as const;

/**
 * Only cards the engine fully supports go into test decks (an unsupported card reaching the
 * interpreter is an engine bug by SPEC 17.2 A7, not something agents should be fed). The
 * candidate lists name every card we would like; `validateCard` drops those not yet supported, so
 * the pool grows by itself as the engine gains features.
 */
const supported = (names: readonly string[]) =>
  names.filter((name) => validateCard(deckOf([[name, 1]])[0] as CardDefinition).length === 0);
export const LANDS = supported(LAND_CANDIDATES);
export const SPELLS = supported(SPELL_CANDIDATES);
/** Basic lands and the mana lands, every mana land twice: games full of the new land decisions. */
export const MANA_LANDS = [
  ...supported(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']),
  ...supported(MANA_LAND_NAMES),
  ...supported(MANA_LAND_NAMES),
];
/** The Signets, the shock artifact and the hat, with ordinary spells to spend the mana on. */
export const MANA_SPELLS = [
  ...supported(MANA_SPELL_NAMES),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Divination', 'Grizzly Bears', 'Sol Ring']),
];
/** The supported trigger, sacrifice and token cards, with a few ordinary spells for variety. */
export const TRIGGER_SPELLS = [
  ...supported(TRIGGER_CARD_NAMES),
  ...supported(['Lightning Bolt', 'Murder', 'Sol Ring', 'Grizzly Bears']),
];

/**
 * The search and discard cards twice, with a landfall engine, creatures to find and ordinary
 * spells: searches find cards, lands enter and trigger, hands run low enough for discards to take
 * the whole hand.
 */
export const SEARCH_SPELLS = [
  ...supported(SEARCH_CARD_NAMES),
  ...supported(SEARCH_CARD_NAMES),
  ...supported([
    'SYNTHETIC Landfall Tokenmaker',
    'Grizzly Bears',
    'Llanowar Elves',
    'Lightning Bolt',
    'Murder',
    'Divination',
    'Sol Ring',
  ]),
];

/** Basic lands only, so that every land search has cards to find. */
export const BASIC_LANDS = supported(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);

/**
 * SYNTHETIC cards with activated abilities and Cycling (slice S3): pumps (with and without a target,
 * with a mana cost and with {T}), a sacrifice outlet, a Snack ({2}, {T}, sacrifice itself), life and
 * counter costs, a sorcery-speed ability and cards that cycle from the hand. They give the games
 * the `activate` option, the targets decision of an ability, the sacrifice question of a cost and
 * "until end of turn" effects. Used by the 'activated' deck style.
 */
export const ACTIVATED_CARD_NAMES = [
  'SYNTHETIC Pump Bear',
  'SYNTHETIC Firebreather',
  'SYNTHETIC Coach',
  'SYNTHETIC Altar',
  'SYNTHETIC Snack',
  'SYNTHETIC Life Tap',
  'SYNTHETIC Charge Battery',
  'SYNTHETIC Slow Scholar',
  'SYNTHETIC Cycling Bear',
  'SYNTHETIC Life Cycler',
  'SYNTHETIC Pinger',
  'SYNTHETIC Shrink',
] as const;
export const ACTIVATED_LAND_NAMES = ['SYNTHETIC Cycling Land'] as const;

/**
 * The activated-ability cards (every one twice, so each cost kind shows up in a small deck) with
 * creatures to sacrifice and some removal and mana.
 */
export const ACTIVATED_SPELLS = [
  ...supported(ACTIVATED_CARD_NAMES),
  ...supported(ACTIVATED_CARD_NAMES),
  // The cards whose paths are rarer: the outlet (a sacrifice to choose), targeted abilities.
  ...supported([
    'SYNTHETIC Altar',
    'SYNTHETIC Altar',
    'SYNTHETIC Altar',
    'SYNTHETIC Pinger',
    'SYNTHETIC Pinger',
    'SYNTHETIC Coach',
    'SYNTHETIC Coach',
    'SYNTHETIC Slow Scholar',
  ]),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Sol Ring']),
  // Instant-speed removal, so that abilities are sometimes answered while they wait on the stack.
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];
/** Basic lands, and the land that cycles four times as often so it is often held in hand. */
export const ACTIVATED_LANDS = [
  ...supported(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']),
  ...supported(ACTIVATED_LAND_NAMES),
  ...supported(ACTIVATED_LAND_NAMES),
  ...supported(ACTIVATED_LAND_NAMES),
  ...supported(ACTIVATED_LAND_NAMES),
];

/**
 * SYNTHETIC Auras, Equipment and static-ability permanents (slice S4a): Auras that give +N/+N or a
 * keyword (one that hurts, one only for lands, one only for the caster's creatures), Equipment with
 * mana and life costs, an Anthem, a lord and a Banner that shrinks the opponent's creatures. They
 * give the games Aura casts (with a target decision), equip activations, moves of an Equipment,
 * Auras that fall off or fizzle, and the layers' bonuses in combat. Used by the 'attachments' style.
 */
export const ATTACHMENT_CARD_NAMES = [
  'SYNTHETIC Might Aura',
  'SYNTHETIC Wings Aura',
  'SYNTHETIC Loyal Aura',
  'SYNTHETIC Curse Aura',
  'SYNTHETIC Shield Land Aura',
  'SYNTHETIC Hex Aura',
  'SYNTHETIC Blade',
  'SYNTHETIC Cloak',
  'SYNTHETIC Wing Boots',
  'SYNTHETIC Blood Blade',
  'SYNTHETIC Anthem',
  'SYNTHETIC Standard Bearer',
  'SYNTHETIC Plague Banner',
  // "Enchant permanent" Auras whose statics name the host's type: they can land on a land or on a
  // creature and give something only to the right kind of host.
  'SYNTHETIC Growth Aura',
  'SYNTHETIC Land Ward Aura',
  'SYNTHETIC Legend Aura',
] as const;

/**
 * The attachment cards twice, with creatures to carry them and removal that kills or bounces the
 * carrier (so Auras fall off and Equipment is left behind), and some mana.
 */
export const ATTACHMENT_SPELLS = [
  ...supported(ATTACHMENT_CARD_NAMES),
  ...supported(ATTACHMENT_CARD_NAMES),
  ...supported([
    'Grizzly Bears',
    'Grizzly Bears',
    'Llanowar Elves',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Flier 1/1',
    'SYNTHETIC Pump Bear',
    'SYNTHETIC Hexproof Bear',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Lightning Bolt', 'Murder', 'Unsummon']),
];

/**
 * SYNTHETIC kicker, flashback and conditional-effect cards (Kicker CR 702.33, Flashback CR 702.34,
 * `conditional` CR 608.2c): kicker creatures and spells with mana and life costs, spells that do
 * more when kicked, flashback instants and sorceries (one with a target, one that is also kicked)
 * and a conditional on the board. They give the games the kicker question, kicked and unkicked
 * casts, casts from the graveyard and spells exiled instead of going to the graveyard. Used by the
 * 'kicker' deck style.
 */
export const KICKER_CARD_NAMES = [
  'SYNTHETIC Kicker Bear',
  'SYNTHETIC Kicker Seer',
  'SYNTHETIC Kicker Bolt',
  'SYNTHETIC Kicker Gain',
  'SYNTHETIC Life Kicker',
  'SYNTHETIC Double Kicker',
  'SYNTHETIC Rally Cry',
  'SYNTHETIC Flash Slay',
  'SYNTHETIC Flash Study',
  'SYNTHETIC Flash Gain',
  'SYNTHETIC Kick Flash',
  // "When this enters, if it was kicked": no trigger at all when unkicked (CR 603.4).
  'SYNTHETIC Kicker Warden',
] as const;

/**
 * SYNTHETIC cards with the named alternative costs (D-117, D-121): Overload (CR 702.96), Evoke (CR 702.74) and
 * Dash (CR 702.109). Overload spells that hit the opponent's creatures or permanents (one that also hits the
 * caster's own, one whose overload is cheap when a commander is on the battlefield), evoke creatures with an
 * enters, a targeted enters, a dies and a leaves ability, and dash creatures (one with an enters ability).
 * They give the games a choice among the options of one card, delayed triggers, haste and sacrifices. Used by
 * the 'altCosts' deck style and kept out of every other pool.
 */
export const ALT_COST_NAMES = [
  'SYNTHETIC Overload Bolt',
  'SYNTHETIC Overload Bounce',
  'SYNTHETIC Overload Sap',
  'SYNTHETIC Overload Ping',
  'SYNTHETIC Overload Gated',
  'SYNTHETIC Overload Toll',
  'SYNTHETIC Evoke Drifter',
  'SYNTHETIC Evoke Reaper',
  'SYNTHETIC Evoke Martyr',
  'SYNTHETIC Evoke Wisp',
  'SYNTHETIC Dash Raider',
  'SYNTHETIC Dash Scout',
  'SYNTHETIC Spectacle Raider',
  'SYNTHETIC Spectacle Insight',
  'SYNTHETIC Drain Pulse',
  'SYNTHETIC Escape Wraith',
  'SYNTHETIC Escape Brute',
  'SYNTHETIC Escape Titan',
  'SYNTHETIC Escape Pulse',
  'SYNTHETIC Unearth Gnoll',
  'SYNTHETIC Unearth Shade',
  'SYNTHETIC Grave Scour',
] as const;

/**
 * SYNTHETIC cards of the play rules of D-125: extra land drops (CR 305.2), the top card of the library, the
 * attack tax and the optional untap. Used by the 'playRules' deck style and kept out of every other pool.
 */
export const PLAY_RULE_NAMES = [
  'SYNTHETIC Wandering Path',
  'SYNTHETIC Wandering Scout',
  'SYNTHETIC Twin Path',
  'SYNTHETIC Shared Path',
  'SYNTHETIC Seer Lens',
  'SYNTHETIC Seer Scout',
  'SYNTHETIC Tax Gate',
  'SYNTHETIC Tax Toll',
  'SYNTHETIC Tax Warden',
  'SYNTHETIC Tax Rune',
  'SYNTHETIC Tax Aegis',
  'SYNTHETIC Tax Blood',
  'SYNTHETIC Drowsy Giant',
  'SYNTHETIC Drowsy Rod',
  'SYNTHETIC Drowsy Sleeper',
] as const;

/**
 * SYNTHETIC cards of Echo (CR 702.30), Cumulative upkeep (CR 702.24) and the monarch (CR 725), D-127. Used by the
 * 'upkeep' deck style and kept out of every other pool.
 */
export const UPKEEP_NAMES = [
  'SYNTHETIC Echo Hound',
  'SYNTHETIC Echo Giant',
  'SYNTHETIC Echo Twins',
  'SYNTHETIC Echo Relic',
  'SYNTHETIC Aging Wall',
  'SYNTHETIC Aging Bloodline',
  'SYNTHETIC Aging Scholar',
  'SYNTHETIC Aging Twins',
  'SYNTHETIC Aging Garden',
  'SYNTHETIC Court Herald',
  'SYNTHETIC Throne Hall',
  'SYNTHETIC Crown Claim',
  'SYNTHETIC Crown Flash',
] as const;

/** The upkeep cards three times each, with bodies to attack and block with, and cheap removal and bounce. */
export const UPKEEP_SPELLS = [
  ...supported(UPKEEP_NAMES),
  ...supported(UPKEEP_NAMES),
  ...supported(UPKEEP_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC cards of Miracle (CR 702.94, D-274): miracle costs with and without {X}, a target, a permanent, and cards that draw
 * (several cards, the opponent's). Used by the 'miracle' deck style and kept out of every other pool.
 */
export const MIRACLE_NAMES = [
  'SYNTHETIC Miracle Host',
  'SYNTHETIC Miracle Bolt',
  'SYNTHETIC Miracle Beast',
  'SYNTHETIC Careful Digging',
  'SYNTHETIC Twin Draw',
  'SYNTHETIC Generous Gift',
] as const;

/** The Miracle cards three times each (a miracle card must come as the first draw of a turn), with bodies and removal. */
export const MIRACLE_SPELLS = [
  ...supported(MIRACLE_NAMES),
  ...supported(MIRACLE_NAMES),
  ...supported(MIRACLE_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC cards of delayed triggers (CR 603.7), Suspend (CR 702.62), Madness (CR 702.35) and Foretell (CR 702.143),
 * D-128. Used by the 'later' deck style and kept out of every other pool.
 */
export const LATER_NAMES = [
  'SYNTHETIC Delayed Insight',
  'SYNTHETIC Delayed Windfall',
  'SYNTHETIC Delayed Tithe',
  'SYNTHETIC Delayed Drain',
  'SYNTHETIC Suspend Bear',
  'SYNTHETIC Suspend Bolt',
  'SYNTHETIC Suspend Scrap',
  'SYNTHETIC Suspend Insight',
  'SYNTHETIC Suspend Relic',
  'SYNTHETIC Suspend Flash Giant',
  'SYNTHETIC Suspend Commander',
  'SYNTHETIC Madness Fiend',
  'SYNTHETIC Madness Bolt',
  'SYNTHETIC Madness Cycler',
  'SYNTHETIC Madness Commander',
  'SYNTHETIC Mind Rot',
  'SYNTHETIC Mind Nibble',
  'SYNTHETIC Rummage Spell',
  'SYNTHETIC Foretell Bolt',
  'SYNTHETIC Foretell Insight',
  'SYNTHETIC Foretell Giant',
  'SYNTHETIC Foretell Commander',
] as const;

/**
 * SYNTHETIC cards that copy a spell (CR 707.10), Storm (CR 702.40) and Replicate (CR 702.56), D-129. Used by the 'copies' deck style and kept
 * out of every other pool.
 */
export const COPY_NAMES = [
  'SYNTHETIC Twin Spell',
  'SYNTHETIC Exact Twin',
  'SYNTHETIC Twin Then Draw',
  'SYNTHETIC Echo Chamber',
  'SYNTHETIC Echo Mirror',
  'SYNTHETIC Mirror Engine',
  'SYNTHETIC Copy Bolt',
  'SYNTHETIC Split Bolt',
  'SYNTHETIC Storm Bolt',
  'SYNTHETIC Storm Drain',
  'SYNTHETIC Storm X Drain',
  'SYNTHETIC Storm Kick Bolt',
  'SYNTHETIC Double Storm',
  'SYNTHETIC Storm Beast',
  'SYNTHETIC Storm Charm',
  'SYNTHETIC Replicate Bolt',
  'SYNTHETIC Replicate Drain',
  'SYNTHETIC Replicate Imp',
  'SYNTHETIC Replicate Kick Bolt',
  'SYNTHETIC Replicate X Burn',
] as const;

/**
 * The copy cards five times each (the games are short), with bodies to attack and block with, cheap removal and the cheap spells that
 * raise the storm count.
 */
export const COPY_SPELLS = [
  ...supported(COPY_NAMES),
  ...supported(COPY_NAMES),
  ...supported(COPY_NAMES),
  ...supported(COPY_NAMES),
  ...supported(COPY_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt', 'Murder', 'Unsummon']),
  // The counterspells answer the copies on the stack, the permanents with Storm become tokens when copied.
  ...supported(['Counterspell', 'Counterspell', 'Counterspell']),
  ...supported([
    'SYNTHETIC Storm Beast',
    'SYNTHETIC Storm Beast',
    'SYNTHETIC Storm Beast',
    'SYNTHETIC Storm Beast',
    'SYNTHETIC Double Storm',
  ]),
];

/**
 * SYNTHETIC cards of the amounts slice (D-131): counted amounts that read the game, "where X is" text, tokens that
 * enter tapped, several players in one selector, each player sacrifices, mill, one-sided damage and the conditions
 * about players. Used by the 'amounts' deck style and kept out of every other pool.
 */
export const AMOUNT_NAMES = [
  'SYNTHETIC Zombie Mourner',
  'SYNTHETIC Zombie Toll',
  'SYNTHETIC Swamp Siphon',
  'SYNTHETIC Chain Reaction',
  'SYNTHETIC Swamp Blight',
  'SYNTHETIC Grave Swell',
  'SYNTHETIC Rank Raiser',
  'SYNTHETIC Mighty Feast',
  'SYNTHETIC Grave Horde',
  'SYNTHETIC Stampede Call',
  'SYNTHETIC Stalwart Study',
  'SYNTHETIC Wall Tithe',
  'SYNTHETIC Twin Tithe',
  'SYNTHETIC Relic Tithe',
  'SYNTHETIC Mighty Colossus',
  'SYNTHETIC Dark Merchant',
  'SYNTHETIC Blood Devotion',
  'SYNTHETIC Identity Tithe',
  'SYNTHETIC Hybrid Idol',
  'SYNTHETIC Hearty Host',
  'SYNTHETIC Herald of Counters',
  'SYNTHETIC Costly Angel',
  'SYNTHETIC Power Scout',
  'SYNTHETIC Graveyard Count',
  'SYNTHETIC Web Swarm',
  'SYNTHETIC Hand Detective',
  'SYNTHETIC Army Muster',
  'SYNTHETIC Tapped Hoard',
  'SYNTHETIC Plain Zombie',
  'SYNTHETIC Czar of Two Colors',
  'SYNTHETIC Shared Rendezvous',
  'SYNTHETIC Overlapping Feast',
  'SYNTHETIC Shared Mill',
  'SYNTHETIC Shared Sacrifice',
  'SYNTHETIC Mighty Pump',
  'SYNTHETIC Cut a Deal Cousin',
  'SYNTHETIC Double Deal',
  'SYNTHETIC Bag Marauder',
  'SYNTHETIC Necrotic Sweep',
  'SYNTHETIC Siphon Flesh Cousin',
  'SYNTHETIC Weighted Toll',
  'SYNTHETIC Hydra Reaper',
  'SYNTHETIC Mire Merfolk',
  'SYNTHETIC Tide Mill',
  'SYNTHETIC Gnash Down',
  'SYNTHETIC Surge Watcher',
  'SYNTHETIC Dragon Scourge',
  'SYNTHETIC Self Strike',
  'SYNTHETIC Lifelink Hound',
  'SYNTHETIC Deathtouch Viper',
  'SYNTHETIC Wither Imp',
  'SYNTHETIC Skyline Tyrant',
  'SYNTHETIC Court of Grace Cousin',
  'SYNTHETIC Usurper Scout',
  'SYNTHETIC Envious Cleric',
  'SYNTHETIC Outnumbered Priest',
  'SYNTHETIC Instant Culling',
  'SYNTHETIC Shared Burn',
  'SYNTHETIC Shared Ward',
  'SYNTHETIC Flat Bite',
  'SYNTHETIC Tapped Twin',
  'SYNTHETIC Zombie Recall',
] as const;

/** The amounts cards twice each, with bodies to attack and block with, cheap removal and bounce. */
export const AMOUNT_SPELLS = [
  ...supported(AMOUNT_NAMES),
  ...supported(AMOUNT_NAMES),
  ...supported(AMOUNT_NAMES),
  // The cards that count what was sacrificed, drawn or destroyed this way are rare in random play; they get more slots.
  ...supported([
    'SYNTHETIC Necrotic Sweep',
    'SYNTHETIC Necrotic Sweep',
    'SYNTHETIC Siphon Flesh Cousin',
    'SYNTHETIC Siphon Flesh Cousin',
    'SYNTHETIC Rank Raiser',
    'SYNTHETIC Rank Raiser',
    'SYNTHETIC Dark Merchant',
    'SYNTHETIC Dark Merchant',
  ]),
  // Two ways to become the monarch (the cards of the upkeep style), for the conditions about the designation.
  ...supported([
    'SYNTHETIC Court Herald',
    'SYNTHETIC Court Herald',
    'SYNTHETIC Court Herald',
    'SYNTHETIC Crown Flash',
    'SYNTHETIC Crown Flash',
    'SYNTHETIC Skyline Tyrant',
    'SYNTHETIC Skyline Tyrant',
    'SYNTHETIC Court of Grace Cousin',
    'SYNTHETIC Court of Grace Cousin',
  ]),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** The cast-later cards three times each, with bodies to attack and block with, and cheap removal and bounce. */
export const LATER_SPELLS = [
  ...supported(LATER_NAMES),
  ...supported(LATER_NAMES),
  ...supported(LATER_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** The play-rule cards three times each (the games need the permanents out early), with bodies to attack with. */
export const PLAY_RULE_SPELLS = [
  ...supported(PLAY_RULE_NAMES),
  ...supported(PLAY_RULE_NAMES),
  ...supported(PLAY_RULE_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * The alternative-cost cards twice, with bodies for the overloads to hit and for the dash creatures to meet,
 * and cheap removal and bounce.
 */
export const ALT_COST_SPELLS = [
  ...supported(ALT_COST_NAMES),
  ...supported(ALT_COST_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * The kicker cards twice, the flashback ones four times (they must be cast from the hand first),
 * with creatures to aim at and instant-speed removal and a counterspell, so that flashback spells
 * are sometimes countered or left without a target.
 */
export const KICKER_SPELLS = [
  ...supported(KICKER_CARD_NAMES),
  ...supported(KICKER_CARD_NAMES),
  ...supported(['SYNTHETIC Flash Slay', 'SYNTHETIC Flash Gain', 'SYNTHETIC Kick Flash']),
  ...supported(['SYNTHETIC Flash Slay', 'SYNTHETIC Flash Gain', 'SYNTHETIC Flash Study']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC Food and Clue cards (CR 111.10b, 111.10f): spells and creatures that make the tokens,
 * "whenever a player sacrifices a permanent" watchers that see the sacrifice paid as a cost, and
 * creatures with an intervening "if" (CR 603.4) that trigger only while the condition holds. They
 * give the games activations with a sacrifice cost, tokens that cease to exist, and triggers that
 * are not put on the stack. Used by the 'food' deck style.
 */
export const FOOD_CARD_NAMES = [
  'SYNTHETIC Food Maker',
  'SYNTHETIC Clue Maker',
  'SYNTHETIC Feast Scout',
  'SYNTHETIC Clue Scout',
  'SYNTHETIC Sacrifice Lifegainer',
  'SYNTHETIC Sacrifice Reader',
  'SYNTHETIC Crowd Pleaser',
  'SYNTHETIC Lone Wolf',
  'SYNTHETIC Table Talker',
  'SYNTHETIC Fickle Host',
] as const;

/**
 * The Food and Clue cards twice, so a token is made in most games, with creatures and a little
 * removal: Food is eaten and Clues cracked by CasualAgent, sacrificed by the random agent's
 * activations, killed with the token's creator.
 */
export const FOOD_SPELLS = [
  ...supported(FOOD_CARD_NAMES),
  ...supported(FOOD_CARD_NAMES),
  ...supported([
    'SYNTHETIC Food Maker',
    'SYNTHETIC Clue Maker',
    'SYNTHETIC Crowd Pleaser',
    'SYNTHETIC Fickle Host',
    'SYNTHETIC Fickle Host',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  // Instant-speed removal and bounce, so that a creature sometimes dies while a trigger with an
  // intervening "if" waits on the stack.
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'SYNTHETIC Shrink']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'SYNTHETIC Shrink']),
];

/** Keyword creatures plus every kind of targeted removal and burn, so targets are chosen often. */
export const KEYWORD_TARGET_SPELLS = [
  ...supported(KEYWORD_TARGET_NAMES),
  ...supported(KEYWORD_TARGET_NAMES),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell', 'Grizzly Bears']),
];

/**
 * SYNTHETIC layer, flicker and prowess cards (CR 613, 400.7, 702.108): a pump, a "becomes a blue
 * Frog" spell, a keyword grant, a type change, a flicker, and a prowess creature. They give the games
 * continuous effects in several layers, objects that come back as new objects, and prowess triggers.
 * Used by the 'layers' deck style.
 */
export const LAYER_CARD_NAMES = [
  'SYNTHETIC Growth Spurt',
  'SYNTHETIC Frog Hex',
  'SYNTHETIC Gust of Wings',
  'SYNTHETIC Rust Touch',
  'SYNTHETIC Flicker Spell',
  'SYNTHETIC Prowess Adept',
] as const;

/**
 * SYNTHETIC ward, copy and legend cards (CR 702.21, 707.2, 613.2a, 704.5j): creatures with Ward
 * (mana and life), spells that make a token copy of a creature or turn one into a copy, two legendary
 * creatures (so copies of them meet the legend rule) and a creature that copies itself. They give the
 * games the ward trigger, its question and payment, the countered spells, the legend-rule choice,
 * token copies and copy effects. Used by the 'ward' deck style.
 */
export const WARD_CARD_NAMES = [
  'SYNTHETIC Warded Guard',
  'SYNTHETIC Blood Warded Guard',
  'SYNTHETIC Warded Sentinel',
  'SYNTHETIC Twin Image',
  'SYNTHETIC Echo Image',
  'SYNTHETIC Doppel Shift',
  'SYNTHETIC Ancient Knight',
  'SYNTHETIC Ancient Sage',
  'SYNTHETIC Cloner Imp',
] as const;

/**
 * The ward cards twice, the creatures and copy spells once more, with ordinary creatures, a Pinger
 * and the targeted removal that aims at the warded ones (Bolt, Murder, Unsummon, the two-target
 * bolt).
 */
export const WARD_SPELLS = [
  ...supported(WARD_CARD_NAMES),
  ...supported(WARD_CARD_NAMES),
  ...supported([
    'SYNTHETIC Warded Guard',
    'SYNTHETIC Blood Warded Guard',
    'SYNTHETIC Warded Sentinel',
    'SYNTHETIC Ancient Knight',
    'SYNTHETIC Twin Image',
    'SYNTHETIC Echo Image',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  // The Pinger's tapped ability aims at creatures too: a countered ability, not only a spell.
  ...supported(['SYNTHETIC Pinger', 'SYNTHETIC Pinger']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'SYNTHETIC Twin Bolt']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'SYNTHETIC Twin Bolt']),
];

/**
 * SYNTHETIC Vehicles (CR 301.7, 702.122): three artifacts with printed power and toughness and a
 * crew cost of 1, 3 and 4. They give the games the crew question (`choosePermanent` with
 * `purpose: 'crew'`), artifacts that become creatures until end of turn, that attack and block and
 * can be killed or bounced while they are creatures. Used by the 'vehicles' deck style.
 */
export const VEHICLE_CARD_NAMES = [
  'SYNTHETIC Rattle Wagon',
  'SYNTHETIC Scout Skiff',
  'SYNTHETIC Dread Barge',
] as const;

/**
 * The Vehicles three times, with creatures to crew them (big and small, some that can attack and
 * some that are summoning sick when the Vehicle is crewed), two Equipment that can land on a crewed
 * Vehicle, and instant-speed removal and bounce, so that a crewed Vehicle sometimes dies or goes
 * back to its owner's hand while it is a creature.
 */
export const VEHICLE_SPELLS = [
  ...supported(VEHICLE_CARD_NAMES),
  ...supported(VEHICLE_CARD_NAMES),
  ...supported(VEHICLE_CARD_NAMES),
  ...supported([
    'Grizzly Bears',
    'Grizzly Bears',
    'Llanowar Elves',
    'Giant Spider',
    'SYNTHETIC Vanilla 1/1',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 5/5',
    'SYNTHETIC Flier 1/1',
  ]),
  ...supported(['SYNTHETIC Blade', 'SYNTHETIC Wing Boots']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Murder']),
];

/**
 * SYNTHETIC damage prevention cards (CR 615): Fog, shields on you, on a creature or any target, on
 * creatures you control (all damage, and the numeric one that makes a shield per creature), a
 * noncombat Fog and a combat shield for a number. Used by the 'prevention' deck style.
 */
export const PREVENTION_CARD_NAMES = [
  'SYNTHETIC Fog Spell',
  'SYNTHETIC Self Ward',
  'SYNTHETIC Quiet Fog',
  'SYNTHETIC Standoff',
  'SYNTHETIC Shield Three',
  'SYNTHETIC Herd Shelter',
  'SYNTHETIC Ward Circle',
  'SYNTHETIC Soften Blow',
] as const;

/**
 * The prevention cards twice, with creatures that attack (some with lifelink, deathtouch, trample
 * and double strike, so the things prevention must not trigger are on the board) and burn that makes
 * noncombat damage to players and creatures, on basic lands.
 */
export const PREVENTION_SPELLS = [
  ...supported(PREVENTION_CARD_NAMES),
  ...supported(PREVENTION_CARD_NAMES),
  ...supported([
    'Grizzly Bears',
    'Grizzly Bears',
    'Giant Spider',
    "Healer's Hawk",
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 5/5',
    'SYNTHETIC Trampler 4/4',
    'SYNTHETIC Deathtouch Trampler 4/4',
    'SYNTHETIC Double Strike Lifelink 3/3',
  ]),
  ...supported([
    'Lightning Bolt',
    'Lightning Bolt',
    'Lightning Bolt',
    'Lightning Bolt',
    'SYNTHETIC Bolt Two',
    'SYNTHETIC Bolt Two',
    'SYNTHETIC Pinger',
    'SYNTHETIC Pinger',
  ]),
];

/**
 * SYNTHETIC multi-face cards (split CR 709, Adventure CR 715, double-faced CR 712): two split cards,
 * two Adventure creatures (one with a targeted Adventure), three modal double-faced cards (a
 * creature with a land back, a spell with a shock land back, two creatures), two transforming
 * creatures (at upkeep and for mana), and a spell that transforms. They give the games the face
 * choice when casting and playing lands, casts from exile on an Adventure, back-face lands played
 * with a pay-life question, and transformations. Used by the 'layouts' deck style.
 */
export const LAYOUT_CARD_NAMES = [
  'SYNTHETIC Singe // Mend',
  'SYNTHETIC Study // Zap',
  'SYNTHETIC Brawler Bear // Chop',
  'SYNTHETIC Wise Owl // Peek',
  'SYNTHETIC Ridge Drake // Ridge Pass',
  'SYNTHETIC Zeal Charm // Shock Pass',
  'SYNTHETIC Twin Knight // Twin Wall',
  'SYNTHETIC Moon Cub // Moon Beast',
  'SYNTHETIC Squire // Grown Knight',
  'SYNTHETIC Turn Over',
] as const;

/**
 * The layout cards twice, with creatures to aim the Adventures and the halves at, and instant-speed
 * removal and a counterspell, so that Adventures and halves are sometimes countered or left without
 * a target and transformed creatures die and are bounced.
 */
export const LAYOUT_SPELLS = [
  ...supported(LAYOUT_CARD_NAMES),
  ...supported(LAYOUT_CARD_NAMES),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC Saga cards (CR 714) and what acts on them: Sagas with three and two chapters, one whose
 * chapter ability covers two chapters, one whose last chapter makes a creature token, and instants
 * that put one or two lore counters on a Saga, destroy it, exile and return it, or copy it. They
 * give the games chapters triggered at every precombat main phase, Sagas sacrificed after their
 * last chapter, and Sagas that leave early or return. Used by the 'sagas' deck style.
 */
export const SAGA_CARD_NAMES = [
  'SYNTHETIC Rite of Three',
  'SYNTHETIC Echo Verse',
  'SYNTHETIC Rising Golem',
  'SYNTHETIC Brief Tale',
  'SYNTHETIC Lore Surge',
  'SYNTHETIC Lore Flood',
  'SYNTHETIC Saga Breaker',
  'SYNTHETIC Saga Flicker',
  'SYNTHETIC Saga Mirror',
] as const;

/** The four Sagas, three times each, so every game plays several; the instants once; some bodies. */
export const SAGA_SPELLS = [
  ...supported(SAGA_CARD_NAMES.slice(0, 4)),
  ...supported(SAGA_CARD_NAMES.slice(0, 4)),
  ...supported(SAGA_CARD_NAMES.slice(0, 4)),
  ...supported(SAGA_CARD_NAMES.slice(4)),
  ...supported(['Grizzly Bears', 'Llanowar Elves']),
  ...supported(['Lightning Bolt', 'Counterspell']),
];

/**
 * SYNTHETIC cards that arrange the top of a library (D-091): scry and surveil as spells and as
 * "when this enters" triggers, a reordering of the top three cards, a Brainstorm-like draw and put
 * back, and spells that put cards from the hand on top. They give the games the `arrangeCards`
 * decision and the `chooseCards` decision of a put on top, by either player. Used by the 'library'
 * deck style.
 */
export const LIBRARY_CARD_NAMES = [
  'SYNTHETIC Scry Two',
  'SYNTHETIC Scry Three',
  'SYNTHETIC Scry Zero',
  'SYNTHETIC Scry Five',
  'SYNTHETIC Scry One You',
  'SYNTHETIC Surveil Two',
  'SYNTHETIC Surveil Three',
  'SYNTHETIC Surveil Zero',
  'SYNTHETIC Reorder Three',
  'SYNTHETIC Reorder One',
  'SYNTHETIC Brainstorm Like',
  // D-324: two cards of the top five into the hand, the rest on the bottom in an order the owner chooses.
  'SYNTHETIC Stock Up Like',
  'SYNTHETIC Stock Up Three',
  'SYNTHETIC Put Back One',
  'SYNTHETIC Put Back Two',
  'SYNTHETIC Seer Of The Door',
  'SYNTHETIC Grave Watcher',
] as const;

/**
 * SYNTHETIC cards whose triggered abilities choose targets as they go on the stack (CR 603.3d):
 * enters, dies and attack triggers that destroy, damage, bounce, put counters or drain, with one and
 * two slots, "up to one", a player target, "you may", an intervening "if", a watcher and a totem that
 * trigger on other creatures entering, and a Saga whose chapters target. They give the games the
 * `targets` decision of a trigger (no cancel), abilities removed for want of a target, targets that
 * became illegal and Ward on the target of a trigger. Used by the 'triggerTargets' deck style.
 */
export const TRIGGER_TARGET_CARD_NAMES = [
  'SYNTHETIC Reaper Imp',
  'SYNTHETIC Last Gasp Imp',
  'SYNTHETIC Twin Spark Imp',
  'SYNTHETIC Tinker Imp',
  'SYNTHETIC Drain Imp',
  'SYNTHETIC Eager Imp',
  'SYNTHETIC Pinger Imp',
  'SYNTHETIC Mentor Imp',
  'SYNTHETIC Bounce Imp',
  'SYNTHETIC Careful Imp',
  'SYNTHETIC Ember Watcher',
  'SYNTHETIC Growth Totem',
  'SYNTHETIC Purge Saga',
] as const;

/**
 * The targeted-trigger cards twice, with the warded creatures (so a trigger's target is sometimes
 * warded), plain creatures, an artifact for "destroy target artifact", and instant-speed removal and
 * bounce, so that a target sometimes becomes illegal while the trigger waits on the stack.
 */
export const TRIGGER_TARGET_SPELLS = [
  ...supported(TRIGGER_TARGET_CARD_NAMES),
  ...supported(TRIGGER_TARGET_CARD_NAMES),
  ...supported(['SYNTHETIC Warded Guard', 'SYNTHETIC Warded Sentinel']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Sol Ring']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/**
 * The arranging cards twice, with ordinary creatures and a draw spell: hands and libraries run low
 * enough for a put on top to take the whole hand, a scry or surveil to meet a library of one card,
 * and creatures arrive so that the "when this enters" triggers and the heuristics' spells matter.
 */
export const LIBRARY_SPELLS = [
  ...supported(LIBRARY_CARD_NAMES),
  ...supported(LIBRARY_CARD_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
];

/**
 * SYNTHETIC cards that refer to a target's controller, owner and values (D-092): life equal to a
 * target's power or mana value, a token created and a library searched by "its controller", a
 * graveyard exiled by owner (as a spell and as an enters trigger), counters "unless its controller
 * pays" a target spell, and a bounce land. They give the games a "may search" asked of the other
 * seat, the counter-unless payment, `choosePermanent` with `purpose: 'effect'`, and amounts read from
 * last-known information. Used by the 'references' deck style.
 */
export const REFERENCE_CARD_NAMES = [
  'SYNTHETIC Exile Gain Power',
  'SYNTHETIC Weigh Creature',
  'SYNTHETIC Reanimate Pay Life',
  'SYNTHETIC Costly Counter',
  'SYNTHETIC Banish Seek Land',
  'SYNTHETIC Wild Transform',
  'SYNTHETIC Optional Land Fetch',
  'SYNTHETIC Seek And Shuffle',
  'SYNTHETIC Graveyard Wipe',
  'SYNTHETIC Graveyard Watcher',
  'SYNTHETIC Soft Counter',
  'SYNTHETIC Toll Counter',
] as const;
export const REFERENCE_LAND_NAMES = ['SYNTHETIC Bounce Land'] as const;

/**
 * The reference cards twice, with creatures to aim at (some with counters to read, and the enters
 * trigger that exiles a graveyard), instant-speed removal that fills graveyards and a counterspell
 * for the counters to answer, and Bolt for the creatures to die in response.
 */
export const REFERENCE_SPELLS = [
  ...supported(REFERENCE_CARD_NAMES),
  ...supported(REFERENCE_CARD_NAMES),
  ...supported([
    'SYNTHETIC Graveyard Watcher',
    'SYNTHETIC Soft Counter',
    'SYNTHETIC Banish Seek Land',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Basic lands (so every search has cards to find), with the bounce land three times as common. */
export const REFERENCE_LANDS = [
  ...BASIC_LANDS,
  ...supported(REFERENCE_LAND_NAMES),
  ...supported(REFERENCE_LAND_NAMES),
  ...supported(REFERENCE_LAND_NAMES),
];

/**
 * SYNTHETIC restriction, requirement and evasion cards (D-094): "can't block", "can't be blocked",
 * "attacks each combat if able", "doesn't untap", "can't be countered", landwalk, fear, intimidate
 * and shadow, from the creature itself, an Aura, an Equipment or a spell, with colored and artifact
 * blockers for the evasion rules to read. Used by the 'restrictions' deck style.
 */
export const RESTRICTION_CARD_NAMES = [
  'SYNTHETIC Cant Block Bear',
  'SYNTHETIC Unblockable Bear',
  'SYNTHETIC Berserker',
  'SYNTHETIC Sleepy Giant',
  'SYNTHETIC Raging Brute',
  'SYNTHETIC Muzzling Banner',
  'SYNTHETIC Veil Blade',
  'SYNTHETIC Slumber Aura',
  'SYNTHETIC Ghost Step',
  'SYNTHETIC Muzzle',
  'SYNTHETIC Goad Rage',
  'SYNTHETIC Mind Wipe',
  'SYNTHETIC Stubborn Insight',
  'SYNTHETIC Stubborn Bolt',
  'SYNTHETIC Stubborn Beast',
  'SYNTHETIC Islandwalker',
  'SYNTHETIC Desertwalker',
  'SYNTHETIC Nonbasic Walker',
  'SYNTHETIC Fear Bear',
  'SYNTHETIC Intimidate Bear',
  'SYNTHETIC Shadow Bear',
  'SYNTHETIC Dread Wraith',
  'SYNTHETIC Black Flier',
  'SYNTHETIC Shadow Wall',
  'SYNTHETIC Black Blocker',
  'SYNTHETIC Red Blocker',
  'SYNTHETIC Artifact Golem',
] as const;
export const RESTRICTION_LAND_NAMES = [
  'SYNTHETIC Rogue Gate',
  'SYNTHETIC Dual Island',
  'SYNTHETIC Dry Desert',
] as const;

const RESTRICTION_COUNTER_SLOTS = [
  'Counterspell',
  'SYNTHETIC Soft Counter',
  'SYNTHETIC Toll Counter',
  'SYNTHETIC Stubborn Insight',
  'SYNTHETIC Stubborn Bolt',
  'SYNTHETIC Stubborn Beast',
];

/**
 * The restriction cards twice, with creatures to aim at, counters for the unstoppable spells to
 * face (the counter-unless cards and Ward bears among them) and removal that fills graveyards.
 */
export const RESTRICTION_SPELLS = [
  ...supported(RESTRICTION_CARD_NAMES),
  ...supported(RESTRICTION_CARD_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
  ...supported(['SYNTHETIC Soft Counter', 'SYNTHETIC Toll Counter', 'SYNTHETIC Warded Guard']),
  // Counters and the spells that can't be countered, more often, so that they meet.
  ...supported(RESTRICTION_COUNTER_SLOTS),
  ...supported(RESTRICTION_COUNTER_SLOTS),
  ...supported(RESTRICTION_COUNTER_SLOTS),
];

/** Basic lands, with the Rogue Gate (a land with a targeted ability) and the nonbasic lands. */
export const RESTRICTION_LANDS = [
  ...BASIC_LANDS,
  ...supported(RESTRICTION_LAND_NAMES),
  ...supported(RESTRICTION_LAND_NAMES),
];

/**
 * SYNTHETIC cards with additional costs, cost reductions, counted amounts and free casts (D-095):
 * spells that sacrifice a creature, an artifact or creature or a land, discard a card, pay life or
 * mana as they are cast, one with two costs and one with kicker too; "for each creature" and "the
 * number of lands" amounts; a wrath and a sacrifice spell that cost less for each creature; permanents
 * that make artifacts, instants and sorceries and creatures cheaper; spells and a creature cast
 * without paying their mana cost when their controller controls a commander (the commanders of the
 * games are on the battlefield often enough), and Ward and an ability that discard. Used by the
 * 'costs' deck style.
 */
export const COST_CARD_NAMES = [
  'SYNTHETIC Crowd Burn',
  'SYNTHETIC Land Tithe',
  'SYNTHETIC Hand Refill',
  'SYNTHETIC Grave Growth',
  'SYNTHETIC Rally Bear',
  'SYNTHETIC Doomed Scout',
  'SYNTHETIC Sacrifice Draw',
  'SYNTHETIC Offering Bolt',
  'SYNTHETIC Land Offering',
  'SYNTHETIC Discard Burn',
  'SYNTHETIC Double Toll',
  'SYNTHETIC Blood Price',
  'SYNTHETIC Extra Mana Tax',
  'SYNTHETIC Sacrifice Kicker',
  'SYNTHETIC Tithe Warded Guard',
  'SYNTHETIC Scavenger Bear',
  'SYNTHETIC Wrath of Many',
  'SYNTHETIC Tinker Bench',
  'SYNTHETIC Spell Chant',
  'SYNTHETIC Giant Discount',
  'SYNTHETIC Market Haze',
  'SYNTHETIC Sacrifice Rite',
  'SYNTHETIC Free Counter',
  'SYNTHETIC Free Exile',
  'SYNTHETIC Free Offering',
  'SYNTHETIC Always Free',
  'SYNTHETIC Free Colossus',
] as const;

/**
 * The cost cards twice, with bodies to sacrifice and cards to discard (creatures, an artifact
 * creature, Sol Ring), removal to aim the Ward and the counters at, and a counterspell for the free
 * counters to be cast beside.
 */
export const COST_SPELLS = [
  ...supported(COST_CARD_NAMES),
  ...supported(COST_CARD_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Sol Ring', 'Sol Ring']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC more-mana cards (D-099): lands that make a color an opponent land could produce, a
 * filter land with a hybrid cost and a choice of combinations, lands with "Activate only if" and a
 * life cost, a Lantern that gives lands a mana ability, a gated activated ability, and the removal
 * that changes what lands have and what the board holds. Used by the 'manaPlus' deck style.
 */
export const MANA_PLUS_LAND_NAMES = [
  'SYNTHETIC Orchard',
  'SYNTHETIC Reflecting Pond',
  'SYNTHETIC Filter Land',
  'SYNTHETIC Bare Filter Land',
  'SYNTHETIC Twist Filter Land',
  'SYNTHETIC Temple',
  'SYNTHETIC Tainted Land',
  'SYNTHETIC Confluence',
] as const;
export const MANA_PLUS_SPELL_NAMES = [
  'SYNTHETIC Fellwar Rock',
  'SYNTHETIC Blood Rock',
  'SYNTHETIC Prism Lantern',
  'SYNTHETIC Murk Lantern',
  'SYNTHETIC Gated Fountain',
  'SYNTHETIC Land Wipe',
  'SYNTHETIC Artifact Smash',
] as const;

/** Every land of the style (basics too, so colors are not all on odd lands). */
export const MANA_PLUS_LANDS = [
  ...BASIC_LANDS,
  ...BASIC_LANDS,
  ...supported(MANA_PLUS_LAND_NAMES),
  ...supported(MANA_PLUS_LAND_NAMES),
];

/** The mana cards twice, with spells of each color and a few bodies to spend the mana on. */
export const MANA_PLUS_SPELLS = [
  ...supported(MANA_PLUS_SPELL_NAMES),
  ...supported(MANA_PLUS_SPELL_NAMES),
  ...supported([
    'Lightning Bolt',
    'Murder',
    'Unsummon',
    'Divination',
    'Grizzly Bears',
    'Serra Angel',
    'Wall of Stone',
    'Typhoid Rats',
    'Raging Goblin',
    'Isamaru, Hound of Konda',
  ]),
];

/**
 * SYNTHETIC chosen-type and chosen-color cards (D-100): permanents that ask "As this enters, choose a
 * creature type / a color" and read the answer (type and color lords, a lord that is the chosen type, a
 * cost reducer and a trigger of the chosen type), a land that asks as it is played, and the spell that
 * puts a creature card onto the battlefield from the graveyard. Used by the 'chosen' deck style.
 */
export const CHOSEN_LAND_NAMES = ['SYNTHETIC Tribal Land'] as const;
export const CHOSEN_SPELL_NAMES = [
  'SYNTHETIC Rally Banner',
  'SYNTHETIC Hue Banner',
  'SYNTHETIC Banner Captain',
  'SYNTHETIC Shifting Captain',
  'SYNTHETIC Hue Captain',
  'SYNTHETIC Tribal Discount',
  'SYNTHETIC Tribal Scout',
  'SYNTHETIC Raise Dead',
] as const;

/** Basic lands and the land that asks, so a land play is often a question. */
export const CHOSEN_LANDS = [
  ...BASIC_LANDS,
  ...supported(CHOSEN_LAND_NAMES),
  ...supported(CHOSEN_LAND_NAMES),
  ...supported(CHOSEN_LAND_NAMES),
];

/**
 * The chosen cards twice, with creatures of a few types for the lords to read, removal and a flicker,
 * a token copy and a "loses all abilities" effect that make the choices come, go and be asked again.
 */
export const CHOSEN_SPELLS = [
  ...supported(CHOSEN_SPELL_NAMES),
  ...supported(CHOSEN_SPELL_NAMES),
  ...supported([
    'Grizzly Bears',
    'Llanowar Elves',
    'Llanowar Elves',
    'Serra Angel',
    'Raging Goblin',
    'Typhoid Rats',
    'SYNTHETIC Flicker Spell',
    'SYNTHETIC Twin Image',
    'SYNTHETIC Frog Hex',
    'Lightning Bolt',
    'Murder',
    'Unsummon',
  ]),
];

/**
 * SYNTHETIC X cards that only a dedicated test plays (casual-x.test.ts), so they are in no style: the card is a 0/0 body that dies without
 * X counters, which the casual agents rightly rarely cast, and a random game that drew it asked `chooseX` in a mix that must not (games-100).
 */
export const X_FIXTURE_ONLY_NAMES = ['SYNTHETIC Hydra Zero'] as const;

/**
 * SYNTHETIC creatures whose X is not in their mana cost, so the {X} filter of the pool does not see it: cycling {X}{2}{R} (Artifact Mammoth), and a replicate given to every
 * Sliver spell (Hive Replicator: a Sliver cast under it asks `chooseX` for the number of copies). A random game that drew one asked `chooseX` in a mix that must not (games-100).
 */
export const X_BEYOND_COST_NAMES = [
  'SYNTHETIC Artifact Mammoth',
  'SYNTHETIC Hive Replicator',
] as const;

/**
 * SYNTHETIC X cards (D-103): "deals X damage", "draw X cards", "put X +1/+1 counters", "enters with X
 * +1/+1 counters", two {X}, "pay X life" as an additional cost, kicker with X, a spell with a free
 * alternative cost (X is 0), activated abilities with {X} and with "pay X life", and a cost reducer.
 * Used by the 'x' deck style, and kept out of every other (the seeded games the older tests rely on).
 */
export const X_SPELL_NAMES = [
  'SYNTHETIC X Burn',
  'SYNTHETIC X Draw',
  'SYNTHETIC Double X Draw',
  'SYNTHETIC X Pump',
  'SYNTHETIC Hydra Cub',
  'SYNTHETIC Blood Burn',
  'SYNTHETIC Kicked X Burn',
  'SYNTHETIC Free X Burn',
  'SYNTHETIC X Cannon',
  'SYNTHETIC Blood Lance',
  'SYNTHETIC Double Well',
  'SYNTHETIC Spell Discount',
] as const;

/**
 * The X cards three times, a Signet that makes more mana, bodies for the pumps and the flicker to aim
 * at, burn and removal: many casts have an X to announce, and the X cards meet each other's effects.
 * No creature here makes mana, so the mana a player has is the lands, the Signets and the pool.
 */
export const X_SPELLS = [
  ...supported(X_SPELL_NAMES),
  ...supported(X_SPELL_NAMES),
  ...supported(X_SPELL_NAMES),
  ...supported([
    'SYNTHETIC Signet',
    'SYNTHETIC Signet',
    'SYNTHETIC Flicker Spell',
    'Grizzly Bears',
    'Serra Angel',
    'Giant Spider',
    'Lightning Bolt',
    'Murder',
  ]),
];

/**
 * SYNTHETIC modal cards (D-105, D-114): choose one, two, one or both and one or more, the commander
 * widening, modal spells with kicker and with X, modal enters and attack triggers and modal activated
 * abilities. Used by the 'modal' deck style, and kept out of every other (the seeded games the older
 * tests rely on): the modal creatures would otherwise join the generic creature pools.
 */
export const MODAL_CARD_NAMES = [
  'SYNTHETIC Three Way Charm',
  'SYNTHETIC Twin Charm',
  'SYNTHETIC Both Charm',
  'SYNTHETIC Split Strike',
  'SYNTHETIC Many Charm',
  'SYNTHETIC Command Charm',
  'SYNTHETIC Kicked Charm',
  'SYNTHETIC X Charm',
  'SYNTHETIC Drain Charm',
  'SYNTHETIC Modal Greeter',
  'SYNTHETIC Modal Hunter',
  'SYNTHETIC Twin Greeter',
  'SYNTHETIC Modal Raider',
  'SYNTHETIC Modal Totem',
  'SYNTHETIC Picky Totem',
] as const;

/**
 * The modal cards twice, with bodies for the creature modes to aim at, a cost reducer-free mix of burn and
 * removal, and the artifacts the destroy-an-artifact modes look for: many modal casts, triggers and
 * activations have only some of their modes legal, and some have none.
 */
export const MODAL_SPELLS = [
  ...supported(MODAL_CARD_NAMES),
  ...supported(MODAL_CARD_NAMES),
  ...supported([
    'SYNTHETIC Signet',
    'Grizzly Bears',
    'Serra Angel',
    'Giant Spider',
    'Lightning Bolt',
    'Murder',
    'Sol Ring',
  ]),
];

/**
 * SYNTHETIC counted power and toughness cards (D-109, D-115): "+1/+1 for each artifact you control" on an
 * Equipment and an Aura, a creature and a lord, "-1/-1 for each creature card in your graveyard",
 * characteristic-defining power and toughness (cards in hand, lands, creatures, creature cards in the
 * graveyard) and the "-X/-X", "+X/+0" and counted pump spells and abilities. Used by the 'pt' deck style,
 * and kept out of every other (the seeded games the older tests rely on): the creatures would otherwise
 * join the generic creature pools.
 */
export const PT_CARD_NAMES = [
  'SYNTHETIC Artisan Blade',
  'SYNTHETIC Artisan Aura',
  'SYNTHETIC Grave Chill Aura',
  'SYNTHETIC Pack Wolf',
  'SYNTHETIC Elf Chanter',
  'SYNTHETIC Elf Scout',
  'SYNTHETIC Stone Golem',
  'SYNTHETIC Hand Hydra',
  'SYNTHETIC Land Lurker',
  'SYNTHETIC Horde Hound',
  'SYNTHETIC Grave Ghoul',
  'SYNTHETIC Lifeline Hydra',
  'SYNTHETIC Withering Surge',
  'SYNTHETIC Surge Strike',
  'SYNTHETIC Mass Rally',
  'SYNTHETIC Land Shape',
  'SYNTHETIC Base Four',
  'SYNTHETIC Dress Down',
  'SYNTHETIC Rage Bear',
] as const;

/**
 * The counted cards twice, with artifacts for the counts, plain bodies and the removal that makes the
 * graveyard counts grow: bodies whose size changes as cards are drawn, played and die, pumps with an X,
 * and creatures that reach 0 toughness.
 */
export const PT_SPELLS = [
  ...supported(PT_CARD_NAMES),
  ...supported(PT_CARD_NAMES),
  ...supported([
    'SYNTHETIC Signet',
    'Grizzly Bears',
    'Serra Angel',
    'Giant Spider',
    'Lightning Bolt',
    'Murder',
    'Sol Ring',
  ]),
];

/**
 * SYNTHETIC keyword cards of batch 1 (D-104, D-110): Changeling, Devoid, Partner, Exalted, Annihilator,
 * Persist, Undying, Infect, Wither, Toxic, Split second, typecycling and Multikicker, with a land that
 * typecycling finds. Used by the 'keywordBatch' deck style, and kept out of every other (the seeded
 * games the older tests rely on).
 */
export const KEYWORD_BATCH_NAMES = [
  'SYNTHETIC Chameleon Drifter',
  'SYNTHETIC Void Wisp',
  'SYNTHETIC Duo Scout',
  'SYNTHETIC Exalted Squire',
  'SYNTHETIC Exalted Banner',
  'SYNTHETIC Annihilator Titan',
  'SYNTHETIC Eater Imp',
  'SYNTHETIC Persist Bear',
  'SYNTHETIC Persist Wisp',
  'SYNTHETIC Undying Imp',
  'SYNTHETIC Infect Bear',
  'SYNTHETIC Infect Lifelinker',
  'SYNTHETIC Infect Viper',
  'SYNTHETIC Infect Pinger',
  'SYNTHETIC Wither Imp',
  'SYNTHETIC Toxic Rat',
  'SYNTHETIC Toxic Brute',
  'SYNTHETIC Hush Bolt',
  'SYNTHETIC Hush Gain',
  'SYNTHETIC Landcycler Beast',
  'SYNTHETIC Islandcycler Drake',
  'SYNTHETIC Strider Cub',
  'SYNTHETIC Volley Barrage',
  'SYNTHETIC Blood Tithe',
] as const;
export const KEYWORD_BATCH_LAND_NAMES = ['SYNTHETIC Tide Pool'] as const;

/**
 * The keyword cards twice, with the removal and counterspells that meet split second and kill the
 * persisting creatures, a few creatures to block and be blocked by, and burn.
 */
export const KEYWORD_BATCH_SPELLS = [
  ...supported(KEYWORD_BATCH_NAMES),
  ...supported(KEYWORD_BATCH_NAMES),
  // The poison and recursion cards a third time: the races and the returns are the paths worth meeting.
  ...supported([
    'SYNTHETIC Infect Bear',
    'SYNTHETIC Toxic Rat',
    'SYNTHETIC Toxic Brute',
    'SYNTHETIC Persist Bear',
    'SYNTHETIC Persist Wisp',
    'SYNTHETIC Undying Imp',
    'SYNTHETIC Annihilator Titan',
    'SYNTHETIC Eater Imp',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Basic lands (so typecycling finds something), and the land with two basic land types. */
export const KEYWORD_BATCH_LANDS = [...BASIC_LANDS, ...supported(KEYWORD_BATCH_LAND_NAMES)];

/**
 * SYNTHETIC keyword cards of batch 2 (D-116, D-120): Skulk, Battle cry, Mentor, Evolve, Bushido, Extort,
 * Affinity, regeneration, Convoke, Improvise, Delve and Cascade. Used by the 'keywordBatch2' deck style, and
 * kept out of every other (the seeded games the older tests rely on).
 */
export const KEYWORD2_NAMES = [
  'SYNTHETIC Skulk Rogue',
  'SYNTHETIC Battle Cry Chief',
  'SYNTHETIC Mentor Veteran',
  'SYNTHETIC Evolve Whelp',
  'SYNTHETIC Bushido Duelist',
  'SYNTHETIC Extort Priest',
  'SYNTHETIC Affinity Golem',
  'SYNTHETIC Affinity Sphinx',
  'SYNTHETIC Trinket',
  'SYNTHETIC Regenerating Troll',
  'SYNTHETIC Regrowth Charm',
  'SYNTHETIC Final Smite',
  'SYNTHETIC Self Edict',
  'SYNTHETIC Convoke Wurm',
  'SYNTHETIC Convoke Pair',
  'SYNTHETIC Convoke Hybrid',
  'SYNTHETIC Improvise Construct',
  'SYNTHETIC Delve Spirit',
  'SYNTHETIC Resourceful Hulk',
  'SYNTHETIC Cascade Giant',
  'SYNTHETIC Cascade Drake',
  'SYNTHETIC Cascade Sprite',
] as const;

/**
 * The batch 2 cards twice, a third copy of the ones that need company (the cost-payment keywords need creatures,
 * artifacts and a graveyard; cascade needs a library of cheap spells), and bodies, burn and removal.
 */
export const KEYWORD2_SPELLS = [
  ...supported(KEYWORD2_NAMES),
  ...supported(KEYWORD2_NAMES),
  ...supported([
    'SYNTHETIC Convoke Wurm',
    'SYNTHETIC Convoke Pair',
    'SYNTHETIC Delve Spirit',
    'SYNTHETIC Cascade Giant',
    'SYNTHETIC Regenerating Troll',
    'SYNTHETIC Extort Priest',
    'SYNTHETIC Trinket',
    'SYNTHETIC Improvise Construct',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats', 'Sol Ring']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell', 'Divination']),
  ...supported(['Lightning Bolt', 'Murder']),
];

/**
 * SYNTHETIC cards of the trigger slice (D-111): step triggers of every kind of "whose", "whenever you
 * draw", combat damage dealt to a player or a creature, leaving the battlefield (with and without a zone),
 * power and mana value comparisons, "equipped / enchanted creature" as a subject, "an opponent casts" with
 * "unless that player pays", and the bodies, removal and cantrips that make them happen. Used by the
 * 'triggerSlice' deck style, and kept out of every other (the seeded games the older tests rely on).
 */
export const TRIGGER_SLICE_NAMES = [
  'SYNTHETIC Step Watcher beginCombat you',
  'SYNTHETIC Step Watcher draw opponent',
  'SYNTHETIC Step Watcher main1 each',
  'SYNTHETIC Step Watcher main2 each',
  'SYNTHETIC Step Watcher combatEnd you',
  'SYNTHETIC Step Watcher upkeep opponent',
  'SYNTHETIC Step Watcher endStep each',
  'SYNTHETIC Draw Watcher',
  'SYNTHETIC Opponent Draw Watcher',
  'SYNTHETIC Second Draw Watcher',
  'SYNTHETIC Cantrip',
  'SYNTHETIC Player Hit Watcher',
  'SYNTHETIC Opponent Hit Watcher',
  'SYNTHETIC Creature Hit Watcher',
  'SYNTHETIC Big Creature Hit Watcher',
  'SYNTHETIC Any Damage Watcher',
  'SYNTHETIC Every Hit Watcher',
  'SYNTHETIC Biting Bear',
  'SYNTHETIC Scrapping Bear',
  'SYNTHETIC Striking Bear',
  'SYNTHETIC Leaver any',
  'SYNTHETIC Leaver graveyard',
  'SYNTHETIC Leaver exile',
  'SYNTHETIC Leaver hand',
  'SYNTHETIC Departure Watcher',
  'SYNTHETIC Rival Departure Watcher',
  'SYNTHETIC Exile Watcher',
  'SYNTHETIC Big Arrival Watcher',
  'SYNTHETIC Frail Death Watcher',
  'SYNTHETIC Tough Death Watcher',
  'SYNTHETIC Cheap Spell Watcher',
  'SYNTHETIC Exact Spell Watcher',
  'SYNTHETIC Rival Spell Watcher',
  'SYNTHETIC Giant Slayer',
  'SYNTHETIC Wall Breaker',
  'SYNTHETIC Grower',
  'SYNTHETIC Big Stompers',
  'SYNTHETIC Titan Roost',
  'SYNTHETIC Titan Anthem',
  'SYNTHETIC Frail Anthem',
  'SYNTHETIC Cheap Lord',
  'SYNTHETIC Last Gift Blade',
  'SYNTHETIC Drumbeat Blade',
  'SYNTHETIC Doom Aura',
  'SYNTHETIC Tap Aura',
  'SYNTHETIC Tax Collector',
  'SYNTHETIC Strict Tax Collector',
  'SYNTHETIC Blood Tax Collector',
  'SYNTHETIC Tithe Collector',
  'SYNTHETIC Toll Keeper',
] as const;

/**
 * The other cards of the trigger slice's fixture file, which the 'triggerSlice' style does not play (the
 * unit tests use them): kept out of every deck style so that no generic pool picks them up.
 */
export const TRIGGER_SLICE_UNUSED_NAMES = [
  'SYNTHETIC Step Watcher upkeep you',
  'SYNTHETIC Step Watcher upkeep each',
  'SYNTHETIC Step Watcher draw you',
  'SYNTHETIC Step Watcher draw each',
  'SYNTHETIC Step Watcher main1 you',
  'SYNTHETIC Step Watcher main1 opponent',
  'SYNTHETIC Step Watcher beginCombat each',
  'SYNTHETIC Step Watcher beginCombat opponent',
  'SYNTHETIC Step Watcher combatEnd each',
  'SYNTHETIC Step Watcher combatEnd opponent',
  'SYNTHETIC Step Watcher main2 you',
  'SYNTHETIC Step Watcher main2 opponent',
  'SYNTHETIC Step Watcher endStep you',
  'SYNTHETIC Step Watcher endStep opponent',
  'SYNTHETIC Leaver library',
  'SYNTHETIC Any Draw Watcher',
  'SYNTHETIC Opponent Second Draw Watcher',
] as const;

/** Every card of the trigger slice twice, with real bodies, removal and burn, and the mana to cast them. */
export const TRIGGER_SLICE_SPELLS = [
  ...supported(TRIGGER_SLICE_NAMES),
  ...supported(TRIGGER_SLICE_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell', 'Divination']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell', 'Divination']),
];

/**
 * SYNTHETIC cards of the subjects slice (D-133): lords and grants to a filter, triggers on filtered creatures (nontoken, a
 * subtype, "another"), "that player" and "that much", conditional statics, costs that tap or sacrifice other permanents with
 * "the sacrificed creature's power", a replacement of a death, a limit on blockers and casting from the graveyard. Used by
 * the 'subjects' deck style and kept out of every other pool.
 */
export const SUBJECT_NAMES = [
  'SYNTHETIC Accursed Lord',
  'SYNTHETIC Altar Scholar',
  'SYNTHETIC Artifact Adept',
  'SYNTHETIC Banner of the Lone Duel',
  'SYNTHETIC Big Rallier',
  'SYNTHETIC Bone Baron',
  'SYNTHETIC Brass Trinket',
  'SYNTHETIC Clip Wings',
  'SYNTHETIC Clockwork Ledger',
  'SYNTHETIC Colorless Banner',
  'SYNTHETIC Crawler Cousin',
  'SYNTHETIC Crown Banner',
  'SYNTHETIC Decree Stone',
  'SYNTHETIC Farewell Bell',
  'SYNTHETIC Field Marshal',
  'SYNTHETIC Firebreathing Brute',
  'SYNTHETIC Gale Tempest',
  'SYNTHETIC Ghoul Summoner',
  'SYNTHETIC Goreclaw Cousin',
  'SYNTHETIC Grave Rider',
  'SYNTHETIC Grave Whisperer',
  'SYNTHETIC Ground Pound',
  'SYNTHETIC Hale Brute',
  'SYNTHETIC Lone Guard',
  'SYNTHETIC Mass Decay',
  'SYNTHETIC Menacing Titan',
  'SYNTHETIC Midnight Cousin',
  'SYNTHETIC Muster Sergeant',
  'SYNTHETIC Open Graves',
  'SYNTHETIC Pin Sentinels',
  'SYNTHETIC Plain Golem',
  'SYNTHETIC Plain Skeleton',
  'SYNTHETIC Prime Valkyrie',
  'SYNTHETIC Quiet Shroud',
  'SYNTHETIC Radiant Tapper',
  'SYNTHETIC Raise Zombie',
  'SYNTHETIC Reaver Cousin',
  'SYNTHETIC Regent Cousin',
  'SYNTHETIC Restless Corpse',
  'SYNTHETIC Scar Ledger',
  'SYNTHETIC Sentry Chant',
  'SYNTHETIC Shade Druid',
  'SYNTHETIC Shield Mentor',
  'SYNTHETIC Soul Collector',
  'SYNTHETIC Soulful Seraph',
  'SYNTHETIC Spiteful Raptor',
  'SYNTHETIC Spitfire Whelp',
  'SYNTHETIC Standing Sentinel',
  'SYNTHETIC Stubborn Shade',
  'SYNTHETIC Thopter Weaver',
  'SYNTHETIC Token Herald',
  'SYNTHETIC Toll Totem',
  'SYNTHETIC Undead Lord',
  'SYNTHETIC Vigil Captain',
  'SYNTHETIC Volatile Imp',
  'SYNTHETIC Wary Sentinel',
  'SYNTHETIC Welcome Wagon',
  'SYNTHETIC Whirling Rogue',
  'SYNTHETIC Zombie Pact',
  'SYNTHETIC Zombie Tithe',
] as const;

/**
 * SYNTHETIC cards of the Artifacts slice (D-139): mass effects over a filter and the Kindred type, counting colors, the greatest
 * of a stat, living weapon, abilities that cost less for each of something, put counters or return a permanent as a cost, state
 * triggers, "lords" for a creature type and blocking restrictions, flash Auras and linked exile, discarding unless an artifact
 * card, looking at the top cards and taking some, triggered mana abilities, combat damage to a player by one or more creatures,
 * "once each turn", "mana value X" of a player that was hit, tapping a chosen number of creatures and reselecting what an attacker
 * attacks. Used by the 'artifacts' deck style and kept out of every other pool.
 */
export const ARTIFACT_NAMES = [
  'SYNTHETIC Reading Lamp',
  'SYNTHETIC Zombie Furnace',
  'SYNTHETIC Grave Lamp',
  'SYNTHETIC Reading Tome',
  'SYNTHETIC Lore Idol',
  'SYNTHETIC Ember Urn',
  'SYNTHETIC Pride Statue',
  'SYNTHETIC Ferry Mage',
  'SYNTHETIC Swap Lodge',
  'SYNTHETIC Tide Shrine',
  'SYNTHETIC Fleeting Lens',
  'SYNTHETIC Spy Ring',
  'SYNTHETIC Raid Flag',
  'SYNTHETIC Mob Banner',
  'SYNTHETIC Artifact Keeper',
  'SYNTHETIC Power Keeper',
  'SYNTHETIC Toughness Keeper',
  'SYNTHETIC Goblin Keeper',
  'SYNTHETIC Trinket 1',
  'SYNTHETIC Trinket 2',
  'SYNTHETIC Trinket 4',
  'SYNTHETIC Goblin 1/1',
  'SYNTHETIC Goblin 2/5',
  'SYNTHETIC Goblin 4/1',
  'SYNTHETIC Elf 3/3',
  'SYNTHETIC Elf 5/2',
  'SYNTHETIC Study Rite',
  'SYNTHETIC Beast Rite',
  'SYNTHETIC Artifact Sketch',
  'SYNTHETIC Beast Sketch',
  'SYNTHETIC Land Sketch',
  'SYNTHETIC Scout Gear',
  'SYNTHETIC Germ Blade',
  'SYNTHETIC Count Blade',
  'SYNTHETIC Husk Blade',
  'SYNTHETIC Echo Monument',
  'SYNTHETIC Green Cairn',
  'SYNTHETIC Spark Totem',
  'SYNTHETIC Recoil Wave',
  'SYNTHETIC Wipe Disk',
  'SYNTHETIC Rust Disk',
  'SYNTHETIC Quiet Lantern',
  'SYNTHETIC Hollow Lantern',
  'SYNTHETIC Prism Purge',
  'SYNTHETIC Mono Purge',
  'SYNTHETIC Hue Purge',
  'SYNTHETIC Grey Idol',
  'SYNTHETIC Red Idol',
  'SYNTHETIC Dual Idol',
  'SYNTHETIC Colorless Drone',
  'SYNTHETIC Red Cub',
  'SYNTHETIC Gruul Cub',
  'SYNTHETIC Dull Ward',
  'SYNTHETIC Crooked Signpost',
  'SYNTHETIC Dawn Banner',
  'SYNTHETIC Juggernaut Lord',
  'SYNTHETIC Elf Banner',
  'SYNTHETIC Ground Standard',
  'SYNTHETIC Bully Brute',
  'SYNTHETIC Dust Juggernaut',
  'SYNTHETIC Brick Wall',
  'SYNTHETIC Chill Chains',
  'SYNTHETIC Monarch Leash',
  'SYNTHETIC Swift Artisan',
  'SYNTHETIC Swift Summoner',
  'SYNTHETIC Swift Cheapskate',
  'SYNTHETIC Shape Twin',
  'SYNTHETIC Grave Mimic',
  'SYNTHETIC Copper Myr',
  'SYNTHETIC Iron Mite',
  'SYNTHETIC Swarm Sphere',
  'SYNTHETIC Goblin Warband',
  'SYNTHETIC Weary Drover',
  'SYNTHETIC Brand Hellkite',
  'SYNTHETIC Reprisal Wyrm',
  'SYNTHETIC Daily Well',
  'SYNTHETIC Pain Stone',
  'SYNTHETIC Twin Well',
  'SYNTHETIC Idle Scribe',
  'SYNTHETIC Chilling Rune',
] as const;

/**
 * SYNTHETIC cards of the recursion slice (D-135): returning a creature card from the graveyard with a follow-up that reads it,
 * "you may ... if you do", reflexive triggers, any number of sacrifices, a library move after a death, Gift, a permission to
 * cast a creature card from the graveyard, abilities that work from the graveyard, "enters untapped" and life paid by an
 * amount. Used by the 'recursion' deck style and kept out of every other pool.
 */
export const RECURSION_NAMES = [
  'SYNTHETIC Recall Zombie',
  'SYNTHETIC Recall Goblin',
  'SYNTHETIC Recall Angel',
  'SYNTHETIC Recall Non-Zombie',
  'SYNTHETIC Reanimate Angel',
  'SYNTHETIC Reanimate Zombie',
  'SYNTHETIC Pitch Reunion',
  'SYNTHETIC Pitch Monument',
  'SYNTHETIC Mill For Life',
  'SYNTHETIC Draw For Life',
  'SYNTHETIC Double Discard',
  'SYNTHETIC Keen Butler',
  'SYNTHETIC Heart Striker',
  'SYNTHETIC Greedy God',
  'SYNTHETIC Gifted Ranger',
  'SYNTHETIC Greedy Reaper',
  'SYNTHETIC Gift Study',
  'SYNTHETIC Edict of the Mighty',
  'SYNTHETIC Grave Chanter Zombie',
  'SYNTHETIC Grave Chanter Goblin',
  'SYNTHETIC Grave Chanter Angel',
  'SYNTHETIC Revenant Zombie',
  'SYNTHETIC Revenant Dinosaur',
  'SYNTHETIC Eager Gardener',
] as const;

/** The lands of the recursion slice: a land that enters untapped or tapped with a trigger, and life paid by an amount. */
export const RECURSION_LAND_NAMES = [
  'SYNTHETIC Haunted Cottage',
  'SYNTHETIC Sulking Tarn',
  'SYNTHETIC Tithe Well',
  'SYNTHETIC Blood Well',
] as const;

/** The Artifacts slice cards twice each, with real bodies and cheap removal to make the mass effects and the combat triggers matter. */
export const ARTIFACT_SPELLS = [
  ...supported(ARTIFACT_NAMES),
  ...supported(ARTIFACT_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** The recursion cards twice each, with creatures to die and come back and cheap removal to make them die. */
export const RECURSION_SPELLS = [
  ...supported(RECURSION_NAMES),
  ...supported(RECURSION_NAMES),
  ...supported(['SYNTHETIC Plain Zombie', 'SYNTHETIC Plain Zombie', 'SYNTHETIC Costly Angel']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Basic lands and the recursion lands (the Cottages count as Swamps for each other). */
export const RECURSION_LANDS = [
  ...supported(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']),
  ...supported(['Swamp', 'Swamp', 'Mountain']),
  ...supported(RECURSION_LAND_NAMES),
];

/** The subjects cards twice each, with Zombies to count, real bodies and cheap removal. */
export const SUBJECT_SPELLS = [
  ...supported(SUBJECT_NAMES),
  ...supported(SUBJECT_NAMES),
  ...supported(['SYNTHETIC Plain Zombie', 'SYNTHETIC Plain Zombie', 'SYNTHETIC Plain Zombie']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * SYNTHETIC cards of the Dinosaurs slice (D-145): commanders as a filter and an amount, stun counters, "can't attack or block unless", mana
 * "instead" and of any color, a static "loses all abilities" and colors, doubling power or toughness, prevention by the creatures that
 * deal it, a bite with trample excess, escalate, creature spells that cost much less, revealing until a land, fight, casting or playing a
 * card for free, Hideaway, and damage divided as the spell is cast. Used by the 'dinosaurs' deck style and kept out of every other pool.
 */
export const DINOSAUR_NAMES = [
  'SYNTHETIC Commander Clinic',
  'SYNTHETIC Commander Blade',
  'SYNTHETIC Counter Lord',
  'SYNTHETIC Growth Lord',
  'SYNTHETIC Freeze Bolt',
  'SYNTHETIC Rouse',
  'SYNTHETIC Slow Raptor',
  'SYNTHETIC Careful Raptor',
  'SYNTHETIC Little Dinosaur',
  'SYNTHETIC Flash Dinosaur',
  'SYNTHETIC Shy Colossus',
  'SYNTHETIC Landbound Guard',
  'SYNTHETIC Healthy Charger',
  'SYNTHETIC Grounding Aura',
  'SYNTHETIC Calm Down',
  'SYNTHETIC Doubling Mystic',
  'SYNTHETIC Rich Rock',
  'SYNTHETIC Chameleon Rock',
  'SYNTHETIC Twin Spring',
  'SYNTHETIC Elk Aura',
  'SYNTHETIC Elk Blade',
  'SYNTHETIC Blue Wizard Aura',
  'SYNTHETIC Clockwork Bear',
  'SYNTHETIC Surge Field',
  'SYNTHETIC Might Doubler',
  'SYNTHETIC Hide Doubler',
  'SYNTHETIC Spider Fog',
  'SYNTHETIC Big Fog',
  'SYNTHETIC Their Fog',
  'SYNTHETIC Trample Bite Either',
  'SYNTHETIC Trample Bite',
  'SYNTHETIC Plain Bite',
  'SYNTHETIC Escalating Charm',
  'SYNTHETIC Costly Both',
  'SYNTHETIC Escalating Kicker Charm',
  'SYNTHETIC Fixed Pair',
  'SYNTHETIC Titan Tamer',
  'SYNTHETIC Small Thrift Ring',
  'SYNTHETIC Land Digger',
  'SYNTHETIC Lucky Dig',
  'SYNTHETIC Big Seeker',
  'SYNTHETIC Land Scout',
  'SYNTHETIC Tapped Scout',
  'SYNTHETIC Duel',
  'SYNTHETIC Swarm Predation',
  'SYNTHETIC Twin Brawl',
  'SYNTHETIC Free Cast Rite',
  'SYNTHETIC Small Free Rite',
  'SYNTHETIC Quick Free Rite',
  'SYNTHETIC Quick Free Play Rite',
  'SYNTHETIC Free Spell Rite',
  'SYNTHETIC Free Play Rite',
  'SYNTHETIC Hidden Cache',
  'SYNTHETIC Cache Smasher',
  'SYNTHETIC Divided Rampage',
  'SYNTHETIC Measured Volley',
  'SYNTHETIC Arc Volley',
  'SYNTHETIC Graveyard Scavenger',
  'SYNTHETIC Thicket Growth',
  'SYNTHETIC Trampling Sage',
  'SYNTHETIC Counter Mentor',
  'SYNTHETIC Surging Brute',
] as const;

/** The land of the Dinosaurs slice: Hideaway 4, enters tapped. */
export const DINOSAUR_LAND_NAMES = ['SYNTHETIC Hidden Vault'] as const;

/** The Dinosaurs slice cards twice each, with real bodies and cheap removal for the fights and the divided damage. */
export const DINOSAUR_SPELLS = [
  ...supported(DINOSAUR_NAMES),
  ...supported(DINOSAUR_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Basic lands and the Hideaway land, which is played twice as often as each basic land. */
export const DINOSAUR_LANDS = [
  ...supported(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']),
  ...supported(DINOSAUR_LAND_NAMES),
  ...supported(DINOSAUR_LAND_NAMES),
];

/**
 * SYNTHETIC cards of the Angels slice (D-149): life gain with a bonus and "whenever you gain life", counters added to a permanent,
 * several creatures attacking, creatures that enter with counters, commanders entering or attacking, proliferate, a creature that can't be
 * cast early or lose, hexproof for the player, prevention to the creature itself, a tax on blocking, mana to spend only on some spells
 * or of the chosen color, an exile that ends when the source leaves with a slot for each opponent, an Aura that enters by an effect, a
 * keyword granted to Clues, a grant to creatures with flying, and an alternative cost that taps four creatures with flying. Used by the
 * 'angels' deck style and kept out of every other pool.
 */
export const ANGEL_NAMES = [
  'SYNTHETIC Quiet Shrine',
  'SYNTHETIC Banishing Light Sorcery',
  'SYNTHETIC Ruin Angel',
  'SYNTHETIC Angelic Mantle',
  'SYNTHETIC Counter Sleuth',
  'SYNTHETIC Warded Angel',
  'SYNTHETIC Undying Herald',
  'SYNTHETIC Shielded Seraph',
  'SYNTHETIC Stone Seraph',
  'SYNTHETIC Late Avenger',
  'SYNTHETIC Quick Avenger',
  'SYNTHETIC Land Atlas',
  'SYNTHETIC Truth Merchant',
  'SYNTHETIC Exalted Lord',
  'SYNTHETIC Tithe Angel',
  'SYNTHETIC Toll Bridge',
  'SYNTHETIC Vital Angel',
  'SYNTHETIC Radiant Angel',
  'SYNTHETIC Seer Seraph',
  'SYNTHETIC Dawn Pinger',
  'SYNTHETIC Envious Angel',
  'SYNTHETIC Watchful Angel',
  'SYNTHETIC Growing Light',
  'SYNTHETIC Counter Admirer',
  'SYNTHETIC Counter Collector',
  'SYNTHETIC Mend',
  'SYNTHETIC Mend Twice',
  'SYNTHETIC Mend Nothing',
  'SYNTHETIC Mend Them',
  'SYNTHETIC Counter Boon',
  'SYNTHETIC Rot Boon',
  'SYNTHETIC Raid Marshal',
  'SYNTHETIC Choir Captain',
  'SYNTHETIC Batch Sentinel',
  'SYNTHETIC Chief Angel',
  'SYNTHETIC Type Mimic',
  'SYNTHETIC Growth Banner',
  'SYNTHETIC Withering Shrine',
  'SYNTHETIC Angel Summons',
  'SYNTHETIC Chronicle Book',
  'SYNTHETIC Command Admirer',
  'SYNTHETIC Choirmaster',
  'SYNTHETIC Spreading Growth',
  'SYNTHETIC Font Angel',
  'SYNTHETIC Builder Rock',
  'SYNTHETIC Elf Shrine',
  'SYNTHETIC Mana Sink',
  'SYNTHETIC Colored Banner',
  'SYNTHETIC Colorless Tonic',
  'SYNTHETIC Grasp of Law',
  'SYNTHETIC Banishing Warden',
  'SYNTHETIC Dispel Enchantment',
  'SYNTHETIC Mighty Aura',
  'SYNTHETIC Guardian Aura',
  'SYNTHETIC Rise Again',
  'SYNTHETIC Dawn Shepherd',
  'SYNTHETIC Sky Blade Angel',
  'SYNTHETIC Mana Bird',
  'SYNTHETIC Wind Caller',
] as const;

/**
 * SYNTHETIC cards of the Dragons slice (D-151): cards played from exile and from the top of the library, abilities that work from the graveyard,
 * conditions on what happened this turn, mana to spend only on Dragons (with a haste rider and unspent mana that stays), a choice among named
 * options, an artifact that enters as a copy of a creature, a Saga with read ahead and "discard any number of cards", an additional combat phase,
 * Dethrone, entering attacking, other targets, once-per-turn modes, revealing and exiling from the library (Discover), beholding, paying any
 * amount of mana, and a Lieutenant. Used by the 'dragons' deck style and kept out of every other pool. The lands are `DRAGON_LAND_NAMES`.
 */
export const DRAGON_NAMES = [
  'SYNTHETIC Artifact Oracle',
  'SYNTHETIC Big Plain Drake',
  'SYNTHETIC Breaching Hoard',
  'SYNTHETIC Charge Wyrm',
  'SYNTHETIC Creature Geyser',
  'SYNTHETIC Cursed Looking Glass',
  'SYNTHETIC Discovery Rite',
  'SYNTHETIC Dragon Orb',
  'SYNTHETIC Dragon Scout',
  'SYNTHETIC Dragon Seeker',
  'SYNTHETIC Dying Dragon',
  'SYNTHETIC Echo Drake',
  'SYNTHETIC Ember Return',
  'SYNTHETIC Ember Tyrant',
  'SYNTHETIC Festive Chief',
  'SYNTHETIC Firebreather Drake',
  'SYNTHETIC Gleeful Ogre',
  'SYNTHETIC Grave Chorus',
  'SYNTHETIC Grave Echo',
  'SYNTHETIC Grave Spark',
  'SYNTHETIC Hasty Artifact Oracle',
  'SYNTHETIC Hasty Orb',
  'SYNTHETIC Hawk of Fortune',
  'SYNTHETIC Herald Trumpet',
  'SYNTHETIC Impulse Rite',
  'SYNTHETIC Lieutenant Wyrm',
  'SYNTHETIC Long Impulse Rite',
  'SYNTHETIC Luck Altar',
  'SYNTHETIC Mana Keeper Drake',
  'SYNTHETIC Maw Dragon',
  'SYNTHETIC Pack Kobold',
  'SYNTHETIC Plain Drake',
  'SYNTHETIC Reading Rite',
  'SYNTHETIC Reveal Probe',
  'SYNTHETIC Rolling Ignition',
  'SYNTHETIC Seer Drake',
  'SYNTHETIC Siege of Choices',
  'SYNTHETIC Storm Globe',
  'SYNTHETIC Tap Geyser',
  'SYNTHETIC Thrashing Wyrm',
  'SYNTHETIC Token Cheerer',
  'SYNTHETIC Usurper Wyrm',
  'SYNTHETIC Warp Bolt',
] as const;

/**
 * The cards of the Korvold slice 6 (D-185): Encore, Devour on a card and on a token, Riot of its own and given to a group, and a group that cannot be
 * countered. Used by the 'korvoldKeywords' deck style and kept out of every other pool, because they ask the questions of devour and riot (chooseOption and
 * choosePermanent as a permanent enters), which the seeded games of the other styles do not.
 */
export const KORVOLD_KEYWORD_NAMES = [
  'SYNTHETIC Devouring Brute',
  'SYNTHETIC Dragon Broodmother',
  'SYNTHETIC Encore Bear',
  'SYNTHETIC Encore Pilferer',
  'SYNTHETIC Encore Rioter',
  'SYNTHETIC Plain Ogre',
  'SYNTHETIC Rhythm of the Wild',
  'SYNTHETIC Riot Goblin',
  'SYNTHETIC Riot Token Maker',
  'SYNTHETIC Riotous Devourer',
] as const;

/**
 * The cards of the Korvold slice 7a (D-187): the sacrifice of one or more Treasures with "up to that many" targets, +1/+0 for each time a creature
 * attacked and an additional combat phase after a main phase, and an Adventure that exiles the top two cards of an opponent's library face down. Used by the
 * 'korvoldSingles' deck style and kept out of every other pool, because they ask the questions of the sacrifice (choosePermanent with a minimum of one,
 * targets with a number fixed as the ability is put on the stack) and play cards another player owns, which the seeded games of the other styles do not.
 * The legendary creature is listed once, so no deck has two of it.
 */
export const KORVOLD_SINGLE_NAMES = [
  'SYNTHETIC Feast Dragon // Taste of Riches',
  'SYNTHETIC Treasure Raider',
] as const;

/**
 * The cards of the Vraska deck program (D-208 to D-210): a creature that asks each player whether to discard their hand, energy with a random discard unless it
 * is paid, connive, a land that asks for a card to reveal and a mana source that mills a card. Used by the 'vraska' deck style and kept out of every other pool,
 * because they ask questions of other players in the middle of a resolution and a payment of energy, which the seeded games of the other styles do not.
 */
export const VRASKA_NAMES = [
  'SYNTHETIC Ruin Walker',
  'SYNTHETIC Energy Cantrip',
  'SYNTHETIC Conniver',
  'SYNTHETIC Mill Stone',
  'SYNTHETIC Copy Mirror',
  'SYNTHETIC Prepared Scout // Scout Tidings',
  // Lorehold group 3: a preparation card that becomes prepared at its controller's upkeep when a player has one or fewer cards in hand, and whose prepare spell makes each player
  // discard their hand and draw seven cards.
  'SYNTHETIC Lore Jackal // Spin of Fate',
] as const;

/**
 * The cards of the Vraska EDHREC deck program (D-216 to D-220): lands to untap, the piles of the top cards, how many cards to draw for another player, a delayed
 * mana, a batch trigger of tokens, magecraft, a sacrifice mana ability, the replacements of the creation of artifact tokens, doubled triggers, an Equipment with
 * a restricted equip and a mayPay trigger of the attackers of the opponents. Used by the 'edhrec' deck style and kept out of every other pool, because they ask
 * questions of other players in the middle of a resolution and change what other cards do.
 */
export const EDHREC_NAMES = [
  'SYNTHETIC Untap Cantrip',
  'SYNTHETIC Top Sorter',
  'SYNTHETIC Delayed Denial',
  'SYNTHETIC Mana Echo',
  'SYNTHETIC Token Watcher',
  'SYNTHETIC Spell Echoer',
  'SYNTHETIC Blood Altar',
  'SYNTHETIC Dragon Maker',
  'SYNTHETIC Thopter Automaton',
  'SYNTHETIC Twice Wizard',
  'SYNTHETIC Echo Wizard',
  'SYNTHETIC Wizard Staff',
  'SYNTHETIC Attack Roar',
  'SYNTHETIC Treasure Pair',
] as const;

/** The land of the Vraska style: a land that asks for a card of the hand to reveal as it enters. */
export const VRASKA_LAND_NAMES = ['SYNTHETIC Reveal Land'] as const;

/** The legendary one of them, once in the pool. */
export const KORVOLD_SINGLE_LEGENDS = ['SYNTHETIC Furious Minotaur'] as const;

/** The land of the Korvold slice 6: a land that is a creature, with riot. */
export const KORVOLD_KEYWORD_LAND_NAMES = ['SYNTHETIC Riot Grove'] as const;

/** The lands of the Dragons slice: mana for Dragons only, a land that returns a Dragon, and a Hideaway land. */
export const DRAGON_LAND_NAMES = [
  'SYNTHETIC Dragon Haven',
  'SYNTHETIC Dragon Sanctum',
  'SYNTHETIC Scorched Hideaway',
] as const;

/** The Dragons slice cards three times each (the pool is big), with real bodies and cheap removal. */
export const DRAGON_SPELLS = [
  ...supported(DRAGON_NAMES),
  ...supported(DRAGON_NAMES),
  ...supported(DRAGON_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Basic lands, mostly Mountains, and the lands of the slice. */
export const DRAGON_LANDS = [
  ...supported(['Mountain', 'Mountain', 'Mountain', 'Plains', 'Island', 'Swamp', 'Forest']),
  ...supported(DRAGON_LAND_NAMES),
];

/** The cards of the Korvold slice 6 three times each, with bodies and cheap removal. */
export const KORVOLD_KEYWORD_SPELLS = [
  ...supported(KORVOLD_KEYWORD_NAMES),
  ...supported(KORVOLD_KEYWORD_NAMES),
  ...supported(KORVOLD_KEYWORD_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * The cards of the Korvold slice 8a (D-189): control-changing effects (until end of turn, until the end of the controller's next turn, for as long as the
 * controller controls the permanent with the ability, and with no duration) and "whenever an opponent taps an artifact for mana". Used by the
 * 'korvoldControl' style and kept out of every other pool: a permanent that is on the other side of the table for a while is a state the seeded games of the
 * other styles do not reach.
 */
export const KORVOLD_CONTROL_NAMES = [
  'SYNTHETIC Treasure Nabber',
  'SYNTHETIC Snatch Creature',
  'SYNTHETIC Borrow Creature',
  'SYNTHETIC Lasting Theft',
  'SYNTHETIC Artifact Loan',
  'SYNTHETIC Mind Leash',
] as const;

/** The cards of the Korvold slice 8a, with the artifacts they take (mana rocks and Treasures), bodies and cheap removal. */
export const KORVOLD_CONTROL_SPELLS = [
  ...supported(KORVOLD_CONTROL_NAMES),
  ...supported(KORVOLD_CONTROL_NAMES),
  ...supported(['Sol Ring', 'Sol Ring', 'SYNTHETIC Make Treasures', 'SYNTHETIC Make Treasures']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Mountains and Islands (the cards cost red and blue), a Swamp for the removal and a Forest for the bodies. */
export const KORVOLD_CONTROL_LANDS = supported([
  'Mountain',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Swamp',
  'Forest',
]);

/**
 * The card of the damage redirection slice (D-192): the SYNTHETIC Ancient Adamantoise, which redirects all damage to its controller and their other
 * permanents to itself and keeps its damage through cleanup steps. Used by the 'adamantoise' style and kept out of every other pool: a creature that
 * takes the damage of a whole table (and that asks its controller which of several effects applies first) is a state the seeded games of the other
 * styles do not reach.
 */
export const ADAMANTOISE_NAMES = ['SYNTHETIC Ancient Adamantoise'] as const;

/** The Adamantoise three times, with the shields and the damage that meet it, attackers with infect, wither, deathtouch and trample, and removal. */
export const ADAMANTOISE_SPELLS = [
  ...supported(ADAMANTOISE_NAMES),
  ...supported(ADAMANTOISE_NAMES),
  ...supported(ADAMANTOISE_NAMES),
  ...supported([
    'SYNTHETIC Brace Three',
    'SYNTHETIC Brace Five',
    'SYNTHETIC Shield Two',
    'SYNTHETIC Shield Five',
    'SYNTHETIC Backdraft',
    'SYNTHETIC Order Blast',
    'SYNTHETIC Lifelink Bolt',
  ]),
  ...supported([
    'SYNTHETIC Infect Bear',
    'SYNTHETIC Wither Imp',
    'SYNTHETIC Deathtouch Trampler 4/4',
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Forests for the Adamantoise, Plains for the shields, Mountains for the burn, a Swamp and an Island for the removal. */
export const ADAMANTOISE_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Swamp',
  'Island',
]);

/**
 * The cards of the voting slice (D-194): the SYNTHETIC Emissary Green (a vote for profit or security whenever it attacks) and the three-option Ballot Rite.
 * Used by the 'vote' style and kept out of every other pool: a vote asks each player a question in the middle of a resolution, which the seeded games of the
 * other styles do not reach.
 */
export const VOTE_NAMES = ['SYNTHETIC Emissary Green', 'SYNTHETIC Ballot Rite'] as const;

/**
 * The cards of the meld slice (D-277 to D-282): the SYNTHETIC meld pairs, the two spells that exile or tuck a melded permanent, the watcher of the second card, the
 * restriction by mana value and an X spell. Kept out of every pool: a pair melds into one permanent that leaves as two cards and asks its owner an order (a
 * chooseOption), and a restriction changes which spells the opponents can cast, which the seeded games of the other styles do not reach. `meld-games.test.ts`
 * builds its own states with them.
 */
export const MELD_NAMES = [
  'SYNTHETIC Dusk Squire',
  'SYNTHETIC Dawn Squire',
  'SYNTHETIC Ember Squire',
  'SYNTHETIC Ash Squire',
  'SYNTHETIC Stray Squire',
  'SYNTHETIC Meld Exile',
  'SYNTHETIC Meld Tuck',
  'SYNTHETIC Meld Watcher',
  'SYNTHETIC Gatekeeper',
  'SYNTHETIC X Surge',
] as const;

/** Emissary Green three times and the rite twice, with bodies to carry the counters and cheap removal. */
export const VOTE_SPELLS = [
  ...supported(['SYNTHETIC Emissary Green']),
  ...supported(['SYNTHETIC Emissary Green']),
  ...supported(['SYNTHETIC Emissary Green']),
  ...supported(['SYNTHETIC Ballot Rite']),
  ...supported(['SYNTHETIC Ballot Rite']),
  ...supported([
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/** Forests for Emissary Green, Islands for the rite, a Mountain and a Swamp for the removal. */
export const VOTE_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Swamp',
]);

/**
 * The cards of the Ring slice (D-196): the SYNTHETIC There and Back Again (the real wording of the Saga), the Ring on its own, the watcher of "whenever
 * the Ring tempts you" and the Ring-bearer condition. Used by the 'ring' style and kept out of every other pool: the Ring asks its player which creature
 * becomes the Ring-bearer in the middle of a resolution and adds legendary, evasion and three triggered abilities to a creature, which the seeded games of
 * the other styles do not reach.
 */
export const RING_NAMES = [
  'SYNTHETIC There and Back Again',
  'SYNTHETIC Ring Rite',
  'SYNTHETIC Ring Watcher',
  'SYNTHETIC Bearer Oath',
] as const;

/**
 * The cards of the soulbond slices (D-284, D-286): the SYNTHETIC creatures whose dies ability returns them at the beginning of the next upkeep, and the SYNTHETIC
 * soulbond creatures. Used by the 'soulbond' style and kept out of every other pool: soulbond asks its controller which creature to pair with in the middle of a
 * resolution, and the returning creatures ask a "you may" and create a delayed ability, which the seeded games of the other styles do not reach.
 */
export const SOULBOND_NAMES = [
  'SYNTHETIC Ember Cub',
  'SYNTHETIC Grave Thief',
  'SYNTHETIC Soulbound Squire',
  'SYNTHETIC Soulbound Seraph',
  'SYNTHETIC Soulbound Giant',
  'SYNTHETIC Soulbound Glider',
  'SYNTHETIC Bonded Hound',
] as const;

/**
 * The cards of the piles slice (D-303): the SYNTHETIC spells that reveal the top cards of the library and have a player separate them into two piles. Used by the 'piles' style and
 * kept out of every other pool: they ask the other player which cards form a pile, and then which pile goes where, in the middle of a resolution.
 */
export const PILES_NAMES = [
  'SYNTHETIC Pile Reading',
  'SYNTHETIC Pile Offering',
  'SYNTHETIC Pile Tithe',
] as const;

/** The piles style: the three pile spells several times (the controller or an opponent separates, the pile goes to the hand or the graveyard), bodies and a little removal. */
export const PILES_SPELLS = [
  ...supported(['SYNTHETIC Pile Reading']),
  ...supported(['SYNTHETIC Pile Reading']),
  ...supported(['SYNTHETIC Pile Reading']),
  ...supported(['SYNTHETIC Pile Offering']),
  ...supported(['SYNTHETIC Pile Offering']),
  ...supported(['SYNTHETIC Pile Tithe']),
  ...supported(['SYNTHETIC Pile Tithe']),
  ...supported([
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
    'Grizzly Bears',
    'Wall of Stone',
    'Serra Angel',
    'Giant Spider',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/** Blue for the pile spells, the others for the bodies and the removal. */
export const PILES_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Island',
  'Plains',
  'Forest',
  'Swamp',
  'Mountain',
]);

/**
 * The SYNTHETIC repeatable-mode cards (D-344, CR 700.2d): "Choose three. You may choose the same mode more than once." on a spell, an enters trigger and an activated
 * ability, and a choice of up to two. Used by the 'repeatable' style and kept out of every other pool: the generic pools stay as they were, so no seeded game of another style
 * changes.
 */
export const REPEATABLE_NAMES = [
  'SYNTHETIC Triple Charm',
  'SYNTHETIC Artifact Charm',
  'SYNTHETIC Up To Charm',
  'SYNTHETIC Repeat Greeter',
  'SYNTHETIC Repeat Totem',
] as const;

/** The repeatable style: each card of the slice three times, bodies to aim at, the artifacts the destroy mode looks for, and a little removal. */
export const REPEATABLE_SPELLS = [
  ...supported(REPEATABLE_NAMES),
  ...supported(REPEATABLE_NAMES),
  ...supported(REPEATABLE_NAMES),
  ...supported(['SYNTHETIC Signet', 'Sol Ring', 'SYNTHETIC Signet']),
  ...supported(['Grizzly Bears', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/** Red, blue and green for the cards of the slice, a little of the others for the bodies. */
export const REPEATABLE_LANDS = supported([
  'Mountain',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Forest',
  'Forest',
  'Plains',
]);

/**
 * The cards of the Niv-Mizzet draw slice (D-331 to D-333): the SYNTHETIC cards that skip a draw while the library has no cards in it, and the creatures that draw when a source deals
 * noncombat damage to an opponent. Used by the 'nivDraw' style and kept out of every other pool: a skipped draw changes whether a player loses to an empty library, and the
 * draw trigger adds triggers to the stack in the middle of other spells.
 */
/** The graveyard casters of the Niv-Mizzet deck (D-350): they ask whether to cast a card, so they stay out of the generic pools. */
export const NIV_GROUP_3_C_NAMES = [
  'SYNTHETIC Graveyard Caster',
  'SYNTHETIC Plain Graveyard Caster',
  'SYNTHETIC Any Mana Caster',
  'SYNTHETIC Exile Instead Caster',
  'SYNTHETIC Snowy Study',
  'SYNTHETIC Colorless Study',
  'SYNTHETIC Mixed Study',
  'SYNTHETIC Bloody Study',
  'SYNTHETIC Quiet Cub',
] as const;

/** The additional beginning phase card of the Hashaton deck (D-356): the extra untap, upkeep and draw steps change the turns of the generic pools, which games-100 expects only from dedicated styles. */
export const HASHATON_G7_NAMES = ['SYNTHETIC Second Sun Sphinx'] as const;

/**
 * The SYNTHETIC cards of group 8 of the Hashaton deck (D-358 to D-361): a sacrifice that is not optional with a return behind it, a loot with a conditional drain and a
 * cast permission whose spell is exiled instead. They ask their questions (which creature to sacrifice, what to discard) in the middle of resolutions, which games-100 expects
 * only from dedicated styles, so they stay out of the generic pools.
 */
export const HASHATON_G8_NAMES = [
  'SYNTHETIC Grim Exchange',
  'SYNTHETIC Spell Looter',
  'SYNTHETIC Spell Reaver',
  'SYNTHETIC Spell Borrower',
  'SYNTHETIC Spell Desecrator',
] as const;

/**
 * The cards of group 4 of the Hashaton deck (D-367 to D-371): amass (it asks which Army gets the counters and makes tokens a replacement effect may change), the static
 * that gives Zombie tokens hexproof and menace, the token replacement cards, and the spell that gives a creature four keywords until end of turn. They stay out of every
 * generic pool: the question of the Army is asked only by the dedicated tests, and a token replacement changes how many tokens other cards make.
 */
export const HASHATON_G4_NAMES = [
  'SYNTHETIC Amass Rite',
  'SYNTHETIC Amass Orcs Rite',
  'SYNTHETIC Amass X Rite',
  'SYNTHETIC Amass Watcher',
  'SYNTHETIC Orc Army Veteran',
  'SYNTHETIC Soldier Army Recruit',
  'SYNTHETIC Army Recruiter',
  'SYNTHETIC Soldier Maker',
  'SYNTHETIC Avatar Surge',
  'SYNTHETIC Winged Bear',
] as const;

/**
 * The SYNTHETIC cards of group 1 of the Hashaton deck (D-372 to D-374): the sacrifice-discard-lose-life trigger asks the opponent what to sacrifice and what to discard (a
 * choosePermanent and a chooseCards in the middle of a resolution), the cycle-or-discard trigger puts counters on every creature of the opponents each time a card is discarded,
 * and the combat damage and draw-discard cards change which decisions the generic pools see. They stay out of every pool: games-100 expects those decisions only from dedicated styles.
 */
export const HASHATON_G1_NAMES = [
  'SYNTHETIC Bog Frog',
  'SYNTHETIC Walker Hit Watcher',
  'SYNTHETIC Cycle Fiend',
  'SYNTHETIC Discard Tithe',
  'SYNTHETIC Grave Tither',
  'SYNTHETIC Grave Other Tither',
  'SYNTHETIC Cruel Archon',
  'SYNTHETIC Mending Rite',
] as const;

/**
 * The SYNTHETIC cards of group 10 of the Hashaton deck (D-386 to D-389): "As an additional cost to cast this spell, discard X cards", with "Return X target
 * creature cards from your graveyard to your hand" (a target slot of as many targets as X), X damage, "Draw X cards" or flashback, and a creature that triggers on a
 * discard. They ask X before the targets and a discard in the middle of a cast, which games-100 expects only from dedicated styles, so they stay out of the generic pools.
 */
export const HASHATON_G10_NAMES = [
  'SYNTHETIC Dream Recall',
  'SYNTHETIC Dream Replay',
  'SYNTHETIC Dream Burn',
  'SYNTHETIC Dream Rummage',
  'SYNTHETIC Dream Mourner',
] as const;

/** The hashatonDiscardX style: each spell of the group, the recursion twice (the card of the issue), bodies to put in the graveyard, removal and burn to fill it. */
export const HASHATON_G10_SPELLS = [
  ...supported(HASHATON_G10_NAMES),
  ...supported(['SYNTHETIC Dream Recall', 'SYNTHETIC Dream Recall', 'SYNTHETIC Dream Replay']),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Black for the recursion, red for the burn and blue for the rummage, a little green for the bodies. */
export const HASHATON_G10_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Forest',
]);

/**
 * The SYNTHETIC cards of group 5 of the Danitha deck (D-405 to D-408): a search that puts the card on top after the shuffle (a `chooseCards` search with a reveal), an Aura
 * that asks the controller whether to move onto each creature that enters (a `confirmOptional` in the middle of other turns), an Aura with a blight cost (a `choosePermanent` of
 * purpose `blight`, asked in the middle of an activation) and Auras that can be cast at flash timing when they target a commander (a cast at an unusual time). They change which
 * answers the generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const DANITHA_G5_NAMES = [
  'SYNTHETIC Grove Warden',
  'SYNTHETIC Quiet Tutor',
  'SYNTHETIC Wandering Aura',
  'SYNTHETIC Loyal Wanderer',
  'SYNTHETIC Blighting Aura',
  'SYNTHETIC Blight Scholar',
  'SYNTHETIC Warding Aura',
  'SYNTHETIC Crowd Aura',
  'SYNTHETIC Idle Flash Spell',
] as const;

/** The danithaG5 style: every card of the group, creatures to enchant, to blight and to enter, and removal that the commander-flash Aura answers. */
export const DANITHA_G5_SPELLS = [
  ...supported(DANITHA_G5_NAMES),
  ...supported(DANITHA_G5_NAMES),
  ...supported(['Lightning Bolt', 'Murder']),
  ...supported(['SYNTHETIC Might Aura', 'SYNTHETIC Curse Aura']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White for the Auras, black for the removal, a little green for the bodies. */
export const DANITHA_G5_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Swamp',
  'Swamp',
  'Mountain',
  'Forest',
  'Forest',
]);

/**
 * The SYNTHETIC cards of group 4 of the Danitha deck (D-416 to D-421): three Auras with Umbra armor (one of them enchants only a modified creature) and the creature that
 * pumps the other modified creatures and makes Auras and Equipment cheaper. Umbra armor replaces a destruction, and with a regeneration shield or a second Umbra Aura on the
 * same creature the controller is asked in what order (a `chooseOption` of purpose `replacement`, in the middle of a resolution or of the state-based actions). That question
 * changes which answers the generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const DANITHA_G4_NAMES = [
  'SYNTHETIC Umbra Hide',
  'SYNTHETIC Umbra Veil',
  'SYNTHETIC Umbra Mantle',
  'SYNTHETIC Modified Rallier',
] as const;

/** The danithaG4 style: every card of the group twice, creatures with and without regeneration, the removal that destroys them, and Auras, Equipment and counters that make a creature modified. */
export const DANITHA_G4_SPELLS = [
  ...supported(DANITHA_G4_NAMES),
  ...supported(DANITHA_G4_NAMES),
  ...supported(['SYNTHETIC Regenerating Troll', 'SYNTHETIC Regrowth Charm']),
  ...supported(['Lightning Bolt', 'Murder', 'SYNTHETIC Final Smite', 'SYNTHETIC Wrath']),
  ...supported(['SYNTHETIC Might Aura', 'SYNTHETIC Blade']),
  ...supported([
    'Grizzly Bears',
    'Grizzly Bears',
    'Giant Spider',
    'Llanowar Elves',
    'Typhoid Rats',
  ]),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Green for the Auras, black for the regeneration and the removal, a little red and white for the rest. */
export const DANITHA_G4_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Swamp',
  'Swamp',
  'Plains',
  'Plains',
  'Mountain',
]);

/**
 * The SYNTHETIC cards of group 3 of the Danitha deck (D-422 to D-428): a creature and Auras that count what is attached, a sorcery that destroys the creatures that are not
 * enchanted, Auras that read the color of the creature, another Aura on it and the turn they entered, an Aura that makes Equip abilities and Aura spells cheaper when they target the
 * creature it enchants (the targets decision offers only the targets after which the cost can be paid), and an Equipment with an expensive Equip. The optional draw, the board wipe and
 * the cast that restricts its targets change which answers the generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const DANITHA_G3_NAMES = [
  'SYNTHETIC Aura Weaver',
  'SYNTHETIC Aura Scholar',
  'SYNTHETIC Bare Purge',
  'SYNTHETIC Armor of Many',
  'SYNTHETIC Twin Face Aura',
  'SYNTHETIC Dual Hue Aura',
  'SYNTHETIC Flash Ward Aura',
  'SYNTHETIC Strong Spine Aura',
  'SYNTHETIC Costly Blade',
] as const;

/** The danithaG3 style: every card of the group twice, other Auras and Equipment to attach, bodies of every color to enchant, and removal to answer. */
export const DANITHA_G3_SPELLS = [
  ...supported(DANITHA_G3_NAMES),
  ...supported(DANITHA_G3_NAMES),
  ...supported(['SYNTHETIC Might Aura', 'SYNTHETIC Wings Aura', 'SYNTHETIC Blade']),
  ...supported(['Lightning Bolt', 'Murder']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White for the Auras, green for the bodies and the Equip, a little red and black for the removal. */
export const DANITHA_G3_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Forest',
  'Forest',
  'Forest',
  'Island',
  'Mountain',
  'Swamp',
]);

/**
 * The SYNTHETIC cards of group 6 of the Danitha deck (D-430, D-431): a batch combat damage trigger and a look-back trigger over creatures with power greater than their
 * base power, a spell that destroys one, and spells that put keyword counters (reach, deathtouch, flying, first strike, double strike, exalted) on a creature. They change which
 * creatures have which keywords during a game, which the generic pools are not built to follow.
 */
export const DANITHA_G6_NAMES = [
  'SYNTHETIC Base Power Batch Watcher',
  'SYNTHETIC Surge Mourner',
  'SYNTHETIC Viper Boon',
  'SYNTHETIC Strike Boon',
  'SYNTHETIC Exalting Boon',
  'SYNTHETIC Overgrowth Snare',
] as const;

/** The danithaG6 style: every card of the group twice, and bodies to put the counters on. */
export const DANITHA_G6_SPELLS = [
  ...supported(DANITHA_G6_NAMES),
  ...supported(DANITHA_G6_NAMES),
  ...supported(['Lightning Bolt', 'Murder']),
  ...supported(['SYNTHETIC Might Aura', 'SYNTHETIC Growth Spurt']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Green, white and black for the counters, a little red for the removal. */
export const DANITHA_G6_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Plains',
  'Plains',
  'Swamp',
  'Swamp',
  'Mountain',
]);

/**
 * The SYNTHETIC cards of group 7 of the Danitha deck (D-433): modal spells whose modes have a cost listed before the effect (Tiered): a "choose one" with three tiers
 * (one costing {0}), a "choose one or more" whose modes all cost something, and a "choose one" with one costed mode. They put a `chooseModes` question in front of every cast whose
 * mana the caster can only partly spend, which games-100 expects only from dedicated styles.
 */
export const DANITHA_G7_NAMES = [
  'SYNTHETIC Tiered Ward',
  'SYNTHETIC Costed Pair',
  'SYNTHETIC Half Costed Choice',
] as const;

/** The danithaG7 style: every card of the group three times, bodies to protect and aim at, and a burn spell to respond to. */
export const DANITHA_G7_SPELLS = [
  ...supported(DANITHA_G7_NAMES),
  ...supported(DANITHA_G7_NAMES),
  ...supported(DANITHA_G7_NAMES),
  ...supported(['Lightning Bolt', 'Murder']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White, red and blue for the three cards, a little black for the removal. */
export const DANITHA_G7_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Swamp',
]);

/**
 * The SYNTHETIC cards of group 1 of the Feather deck (D-450 to D-452): "gains protection from the color of your choice until end of turn" (a `chooseOption` of purpose
 * `protectionColor` in the middle of a resolution, for one creature and for a group), "gains protection from red until end of turn" and "draw a card, then +1/+0 for each card you've
 * drawn this turn". The color question is a decision kind that games-100 expects only from dedicated styles, so the group is kept out of every generic pool.
 */
export const FEATHER_G1_NAMES = [
  'SYNTHETIC Feather Ward',
  'SYNTHETIC Feather Rally',
  'SYNTHETIC Feather Veil',
  'SYNTHETIC Feather Fist',
] as const;

/** The featherG1 style: every card of the group three times, bodies to protect, burn and removal to respond to, and a card-draw spell. */
export const FEATHER_G1_SPELLS = [
  ...supported(FEATHER_G1_NAMES),
  ...supported(FEATHER_G1_NAMES),
  ...supported(FEATHER_G1_NAMES),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Raging Goblin']),
];

/** White for the protection, red for the burn and the pump, blue for the card draw, a little black for the removal. */
export const FEATHER_G1_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Swamp',
]);

/**
 * The SYNTHETIC cards of group 1 of the Gisa deck (D-472 to D-476): Afflict N and a group that has it, a group that has swampwalk, a cost that taps an untapped Zombie with
 * abilities that turn a land into a Swamp and give a creature swampwalk, the second main phase trigger that reads the turn's combat damage by Zombies and asks which creature card to
 * return from the graveyard, and the Zombie token with power 6 or greater that gains lifelink as it attacks. The cost asks which Zombies to tap, the trigger asks cards from the
 * graveyard and the abilities ask targets: questions games-100 expects only from dedicated styles, so the group is kept out of every generic pool.
 */
export const GISA_G1_NAMES = [
  'SYNTHETIC Afflict Monarch',
  'SYNTHETIC Walk Master',
  'SYNTHETIC Trail Scout',
  'SYNTHETIC Horde Banner',
  'SYNTHETIC Gisa Zombie',
] as const;

/** The gisaG1 style: every card of the group three times (the Zombie body five), removal and burn to kill them, and plain bodies to block. */
export const GISA_G1_SPELLS = [
  ...supported(GISA_G1_NAMES),
  ...supported(GISA_G1_NAMES),
  ...supported(GISA_G1_NAMES),
  ...supported(['SYNTHETIC Gisa Zombie', 'SYNTHETIC Gisa Zombie']),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
];

/** Black for the Zombies, a few of every other basic land so that swampwalk and "becomes a Swamp" are sometimes the difference. */
export const GISA_G1_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Forest',
  'Forest',
  'Mountain',
  'Island',
]);

/**
 * The SYNTHETIC cards of group 2 of the Feather deck (D-443 to D-448): a creature that gives commander creatures +2/+2 and indestructible (the commander of the deck is the one it
 * reads), a bite with "another target creature" and a damage spell with two amounts to two targets (two target questions in one cast, with a differ rule), a creature with a trigger of
 * three events and "Monstrosity 5", a modal spell with a counter-and-untap mode and a bounce mode (a `chooseModes` question), and a land whose counter ability is only for sorcery timing
 * after an instant or sorcery spell was cast this turn. The modal question and the targets of each cast change which answers the generic pools ask for, which games-100 expects
 * only from dedicated styles.
 */
export const FEATHER_G2_NAMES = [
  'SYNTHETIC Commander Guard',
  'SYNTHETIC Hammer Blow',
  'SYNTHETIC Twin Strike',
  'SYNTHETIC Spike Toy',
  'SYNTHETIC Way Light',
  'SYNTHETIC Oracle Hall',
] as const;

/** The featherG2 style: every spell of the group three times, bodies to aim at (a Vehicle too), and instants and a sorcery to wake the land. */
export const FEATHER_G2_SPELLS = [
  ...supported(FEATHER_G2_NAMES.filter((n) => n !== 'SYNTHETIC Oracle Hall')),
  ...supported(FEATHER_G2_NAMES.filter((n) => n !== 'SYNTHETIC Oracle Hall')),
  ...supported(FEATHER_G2_NAMES.filter((n) => n !== 'SYNTHETIC Oracle Hall')),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Scout Skiff', 'SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White, red and black for the cards of the group, the land of the group twice, the rest basic. */
export const FEATHER_G2_LANDS = supported([
  'SYNTHETIC Oracle Hall',
  'SYNTHETIC Oracle Hall',
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Swamp',
  'Island',
]);

/**
 * The SYNTHETIC cards of group 5 of the Gisa deck (D-478 to D-482): a creature with decayed, a sorcery that gives decayed until end of turn and one that puts a decayed counter, an
 * artifact that grows corpse counters and is sacrificed for that many decayed Zombies, a creature with an end step trigger that has an intervening "if you control no creatures with
 * decayed", a Zombie with cycling and "you may have target player lose life equal to the number of Zombies on the battlefield", and a creature that escapes with two +1/+1 counters.
 * They put the sacrifice of decayed creatures at end of combat, an optional trigger with a target player and an escape cost question into games, which games-100 expects only from
 * dedicated styles.
 */
export const GISA_G5_NAMES = [
  'SYNTHETIC Decayed Husk',
  'SYNTHETIC Rot Touch',
  'SYNTHETIC Rot Seed',
  'SYNTHETIC Corpse Vault',
  'SYNTHETIC Husk Raiser',
  'SYNTHETIC Rot Cycler',
  'SYNTHETIC Grave Strider',
] as const;

/** The gisaG5 style: every card of the group three times, bodies to aim the sorceries at and to die for the corpse counters, and removal to fill the graveyard. */
export const GISA_G5_SPELLS = [
  ...supported(GISA_G5_NAMES),
  ...supported(GISA_G5_NAMES),
  ...supported(GISA_G5_NAMES),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
];

/** Black for the cards of the group, the rest basic. */
export const GISA_G5_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Plains',
  'Island',
  'Forest',
]);

/**
 * The SYNTHETIC cards of group 3 of the Feather deck (D-437 to D-439): creatures with a cast trigger on the spells that target them (counters, a card drawn once each turn,
 * scry), the exile of an instant or sorcery as it resolves with its return to the hand at the end step, the copy of a spell for each other creature it could target (Zada and Mirrorwing
 * style), and a spell with two targets. They put copies of spells, delayed returns and `orderTriggers` questions into games, which the generic pools are not built to follow.
 */
export const FEATHER_G3_NAMES = [
  'SYNTHETIC Heroic Captain',
  'SYNTHETIC Heroic Scout',
  'SYNTHETIC Cast Draw Knight',
  'SYNTHETIC Spell Recycler',
  'SYNTHETIC Echo Grinder',
  'SYNTHETIC Mirror Wyrm',
  'SYNTHETIC Paired Boost',
] as const;

/**
 * The featherG3 style: every card of the group three times, many spells that target a creature (random agents aim one at a creature of the group often enough for the copies and the
 * triggers to happen in 100 games), an Equipment, and bodies to aim them at.
 */
export const FEATHER_G3_SPELLS = [
  ...supported(FEATHER_G3_NAMES),
  ...supported(FEATHER_G3_NAMES),
  ...supported(FEATHER_G3_NAMES),
  ...supported(['Unsummon', 'Unsummon', 'Unsummon', 'Unsummon', 'Unsummon', 'Unsummon']),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt', 'Murder']),
  ...supported(['SYNTHETIC Blade']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3']),
];

/** White and red for the creatures, blue for Unsummon, a little black for the removal. */
export const FEATHER_G3_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Swamp',
]);

/**
 * The SYNTHETIC cards of group 4 of the Gisa deck (D-459 to D-462): a Whip that returns a creature card from the graveyard with haste, exiles it at the end step and exiles it
 * instead of letting it leave (a target in the graveyard, a delayed trigger and a replacement), an artifact that makes the activated abilities of creature cards in your graveyard cost
 * {1} less, a creature whose ability works from the hand (a reveal cost, only in its controller's turn) and whose enters trigger destroys the creatures with its counter, and a Vacuum
 * that exiles a card with a linked ability and is sacrificed to put the creature cards it exiled onto the battlefield as 1/1 Spirits with flying counters. They put abilities from the
 * hand and from graveyards, targets in graveyards and delayed triggers into games, which the generic pools are not built to follow.
 */
export const GISA_G4_NAMES = [
  'SYNTHETIC Grave Whip',
  'SYNTHETIC Grave Tools',
  'SYNTHETIC Prey Hunter',
  'SYNTHETIC Soul Vacuum',
] as const;

/**
 * The gisaG4 style: every card of the group three times, creatures with a graveyard ability (unearth) for the Tools to cheapen, creatures to die and to put counters on, and removal
 * to fill the graveyards for the Whip and the Vacuum.
 */
export const GISA_G4_SPELLS = [
  ...supported(GISA_G4_NAMES),
  ...supported(GISA_G4_NAMES),
  ...supported(GISA_G4_NAMES),
  ...supported(['SYNTHETIC Unearth Shade', 'SYNTHETIC Unearth Shade', 'SYNTHETIC Unearth Gnoll']),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Murder', 'Murder']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Black for the cards of the group (all of them cost black or nothing), a little red for the removal and the Gnoll. */
export const GISA_G4_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Plains',
  'Forest',
]);

/** Style pairs of the Gisa group 4 soak test (D-459 to D-462): a mirror match and both mixed ways. */
export const GISA_G4_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['gisaG4', 'gisaG4'],
  ['gisaG4', 'spells'],
  ['spells', 'gisaG4'],
];

/** Style pairs of the Feather group 3 soak test (D-437 to D-439): a mirror match and both mixed ways. */
export const FEATHER_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['featherG3', 'featherG3'],
  ['featherG3', 'spells'],
  ['spells', 'featherG3'],
];

/**
 * The SYNTHETIC cards of group 3 of the Hylda deck (issue 42): a sorcery that draws for each tapped creature a target opponent controls, a creature with X in its cost that draws X
 * cards as it enters (the X of the spell, CR 107.3m) and taps a permanent when its controller casts a blue spell, a creature that fetches a basic Plains when an opponent controls more
 * lands, a creature that shuffles itself and a stunned creature into their owners' libraries, a Tiered instant (one tapped creature, any number of tapped creatures with different
 * controllers, all of them), a creature with a modal trigger of noncreature spells (tap, first strike and lifelink, flicker), a landfall enchantment whose mode may tap or untap, an
 * instant with two named modes and an instant that gives a player and their permanents hexproof and prevents the damage of black and red sources. They ask `chooseX`, `chooseModes`,
 * `chooseOption` of purpose `effect` (tap, untap or neither), the targets of a slot with different controllers and a search: questions games-100 expects only from dedicated styles.
 */
export const HYLDA_G3_NAMES = [
  'SYNTHETIC Dream Raider',
  'SYNTHETIC Mana Scholar',
  'SYNTHETIC Landless Hound',
  'SYNTHETIC Tide Shuffler',
  'SYNTHETIC Tiered Smiter',
  'SYNTHETIC Spellcast Monk',
  'SYNTHETIC Tide Keeper',
  'SYNTHETIC Sentry Slip',
  'SYNTHETIC Warding Prayer',
] as const;

/** The hyldaG3 style: every card of the group three times, bodies to tap, shuffle and destroy, and burn for the noncreature spells. */
export const HYLDA_G3_SPELLS = [
  ...supported(HYLDA_G3_NAMES),
  ...supported(HYLDA_G3_NAMES),
  ...supported(HYLDA_G3_NAMES),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Divination']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White and blue for the cards of the group (a basic Plains to fetch), a little red for the burn. */
export const HYLDA_G3_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
]);

/** Style pairs of the Hylda group 3 soak test (issue 42): a mirror match and both mixed ways. */
export const HYLDA_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hyldaG3', 'hyldaG3'],
  ['hyldaG3', 'spells'],
  ['spells', 'hyldaG3'],
];

/**
 * The SYNTHETIC cards of "{T}, Sacrifice one or more artifacts: Choose a color. Target player adds three mana of the chosen color for each artifact sacrificed this way." (issue 258,
 * D-583 to D-587): the artifact that does it, a second artifact with the same cost that draws, a sorcery that makes three Treasure tokens (artifacts to give up), an instant that
 * counters an activated ability and an artifact creature. They ask a target, `choosePermanent` of a sacrifice of one to all of the artifacts, and `chooseOption` of the five colors as an
 * ability resolves: questions games-100 expects only from dedicated styles.
 */
export const SACRIFICE_MANA_NAMES = [
  'SYNTHETIC Lotus Engine',
  'SYNTHETIC Lotus Reader',
  'SYNTHETIC Lotus Mint',
  'SYNTHETIC Lotus Hush',
  'SYNTHETIC Lotus Golem',
] as const;

/** The sacrificeMana style: every card of the group three times, artifacts and Treasures to give up, bodies, and burn. */
export const SACRIFICE_MANA_SPELLS = [
  ...supported(SACRIFICE_MANA_NAMES),
  ...supported(SACRIFICE_MANA_NAMES),
  ...supported(SACRIFICE_MANA_NAMES),
  ...supported(['SYNTHETIC Trinket', 'SYNTHETIC Trinket', 'SYNTHETIC Trinket', 'Sol Ring']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
  ...supported(['Lightning Bolt', 'Divination']),
];

/** Blue for the counterspell of the group, the rest for the artifacts and the creatures. */
export const SACRIFICE_MANA_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Plains',
  'Plains',
  'Mountain',
  'Forest',
  'Swamp',
  'Island',
]);

/** Style pairs of the sacrifice-for-mana soak test (issue 258): a mirror match and both mixed ways. */
export const SACRIFICE_MANA_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['sacrificeMana', 'sacrificeMana'],
  ['sacrificeMana', 'spells'],
  ['spells', 'sacrificeMana'],
];

/**
 * The SYNTHETIC cards of group 2 of the Gisa deck (D-464 to D-468): a lord with ward that costs mana and life and a trigger on committing a crime (two Zombie Rogue tokens, once
 * each turn), a creature card that comes back from the graveyard when its controller commits a crime and pays {B} (a `confirmOptional` question from the graveyard), a creature that
 * drains when its controller creates or sacrifices a token, a creature that draws when others die (once each turn), two helpers that commit a crime (an activated ability and a
 * triggered ability that target), a token maker and a sweeper. The payment questions and the trigger from the graveyard change which answers the generic pools ask for, which games-100
 * expects only from dedicated styles.
 */
export const GISA_G2_NAMES = [
  'SYNTHETIC Crypt Warlock',
  'SYNTHETIC Restless Digger',
  'SYNTHETIC Token Leech',
  'SYNTHETIC Grave Scholar',
  'SYNTHETIC Needle Rogue',
  'SYNTHETIC Entry Stinger',
  'SYNTHETIC Rat Swarm',
  'SYNTHETIC Grim Sweep',
] as const;

/** The gisaG2 style: every card of the group three times, and removal and burn that target (crimes), and bodies to aim them at. */
export const GISA_G2_SPELLS = [
  ...supported(GISA_G2_NAMES),
  ...supported(GISA_G2_NAMES),
  ...supported(GISA_G2_NAMES),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt', 'Murder', 'Murder']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Black for the creatures and the payments, red for the burn. */
export const GISA_G2_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Mountain',
]);

/** Style pairs of the Gisa group 2 soak test (D-464 to D-468): a mirror match and both mixed ways. */
export const GISA_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['gisaG2', 'gisaG2'],
  ['gisaG2', 'spells'],
  ['spells', 'gisaG2'],
];

/**
 * The SYNTHETIC cards of group 1 of the Hylda deck (D-510 to D-514): a creature that makes a modal reflexive ability when its controller pays {1} after tapping an untapped creature of
 * an opponent, a creature that pays {1}{U} when it attacks to tap a creature (and grows when its controller taps one), a creature that taps and stuns on entering and draws once each turn,
 * an enchantment that draws when a creature of an opponent becomes tapped but not as an attacker, a creature that taps one creature of each opponent when it attacks, a creature that taps
 * permanents when its controller scries, a creature that gives protection from a card type of its controller's choice, and three tap and scry helpers. The payment and mode questions, the
 * targets of the reflexive abilities and the card type choice change which answers the generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const HYLDA_G1_NAMES = [
  'SYNTHETIC Frost Warlock',
  'SYNTHETIC Chill Sentry',
  'SYNTHETIC Numbing Merfolk',
  'SYNTHETIC Watchful Circle',
  'SYNTHETIC Hammer Dwarf',
  'SYNTHETIC Tide Pilot',
  'SYNTHETIC Citadel Halfling',
  'SYNTHETIC Frost Touch',
  'SYNTHETIC Tidal Hush',
  'SYNTHETIC Clear Sight',
] as const;

/** The hyldaG1 style: every card of the group twice, and bodies to tap and to protect. */
export const HYLDA_G1_SPELLS = [
  ...supported(HYLDA_G1_NAMES),
  ...supported(HYLDA_G1_NAMES),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
  ...supported(['Lightning Bolt', 'Lightning Bolt']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** White and blue for the creatures and the payments, a little red for the burn the protection answers. */
export const HYLDA_G1_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
]);

/** Style pairs of the Hylda group 1 soak test (D-510 to D-514): a mirror match and both mixed ways. */
export const HYLDA_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hyldaG1', 'hyldaG1'],
  ['hyldaG1', 'spells'],
  ['spells', 'hyldaG1'],
];

/**
 * The SYNTHETIC cards of group 1 of the Prismari deck (issue 87, D-638 to D-645): a creature that makes a Myr token each combat and has the other tokens become copies of a token it
 * chooses, a creature that populates and gives the token haste until the end step, a creature that makes tapped and attacking copies of its tokens, one that makes X copies of a
 * creature, a kicker spell that copies a creature, a strive spell with any number of targets, a creature that becomes a copy of another creature with myriad, the two prepared
 * creatures (prepared when a creature token deals combat damage, when a spell of mana value 5 or more is cast from the hand) and the spells and token makers that feed them. They ask
 * `choosePermanent` (populate and the token of a copy), `chooseObjects`, the kicker, any number of targets, the strive cost and the "you may" of a choice, which the generic pools are
 * not built to follow: a style of their own.
 */
export const PRISMARI_G1_NAMES = [
  'SYNTHETIC Myr Tinker',
  'SYNTHETIC Iteration Engine',
  'SYNTHETIC Storm Singer',
  'SYNTHETIC Flame Dancer',
  'SYNTHETIC Replication Rite',
  'SYNTHETIC Twin Blaze',
  'SYNTHETIC Mud Morph',
  'SYNTHETIC Sky Painter // Gift Spell',
  'SYNTHETIC Focus Mage // Brain Surge',
  'SYNTHETIC Soldier Call',
  'SYNTHETIC Beast Call',
  'SYNTHETIC Prismari Legend',
  'SYNTHETIC Prismari Cantrip',
  'SYNTHETIC Prismari Grand Study',
  'SYNTHETIC Prismari Grand Flash',
  'SYNTHETIC Prismari Echo Study',
  'SYNTHETIC Prismari Treasure Call',
] as const;

/** The prismariG1 style: every card of the group twice, the token makers three times, and bodies for the copies. */
export const PRISMARI_G1_SPELLS = [
  ...supported(PRISMARI_G1_NAMES),
  ...supported(PRISMARI_G1_NAMES),
  ...supported(['SYNTHETIC Soldier Call', 'SYNTHETIC Beast Call', 'SYNTHETIC Iteration Engine']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Blue and red for the creatures and the strive cost, white and green for the token makers. */
export const PRISMARI_G1_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Plains',
  'Plains',
  'Forest',
  'Forest',
]);

/** Style pairs of the Prismari group 1 soak test (issue 87): a mirror match and both mixed ways. */
export const PRISMARI_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['prismariG1', 'prismariG1'],
  ['prismariG1', 'spells'],
  ['spells', 'prismariG1'],
];

/**
 * The SYNTHETIC cards of group 2 of the Prismari deck (issue 87, D-646 and later): creatures whose triggers read the spell that was cast (its mana value, the mana spent on it, the
 * greatest mana value this turn), one that exiles a card from the graveyard to cast a copy of it, a spell that deals divided damage among any number of targets (and can be discarded for a
 * Treasure), a spell that makes tokens that must attack each opponent and costs less for the instants and sorceries in the graveyard, a creature that copies itself and has creatures with its
 * name unblockable, a land that becomes a creature, a dragon that gives artifacts a mana ability to spend on instants and sorceries, a creature that can block only creatures with flying, a
 * draw spell with flashback that costs life, a sorcery that adds mana that stays and is suspended, and the spells and permanents that feed them. They ask the targets of a divided slot, the
 * copy to cast, the mana to spend and the flashback payment, which the generic pools are not built to follow: a style of their own.
 */
export const PRISMARI_G2_NAMES = [
  'SYNTHETIC Piano Elemental',
  'SYNTHETIC Moment Master',
  'SYNTHETIC Charging Ox',
  'SYNTHETIC Manaform Drake',
  'SYNTHETIC Opus Burst',
  'SYNTHETIC Flocking Gale',
  'SYNTHETIC Name Composer',
  'SYNTHETIC Spire Land',
  'SYNTHETIC Prism Dragon',
  'SYNTHETIC Skittish Borrower',
  'SYNTHETIC Deep Study',
  'SYNTHETIC Rushing Refrain',
  'SYNTHETIC Prismari Big Study',
  'SYNTHETIC Prismari X Spell',
  'SYNTHETIC Prismari Trinket',
  'SYNTHETIC Prismari Discounter',
  'SYNTHETIC Prismari Apprentice',
] as const;

/** The prismariG2 style: every card of the group twice, the spells that feed the triggers three times, and bodies. */
export const PRISMARI_G2_SPELLS = [
  ...supported(PRISMARI_G2_NAMES),
  ...supported(PRISMARI_G2_NAMES),
  ...supported([
    'SYNTHETIC Prismari Cantrip',
    'SYNTHETIC Prismari Grand Study',
    'SYNTHETIC Prismari Big Study',
  ]),
  ...supported(['SYNTHETIC Charging Ox', 'SYNTHETIC Charging Ox', 'SYNTHETIC Prismari Cantrip']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Blue and red, for every cost of the group. */
export const PRISMARI_G2_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
]);

/** Style pairs of the Prismari group 2 soak test (issue 87): a mirror match and both mixed ways. */
export const PRISMARI_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['prismariG2', 'prismariG2'],
  ['prismariG2', 'spells'],
  ['spells', 'prismariG2'],
];

/**
 * The SYNTHETIC cards of group 3 of the Prismari deck (issue 87, D-660 and later): sorceries and a creature that exile cards and cast spells from among them without paying their mana
 * costs (up to two, any number, one, the card revealed until a nonland card), two piles of exiled cards one of them face down with an opponent's choice, the cards each player exiles until
 * a nonland card and the opponent's choice among them, Demonstrate, a sorcery that copies an exiled card whenever a creature deals combat damage, Retrace, and the cheap and dear spells,
 * the one with an additional cost and the permanents that these cast. They ask the cards to cast one at a time, the opponent's pile and card, the cards to discard for retrace and whether to
 * copy: a style of their own.
 */
export const PRISMARI_G3_NAMES = [
  'SYNTHETIC Calamity Dance',
  'SYNTHETIC Calamity Unshuffled',
  'SYNTHETIC Chaos Orc',
  'SYNTHETIC Pile Performance',
  'SYNTHETIC Reveal Technique',
  'SYNTHETIC Copy Technique',
  'SYNTHETIC Demo Bolt',
  'SYNTHETIC Surge Victory',
  'SYNTHETIC Chaos Retrace',
  'SYNTHETIC Retrace Bolt',
  'SYNTHETIC Retrace X Drain',
  'SYNTHETIC Twin Cast',
  'SYNTHETIC Calamity Gain Two',
  'SYNTHETIC Calamity Gain Seven',
  'SYNTHETIC Calamity Discard Draw',
] as const;

/** The prismariG3 style: every card of the group twice, cheap spells to cast for free, and bodies to attack with. */
export const PRISMARI_G3_SPELLS = [
  ...supported(PRISMARI_G3_NAMES),
  ...supported(PRISMARI_G3_NAMES),
  ...supported([
    'SYNTHETIC Calamity Gain Two',
    'SYNTHETIC Calamity Gain Seven',
    'SYNTHETIC Prismari Big Study',
    'SYNTHETIC Prismari Trinket',
  ]),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Blue and red, for every cost of the group. */
export const PRISMARI_G3_LANDS = PRISMARI_G2_LANDS;

/** Style pairs of the Prismari group 3 soak test (issue 87): a mirror match and both mixed ways. */
export const PRISMARI_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['prismariG3', 'prismariG3'],
  ['prismariG3', 'spells'],
  ['spells', 'prismariG3'],
];

/**
 * The SYNTHETIC cards of group 1 of the Lorehold Spirit deck (issue 86, D-610 and later): a 3/3 with vigilance that searches for a Plains when an opponent controls more lands (twice at
 * most, shuffling if it searched), an artifact creature that may exile a card its controller discards and play it, one that may only cast it, a creature that may pay {1} and discard a
 * card to draw when it attacks and may exile one of the nonland cards its controller discards and cast it, a creature that draws when its controller discards one or more cards, a sorcery
 * that discards two cards, an artifact that mills and shuffles cards of the graveyard into the library, a sorcery in which each creature deals damage to itself equal to its power and a 3/5
 * with deathtouch and lifelink. The "you may" of the searches, the cards to discard, the card to exile and the permission to play change which answers the generic pools ask for, which
 * games-100 expects only from dedicated styles.
 */
export const LOREHOLD_G1_NAMES = [
  'SYNTHETIC Land Claimer',
  'SYNTHETIC Quarantine Golem',
  'SYNTHETIC Cast Golem',
  'SYNTHETIC Doubting Seer',
  'SYNTHETIC Discard Watcher',
  'SYNTHETIC Twin Discard',
  'SYNTHETIC Memory Clock',
  'SYNTHETIC Reckoning Tide',
  'SYNTHETIC Venom Titan',
] as const;

/** The loreholdG1 style: every card of the group twice, the draw-and-discard sorcery of the generic pool for more discards, bodies, and a burn spell. */
export const LOREHOLD_G1_SPELLS = [
  ...supported(LOREHOLD_G1_NAMES),
  ...supported(LOREHOLD_G1_NAMES),
  ...supported(['SYNTHETIC Loot', 'SYNTHETIC Loot']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Raging Goblin']),
  ...supported(['Lightning Bolt', 'Lightning Bolt']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Plains for the Claimer to find and for white, Mountains and Islands for the red and blue, Swamps for the Titan. */
export const LOREHOLD_G1_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Mountain',
  'Island',
  'Island',
  'Swamp',
]);

/** Style pairs of the Lorehold group 1 soak test (issue 86): a mirror match and both mixed ways. */
export const LOREHOLD_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['loreholdG1', 'loreholdG1'],
  ['loreholdG1', 'spells'],
  ['spells', 'loreholdG1'],
];

/**
 * The SYNTHETIC cards of group 1 of the Galadriel deck (issue 43, D-528 and later): a creature that scries when a creature of its controller enters and makes the Ring tempt its
 * controller the second time that ability resolves in a turn, a creature that scries 3 when the Ring tempts its controller (another creature chosen) and may reveal the top card
 * whenever its controller scries, a creature that draws whenever its controller scries or surveils, two sorceries that scry 3 and reveal the top card, a planeswalker with X loyalty, an
 * instant that destroys an artifact, an enchantment or a creature with flying, and a surveil. The "you may" of the reveal, the X, the Ring-bearer to choose, the cards to put and the
 * lands to animate change which answers the generic pools ask for, which games-100 expects only from dedicated styles. 'SYNTHETIC Ring Rite' (the other source of the Ring) is left out
 * of the deck, so that every tempt of the Ring in a game is the Rivendell Warden's.
 */
export const GALADRIEL_G1_NAMES = [
  'SYNTHETIC Rivendell Warden',
  'SYNTHETIC Lorien Lady',
  'SYNTHETIC Archon Seer',
  'SYNTHETIC Far Sight',
  'SYNTHETIC Run Down',
  'SYNTHETIC Seer of Elements',
  'SYNTHETIC Arrow Rain',
  'SYNTHETIC Quiet Look',
] as const;

/** The galadrielG1 style: every card of the group twice, bodies that enter in a row, fliers and an artifact to destroy, and the scry spell of the Hylda group. */
export const GALADRIEL_G1_SPELLS = [
  ...supported(GALADRIEL_G1_NAMES),
  ...supported(GALADRIEL_G1_NAMES),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['Sol Ring', 'SYNTHETIC Clear Sight']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Green and blue for the creatures and the X, the rest for the colorless costs. */
export const GALADRIEL_G1_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Island',
  'Island',
  'Island',
  'Island',
  'Plains',
  'Plains',
]);

/** Style pairs of the Galadriel group 1 soak test (issue 43): a mirror match and both mixed ways. */
export const GALADRIEL_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['galadrielG1', 'galadrielG1'],
  ['galadrielG1', 'spells'],
  ['spells', 'galadrielG1'],
];

/**
 * The SYNTHETIC cards of group 2 of the Lorehold Spirit deck (issue 86, D-618 and later): a sorcery in which each player votes for past or present (a card milled for each past vote and damage for
 * the mana value of what was milled, a card exiled for each present vote to play until the end of the next turn), a 3/5 with vigilance that exiles a noncreature, nonland card of its controller's
 * graveyard at their end step for a 3/2 Spirit and casts it for free later by sacrificing a Spirit, and a plain Spirit. The vote, the targets, the sacrifice and the free cast change which answers the
 * generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const LOREHOLD_G2_NAMES = [
  'SYNTHETIC Verdict Tempest',
  'SYNTHETIC Lore Elephant',
  'SYNTHETIC Bound Spirit',
] as const;

/** The loreholdG2 style: every card of the group twice, cards that go to the graveyard to be exiled and cast (instants, sorceries and an artifact), bodies, and burn. */
export const LOREHOLD_G2_SPELLS = [
  ...supported(LOREHOLD_G2_NAMES),
  ...supported(LOREHOLD_G2_NAMES),
  ...supported(['SYNTHETIC Verdict Tempest', 'SYNTHETIC Bound Spirit']),
  ...supported(['SYNTHETIC Loot', 'SYNTHETIC Loot']),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Divination', 'Sol Ring']),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Raging Goblin']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
];

/** Mountains for the red and Plains for the white of the Elephant and the Spirits, Islands for the blue of the Divination and the Loot, Swamps. */
export const LOREHOLD_G2_LANDS = supported([
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Plains',
  'Plains',
  'Plains',
  'Island',
  'Island',
  'Swamp',
]);

/** Style pairs of the Lorehold group 2 soak test (issue 86): a mirror match and both mixed ways. */
export const LOREHOLD_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['loreholdG2', 'loreholdG2'],
  ['loreholdG2', 'spells'],
  ['spells', 'loreholdG2'],
];

/**
 * The SYNTHETIC cards of group 2 of the Hylda deck (D-517 to D-525): a sorcery that taps everything a chosen player controls and keeps it tapped, a creature that taps what a chosen
 * opponent controls, an instant that does it for up to two creatures, an X instant, a creature that does it when its controller casts an instant or sorcery, an Aura that taps its
 * creature at every upkeep, a d20 table, a creature with a "choose up to one" trigger, a siege that asks for Khans or Dragons as it enters, a creature with a trigger that needs four
 * card types in the graveyard, and an artifact that taps a creature for less during its controller's turn. They ask `chooseX`, `chooseOption` and `chooseModes` (with no mode
 * allowed), which the generic pools are not built to follow: a style of their own (HYLDA_G2_NAMES).
 */
export const HYLDA_G2_NAMES = [
  'SYNTHETIC Lullaby Wave',
  'SYNTHETIC Gale Binder',
  'SYNTHETIC Drowse Pair',
  'SYNTHETIC Frost Gust',
  'SYNTHETIC Chill Spirit',
  'SYNTHETIC Drowsy Aura',
  'SYNTHETIC Cold Table',
  'SYNTHETIC Slumber Geist',
  'SYNTHETIC Dawn Siege',
  'SYNTHETIC Ghost Sentinel',
  'SYNTHETIC Winter Crown',
] as const;

/** The hyldaG2 style: every card of the group three times, bodies to aim them at (a 4/4 flier for the ferocious of Frost Gust) and burn to fill the graveyard. */
export const HYLDA_G2_SPELLS = [
  ...supported(HYLDA_G2_NAMES),
  ...supported(HYLDA_G2_NAMES),
  ...supported(HYLDA_G2_NAMES),
  ...supported(['Serra Angel', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'SYNTHETIC Vanilla 3/3']),
];

/** Blue for most of the group, white for the siege and the sentinel. */
export const HYLDA_G2_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Island',
  'Plains',
  'Plains',
  'Plains',
]);

/** Style pairs of the Hylda group 2 soak test (D-517 to D-525): a mirror match and both mixed ways. */
export const HYLDA_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hyldaG2', 'hyldaG2'],
  ['hyldaG2', 'spells'],
  ['spells', 'hyldaG2'],
];

/**
 * The SYNTHETIC cards of group 2 of the Galadriel deck (D-538 to D-546): a creature that makes the nontoken creatures of its controller Forest lands, a creature that grows with the lands
 * and the land cards in the graveyard and comes back from the graveyard for two lands, a sorcery that mills four and puts up to two land cards among them into the hand, a creature that
 * makes a token as big as the lands and puts a land from the hand or the graveyard onto the battlefield when its controller attacks, a land with Halflingcycling {4} and the creature it
 * finds. They ask `chooseCards` of a search and of "up to two", `choosePermanent` for the lands a cost returns and the question of the land from two places, which the generic pools are not
 * built to follow: a style of their own (GALADRIEL_G2_NAMES).
 */
export const GALADRIEL_G2_NAMES = [
  'SYNTHETIC Forest Heart',
  'SYNTHETIC Land Avatar',
  'SYNTHETIC Mill Four Take Two',
  'SYNTHETIC Land Giant',
  'SYNTHETIC Halfling Hole',
  'SYNTHETIC Halfling Scout',
] as const;

/** The galadrielG2 style: every card of the group three times, bodies to attack with and burn that sends the big creatures to the graveyard. */
export const GALADRIEL_G2_SPELLS = [
  ...supported(GALADRIEL_G2_NAMES),
  ...supported(GALADRIEL_G2_NAMES),
  ...supported(GALADRIEL_G2_NAMES),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'SYNTHETIC Vanilla 3/3']),
];

/** Green for most of the group, blue for the Giant. */
export const GALADRIEL_G2_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Island',
  'Island',
  'Island',
]);

/** Style pairs of the Galadriel group 2 soak test (D-538 to D-546): a mirror match and both mixed ways. */
export const GALADRIEL_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['galadrielG2', 'galadrielG2'],
  ['galadrielG2', 'spells'],
  ['spells', 'galadrielG2'],
];

/**
 * The SYNTHETIC cards of group 3 of the Galadriel deck (issue 43, D-548 and later): a modal instant that shields a permanent or makes a Pilot token that crews as though its power
 * were 2 greater, an enchantment that exchanges control of itself and a nonland permanent, a sorcery that exchanges control of two creatures, a planeswalker with kicker whose copy is not
 * legendary and starts with loyalty 1 and whose 0 ability draws and reveals a card and loses loyalty equal to its mana value, a legendary Serpent that makes a token each upkeep and
 * sacrifices a Serpent to tap a permanent and stop its abilities or to be indestructible, a sorcery with buyback, an enchantment that rolls a d4 at upkeep and scries that many cards, an
 * instant that puts X counters and counters a spell unless its controller pays the greatest power, an instant that stops the abilities of a permanent, an instant that destroys an
 * enchantment and the Serpent to sacrifice. They ask a kicker, a buyback, X, modes, a payment, a scry of a number of cards and two targets of different controllers, which the generic pools
 * are not built to follow: a style of their own.
 */
export const GALADRIEL_G3_NAMES = [
  'SYNTHETIC Rider Shield',
  'SYNTHETIC Swap Eyes',
  'SYNTHETIC Swap Pair',
  'SYNTHETIC Mirror Walker',
  'SYNTHETIC Coil Titan',
  'SYNTHETIC Buyback Peek',
  'SYNTHETIC Die Ward',
  'SYNTHETIC Mutation Counter',
  'SYNTHETIC Lock Abilities',
  'SYNTHETIC Break Enchantment',
  'SYNTHETIC Garden Serpent',
] as const;

/** The galadrielG3 style: every card of the group twice, bodies to hold the exchanged permanents and to crew with, a Vehicle, a counterspell and burn. */
export const GALADRIEL_G3_SPELLS = [
  ...supported(GALADRIEL_G3_NAMES),
  ...supported(GALADRIEL_G3_NAMES),
  ...supported(['Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Rattle Wagon', 'SYNTHETIC Scout Skiff', 'Sol Ring']),
  ...supported(['Counterspell', 'Lightning Bolt', 'Divination']),
  // The Mutation counters a spell only when one is on the stack, and asks its controller only when they have mana left: more of it, and cheap spells to answer.
  ...supported(['SYNTHETIC Mutation Counter', 'SYNTHETIC Mutation Counter']),
  ...supported(['Lightning Bolt', 'Unsummon', 'Llanowar Elves']),
  // The exchanges need a creature or permanent on each side, and the Walker a turn to be used.
  ...supported(['SYNTHETIC Swap Eyes', 'SYNTHETIC Swap Pair', 'SYNTHETIC Swap Pair']),
  ...supported(['SYNTHETIC Mirror Walker', 'SYNTHETIC Swap Eyes']),
];

/** Blue and green for the cards, a few Mountains for the burn and the destruction. */
export const GALADRIEL_G3_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Island',
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Mountain',
]);

/** Style pairs of the Galadriel group 3 soak test: a mirror match and both mixed ways. */
export const GALADRIEL_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['galadrielG3', 'galadrielG3'],
  ['galadrielG3', 'spells'],
  ['spells', 'galadrielG3'],
];

/**
 * The SYNTHETIC cards of group 3 of the Gisa deck (D-484 to D-492): a planeswalker whose minus nine has each opponent choose a permanent of each type and sacrifice the rest (and a
 * sorcery that does it for each player), a creature that sacrifices two other creatures as a cost and has any number of target players lose life and sacrifice, a creature that sacrifices
 * X creatures as a cost (an X announced before the targets), a creature with "partner with" and the card it searches for, and an instant with an optional sacrifice of any number of creatures
 * that copies it, with three permanents of the types the questions of the group are about. They ask `chooseX`, `choosePermanent` of purpose `spare` and of a sacrifice that may choose none,
 * which the generic pools are not built to follow: a style of their own.
 */
export const GISA_G3_NAMES = [
  'SYNTHETIC Culling Walker',
  'SYNTHETIC Culling Rite',
  'SYNTHETIC Sacrifice Priest',
  'SYNTHETIC Sacrifice Demon',
  'SYNTHETIC Partner Seeker',
  'SYNTHETIC Partner Quarry',
  'SYNTHETIC Forbidden Rite',
  'SYNTHETIC Gisa Relic',
  'SYNTHETIC Gisa Golem',
  'SYNTHETIC Gisa Ward',
] as const;

/** The gisaG3 style: every card of the group three times (the walker and the sorceries a little less), and creatures to give up. */
export const GISA_G3_SPELLS = [
  ...supported(GISA_G3_NAMES),
  ...supported(GISA_G3_NAMES),
  ...supported(GISA_G3_NAMES),
  ...supported([
    'SYNTHETIC Sacrifice Priest',
    'SYNTHETIC Sacrifice Demon',
    'SYNTHETIC Forbidden Rite',
  ]),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Giant Spider', 'Llanowar Elves', 'Serra Angel']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2']),
  ...supported(['Lightning Bolt', 'Murder']),
];

/** Black for everything of the group, the rest to cast the creatures and the removal. */
export const GISA_G3_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Plains',
  'Mountain',
  'Island',
  'Forest',
]);

/** Style pairs of the Gisa group 3 soak test (D-484 to D-492): a mirror match and both mixed ways. */
export const GISA_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['gisaG3', 'gisaG3'],
  ['gisaG3', 'spells'],
  ['spells', 'gisaG3'],
];

/**
 * The SYNTHETIC cards of group 9 of the Hashaton deck (D-390 to D-395): an activated ability with a Phyrexian symbol in its cost (paid with mana or 2 life), the
 * transforming double-faced creature that has it, the exile of a random card from a hand, and the 5/5 whose damage trigger exiles a card from the hand of the controller of the source
 * and then asks "you may put it onto the battlefield" or "you may cast it without paying its mana cost" (a `confirmOptional` or a `chooseCards` of purpose `cast`, in the middle of a
 * resolution). A payment of life, a transformation and those questions change which answers the generic pools ask for, which games-100 expects only from dedicated styles.
 */
export const HASHATON_G9_NAMES = [
  'SYNTHETIC Phyrexian Scribe',
  'SYNTHETIC Phyrexian Seer // Phyrexian Colossus',
  'SYNTHETIC Chaos Pointer',
  'SYNTHETIC Chaos Twice',
  'SYNTHETIC Chaos Obelisk',
  'SYNTHETIC Chaos Obliterator',
] as const;

/**
 * The SYNTHETIC cards of group 1b of the Danitha deck (D-400 to D-404): an instant that chooses a card of the graveyard and asks "you may put it onto the battlefield"
 * (a `confirmOptional` in the middle of a resolution, then the Aura's `choosePermanent` of purpose `auraHost`), a creature that lets its controller cast Auras and Equipment from the
 * graveyard, an Aura with protection from creatures, and an enchantment that scries and draws. The questions change which answers the generic pools ask for, which games-100 expects
 * only from dedicated styles.
 */
export const DANITHA_G1B_NAMES = [
  'SYNTHETIC Rebirth Rite',
  'SYNTHETIC Aura Recaller',
  'SYNTHETIC Creature Ward Aura',
  'SYNTHETIC Growth Watcher',
] as const;

/** The cast-or-copy trigger doubling cards of the Niv-Mizzet deck (D-339): extra triggers and their questions stay out of the generic pools. */
export const NIV_GROUP_3_B_NAMES = [
  'SYNTHETIC Twin Mage',
  'SYNTHETIC Twin Echo',
  'SYNTHETIC Cast Watcher',
  'SYNTHETIC Rival Watcher',
  'SYNTHETIC Target Watcher',
  'SYNTHETIC Plain Enterer',
  'SYNTHETIC Quiet Bear',
] as const;

/** The delayed "when you next cast" cards of the Niv-Mizzet deck (D-336): they ask for new targets of a copy, so they stay out of the generic pools. */
export const NIV_GROUP_3_A_NAMES = [
  'SYNTHETIC Next Echo',
  'SYNTHETIC Next Exact Echo',
  'SYNTHETIC Commander Echo Drake',
] as const;

/**
 * The cards of group 2 of the Hashaton deck program (D-363 to D-365, provisional): an artifact and creatures that stop the opponents' life gain, the demon that
 * makes opponents lose the life they lost this turn again, the angel that makes a token at each end step after a life gain, and the dragon (and the well) that ask
 * "you may pay that much life. If you do, draw that many cards" (a `confirmOptional` of purpose `mayPay`). The style 'hashatonLife' plays them; every other pool
 * leaves them out: a life gain that does not happen, an extra loss at every end step and a payment question change how many games end in a result and which
 * questions the agents are asked.
 */
export const HASHATON_G2_NAMES = [
  'SYNTHETIC Joyless Idol',
  'SYNTHETIC Grudge Demon',
  'SYNTHETIC Hollow Demon',
  'SYNTHETIC Dusk Seraph',
  'SYNTHETIC Ghostly Dragon',
  'SYNTHETIC Paid Well',
] as const;

/** The hashatonLife style: each card of the group twice, spells and a lifelinker that gain life, burn that makes life lost, bodies and a little removal. */
export const HASHATON_G2_SPELLS = [
  ...supported(HASHATON_G2_NAMES),
  ...supported(HASHATON_G2_NAMES),
  ...supported(['SYNTHETIC Mend', 'SYNTHETIC Mend', 'SYNTHETIC Mend Twice', 'SYNTHETIC Mend Them']),
  ...supported(["Healer's Hawk", "Healer's Hawk", 'Lightning Bolt', 'Lightning Bolt', 'Murder']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
];

/** White, black and red for the cards of the group, a little of the others for the bodies. */
export const HASHATON_G2_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Island',
]);

/**
 * The SYNTHETIC cards of group 6 of the Hashaton deck program (D-376, D-377, provisional): the angel that asks "choose a card type" as it enters (a chooseOption of
 * purpose `cardType`, which games-100 expects only from dedicated styles) and gives its controller and their creatures protection from it, with sources of several card
 * types to run it against (creatures and an artifact that ping, a creature that pings as it dies, an artifact creature, a sorcery). The style 'hashatonProtect' plays
 * them; every other pool leaves them out: protection stops targets, damage and blocks, which changes how many games end in a result and which questions the agents are asked.
 */
export const HASHATON_G6_NAMES = [
  'SYNTHETIC Warding Seraph',
  'SYNTHETIC Needle Imp',
  'SYNTHETIC Spite Imp',
  'SYNTHETIC Brass Golem',
  'SYNTHETIC Brass Pinger',
  'SYNTHETIC Slow Burn',
] as const;

/** The hashatonProtect style: the angel three times (the choice is the point), the other cards of the group twice, burn, an Aura and Equipment to fall off, bodies. */
export const HASHATON_G6_SPELLS = [
  ...supported([
    'SYNTHETIC Warding Seraph',
    'SYNTHETIC Warding Seraph',
    'SYNTHETIC Warding Seraph',
  ]),
  ...supported(HASHATON_G6_NAMES.filter((name) => name !== 'SYNTHETIC Warding Seraph')),
  ...supported(HASHATON_G6_NAMES.filter((name) => name !== 'SYNTHETIC Warding Seraph')),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Murder', 'SYNTHETIC Might Aura']),
  ...supported([
    'SYNTHETIC Blade',
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'Grizzly Bears',
  ]),
];

/** White for the angel, black and red for the rest. */
export const HASHATON_G6_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
]);

/**
 * The SYNTHETIC cards of group 3 of the Hashaton deck program (D-378 to D-380): permanents that say counters "can't be put on" creatures, planeswalkers,
 * Sagas, artifacts and permanents of their controller (one kind of counter each), the Aura and the artifact copy that go with them, and the cards that replace a draw with two
 * draws and a creation of tokens with twice as many, with the spells that make tokens and draw cards. They change what the generic pools do (tokens twice over, counters
 * that are not put on, a draw that is made twice, an order of replacements to answer), which games-100 expects only from dedicated styles: the style 'hashatonG3' plays them
 * and every other pool leaves them out.
 */
export const HASHATON_G3_NAMES = [
  'SYNTHETIC Counter Ward',
  'SYNTHETIC Growth Ward',
  'SYNTHETIC Loyalty Ward',
  'SYNTHETIC Lore Ward',
  'SYNTHETIC Age Ward',
  'SYNTHETIC Page Ward',
  'SYNTHETIC Lone Ward',
  'SYNTHETIC Ward Aura',
  'SYNTHETIC Walker Mirror',
  'SYNTHETIC Muster Call',
  'SYNTHETIC Angel Caller',
  'SYNTHETIC Quick Study',
  'SYNTHETIC Careful Study',
  'SYNTHETIC Twin Reign',
  'SYNTHETIC Draw Reign',
  'SYNTHETIC Token Reign',
] as const;

/**
 * The hashatonG3 style: the creatures that protect from -1/-1 and +1/+1 counters and the two that replace draws and tokens (each twice), the spells that make tokens and draw
 * cards (each twice), the effects that put counters on creatures and the creatures that put them there (wither, persist, proliferate), the Dragon and Thopter effects of the
 * Vraska deck that order the replacements of tokens with the doubling, a watcher of draws, a life gain for the end step angel, bodies and a little removal.
 */
export const HASHATON_G3_SPELLS = [
  ...supported([
    'SYNTHETIC Counter Ward',
    'SYNTHETIC Growth Ward',
    'SYNTHETIC Lone Ward',
    'SYNTHETIC Ward Aura',
    'SYNTHETIC Twin Reign',
    'SYNTHETIC Draw Reign',
    'SYNTHETIC Token Reign',
    'SYNTHETIC Muster Call',
    'SYNTHETIC Angel Caller',
    'SYNTHETIC Quick Study',
    'SYNTHETIC Careful Study',
  ]),
  ...supported([
    'SYNTHETIC Twin Reign',
    'SYNTHETIC Draw Reign',
    'SYNTHETIC Token Reign',
    'SYNTHETIC Muster Call',
    'SYNTHETIC Angel Caller',
    'SYNTHETIC Quick Study',
    'SYNTHETIC Counter Ward',
  ]),
  ...supported([
    'SYNTHETIC Rot Boon',
    'SYNTHETIC Counter Boon',
    'SYNTHETIC Spreading Growth',
    'SYNTHETIC Wither Imp',
    'SYNTHETIC Persist Bear',
    'SYNTHETIC Draw Watcher',
    'SYNTHETIC Dragon Maker',
    'SYNTHETIC Thopter Automaton',
    'SYNTHETIC Treasure Pair',
    'SYNTHETIC Mend',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Grizzly Bears', 'Giant Spider', 'Serra Angel']),
];

/** Blue, white and black for the cards of the group (the reigns are blue and white), a little red and green for the rest. */
export const HASHATON_G3_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Plains',
  'Plains',
  'Plains',
  'Swamp',
  'Mountain',
  'Forest',
]);

/**
 * The SYNTHETIC cards of group 5 of the Hashaton deck (D-382 to D-385): Eternalize from the graveyard, the discard trigger that copies the card discarded as a 4/4
 * black Zombie (a "may pay" question), the discard spells that feed it, and the enchantment that copies the tokens of the chosen type at the end step (a creature type to
 * choose, a token maker). They ask questions in the middle of resolutions (what to discard, whether to pay, which type), which games-100 expects only from dedicated
 * styles, so they stay out of the generic pools.
 */
export const HASHATON_G5_NAMES = [
  'SYNTHETIC Wit Champion',
  'SYNTHETIC Wit Rummager',
  'SYNTHETIC Lurker Eternal',
  'SYNTHETIC Void Eternal',
  'SYNTHETIC Shifting Brute',
  'SYNTHETIC Eternal Automaton',
  'SYNTHETIC Scarab Fist',
  'SYNTHETIC Scarab Watcher',
  'SYNTHETIC Tidy Discard',
  'SYNTHETIC Pair Discard',
  'SYNTHETIC Goblin Sower',
  'SYNTHETIC Solidarity Echo',
] as const;

/** The hashatonCopies style: each card of the group twice, a few bodies and removal. */
export const HASHATON_G5_SPELLS = [
  ...supported(HASHATON_G5_NAMES),
  ...supported(HASHATON_G5_NAMES),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder']),
];

/** White, blue, black and red for the cards of the group, green for the rest. */
export const HASHATON_G5_LANDS = supported([
  'Plains',
  'Island',
  'Island',
  'Swamp',
  'Swamp',
  'Mountain',
  'Forest',
]);

/**
 * The SYNTHETIC cards of group 1A of the Danitha deck (D-396, D-397): a sorcery, an enters trigger, an enchantment sacrificed for its ability and a sorcery with a token, all of
 * which reveal the top cards of the library to everyone (`cardsRevealed`), ask which card of a kind to take into the hand (a `chooseCards` of purpose `lookTake`) and put the rest
 * into the graveyard. The graveyard fills from the library, so games-100 (which expects only dedicated styles to ask `lookTake` of a revealed top) leaves them to the
 * 'danithaReveal' style.
 */
export const DANITHA_G1A_NAMES = [
  'SYNTHETIC Reveal Five Sorcery',
  'SYNTHETIC Reveal Four Scout',
  'SYNTHETIC Reveal Four Vessel',
  'SYNTHETIC Reveal Four Permanent Spawn',
  'SYNTHETIC Reveal Three Spells',
  'SYNTHETIC Look Five Sorcery',
] as const;

/** The danithaReveal style: each card of the group twice, bodies of every permanent kind to find, burn and removal. */
export const DANITHA_G1A_SPELLS = [
  ...supported(DANITHA_G1A_NAMES),
  ...supported(DANITHA_G1A_NAMES),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
];

/** Green for the cards of the group, a little of the rest for the cards they find. */
export const DANITHA_G1A_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Plains',
  'Mountain',
  'Swamp',
]);

/** Style pairs of the Danitha reveal soak test: a mirror match and both mixed ways. */
export const DANITHA_G1A_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaReveal', 'danithaReveal'],
  ['danithaReveal', 'spells'],
  ['spells', 'danithaReveal'],
];

/**
 * The SYNTHETIC cards of group 2 of the Danitha deck (D-411, D-412): a creature with an enters trigger and a spell each mill cards and ask which card of a kind
 * from among the cards milled to put into the hand (a `chooseCards` of purpose `move`, `fromMoved`), with the riders of the real cards (a counter, life, a Food token). The
 * graveyard fills from the library and the question is asked of a mill, so games-100 (which expects only dedicated styles to ask this) leaves them to the 'danithaMill' style.
 * The Squirrel creature card and the Town land card are the cards the riders look for.
 */
export const DANITHA_G2_NAMES = [
  'SYNTHETIC Mill Three Scout',
  'SYNTHETIC Mill Three Chaplain',
  'SYNTHETIC Mill Four Grab',
  'SYNTHETIC Mill Four Saving',
  'SYNTHETIC Mill Four Greeter',
  'SYNTHETIC Mill Four Tilling',
  'SYNTHETIC Squirrel Card',
  'SYNTHETIC Town Land',
] as const;

/** The danithaMill style: each card of the group twice, bodies of every permanent kind to find, burn and removal. */
export const DANITHA_G2_SPELLS = [
  ...supported(DANITHA_G2_NAMES.filter((n) => n !== 'SYNTHETIC Town Land')),
  ...supported(DANITHA_G2_NAMES.filter((n) => n !== 'SYNTHETIC Town Land')),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
];

/** Green and white for the cards of the group, and one Town land card for the rider that looks for it. */
export const DANITHA_G2_LANDS = supported([
  'Forest',
  'Forest',
  'Forest',
  'Forest',
  'Plains',
  'Plains',
  'Mountain',
  'Swamp',
  'SYNTHETIC Town Land',
]);

/** Style pairs of the Danitha mill soak test: a mirror match and both mixed ways. */
export const DANITHA_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaMill', 'danithaMill'],
  ['danithaMill', 'spells'],
  ['spells', 'danithaMill'],
];

export const NIV_DRAW_NAMES = [
  'SYNTHETIC Hollow Warden',
  'SYNTHETIC Draw Veto',
  'SYNTHETIC Thin Veto',
  'SYNTHETIC Spark Scribe',
  'SYNTHETIC Rival Scribe',
  'SYNTHETIC Echo Scribe',
  'SYNTHETIC Spark Pinger',
  'SYNTHETIC Scorch Wave',
] as const;

/** The nivDraw style: each card of the slice twice, burn that deals damage by a spell and by an ability, draw spells that empty the library, bodies and a little removal. */
export const NIV_DRAW_SPELLS = [
  ...supported(NIV_DRAW_NAMES),
  ...supported(NIV_DRAW_NAMES),
  ...supported(['Divination', 'Divination', 'SYNTHETIC Draw Three Gain Five']),
  ...supported(['Lightning Bolt', 'Lightning Bolt', 'Murder', 'Unsummon']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
];

/** Blue and red for the cards of the slice, a little of the others for the bodies. */
export const NIV_DRAW_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Mountain',
  'Plains',
  'Forest',
]);

/**
 * The hashatonG1 style (D-372 to D-374): each card of group 1 of the Hashaton deck, the spells that put cards in the graveyard (discard and cycling) around the cycle-or-discard
 * creature, planeswalkers for the combat damage trigger to hit, and bodies and removal. Black, blue and white, with the rest for the bodies.
 */
export const HASHATON_G1_SPELLS = [
  ...supported(HASHATON_G1_NAMES),
  ...supported(HASHATON_G1_NAMES),
  ...supported([
    'SYNTHETIC Cycling Bear',
    'SYNTHETIC Cycling Bear',
    'SYNTHETIC Vanilla Planeswalker',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Divination']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
];

export const HASHATON_G1_LANDS = supported([
  'Swamp',
  'Swamp',
  'Swamp',
  'Island',
  'Island',
  'Plains',
  'Plains',
  'Forest',
]);

/**
 * The soulbond style: the soulbond creatures (the keyword alone, with the Seraph's grant, with +2/+2 and with flying for the pair) several times, the creatures that
 * return when they die, a creature that is paired by another's soulbond, bodies, and removal that ends a pair (death, bounce, a type change, a change of control).
 */
export const SOULBOND_SPELLS = [
  ...supported(['SYNTHETIC Soulbound Squire']),
  ...supported(['SYNTHETIC Soulbound Squire']),
  ...supported(['SYNTHETIC Soulbound Squire']),
  ...supported(['SYNTHETIC Soulbound Seraph']),
  ...supported(['SYNTHETIC Soulbound Seraph']),
  ...supported(['SYNTHETIC Soulbound Giant']),
  ...supported(['SYNTHETIC Soulbound Giant']),
  ...supported(['SYNTHETIC Soulbound Glider']),
  ...supported(['SYNTHETIC Soulbound Glider']),
  ...supported(['SYNTHETIC Bonded Hound']),
  ...supported(['SYNTHETIC Ember Cub']),
  ...supported(['SYNTHETIC Ember Cub']),
  ...supported(['SYNTHETIC Grave Thief']),
  ...supported([
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
    'Grizzly Bears',
    'Wall of Stone',
    'Serra Angel',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
  ...supported(['SYNTHETIC Rust Touch', 'SYNTHETIC Flicker Spell', 'SYNTHETIC Borrow Creature']),
];

/** White for the soulbond creatures, the others for the bodies and the removal. */
export const SOULBOND_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Forest',
  'Forest',
  'Swamp',
  'Mountain',
  'Island',
  'Island',
]);

/**
 * The cards of manifest and face-down permanents (D-316): the SYNTHETIC cards of `synthetic-manifest.ts`. Used by the 'manifest' style and kept out of every other pool:
 * manifesting puts a card of a library onto the battlefield face down, and the agents may turn it face up, which the seeded games of the other styles do not reach.
 */
export const MANIFEST_NAMES = [
  'SYNTHETIC Manifest Brute',
  'SYNTHETIC Manifest Flier',
  'SYNTHETIC Manifest Variable',
  'SYNTHETIC Manifest Laggard',
  'SYNTHETIC Manifest Lord',
  'SYNTHETIC Manifest Costless',
  'SYNTHETIC Manifest Watcher',
  'SYNTHETIC Manifest Maker',
  'SYNTHETIC Manifest Bolt',
  'SYNTHETIC Manifest Shift',
  'SYNTHETIC Manifest Self',
  'SYNTHETIC Manifest Theft',
  'SYNTHETIC Manifest Everyone',
] as const;

/**
 * The manifest style: the cards that manifest (a sorcery, one for each player, the top card of an opponent's library, a creature whose enters trigger manifests, the removal of
 * Reality Shift's shape), the creature cards a manifested card can be turned up as (a vanilla one, a flier, an {X} cost, one that enters tapped with a counter, a lord, one with
 * no mana cost), an instant that is not a creature card, a watcher of creatures entering, bodies and removal (also exile, damage and bounce, which reveal a face-down creature).
 */
export const MANIFEST_SPELLS = [
  ...supported(['SYNTHETIC Manifest Self']),
  ...supported(['SYNTHETIC Manifest Self']),
  ...supported(['SYNTHETIC Manifest Everyone']),
  ...supported(['SYNTHETIC Manifest Theft']),
  ...supported(['SYNTHETIC Manifest Maker']),
  ...supported(['SYNTHETIC Manifest Maker']),
  ...supported(['SYNTHETIC Manifest Shift']),
  ...supported(['SYNTHETIC Manifest Shift']),
  ...supported(['SYNTHETIC Manifest Brute']),
  ...supported(['SYNTHETIC Manifest Brute']),
  ...supported(['SYNTHETIC Manifest Flier']),
  ...supported(['SYNTHETIC Manifest Variable']),
  ...supported(['SYNTHETIC Manifest Laggard']),
  ...supported(['SYNTHETIC Manifest Lord']),
  ...supported(['SYNTHETIC Manifest Costless']),
  ...supported(['SYNTHETIC Manifest Watcher']),
  ...supported(['SYNTHETIC Manifest Bolt']),
  ...supported(['SYNTHETIC Manifest Bolt']),
  ...supported(['SYNTHETIC Vanilla 3/3', 'SYNTHETIC Vanilla 2/2', 'Grizzly Bears', 'Serra Angel']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/** Every color, so the manifested cards of every cost can be turned up. */
export const MANIFEST_LANDS = supported([
  'Plains',
  'Plains',
  'Forest',
  'Forest',
  'Forest',
  'Island',
  'Island',
  'Swamp',
  'Mountain',
  'Mountain',
]);

/** The Saga three times, the Ring's rite five times (the later levels of the Ring need many temptations) and its other cards once, with bodies to carry the designation, a Wall to block it and removal that also takes the designation away. */
export const RING_SPELLS = [
  ...supported(['SYNTHETIC There and Back Again']),
  ...supported(['SYNTHETIC There and Back Again']),
  ...supported(['SYNTHETIC There and Back Again']),
  ...supported(['SYNTHETIC Ring Rite']),
  ...supported(['SYNTHETIC Ring Rite']),
  ...supported(['SYNTHETIC Ring Rite']),
  ...supported(['SYNTHETIC Ring Rite']),
  ...supported(['SYNTHETIC Ring Rite']),
  ...supported(['SYNTHETIC Ring Watcher']),
  ...supported(['SYNTHETIC Bearer Oath']),
  ...supported([
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
    'Grizzly Bears',
    'Wall of Stone',
    'Serra Angel',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
  ...supported(['SYNTHETIC Borrow Creature']),
];

/** Mountains for the Saga, Swamps for the rite and the removal, a Plains and an Island for the rest. */
export const RING_LANDS = supported([
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
  'Swamp',
  'Swamp',
  'Swamp',
  'Plains',
  'Island',
]);

/**
 * The cards of the planeswalker slice (D-200 to D-203): the SYNTHETIC planeswalkers of the engine (loyalty abilities of every shape, a [-X], an ultimate, statics and
 * triggers, one that becomes a creature, one that adds mana), the Jace token makers (Empower Jace), the emblem rites, the life setter and the spells that
 * take a planeswalker or its types away. Used by the 'planeswalkers' style and kept out of every other pool: a planeswalker asks for loyalty abilities at
 * sorcery timing, is attacked and defended, and an emblem lives in the command zone, which the seeded games of the other styles do not reach.
 */
export const PLANESWALKER_NAMES = [
  'SYNTHETIC Loyalty Walker',
  'SYNTHETIC X Walker',
  'SYNTHETIC Ultimate Walker',
  'SYNTHETIC Static Walker',
  'SYNTHETIC Animate Walker',
  'SYNTHETIC Mana Walker',
  'SYNTHETIC Walker Maker',
  'SYNTHETIC Walker Twin',
  'SYNTHETIC Walker Burn',
  'SYNTHETIC Empower Rite',
  'SYNTHETIC Empower Keeper',
  'SYNTHETIC Double Jace Rite',
  'SYNTHETIC Anthem Emblem Rite',
  'SYNTHETIC Burn Emblem Rite',
  'SYNTHETIC Life Setter',
  'SYNTHETIC Life Raiser',
  'SYNTHETIC Walker Theft',
  'SYNTHETIC Type Wipe',
  'SYNTHETIC Walker Commander',
] as const;

/** The planeswalkers three times each, the rest once, with bodies to attack and defend them and removal that also hits a planeswalker. */
export const PLANESWALKER_SPELLS = [
  ...supported(PLANESWALKER_NAMES.slice(0, 6)),
  ...supported(PLANESWALKER_NAMES.slice(0, 6)),
  ...supported(PLANESWALKER_NAMES.slice(0, 6)),
  ...supported(PLANESWALKER_NAMES.slice(6)),
  ...supported([
    'SYNTHETIC Vanilla 3/3',
    'SYNTHETIC Vanilla 2/2',
    'SYNTHETIC Vanilla 5/5',
    'Grizzly Bears',
    'Grizzly Bears',
    'Wall of Stone',
    'Serra Angel',
    'Giant Spider',
  ]),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon']),
];

/** Every color the planeswalkers cost, with Islands first. */
export const PLANESWALKER_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Swamp',
  'Swamp',
  'Forest',
  'Plains',
  'Plains',
]);

/**
 * The SYNTHETIC cards of the Hofri Ghostforge program (D-229 to D-235): the permanents each player keeps and the rest sacrificed, exile from the graveyard as a cost,
 * a creature that becomes a copy of a card that left a graveyard, phasing, the once-a-turn play from the graveyard, exile until an opponent becomes the monarch and each
 * player exiling a card of their graveyard. Used by the 'hofri' style and kept out of every other pool: these cards ask questions of other players in the middle of a
 * resolution (which permanents to keep, which exiled card goes to the library), and move permanents out of the game's view while they are phased out, which the seeded
 * games of the other styles do not reach.
 */
export const HOFRI_NAMES = [
  'SYNTHETIC Keep Rite',
  'SYNTHETIC Split Coin',
  'SYNTHETIC Yard Echo',
  'SYNTHETIC Phase Guard',
  'SYNTHETIC Yard Paragon',
  'SYNTHETIC Crown Jailer',
  'SYNTHETIC Grave Herald',
] as const;

/** Each card three times, with bodies, removal that fills the graveyards and a way to return a creature card from the graveyard. */
export const HOFRI_SPELLS = [
  ...supported(HOFRI_NAMES),
  ...supported(HOFRI_NAMES),
  ...supported(HOFRI_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Divination']),
];

/** White for most of the cards, a Mountain for the Echo and a Swamp for the removal. */
export const HOFRI_LANDS = supported([
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Plains',
  'Mountain',
  'Mountain',
  'Swamp',
  'Forest',
]);

/** The cards of the Vraska program, each several times, with bodies to connive and removal to make the Ruin Walker die. */
export const VRASKA_SPELLS = [
  ...supported(VRASKA_NAMES),
  ...supported(VRASKA_NAMES),
  ...supported(VRASKA_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** The cards of the Vraska EDHREC program, each several times, with bodies and a counterspell. */
export const EDHREC_SPELLS = [
  ...supported(EDHREC_NAMES),
  ...supported(EDHREC_NAMES),
  ...supported(EDHREC_NAMES),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Islands, Mountains and a few other basic lands for the colors of the program's cards. */
export const EDHREC_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Mountain',
  'Swamp',
  'Forest',
]);

/** Islands for the energy and the connive, Mountains for the Ruin Walker, the land that reveals, and Swamps for the removal. */
export const VRASKA_LANDS = supported([
  'Island',
  'Island',
  'Island',
  'Mountain',
  'Mountain',
  'Swamp',
  'Swamp',
  'Forest',
  ...VRASKA_LAND_NAMES,
]);

/** The cards of the Korvold slice 7a, with Treasure makers, bodies and cheap removal. */
export const KORVOLD_SINGLE_SPELLS = [
  ...supported(KORVOLD_SINGLE_NAMES),
  ...supported(KORVOLD_SINGLE_NAMES),
  ...supported(KORVOLD_SINGLE_NAMES),
  ...supported(KORVOLD_SINGLE_LEGENDS),
  ...supported(['SYNTHETIC Make Treasures', 'SYNTHETIC Make Treasures']),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** Mountains and Swamps (the Adventure costs black, the creatures red), a Forest and an Island for the others. */
export const KORVOLD_SINGLE_LANDS = supported([
  'Mountain',
  'Mountain',
  'Mountain',
  'Swamp',
  'Swamp',
  'Forest',
  'Island',
]);

/** Mountains and Forests (the cards cost red and green), a Swamp and an Island for the removal, and the land creature. */
export const KORVOLD_KEYWORD_LANDS = [
  ...supported(['Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Swamp', 'Island']),
  ...supported(KORVOLD_KEYWORD_LAND_NAMES),
];

/** The Angels slice cards twice each, with fliers for the alternative cost that taps four of them, bodies, and removal. */
export const ANGEL_SPELLS = [
  ...supported(ANGEL_NAMES),
  ...supported(ANGEL_NAMES),
  ...supported([
    "Healer's Hawk",
    "Healer's Hawk",
    'SYNTHETIC Mana Bird',
    'SYNTHETIC Sky Blade Angel',
  ]),
  ...supported(['Grizzly Bears', 'Llanowar Elves', 'Serra Angel', 'Giant Spider', 'Typhoid Rats']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/** The SYNTHETIC cards of issue 104 (an activation trigger, a search of the graveyard, hand and/or library for a named card). */
export const ACTIVATES_ABILITY_NAMES = [
  'SYNTHETIC Ability Watcher',
  'SYNTHETIC Own Ability Watcher',
  'SYNTHETIC Zone Seeker',
] as const;

/**
 * SYNTHETIC cards of the top-5 ranking work (a creature-power filter on a target, an {X} group base power with all creature types, an unblocked-attack trigger): kept out of
 * the random pools, so the seeded games the older tests rely on stay as they were.
 */
const RANKED_CARD_NAMES = [
  'SYNTHETIC Humbling Sweep',
  'SYNTHETIC Shapeshifter Choir',
  'SYNTHETIC Greedy Gem',
  'SYNTHETIC Prismatic Growth',
  'SYNTHETIC Verdant Surge',
] as const;

/**
 * Creature and permanent pools for the combat-heavy deck mix. They are read from the engine's
 * exported fixtures instead of being listed by name, so every supported creature fixture (the
 * combat keywords, vanilla bodies, a planeswalker, a battle) joins the games as soon as it exists.
 * Legendary creatures are left out because the commanders are fixed (see COMMANDERS).
 */
/**
 * Whether the definition can ask `chooseX`: any mana cost of it, wherever it is (a kicker, a cycling, an activated ability), has an {X}, or it pays "any amount" ("you may pay {X}", SYNTHETIC Echo
 * Forager), which asks the same question without an {X} in a cost.
 */
function hasXManaSymbol(card: CardDefinition): boolean {
  const seen = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(seen);
    if (typeof value !== 'object' || value === null) return false;
    const node = value as Record<string, unknown>;
    if (node.kind === 'mana' && Array.isArray(node.symbols) && node.symbols.includes('X'))
      return true;
    if (node.kind === 'payAnyAmount') return true;
    return Object.values(node).some(seen);
  };
  return seen(card);
}

const FIXTURES: readonly CardDefinition[] = [
  ...Object.values(FIXTURE_CARDS),
  ...Object.values(SYNTHETIC_CARDS),
]
  // The attachment cards have their own deck style; keeping them out leaves the other mixes (and
  // the seeded games the older tests rely on) exactly as they were.
  .filter((card) => !(ATTACHMENT_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KICKER_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(ALT_COST_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(PLAY_RULE_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(UPKEEP_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(LATER_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(MIRACLE_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(COPY_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(AMOUNT_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(SUBJECT_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(RECURSION_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(ARTIFACT_NAMES as readonly string[]).includes(card.name))
  // The Danitha group 6 cards (D-430, D-431) read base power and put keyword counters on creatures: a style of their own.
  .filter((card) => !(DANITHA_G6_NAMES as readonly string[]).includes(card.name))
  // The Danitha group 7 cards (D-433) have modes with a cost of their own, which ask the modes of every cast: a style of their own.
  .filter((card) => !(DANITHA_G7_NAMES as readonly string[]).includes(card.name))
  // Issue 104: the activation trigger and the multi-zone named search ask questions the generic pools do not expect: kept out of them.
  .filter((card) => !(ACTIVATES_ABILITY_NAMES as readonly string[]).includes(card.name))
  // The Gisa group 3 cards (D-484 to D-492) ask which permanent each player keeps, an X announced for a sacrifice, and a sacrifice that may choose none: a style of their own.
  .filter((card) => !(GISA_G3_NAMES as readonly string[]).includes(card.name))
  // The Feather group 3 cards (D-437 to D-439) copy spells for each creature they could target, exile spells as they resolve and bring them back at the end step: a style of their own.
  .filter((card) => !(FEATHER_G3_NAMES as readonly string[]).includes(card.name))
  // The Gisa group 5 cards (D-478 to D-482) sacrifice decayed creatures at end of combat, ask a "you may" with a target player when cycled and ask the cards to exile for an escape: a style of their own.
  .filter((card) => !(GISA_G5_NAMES as readonly string[]).includes(card.name))
  // The Feather group 2 cards (D-443 to D-448) ask the modes of a spell and two targets in one cast, and the land is for sorcery timing after a spell: a style of their own.
  .filter((card) => !(FEATHER_G2_NAMES as readonly string[]).includes(card.name))
  // The Feather group 1 cards (D-451) ask which color to protect from as a spell resolves: a style of their own.
  .filter((card) => !(FEATHER_G1_NAMES as readonly string[]).includes(card.name))
  // The Hylda group 2 cards (D-517 to D-525) ask a number for X, a named option as a siege enters and "choose up to one" with no mode allowed: a style of their own.
  .filter((card) => !(HYLDA_G2_NAMES as readonly string[]).includes(card.name))
  // The Galadriel group 2 cards (D-538 to D-546) search by a creature type, choose up to two cards, return lands as a cost and choose a land from two places: a style of their own.
  .filter((card) => !(GALADRIEL_G2_NAMES as readonly string[]).includes(card.name))
  // The Galadriel group 3 cards (issue 43) ask a kicker, a buyback, X, modes, a scry of a rolled number and the targets of an exchange: a style of their own.
  .filter((card) => !(GALADRIEL_G3_NAMES as readonly string[]).includes(card.name))
  // The Gisa group 2 cards (D-464 to D-468) ask to pay {B} to return a card from the graveyard and put tokens, ward payments and drawing into games: a style of their own.
  .filter((card) => !(GISA_G2_NAMES as readonly string[]).includes(card.name))
  // The Hylda group 3 cards (issue 42) ask X, modes, tap-or-untap choices and targets with different controllers, and fetch a land: a style of their own.
  .filter((card) => !(HYLDA_G3_NAMES as readonly string[]).includes(card.name))
  // The cards of the sacrifice-for-mana group (issue 258, D-583 to D-587) ask a target, the artifacts to sacrifice (one to all) and a color as an ability resolves: a style of their own.
  .filter((card) => !(SACRIFICE_MANA_NAMES as readonly string[]).includes(card.name))
  // The Gisa group 1 cards (D-472 to D-476) ask which Zombies to tap, which card to return from the graveyard and the targets of their abilities: a style of their own.
  .filter((card) => !(GISA_G1_NAMES as readonly string[]).includes(card.name))
  // The Gisa group 4 cards (D-459 to D-462) have abilities that work from the hand and from graveyards, targets in graveyards and delayed exiles: a style of their own.
  .filter((card) => !(GISA_G4_NAMES as readonly string[]).includes(card.name))
  // The Hylda group 1 cards (D-510 to D-514) ask to pay for reflexive abilities, the modes of one, targets of taps, the card type to protect from and what to do with a scry: a style of their own.
  .filter((card) => !(HYLDA_G1_NAMES as readonly string[]).includes(card.name))
  // The Prismari group 1 cards (issue 87) populate, copy tokens, ask for any number of targets, a kicker, a strive cost and a token to choose: a style of their own.
  .filter((card) => !(PRISMARI_G1_NAMES as readonly string[]).includes(card.name))
  // The Prismari group 2 cards (issue 87) ask the targets of a divided slot, the copy of an exiled card to cast, the flashback payment and mana that stays: a style of their own.
  .filter((card) => !(PRISMARI_G2_NAMES as readonly string[]).includes(card.name))
  // The Lorehold group 1 cards (issue 86) ask a "you may" before a search, which cards to discard, which card to exile and whether to pay {1} and discard: a style of their own.
  .filter((card) => !(LOREHOLD_G1_NAMES as readonly string[]).includes(card.name))
  // The Lorehold group 2 cards (issue 86) ask each player to vote, which card to exile, which Spirit to sacrifice and whether to cast a card without paying: a style of their own.
  .filter((card) => !(LOREHOLD_G2_NAMES as readonly string[]).includes(card.name))
  // The Galadriel group 1 cards (issue 43) ask a "you may" before a reveal, an X for a planeswalker, which permanent the Ring chooses and what to put onto the battlefield: a style of their own.
  .filter((card) => !(GALADRIEL_G1_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(DINOSAUR_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(DINOSAUR_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(ANGEL_NAMES as readonly string[]).includes(card.name))
  // The Dragons slice has its own style (its comment says "kept out of every other pool"). Without this its creatures
  // joined the generic pools, and a seeded game could ask chooseModes (Thrashing Wyrm's modal trigger), which games-100 expects
  // only from the modal style.
  .filter((card) => !(DRAGON_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(DRAGON_LAND_NAMES as readonly string[]).includes(card.name))
  // The Korvold slice 6 has its own style: its cards ask the questions of devour and riot as a permanent enters.
  .filter((card) => !(KORVOLD_KEYWORD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KORVOLD_KEYWORD_LAND_NAMES as readonly string[]).includes(card.name))
  // The Korvold slice 7a has its own style: its cards ask the sacrifice and the number of targets of the reflexive ability, and play another player's cards.
  .filter((card) => !(KORVOLD_SINGLE_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KORVOLD_SINGLE_LEGENDS as readonly string[]).includes(card.name))
  // The Korvold slice 8a has its own style: its cards put permanents on the other side of the table for a while.
  .filter((card) => !(KORVOLD_CONTROL_NAMES as readonly string[]).includes(card.name))
  // The damage redirection slice has its own style: its creature takes the damage of its whole table and asks the order of the effects that apply.
  .filter((card) => !(ADAMANTOISE_NAMES as readonly string[]).includes(card.name))
  // The voting slice has its own style: its cards ask each player a vote in the middle of a resolution.
  .filter((card) => !(VOTE_NAMES as readonly string[]).includes(card.name))
  // The meld slice has its own soak test: a pair melds and leaves as two cards, and its owner is asked their order.
  .filter((card) => !(MELD_NAMES as readonly string[]).includes(card.name))
  // The Ring slice has its own style: its cards ask which creature is the Ring-bearer and give a creature three triggered abilities.
  .filter((card) => !(RING_NAMES as readonly string[]).includes(card.name))
  // The soulbond slices have their own tests: a pairing asks which creature to pair with, and a dies ability asks "you may" and creates a delayed ability.
  .filter((card) => !(SOULBOND_NAMES as readonly string[]).includes(card.name))
  // The piles slice has its own style: its cards ask the other player to separate revealed cards into two piles, then ask which pile goes where.
  .filter((card) => !(PILES_NAMES as readonly string[]).includes(card.name))
  // The Niv-Mizzet draw slice has its own style: its cards skip draws (so a player does not lose to an empty library) and draw when noncombat damage is dealt.
  .filter((card) => !(NIV_DRAW_NAMES as readonly string[]).includes(card.name))
  // The delayed next-cast slice asks the questions of a copied spell (new targets), which games-100 expects only from dedicated styles.
  .filter((card) => !(NIV_GROUP_3_A_NAMES as readonly string[]).includes(card.name))
  // The trigger doubling cards (D-339) change which triggers ask their questions, which games-100 expects only from dedicated styles.
  .filter((card) => !(NIV_GROUP_3_B_NAMES as readonly string[]).includes(card.name))
  // The graveyard casters (D-350) ask "you may cast it" as a trigger resolves (a confirmOptional), which games-100 expects only from dedicated styles.
  .filter((card) => !(NIV_GROUP_3_C_NAMES as readonly string[]).includes(card.name))
  // The additional beginning phase card (D-356) adds untap, upkeep and draw steps to the turn, which games-100 expects only from dedicated styles.
  .filter((card) => !(HASHATON_G7_NAMES as readonly string[]).includes(card.name))
  // The Hashaton group 8 cards (D-358 to D-361) ask which creature to sacrifice and what to discard, which games-100 expects only from dedicated styles.
  .filter((card) => !(HASHATON_G8_NAMES as readonly string[]).includes(card.name))
  // The discard X cards of the Hashaton deck (D-386 to D-389) ask X, then the targets, then a discard, while a spell is cast: a style of their own.
  .filter((card) => !(HASHATON_G10_NAMES as readonly string[]).includes(card.name))

  // The Danitha group 5 cards (D-405 to D-408) search with a card on top, move an Aura onto each creature that enters, blight a creature as a cost and cast an Aura at flash timing: a style of their own.
  .filter((card) => !(DANITHA_G5_NAMES as readonly string[]).includes(card.name))
  // The Danitha group 4 cards (D-416 to D-421) have Umbra armor, which asks the order of a regeneration shield and a second Umbra Aura in the middle of a resolution: a style of their own.
  .filter((card) => !(DANITHA_G4_NAMES as readonly string[]).includes(card.name))
  // The Danitha group 3 cards (D-422 to D-428) draw on an optional trigger, wipe the creatures that are not enchanted and restrict the targets of a cheaper cast and Equip: a style of their own.
  .filter((card) => !(DANITHA_G3_NAMES as readonly string[]).includes(card.name))
  // The Hashaton group 9 cards (D-390 to D-395) pay life for a Phyrexian symbol, transform and exile a random card from a hand with two offers behind it, which games-100 expects only from dedicated styles.
  .filter((card) => !(HASHATON_G9_NAMES as readonly string[]).includes(card.name))
  // The Danitha group 1b cards (D-400 to D-404) ask "you may put it onto the battlefield" and an Aura's host in the middle of a resolution, and cast Auras from the graveyard: dedicated tests.
  .filter((card) => !(DANITHA_G1B_NAMES as readonly string[]).includes(card.name))
  // The life cards of the Hashaton deck (D-363 to D-365) have their own style: a life gain that does not happen, an end step loss and a payment question.
  .filter((card) => !(HASHATON_G2_NAMES as readonly string[]).includes(card.name))
  // Group 4 of the Hashaton deck (D-367): amass asks which Army gets the counters, and the token replacements change what other cards make.
  .filter((card) => !(HASHATON_G4_NAMES as readonly string[]).includes(card.name))
  // The Hashaton group 1 cards (D-372 to D-374) ask the opponent what to sacrifice and discard in the middle of a resolution, which games-100 expects only from dedicated styles.
  .filter((card) => !(HASHATON_G1_NAMES as readonly string[]).includes(card.name))
  // The card type choice cards of the Hashaton deck (D-376, D-377) ask "choose a card type" and change targets, damage and blocks: their own style.
  .filter((card) => !(HASHATON_G6_NAMES as readonly string[]).includes(card.name))
  // The Hashaton group 3 cards (D-378 to D-380) double tokens and draws, keep counters off creatures and ask the order of replacements: a style of their own.
  .filter((card) => !(HASHATON_G3_NAMES as readonly string[]).includes(card.name))
  // The copy cards of the Hashaton deck (D-382 to D-385) ask what to discard, whether to pay and which type; they have their own style.
  .filter((card) => !(HASHATON_G5_NAMES as readonly string[]).includes(card.name))
  // The reveal-and-take cards of the Danitha deck (D-396, D-397) have their own style: they reveal the top of the library and ask which card to take.
  .filter((card) => !(DANITHA_G1A_NAMES as readonly string[]).includes(card.name))
  // The mill-and-take cards of the Danitha deck (D-411, D-412) have their own style: they mill and ask which card of the cards milled to take.
  .filter((card) => !(DANITHA_G2_NAMES as readonly string[]).includes(card.name))
  // D-344: the repeatable-mode cards have their own style.
  .filter((card) => !(REPEATABLE_NAMES as readonly string[]).includes(card.name))
  // The manifest slice has its own style: a manifested card is face down, and the agents may turn it face up.
  .filter((card) => !(MANIFEST_NAMES as readonly string[]).includes(card.name))
  // The Vraska program has its own style: its cards ask other players questions in the middle of a resolution, and a payment of energy.
  .filter((card) => !(VRASKA_NAMES as readonly string[]).includes(card.name))
  // The Vraska EDHREC program has its own style: its cards ask other players questions in the middle of a resolution and change token creation and triggers.
  .filter((card) => !(EDHREC_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(VRASKA_LAND_NAMES as readonly string[]).includes(card.name))
  // The planeswalker slice has its own style: planeswalkers are attacked and defended, ask for loyalty abilities at sorcery timing, and an emblem lives in the command zone.
  .filter((card) => !(PLANESWALKER_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(RECURSION_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(FOOD_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(LAYER_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(WARD_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(LAYOUT_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(SAGA_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(TRIGGER_TARGET_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(LIBRARY_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(REFERENCE_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(REFERENCE_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(RESTRICTION_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(RESTRICTION_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(COST_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(MANA_PLUS_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(MANA_PLUS_SPELL_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(CHOSEN_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(CHOSEN_SPELL_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(X_SPELL_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(X_FIXTURE_ONLY_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(X_BEYOND_COST_NAMES as readonly string[]).includes(card.name))
  // A card with {X} in its mana cost asks `chooseX`, a kind that only the 'x' style plays (games-100). Read from the cost, so a later X creature is kept out too.
  .filter((card) => !(card.faces[0]?.manaCost ?? []).includes('X'))
  // So does an {X} in any other cost of the card: a kicker ("Kicker {X}", SYNTHETIC Kicked Magpie), a cycling or an activated ability. Read from every mana cost of the definition,
  // so a later card of that kind is kept out without a name in a list.
  .filter((card) => !hasXManaSymbol(card))
  .filter((card) => !(MODAL_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(PT_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KEYWORD_BATCH_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KEYWORD_BATCH_LAND_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(KEYWORD2_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(TRIGGER_SLICE_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(TRIGGER_SLICE_UNUSED_NAMES as readonly string[]).includes(card.name))
  .filter((card) => !(RANKED_CARD_NAMES as readonly string[]).includes(card.name))
  .filter((card) => validateCard(card).length === 0);
const frontTypes = (card: CardDefinition): readonly string[] => card.faces[0]?.types ?? [];
const isLegendary = (card: CardDefinition) =>
  card.faces[0]?.supertypes.includes('legendary') ?? false;

export const CREATURES = FIXTURES.filter(
  (card) => frontTypes(card).includes('creature') && !isLegendary(card),
).map((card) => card.name);

/** Planeswalkers and battles: attack targets other than players (CR 506.3). */
export const ATTACKABLE_PERMANENTS = FIXTURES.filter(
  (card) => frontTypes(card).includes('planeswalker') || frontTypes(card).includes('battle'),
).map((card) => card.name);

/** Every keyword kind that at least one creature in the pool has, e.g. 'menace', 'trample'. */
export const POOL_KEYWORDS: ReadonlySet<string> = new Set(
  FIXTURES.filter((card) => CREATURES.includes(card.name)).flatMap((card) =>
    (card.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.keyword.kind] : [])),
  ),
);

/** Combat keywords (CR 702) that change who blocks or how damage is dealt. */
const COMBAT_KEYWORDS = [
  'flying',
  'reach',
  'firstStrike',
  'doubleStrike',
  'deathtouch',
  'trample',
  'menace',
  'indestructible',
] as const;

/** Creatures with at least one combat keyword. */
export const KEYWORD_CREATURES = FIXTURES.filter(
  (card) =>
    CREATURES.includes(card.name) &&
    (card.faces[0]?.abilities ?? []).some(
      (a) =>
        a.kind === 'keyword' && (COMBAT_KEYWORDS as readonly string[]).includes(a.keyword.kind),
    ),
).map((card) => card.name);

/**
 * The combat keywords whose use in an attack or a block the soak tests assert (games-100). The
 * generic pools grow with every slice of creature fixtures, so a seeded draw of the 'creatures' and
 * 'brawl' styles stopped drawing, casting and attacking with the only two tramplers (the pool has
 * 50 and more creatures); the 'combat' deck style guarantees them by construction instead.
 */
export const COVERAGE_KEYWORDS = ['trample', 'menace', 'firstStrike', 'doubleStrike'] as const;

/** The non-legendary creatures that have at least one of `COVERAGE_KEYWORDS`, read from the fixtures. */
export const COVERAGE_CREATURES = FIXTURES.filter(
  (card) =>
    CREATURES.includes(card.name) &&
    (card.faces[0]?.abilities ?? []).some(
      (a) =>
        a.kind === 'keyword' && (COVERAGE_KEYWORDS as readonly string[]).includes(a.keyword.kind),
    ),
).map((card) => card.name);

/** Whether a definition has an effect that makes its controller choose a number ("choose a number between 1 and 5"), which the engine asks as a `chooseX` decision. */
function choosesANumber(card: CardDefinition): boolean {
  const seen = (value: unknown): boolean => {
    if (Array.isArray(value)) return value.some(seen);
    if (typeof value !== 'object' || value === null) return false;
    const node = value as Record<string, unknown>;
    return node.kind === 'chooseNumber' || Object.values(node).some(seen);
  };
  return seen(card);
}

/**
 * The non-legendary creatures of the generic pool that ask a question as they enter ("As this creature enters, choose a creature type", a `chooseOption` decision) or make their
 * controller choose a number when they enter ("choose a number between 1 and 5", a `chooseX` decision).
 * The 100 seeded games of games-100 draw one only by luck (the pool grows with every slice of creature fixtures), so the 'option' deck style plays them by construction.
 */
export const OPTION_CREATURES = FIXTURES.filter(
  (card) =>
    CREATURES.includes(card.name) &&
    ((card.faces[0]?.abilities ?? []).some(
      (a) => a.kind === 'replacement' && a.replacement.kind === 'asEntersChoose',
    ) ||
      choosesANumber(card)),
).map((card) => card.name);

/** The creatures of `OPTION_CREATURES` that make their controller choose a number: the ones that ask `chooseX`. */
export const NUMBER_CREATURES = OPTION_CREATURES.filter((name) => {
  const card = FIXTURES.find((c) => c.name === name);
  return card !== undefined && choosesANumber(card);
});

/**
 * The spell slots of a creature-heavy deck: each creature twice, one copy of every planeswalker
 * and battle, and a little removal and mana so the games still hold other decision kinds.
 */
export const CREATURE_MIX_SPELLS: readonly string[] = [
  ...CREATURES,
  ...CREATURES,
  ...ATTACKABLE_PERMANENTS,
  ...supported(['Lightning Bolt', 'Murder', 'Sol Ring', 'Unsummon']),
];

/** A tiny deterministic generator for building test inputs (not the engine's or the agents'). */
export function lcg(seed: number): (n: number) => number {
  let s = seed >>> 0;
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) % n;
  };
}

/**
 * The old spell mix (`spells`), the creature-heavy mix of combat fixtures (`creatures`), a mix
 * that is nearly all keyword creatures plus a planeswalker or battle (`brawl`), which makes
 * trample, menace, first strike and deathtouch combats frequent. `triggers` is the trigger, sacrifice
 * and token pool; `keywords` is the flash, hexproof and shroud pool with targeted spells; `mana` is
 * the mana-and-lands pool (dual, pain, check and shock lands, Signets) on mana lands.
 */
export type DeckStyle =
  | 'spells'
  | 'creatures'
  | 'brawl'
  | 'triggers'
  | 'keywords'
  | 'mana'
  | 'search'
  | 'gisaG3'
  | 'activated'
  | 'attachments'
  | 'kicker'
  | 'food'
  | 'layers'
  | 'ward'
  | 'danithaG6'
  | 'hyldaG2'
  | 'galadrielG2'
  | 'galadrielG3'
  | 'danithaG7'
  | 'gisaG5'
  | 'featherG3'
  | 'gisaG2'
  | 'hyldaG3'
  | 'sacrificeMana'
  | 'gisaG1'
  | 'featherG2'
  | 'featherG1'
  | 'gisaG4'
  | 'hyldaG1'
  | 'prismariG1'
  | 'prismariG2'
  | 'prismariG3'
  | 'loreholdG1'
  | 'loreholdG2'
  | 'galadrielG1'
  | 'vehicles'
  | 'prevention'
  | 'layouts'
  | 'sagas'
  | 'triggerTargets'
  | 'library'
  | 'references'
  | 'restrictions'
  | 'costs'
  | 'manaPlus'
  | 'chosen'
  | 'x'
  | 'keywordBatch'
  | 'keywordBatch2'
  | 'triggerSlice'
  | 'modal'
  | 'pt'
  | 'altCosts'
  | 'playRules'
  | 'upkeep'
  | 'later'
  | 'miracle'
  | 'copies'
  | 'amounts'
  | 'subjects'
  | 'recursion'
  | 'artifacts'
  | 'dinosaurs'
  | 'angels'
  | 'dragons'
  | 'korvoldKeywords'
  | 'korvoldSingles'
  | 'korvoldControl'
  | 'adamantoise'
  | 'vote'
  | 'ring'
  | 'planeswalkers'
  | 'vraska'
  | 'edhrec'
  | 'hofri'
  | 'soulbond'
  | 'piles'
  | 'nivDraw'
  | 'hashatonLife'
  | 'hashatonG1'
  | 'hashatonProtect'
  | 'hashatonG3'
  | 'hashatonCopies'
  | 'hashatonDiscardX'
  | 'danithaReveal'
  | 'danithaMill'
  | 'danithaG5'
  | 'danithaG4'
  | 'danithaG3'
  | 'repeatable'
  | 'manifest'
  | 'combat'
  | 'option';

/** The spell slots of a style. A style whose pool is empty falls back to the old spell mix. */
export function spellSlots(style: DeckStyle): readonly string[] {
  // D-229 to D-235: the Hofri Ghostforge mechanics (a style of its own, kept out of every other pool).
  if (style === 'hofri' && HOFRI_SPELLS.length > 0) return HOFRI_SPELLS;
  if (style === 'soulbond' && SOULBOND_SPELLS.length > 0) return SOULBOND_SPELLS;
  if (style === 'piles' && PILES_SPELLS.length > 0) return PILES_SPELLS;
  if (style === 'gisaG3' && GISA_G3_SPELLS.length > 0) return GISA_G3_SPELLS;
  if (style === 'nivDraw' && NIV_DRAW_SPELLS.length > 0) return NIV_DRAW_SPELLS;
  if (style === 'hashatonLife' && HASHATON_G2_SPELLS.length > 0) return HASHATON_G2_SPELLS;
  if (style === 'hashatonG1' && HASHATON_G1_SPELLS.length > 0) return HASHATON_G1_SPELLS;
  if (style === 'hashatonProtect' && HASHATON_G6_SPELLS.length > 0) return HASHATON_G6_SPELLS;
  if (style === 'hashatonG3' && HASHATON_G3_SPELLS.length > 0) return HASHATON_G3_SPELLS;
  if (style === 'hashatonCopies' && HASHATON_G5_SPELLS.length > 0) return HASHATON_G5_SPELLS;
  if (style === 'hashatonDiscardX' && HASHATON_G10_SPELLS.length > 0) return HASHATON_G10_SPELLS;
  if (style === 'danithaReveal' && DANITHA_G1A_SPELLS.length > 0) return DANITHA_G1A_SPELLS;
  if (style === 'danithaMill' && DANITHA_G2_SPELLS.length > 0) return DANITHA_G2_SPELLS;
  if (style === 'danithaG5' && DANITHA_G5_SPELLS.length > 0) return DANITHA_G5_SPELLS;
  if (style === 'danithaG6' && DANITHA_G6_SPELLS.length > 0) return DANITHA_G6_SPELLS;
  if (style === 'danithaG7' && DANITHA_G7_SPELLS.length > 0) return DANITHA_G7_SPELLS;
  if (style === 'hyldaG2' && HYLDA_G2_SPELLS.length > 0) return HYLDA_G2_SPELLS;
  if (style === 'galadrielG2' && GALADRIEL_G2_SPELLS.length > 0) return GALADRIEL_G2_SPELLS;
  if (style === 'galadrielG3' && GALADRIEL_G3_SPELLS.length > 0) return GALADRIEL_G3_SPELLS;
  if (style === 'gisaG4' && GISA_G4_SPELLS.length > 0) return GISA_G4_SPELLS;
  if (style === 'featherG3' && FEATHER_G3_SPELLS.length > 0) return FEATHER_G3_SPELLS;
  if (style === 'gisaG5' && GISA_G5_SPELLS.length > 0) return GISA_G5_SPELLS;
  if (style === 'featherG2' && FEATHER_G2_SPELLS.length > 0) return FEATHER_G2_SPELLS;
  if (style === 'featherG1' && FEATHER_G1_SPELLS.length > 0) return FEATHER_G1_SPELLS;
  if (style === 'gisaG2' && GISA_G2_SPELLS.length > 0) return GISA_G2_SPELLS;
  if (style === 'hyldaG3' && HYLDA_G3_SPELLS.length > 0) return HYLDA_G3_SPELLS;
  if (style === 'sacrificeMana' && SACRIFICE_MANA_SPELLS.length > 0) return SACRIFICE_MANA_SPELLS;
  if (style === 'gisaG1' && GISA_G1_SPELLS.length > 0) return GISA_G1_SPELLS;
  if (style === 'hyldaG1' && HYLDA_G1_SPELLS.length > 0) return HYLDA_G1_SPELLS;
  if (style === 'prismariG1' && PRISMARI_G1_SPELLS.length > 0) return PRISMARI_G1_SPELLS;
  if (style === 'prismariG2' && PRISMARI_G2_SPELLS.length > 0) return PRISMARI_G2_SPELLS;
  if (style === 'prismariG3' && PRISMARI_G3_SPELLS.length > 0) return PRISMARI_G3_SPELLS;
  if (style === 'loreholdG1' && LOREHOLD_G1_SPELLS.length > 0) return LOREHOLD_G1_SPELLS;
  if (style === 'loreholdG2' && LOREHOLD_G2_SPELLS.length > 0) return LOREHOLD_G2_SPELLS;
  if (style === 'galadrielG1' && GALADRIEL_G1_SPELLS.length > 0) return GALADRIEL_G1_SPELLS;
  if (style === 'danithaG4' && DANITHA_G4_SPELLS.length > 0) return DANITHA_G4_SPELLS;
  if (style === 'danithaG3' && DANITHA_G3_SPELLS.length > 0) return DANITHA_G3_SPELLS;
  if (style === 'repeatable' && REPEATABLE_SPELLS.length > 0) return REPEATABLE_SPELLS;
  if (style === 'manifest' && MANIFEST_SPELLS.length > 0) return MANIFEST_SPELLS;
  if (style === 'vraska') return VRASKA_SPELLS;
  if (style === 'edhrec') return EDHREC_SPELLS;
  // Only the creatures with a coverage keyword, so every deck of the style draws them (see COVERAGE_KEYWORDS).
  if (style === 'combat' && COVERAGE_CREATURES.length > 0) return COVERAGE_CREATURES;
  // Only the creatures that ask a question as they enter, so every deck of the style casts them (see OPTION_CREATURES).
  if (style === 'option' && OPTION_CREATURES.length > 0) return OPTION_CREATURES;
  const pool =
    style === 'creatures'
      ? CREATURE_MIX_SPELLS
      : style === 'brawl'
        ? [...KEYWORD_CREATURES, ...KEYWORD_CREATURES, ...CREATURES, ...ATTACKABLE_PERMANENTS]
        : style === 'triggers'
          ? TRIGGER_SPELLS
          : style === 'keywords'
            ? KEYWORD_TARGET_SPELLS
            : style === 'mana'
              ? MANA_SPELLS
              : style === 'search'
                ? SEARCH_SPELLS
                : style === 'activated'
                  ? ACTIVATED_SPELLS
                  : style === 'attachments'
                    ? ATTACHMENT_SPELLS
                    : style === 'kicker'
                      ? KICKER_SPELLS
                      : style === 'food'
                        ? FOOD_SPELLS
                        : style === 'layers'
                          ? LAYER_SPELLS
                          : style === 'ward'
                            ? WARD_SPELLS
                            : style === 'vehicles'
                              ? VEHICLE_SPELLS
                              : style === 'prevention'
                                ? PREVENTION_SPELLS
                                : style === 'layouts'
                                  ? LAYOUT_SPELLS
                                  : style === 'sagas'
                                    ? SAGA_SPELLS
                                    : style === 'triggerTargets'
                                      ? TRIGGER_TARGET_SPELLS
                                      : style === 'library'
                                        ? LIBRARY_SPELLS
                                        : style === 'references'
                                          ? REFERENCE_SPELLS
                                          : style === 'restrictions'
                                            ? RESTRICTION_SPELLS
                                            : style === 'costs'
                                              ? COST_SPELLS
                                              : style === 'manaPlus'
                                                ? MANA_PLUS_SPELLS
                                                : style === 'chosen'
                                                  ? CHOSEN_SPELLS
                                                  : style === 'x'
                                                    ? X_SPELLS
                                                    : style === 'keywordBatch'
                                                      ? KEYWORD_BATCH_SPELLS
                                                      : style === 'keywordBatch2'
                                                        ? KEYWORD2_SPELLS
                                                        : style === 'triggerSlice'
                                                          ? TRIGGER_SLICE_SPELLS
                                                          : style === 'modal'
                                                            ? MODAL_SPELLS
                                                            : style === 'pt'
                                                              ? PT_SPELLS
                                                              : style === 'altCosts'
                                                                ? ALT_COST_SPELLS
                                                                : style === 'playRules'
                                                                  ? PLAY_RULE_SPELLS
                                                                  : style === 'upkeep'
                                                                    ? UPKEEP_SPELLS
                                                                    : style === 'later'
                                                                      ? LATER_SPELLS
                                                                      : style === 'miracle'
                                                                        ? MIRACLE_SPELLS
                                                                        : style === 'copies'
                                                                          ? COPY_SPELLS
                                                                          : style === 'amounts'
                                                                            ? AMOUNT_SPELLS
                                                                            : style === 'subjects'
                                                                              ? SUBJECT_SPELLS
                                                                              : style ===
                                                                                  'recursion'
                                                                                ? RECURSION_SPELLS
                                                                                : style ===
                                                                                    'artifacts'
                                                                                  ? ARTIFACT_SPELLS
                                                                                  : style ===
                                                                                      'dinosaurs'
                                                                                    ? DINOSAUR_SPELLS
                                                                                    : style ===
                                                                                        'angels'
                                                                                      ? ANGEL_SPELLS
                                                                                      : style ===
                                                                                          'dragons'
                                                                                        ? DRAGON_SPELLS
                                                                                        : style ===
                                                                                            'korvoldKeywords'
                                                                                          ? KORVOLD_KEYWORD_SPELLS
                                                                                          : style ===
                                                                                              'korvoldSingles'
                                                                                            ? KORVOLD_SINGLE_SPELLS
                                                                                            : style ===
                                                                                                'korvoldControl'
                                                                                              ? KORVOLD_CONTROL_SPELLS
                                                                                              : style ===
                                                                                                  'adamantoise'
                                                                                                ? ADAMANTOISE_SPELLS
                                                                                                : style ===
                                                                                                    'vote'
                                                                                                  ? VOTE_SPELLS
                                                                                                  : style ===
                                                                                                      'ring'
                                                                                                    ? RING_SPELLS
                                                                                                    : style ===
                                                                                                        'planeswalkers'
                                                                                                      ? PLANESWALKER_SPELLS
                                                                                                      : SPELLS;
  return pool.length > 0 ? pool : SPELLS;
}

/** The land slots of a style: the mana style plays on mana lands, every other on the old pool. */
export function landSlots(style: DeckStyle): readonly string[] {
  // Basic lands of every color: the coverage creatures need green, black and others.
  if (style === 'combat' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'option' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'search' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'activated' && ACTIVATED_LANDS.length > 0) return ACTIVATED_LANDS;
  if (style === 'attachments' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'kicker' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'food' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'layers' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'ward' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'vehicles' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'prevention' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'layouts' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'sagas' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'triggerTargets' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'library' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'references' && BASIC_LANDS.length > 0) return REFERENCE_LANDS;
  if (style === 'restrictions' && BASIC_LANDS.length > 0) return RESTRICTION_LANDS;
  if (style === 'costs' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'manaPlus' && BASIC_LANDS.length > 0) return MANA_PLUS_LANDS;
  if (style === 'chosen' && BASIC_LANDS.length > 0) return CHOSEN_LANDS;
  if (style === 'x' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'keywordBatch' && BASIC_LANDS.length > 0) return KEYWORD_BATCH_LANDS;
  if (style === 'keywordBatch2' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'triggerSlice' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'modal' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'pt' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'altCosts' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'playRules' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'upkeep' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'later' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'miracle' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'copies' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'amounts' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'subjects' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'recursion' && BASIC_LANDS.length > 0) return RECURSION_LANDS;
  if (style === 'artifacts' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'dinosaurs' && BASIC_LANDS.length > 0) return DINOSAUR_LANDS;
  if (style === 'angels' && BASIC_LANDS.length > 0) return BASIC_LANDS;
  if (style === 'dragons' && BASIC_LANDS.length > 0) return DRAGON_LANDS;
  if (style === 'korvoldKeywords' && BASIC_LANDS.length > 0) return KORVOLD_KEYWORD_LANDS;
  if (style === 'korvoldSingles' && BASIC_LANDS.length > 0) return KORVOLD_SINGLE_LANDS;
  if (style === 'korvoldControl' && BASIC_LANDS.length > 0) return KORVOLD_CONTROL_LANDS;
  if (style === 'adamantoise' && BASIC_LANDS.length > 0) return ADAMANTOISE_LANDS;
  if (style === 'vote' && BASIC_LANDS.length > 0) return VOTE_LANDS;
  if (style === 'ring' && BASIC_LANDS.length > 0) return RING_LANDS;
  if (style === 'planeswalkers' && BASIC_LANDS.length > 0) return PLANESWALKER_LANDS;
  if (style === 'vraska' && BASIC_LANDS.length > 0) return VRASKA_LANDS;
  if (style === 'gisaG3' && BASIC_LANDS.length > 0) return GISA_G3_LANDS;
  if (style === 'edhrec' && BASIC_LANDS.length > 0) return EDHREC_LANDS;
  if (style === 'hofri' && BASIC_LANDS.length > 0) return HOFRI_LANDS;
  if (style === 'soulbond' && BASIC_LANDS.length > 0) return SOULBOND_LANDS;
  if (style === 'piles' && BASIC_LANDS.length > 0) return PILES_LANDS;
  if (style === 'nivDraw' && BASIC_LANDS.length > 0) return NIV_DRAW_LANDS;
  if (style === 'hashatonLife' && BASIC_LANDS.length > 0) return HASHATON_G2_LANDS;
  if (style === 'hashatonG1' && BASIC_LANDS.length > 0) return HASHATON_G1_LANDS;
  if (style === 'hashatonProtect' && BASIC_LANDS.length > 0) return HASHATON_G6_LANDS;
  if (style === 'hashatonG3' && BASIC_LANDS.length > 0) return HASHATON_G3_LANDS;
  if (style === 'hashatonCopies' && BASIC_LANDS.length > 0) return HASHATON_G5_LANDS;
  if (style === 'hashatonDiscardX' && BASIC_LANDS.length > 0) return HASHATON_G10_LANDS;
  if (style === 'danithaReveal' && BASIC_LANDS.length > 0) return DANITHA_G1A_LANDS;
  if (style === 'danithaMill' && BASIC_LANDS.length > 0) return DANITHA_G2_LANDS;
  if (style === 'danithaG5' && BASIC_LANDS.length > 0) return DANITHA_G5_LANDS;
  if (style === 'hyldaG2' && BASIC_LANDS.length > 0) return HYLDA_G2_LANDS;
  if (style === 'galadrielG2' && BASIC_LANDS.length > 0) return GALADRIEL_G2_LANDS;
  if (style === 'galadrielG3' && BASIC_LANDS.length > 0) return GALADRIEL_G3_LANDS;
  if (style === 'danithaG6' && BASIC_LANDS.length > 0) return DANITHA_G6_LANDS;
  if (style === 'danithaG7' && BASIC_LANDS.length > 0) return DANITHA_G7_LANDS;
  if (style === 'gisaG4' && BASIC_LANDS.length > 0) return GISA_G4_LANDS;
  if (style === 'featherG3' && BASIC_LANDS.length > 0) return FEATHER_G3_LANDS;
  if (style === 'gisaG5' && BASIC_LANDS.length > 0) return GISA_G5_LANDS;
  if (style === 'featherG2' && BASIC_LANDS.length > 0) return FEATHER_G2_LANDS;
  if (style === 'featherG1' && BASIC_LANDS.length > 0) return FEATHER_G1_LANDS;
  if (style === 'gisaG2' && BASIC_LANDS.length > 0) return GISA_G2_LANDS;
  if (style === 'hyldaG3' && BASIC_LANDS.length > 0) return HYLDA_G3_LANDS;
  if (style === 'sacrificeMana' && BASIC_LANDS.length > 0) return SACRIFICE_MANA_LANDS;
  if (style === 'gisaG1' && BASIC_LANDS.length > 0) return GISA_G1_LANDS;
  if (style === 'hyldaG1' && BASIC_LANDS.length > 0) return HYLDA_G1_LANDS;
  if (style === 'prismariG1' && BASIC_LANDS.length > 0) return PRISMARI_G1_LANDS;
  if (style === 'prismariG2' && BASIC_LANDS.length > 0) return PRISMARI_G2_LANDS;
  if (style === 'prismariG3' && BASIC_LANDS.length > 0) return PRISMARI_G3_LANDS;
  if (style === 'loreholdG1' && BASIC_LANDS.length > 0) return LOREHOLD_G1_LANDS;
  if (style === 'loreholdG2' && BASIC_LANDS.length > 0) return LOREHOLD_G2_LANDS;
  if (style === 'galadrielG1' && BASIC_LANDS.length > 0) return GALADRIEL_G1_LANDS;
  if (style === 'danithaG4' && BASIC_LANDS.length > 0) return DANITHA_G4_LANDS;
  if (style === 'danithaG3' && BASIC_LANDS.length > 0) return DANITHA_G3_LANDS;
  if (style === 'repeatable' && BASIC_LANDS.length > 0) return REPEATABLE_LANDS;
  if (style === 'manifest' && BASIC_LANDS.length > 0) return MANIFEST_LANDS;
  return style === 'mana' && MANA_LANDS.length > 0 ? MANA_LANDS : LANDS;
}

/** Style pairs the multi-game tests rotate through: mirror matches and both mixed ways. */
export const STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['spells', 'spells'],
  ['creatures', 'creatures'],
  ['creatures', 'spells'],
  ['spells', 'creatures'],
  ['brawl', 'brawl'],
  ['triggers', 'triggers'],
  ['mana', 'mana'],
  ['mana', 'spells'],
  ['library', 'spells'],
];

/**
 * Style pairs of the search soak test: a mirror match and both mixed ways, so that searches and
 * discards are made by both seats, against decks that do and do not play searches themselves.
 */
export const SEARCH_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['search', 'search'],
  ['search', 'spells'],
  ['spells', 'search'],
];

/**
 * Style pairs of the activated-ability soak test: a mirror match and both mixed ways, so that
 * activations, cycling and pumps are made by both seats against decks that do and do not have them.
 */
export const ACTIVATED_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['activated', 'activated'],
  ['activated', 'spells'],
  ['spells', 'activated'],
];

/**
 * Style pairs of the attachment soak test: a mirror match and both mixed ways, so that Auras and
 * Equipment are played by both seats against decks that do and do not have them.
 */
export const ATTACHMENT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['attachments', 'attachments'],
  ['attachments', 'spells'],
  ['spells', 'attachments'],
];

/**
 * Style pairs of the kicker and flashback soak test: a mirror match and both mixed ways, so that
 * kicked casts and flashback are made by both seats against decks that do and do not have them.
 */
export const KICKER_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['kicker', 'kicker'],
  ['kicker', 'spells'],
  ['spells', 'kicker'],
];

/**
 * Style pairs of the Food and Clue soak test: a mirror match and both mixed ways, so that tokens
 * are made, eaten and cracked by both seats against decks that do and do not make them.
 */
export const FOOD_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['food', 'food'],
  ['food', 'spells'],
  ['spells', 'food'],
];

/**
 * The layer cards twice (the spells need a creature to target, so creatures, some with abilities
 * to lose, and removal and burn that make the targets come and go).
 */
export const LAYER_SPELLS = [
  ...supported(LAYER_CARD_NAMES),
  ...supported(LAYER_CARD_NAMES),
  ...supported(['SYNTHETIC Prowess Adept', 'SYNTHETIC Prowess Adept']),
  ...supported(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Giant Spider']),
  ...supported(['Lightning Bolt', 'Murder', 'Unsummon', 'Counterspell']),
];

/**
 * Style pairs of the layers soak test: a mirror match and both mixed ways, so that the effects are
 * cast on and against both seats' creatures.
 */
export const LAYER_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['layers', 'layers'],
  ['layers', 'spells'],
  ['spells', 'layers'],
];

/**
 * Style pairs of the ward soak test: a mirror match and both mixed ways, so that spells and abilities
 * aimed at warded creatures are paid for, or countered, by both seats.
 */
export const WARD_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['ward', 'ward'],
  ['ward', 'spells'],
  ['spells', 'ward'],
];

/**
 * Style pairs of the Vehicle soak test: a mirror match and both mixed ways, so that Vehicles are
 * crewed, attacked with and blocked with by both seats, against decks that do and do not have them.
 */
export const VEHICLE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['vehicles', 'vehicles'],
  ['vehicles', 'spells'],
  ['spells', 'vehicles'],
];

/**
 * Style pairs of the prevention soak test: a mirror match and both mixed ways, so that shields are
 * made by both seats and by a deck that has none against one that does.
 */
export const PREVENTION_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['prevention', 'prevention'],
  ['prevention', 'prevention'],
  ['prevention', 'creatures'],
  ['creatures', 'prevention'],
  ['prevention', 'spells'],
];

/**
 * Style pairs of the layouts soak test: a mirror match and both mixed ways, so that split cards,
 * Adventures and double-faced cards are played by both seats against decks that do and do not have
 * them.
 */
export const LAYOUT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['layouts', 'layouts'],
  ['layouts', 'spells'],
  ['spells', 'layouts'],
];

/**
 * Style pairs of the Saga soak test: a mirror match and both mixed ways, so that Sagas run through
 * their chapters for both seats, against decks that do and do not have them.
 */
export const SAGA_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['sagas', 'sagas'],
  ['sagas', 'spells'],
  ['spells', 'sagas'],
];

/**
 * Style pairs of the targeted-trigger soak test: a mirror match and both mixed ways, so that
 * triggers choose targets for both seats, against decks that do and do not have them.
 */
export const TRIGGER_TARGET_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['triggerTargets', 'triggerTargets'],
  ['triggerTargets', 'spells'],
  ['spells', 'triggerTargets'],
];

/**
 * Style pairs of the library-arranging soak test: a mirror match and both mixed ways, so that scrys,
 * surveils, reorderings and puts on top are made by both seats, against decks that do and do not
 * play them.
 */
export const LIBRARY_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['library', 'library'],
  ['library', 'spells'],
  ['spells', 'library'],
];

/**
 * Style pairs of the references soak test: a mirror match and both mixed ways, so that another
 * seat's search and a payment to keep a spell are asked of both seats.
 */
export const REFERENCE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['references', 'references'],
  ['references', 'spells'],
  ['spells', 'references'],
];

/**
 * Style pairs of the restrictions soak test: a mirror match and both mixed ways, so that required
 * attackers, evasion, "can't block" and spells that can't be countered are met by both seats.
 */
export const RESTRICTION_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['restrictions', 'restrictions'],
  ['restrictions', 'spells'],
  ['spells', 'restrictions'],
];

/**
 * Style pairs of the costs soak test: a mirror match and both mixed ways, so that additional costs,
 * reductions and free casts are paid by both seats, against decks that do and do not have them.
 */
export const COST_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['costs', 'costs'],
  ['costs', 'spells'],
  ['spells', 'costs'],
];

/**
 * Style pairs of the more-mana soak test (D-099): a mirror match and both mixed ways, so that "could
 * produce" lands see lands of other styles and the filter, life and gated lands are used by both seats.
 */
export const MANA_PLUS_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['manaPlus', 'manaPlus'],
  ['manaPlus', 'spells'],
  ['spells', 'manaPlus'],
];

/**
 * Style pairs of the chosen-type soak test (D-100): a mirror match and both mixed ways, so that the
 * questions are asked of both seats and the lords of one seat meet the creatures of the other.
 */
export const CHOSEN_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['chosen', 'chosen'],
  ['chosen', 'spells'],
  ['spells', 'chosen'],
];

/** Style pairs of the X soak test (D-103): a mirror match and both mixed ways. */
export const X_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['x', 'x'],
  ['x', 'spells'],
  ['spells', 'x'],
];

/** Style pairs of the keyword batch soak test (D-110): a mirror match and both mixed ways. */
export const KEYWORD_BATCH_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['keywordBatch', 'keywordBatch'],
  ['keywordBatch', 'spells'],
  ['spells', 'keywordBatch'],
];

/** Style pairs of the keyword batch 2 soak test (D-120): a mirror match and both mixed ways. */
export const KEYWORD2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['keywordBatch2', 'keywordBatch2'],
  ['keywordBatch2', 'spells'],
  ['spells', 'keywordBatch2'],
];

/** Style pairs of the trigger slice soak test (D-111): a mirror match and both mixed ways. */
export const TRIGGER_SLICE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['triggerSlice', 'triggerSlice'],
  ['triggerSlice', 'spells'],
  ['spells', 'triggerSlice'],
];

/**
 * Style pairs of the counted power and toughness soak test (D-115): a mirror match and both mixed ways, so
 * that the counted bodies and pumps meet decks that have them and decks that do not.
 */
export const PT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['pt', 'pt'],
  ['pt', 'spells'],
  ['spells', 'pt'],
];

/** Style pairs of the modal soak test (D-114): a mirror match and both mixed ways. */
export const MODAL_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['modal', 'modal'],
  ['modal', 'spells'],
  ['spells', 'modal'],
];

/**
 * Style pairs of the alternative-cost soak test (D-121): a mirror match and both mixed ways, so that the
 * alternatives are chosen by both seats against decks that do and do not have them.
 */
export const ALT_COST_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['altCosts', 'altCosts'],
  ['altCosts', 'spells'],
  ['spells', 'altCosts'],
];

/** Style pairs of the play-rule soak test (D-125): a mirror match and both mixed ways. */
export const PLAY_RULE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['playRules', 'playRules'],
  ['playRules', 'spells'],
  ['spells', 'playRules'],
];

/** Style pairs of the upkeep soak test (D-127): a mirror match and both mixed ways. */
export const UPKEEP_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['upkeep', 'upkeep'],
  ['upkeep', 'spells'],
  ['spells', 'upkeep'],
];

/** Style pairs of the cast-later soak test (D-128): a mirror match and both mixed ways. */
export const LATER_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['later', 'later'],
  ['later', 'spells'],
  ['spells', 'later'],
];

/** Style pairs of the miracle soak test (D-274): a mirror match and both mixed ways. */
export const MIRACLE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['miracle', 'miracle'],
  ['miracle', 'spells'],
  ['spells', 'miracle'],
];

/** Style pairs of the copies soak test (D-129): a mirror match and both mixed ways. */
export const COPY_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['copies', 'copies'],
  ['copies', 'spells'],
  ['spells', 'copies'],
];

/** Style pairs of the subjects soak test (D-133): a mirror match and both mixed ways. */
export const SUBJECT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['subjects', 'subjects'],
  ['subjects', 'spells'],
  ['spells', 'subjects'],
];

/** Style pairs of the recursion soak test (D-135): a mirror match and both mixed ways. */
export const RECURSION_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['recursion', 'recursion'],
  ['recursion', 'spells'],
  ['spells', 'recursion'],
];

/** Style pairs of the Artifacts slice soak test (D-139): a mirror match and both mixed ways. */
export const ARTIFACT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['artifacts', 'artifacts'],
  ['artifacts', 'spells'],
  ['spells', 'artifacts'],
];

/** Style pairs of the Dinosaurs slice soak test (D-145): a mirror match and both mixed ways. */
export const DINOSAUR_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['dinosaurs', 'dinosaurs'],
  ['dinosaurs', 'spells'],
  ['spells', 'dinosaurs'],
];

/** Style pairs of the Angels slice soak test (D-149): a mirror match and both mixed ways. */
export const ANGEL_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['angels', 'angels'],
  ['angels', 'spells'],
  ['spells', 'angels'],
];

/** Style pairs of the Dragons slice soak test (D-151): a mirror match and both mixed ways. */
export const DRAGON_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['dragons', 'dragons'],
  ['dragons', 'spells'],
  ['spells', 'dragons'],
];

/** Style pairs of the Korvold slice 6 soak test (D-185): a mirror match and both mixed ways. */
export const KORVOLD_KEYWORD_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['korvoldKeywords', 'korvoldKeywords'],
  ['korvoldKeywords', 'spells'],
  ['spells', 'korvoldKeywords'],
];

/** Style pairs of the Vraska program soak test (D-210): a mirror match and both mixed ways. */
export const VRASKA_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['vraska', 'vraska'],
  ['vraska', 'spells'],
  ['spells', 'vraska'],
];

/** Style pairs of the Vraska EDHREC program soak test (D-216 to D-220): a mirror match and both mixed ways. */
export const EDHREC_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['edhrec', 'edhrec'],
  ['edhrec', 'spells'],
  ['spells', 'edhrec'],
];

/** Style pairs of the Korvold slice 7a soak test (D-187): a mirror match and both mixed ways. */
export const KORVOLD_SINGLE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['korvoldSingles', 'korvoldSingles'],
  ['korvoldSingles', 'spells'],
  ['spells', 'korvoldSingles'],
];

/** Style pairs of the Korvold slice 8a soak test (D-189): a mirror match and both mixed ways. */
export const KORVOLD_CONTROL_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['korvoldControl', 'korvoldControl'],
  ['korvoldControl', 'spells'],
  ['spells', 'korvoldControl'],
];

/** Style pairs of the damage redirection soak test (D-192): a mirror match and both mixed ways. */
export const ADAMANTOISE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['adamantoise', 'adamantoise'],
  ['adamantoise', 'spells'],
  ['spells', 'adamantoise'],
];

/** Style pairs of the voting soak test (D-194): a mirror match and both mixed ways. */
export const VOTE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['vote', 'vote'],
  ['vote', 'spells'],
  ['spells', 'vote'],
];

/** Style pairs of the Ring soak test (D-196): a mirror match and both mixed ways. */
export const RING_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['ring', 'ring'],
  ['ring', 'spells'],
  ['spells', 'ring'],
];

/** Style pairs of the soulbond soak test (D-286): a mirror match and both mixed ways. */
export const SOULBOND_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['soulbond', 'soulbond'],
  ['soulbond', 'spells'],
  ['spells', 'soulbond'],
];

/** Style pairs of the piles soak test (D-303): a mirror match and both mixed ways. */
export const PILES_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['piles', 'piles'],
  ['piles', 'spells'],
  ['spells', 'piles'],
];

/** Style pairs of the Niv-Mizzet draw soak test (D-331 to D-333): a mirror match and both mixed ways. */
export const NIV_DRAW_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['nivDraw', 'nivDraw'],
  ['nivDraw', 'spells'],
  ['spells', 'nivDraw'],
];

/** Style pairs of the Hashaton life soak test (D-363 to D-365): a mirror match and both mixed ways. */
export const HASHATON_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonLife', 'hashatonLife'],
  ['hashatonLife', 'spells'],
  ['spells', 'hashatonLife'],
];

/** Style pairs of the Hashaton group 1 soak test (D-372 to D-374): a mirror match and both mixed ways. */
export const HASHATON_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonG1', 'hashatonG1'],
  ['hashatonG1', 'spells'],
  ['spells', 'hashatonG1'],
];

/** Style pairs of the Hashaton card type protection soak test (D-376, D-377): a mirror match and both mixed ways. */
export const HASHATON_G6_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonProtect', 'hashatonProtect'],
  ['hashatonProtect', 'spells'],
  ['spells', 'hashatonProtect'],
];

/** Style pairs of the Hashaton group 3 soak test (D-378 to D-380): a mirror match and both mixed ways. */
export const HASHATON_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonG3', 'hashatonG3'],
  ['hashatonG3', 'spells'],
  ['spells', 'hashatonG3'],
];

/** Style pairs of the Hashaton copies soak test (D-382 to D-385): a mirror match and both mixed ways. */
export const HASHATON_G5_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonCopies', 'hashatonCopies'],
  ['hashatonCopies', 'spells'],
  ['spells', 'hashatonCopies'],
];

/** Style pairs of the discard X cards soak test (D-386 to D-389): a mirror match and both mixed ways. */
export const HASHATON_G10_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hashatonDiscardX', 'hashatonDiscardX'],
  ['hashatonDiscardX', 'spells'],
  ['spells', 'hashatonDiscardX'],
];

/** Style pairs of the Danitha group 5 soak test (D-405 to D-408): a mirror match and both mixed ways. */
export const DANITHA_G5_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaG5', 'danithaG5'],
  ['danithaG5', 'spells'],
  ['spells', 'danithaG5'],
];

/** Style pairs of the Danitha group 4 soak test (D-416 to D-421): a mirror match and both mixed ways. */
export const DANITHA_G4_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaG4', 'danithaG4'],
  ['danithaG4', 'spells'],
  ['spells', 'danithaG4'],
];

/** Style pairs of the Danitha group 3 soak test (D-422 to D-428): a mirror match and both mixed ways. */
export const DANITHA_G3_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaG3', 'danithaG3'],
  ['danithaG3', 'spells'],
  ['spells', 'danithaG3'],
];

/** Style pairs of the Danitha group 6 soak test (D-430, D-431): a mirror match and both mixed ways. */
export const DANITHA_G6_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaG6', 'danithaG6'],
  ['danithaG6', 'spells'],
  ['spells', 'danithaG6'],
];

/** Style pairs of the Danitha group 7 soak test (D-433): a mirror match and both mixed ways. */
export const DANITHA_G7_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['danithaG7', 'danithaG7'],
  ['danithaG7', 'spells'],
  ['spells', 'danithaG7'],
];

/** Style pairs of the Gisa group 5 soak test (D-478 to D-482): a mirror match and both mixed ways. */
export const GISA_G5_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['gisaG5', 'gisaG5'],
  ['gisaG5', 'spells'],
  ['spells', 'gisaG5'],
];

/** Style pairs of the Feather group 2 soak test (D-443 to D-448): a mirror match and both mixed ways. */
export const FEATHER_G2_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['featherG2', 'featherG2'],
  ['featherG2', 'spells'],
  ['spells', 'featherG2'],
];

/** Style pairs of the Feather group 1 soak test (D-451): a mirror match and both mixed ways. */
export const FEATHER_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['featherG1', 'featherG1'],
  ['featherG1', 'spells'],
  ['spells', 'featherG1'],
];

/** Style pairs of the Gisa group 1 soak test (D-472 to D-476): a mirror match and both mixed ways. */
export const GISA_G1_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['gisaG1', 'gisaG1'],
  ['gisaG1', 'spells'],
  ['spells', 'gisaG1'],
];

/** Style pairs of the repeatable-mode soak test (D-344): a mirror match and both mixed ways. */
export const REPEATABLE_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['repeatable', 'repeatable'],
  ['repeatable', 'spells'],
  ['spells', 'repeatable'],
];

/** Style pairs of the manifest soak test (D-316): a mirror match and both mixed ways. */
export const MANIFEST_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['manifest', 'manifest'],
  ['manifest', 'spells'],
  ['spells', 'manifest'],
];

/** Style pairs of the Hofri soak test (D-229 to D-235): a mirror match and both mixed ways. */
export const HOFRI_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['hofri', 'hofri'],
  ['hofri', 'spells'],
  ['spells', 'hofri'],
];

/** Style pairs of the planeswalker soak test (D-203): a mirror match and both mixed ways. */
export const PLANESWALKER_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['planeswalkers', 'planeswalkers'],
  ['planeswalkers', 'spells'],
  ['spells', 'planeswalkers'],
];

/** Style pairs of the amounts soak test (D-131): a mirror match and both mixed ways. */
export const AMOUNT_STYLE_PAIRS: readonly (readonly [DeckStyle, DeckStyle])[] = [
  ['amounts', 'amounts'],
  ['amounts', 'spells'],
  ['spells', 'amounts'],
];

export const stylesFor = (game: number): readonly [DeckStyle, DeckStyle] =>
  STYLE_PAIRS[game % STYLE_PAIRS.length] ?? ['spells', 'spells'];

/** Commander plus 20 to 24 other cards: 8 to 11 lands, the rest spells, repeated freely. */
export function smallDeck(deckSeed: number, style: DeckStyle = 'spells'): DeckConfig {
  const roll = lcg(deckSeed * 2654435761 + 12345);
  const commander = COMMANDERS[roll(COMMANDERS.length)] ?? COMMANDERS[0];
  const total = 20 + roll(5);
  const landCount = 8 + roll(4);
  const counts = new Map<string, number>();
  const add = (name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);
  const lands = landSlots(style);
  for (let i = 0; i < landCount; i += 1) add(lands[roll(lands.length)] ?? 'Plains');
  const slots = spellSlots(style);
  for (let i = landCount; i < total; i += 1) add(slots[roll(slots.length)] ?? 'Divination');
  const entries: [string, number][] = [[commander, 1], ...counts];
  return { cards: deckOf(entries), commanders: [0] };
}

export function smallGameConfig(
  seed: number,
  styles: readonly [DeckStyle, DeckStyle] = ['spells', 'spells'],
): GameConfig {
  return { seed, decks: [smallDeck(seed * 2 + 1, styles[0]), smallDeck(seed * 2 + 2, styles[1])] };
}

export const CTX: DecideContext = { budgetMs: 1000, now: () => 0 };

export interface StepInfo {
  readonly index: number;
  readonly before: GameState;
  readonly seat: number;
  readonly action: Action;
  readonly after: GameState;
  /** The events the engine emitted for this action. */
  readonly events: readonly GameEvent[];
}

/**
 * Plays a game with the agents one action at a time, calling `onStep` after every applied action.
 * Throws on an engine rejection (the property tests expect none). Returns the final state.
 */
export async function stepGame(
  config: GameConfig,
  agents: readonly [Agent, Agent],
  limits: { maxTurns: number; maxActions: number },
  onStep?: (step: StepInfo) => void,
  start?: GameState,
): Promise<{ state: GameState; actions: number; capped: boolean }> {
  let state = start ?? createGame(config).state;
  let actions = 0;
  while (state.result === null) {
    if (state.turn.number > limits.maxTurns || actions >= limits.maxActions) {
      return { state, actions, capped: true };
    }
    const pending = state.pending;
    if (pending === null) throw new Error('a running game has no pending decision');
    const view = getView(state, pending.seat);
    if (view.pending === null) throw new Error('the deciding seat does not see its decision');
    const agent = agents[pending.seat];
    if (agent === undefined) throw new Error(`no agent for seat ${pending.seat}`);
    const action = await agent.decide(view, view.pending, CTX);
    const r = applyAction(state, pending.seat, action);
    if (!r.ok) {
      throw new Error(
        `rejected ${JSON.stringify(action)}: ${r.error} (asked ${JSON.stringify(view.pending)})`,
      );
    }
    onStep?.({
      index: actions,
      before: state,
      seat: pending.seat,
      action,
      after: r.state,
      events: r.events,
    });
    state = r.state;
    actions += 1;
  }
  return { state, actions, capped: false };
}

/** A deck described as plain lists, the shape the fast-check arbitraries generate and shrink. */
export interface DeckMix {
  readonly commander: string;
  readonly lands: readonly string[];
  readonly spells: readonly string[];
}

export function deckFromMix(mix: DeckMix): DeckConfig {
  const counts = new Map<string, number>();
  for (const name of [...mix.lands, ...mix.spells]) counts.set(name, (counts.get(name) ?? 0) + 1);
  return { cards: deckOf([[mix.commander, 1], ...counts]), commanders: [0] };
}

// ---- Independent checks of combat answers (not the engine's own validators)

const sameRecipient = (a: DamageRecipient, b: DamageRecipient) =>
  a.kind === 'player'
    ? b.kind === 'player' && a.seat === b.seat
    : b.kind === 'object' && a.id === b.id;

/**
 * Why `action` is not a legal answer to a combat `decision`, written from CR 508.1, 509.1b,
 * 702.111b (menace), 510.1 and 702.19b (trample) and the decision's own data. An empty list means
 * the answer is legal. Used on hand-built decisions and on decisions from real games alike.
 */
export function combatAnswerErrors(decision: PendingDecision, action: Action): string[] {
  const errors: string[] = [];
  if (decision.kind === 'declareAttackers') {
    if (action.kind !== 'declareAttackers') return [`answered with ${action.kind}`];
    const seen = new Set<string>();
    for (const { attacker, target } of action.attacks) {
      const candidate = decision.candidates.find((c) => c.attacker === attacker);
      if (candidate === undefined) errors.push(`${attacker} is not a candidate attacker`);
      else if (!candidate.targets.some((t) => JSON.stringify(t) === JSON.stringify(target)))
        errors.push(`${attacker} cannot attack ${JSON.stringify(target)}`);
      if (seen.has(attacker)) errors.push(`${attacker} attacks twice`);
      seen.add(attacker);
    }
    // CR 508.1d: "attacks each combat if able": the decision lists the creatures that must be declared (`mustAttack`); a declaration that leaves one out is not legal.
    for (const required of decision.mustAttack) {
      if (!seen.has(required)) errors.push(`${required} must attack`);
    }
  } else if (decision.kind === 'declareBlockers') {
    if (action.kind !== 'declareBlockers') return [`answered with ${action.kind}`];
    const seen = new Set<string>();
    const per = new Map<string, number>();
    for (const { blocker, attacker } of action.blocks) {
      const candidate = decision.candidates.find((c) => c.blocker === blocker);
      if (candidate === undefined) errors.push(`${blocker} is not a candidate blocker`);
      else if (!candidate.canBlock.includes(attacker))
        errors.push(`${blocker} cannot block ${attacker}`);
      if (seen.has(blocker)) errors.push(`${blocker} blocks twice`);
      seen.add(blocker);
      per.set(attacker, (per.get(attacker) ?? 0) + 1);
    }
    for (const [attacker, count] of per) {
      const need = decision.attackers.find((a) => a.attacker === attacker)?.minBlockers;
      if (need === undefined) errors.push(`${attacker} is not attacking`);
      else if (count < need) errors.push(`${attacker} needs ${need} blockers, got ${count}`);
    }
  } else if (decision.kind === 'assignDamage') {
    if (action.kind !== 'assignDamage') return [`answered with ${action.kind}`];
    for (const a of action.assignments) {
      if (!decision.choices.some((c) => c.source === a.source))
        errors.push(`${a.source} has no damage choice`);
      if (!Number.isInteger(a.amount) || a.amount < 0) errors.push(`amount ${a.amount}`);
    }
    for (const choice of decision.choices) {
      const mine = action.assignments.filter((a) => a.source === choice.source);
      const total = mine.reduce((sum, a) => sum + a.amount, 0);
      if (total !== choice.power)
        errors.push(`${choice.source}: ${total} assigned of ${choice.power}`);
      const toBlocker = new Map<string, number>();
      let excess = 0;
      for (const a of mine) {
        const to = a.to;
        const isBlocker = to.kind === 'object' && choice.blockers.some((b) => b.object === to.id);
        if (to.kind === 'object' && isBlocker) {
          toBlocker.set(to.id, (toBlocker.get(to.id) ?? 0) + a.amount);
        } else if (
          choice.trample &&
          choice.tramplesOver !== null &&
          sameRecipient(a.to, choice.tramplesOver)
        ) {
          excess += a.amount;
        } else if (a.amount > 0) {
          errors.push(
            `${choice.source} sends ${a.amount} to ${JSON.stringify(a.to)}, not a blocker`,
          );
        }
      }
      // CR 702.19b: lethal damage to every blocker before any goes past them.
      if (excess > 0 && !choice.blockers.every((b) => (toBlocker.get(b.object) ?? 0) >= b.lethal))
        errors.push(`${choice.source} tramples over before every blocker has lethal damage`);
    }
  } else {
    errors.push(`${decision.kind} is not a combat decision`);
  }
  return errors;
}

// ---- Combat tally: what combat a game actually contained

/** Counts of combat events in one game, noted from the decisions agents answered. */
export interface CombatTally {
  /** declareAttackers answers that declared at least one attacker. */
  attacks: number;
  /** declareBlockers answers that declared at least one block. */
  blocks: number;
  assignDamageDecisions: number;
  /** assignDamage decisions in the first-strike damage step (CR 510.4). */
  firstStrikeDamageDecisions: number;
  /** Decisions made while the turn was in the first-strike combat damage step. */
  firstStrikeSteps: number;
  /** assignDamage choices where the attacker has trample, deathtouch, or several blockers. */
  trampleChoices: number;
  deathtouchChoices: number;
  multiBlockChoices: number;
  /** declareAttackers answers with an attacker that has the keyword (from the view). */
  trampleAttackers: number;
  firstStrikeAttackers: number;
  flyingAttackers: number;
  /** declareBlockers decisions that offered an attacker needing two blockers (menace). */
  menaceBlockDecisions: number;
  /** Attacks aimed at a planeswalker or battle. */
  permanentAttacks: number;
  /** Combat answers that were a concession. */
  concedes: number;
}

export const newTally = (): CombatTally => ({
  attacks: 0,
  blocks: 0,
  assignDamageDecisions: 0,
  firstStrikeDamageDecisions: 0,
  firstStrikeSteps: 0,
  trampleChoices: 0,
  deathtouchChoices: 0,
  multiBlockChoices: 0,
  trampleAttackers: 0,
  firstStrikeAttackers: 0,
  flyingAttackers: 0,
  menaceBlockDecisions: 0,
  permanentAttacks: 0,
  concedes: 0,
});

/** Notes one answered decision in `tally`. `view` is what the deciding seat saw. */
export function noteDecision(
  tally: CombatTally,
  view: GameView,
  decision: PendingDecision,
  action: Action,
): void {
  if (view.step === 'firstStrikeDamage') tally.firstStrikeSteps += 1;
  const keywordsOf = (id: string) => view.battlefield.find((o) => o.id === id)?.keywords ?? [];
  if (decision.kind === 'declareAttackers' && action.kind === 'declareAttackers') {
    if (action.attacks.length > 0) tally.attacks += 1;
    for (const { attacker, target } of action.attacks) {
      const keywords = keywordsOf(attacker);
      if (keywords.includes('trample')) tally.trampleAttackers += 1;
      if (keywords.includes('firstStrike') || keywords.includes('doubleStrike'))
        tally.firstStrikeAttackers += 1;
      if (keywords.includes('flying')) tally.flyingAttackers += 1;
      if (target.kind === 'permanent') tally.permanentAttacks += 1;
    }
  } else if (decision.kind === 'declareBlockers' && action.kind === 'declareBlockers') {
    if (action.blocks.length > 0) tally.blocks += 1;
    if (decision.attackers.some((a) => a.minBlockers > 1)) tally.menaceBlockDecisions += 1;
  } else if (decision.kind === 'assignDamage') {
    tally.assignDamageDecisions += 1;
    if (decision.step === 'firstStrike') tally.firstStrikeDamageDecisions += 1;
    for (const c of decision.choices) {
      if (c.trample) tally.trampleChoices += 1;
      if (c.deathtouch) tally.deathtouchChoices += 1;
      if (c.blockers.length > 1) tally.multiBlockChoices += 1;
    }
  }
  const combatKind = ['declareAttackers', 'declareBlockers', 'assignDamage'].includes(
    decision.kind,
  );
  if (combatKind && action.kind === 'concede') tally.concedes += 1;
}

/** Sums tallies, for a whole test. */
export function addTally(total: CombatTally, part: CombatTally): void {
  for (const key of Object.keys(total) as (keyof CombatTally)[]) total[key] += part[key];
}
