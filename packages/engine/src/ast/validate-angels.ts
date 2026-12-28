/**
 * Checks of the Angels slice (D-149): the shapes of the triggers, replacements, statics, conditions, costs and effects that slice adds, and
 * what they need of the card they are printed on. `validate.ts` and `validate-parts.ts` call into this file for the kinds they do not
 * know themselves.
 */

import { CARD_TYPES, isNonCreatureSubtype } from '../characteristics';
import type { Amount, Condition, ObjectFilter, Replacement, StaticEffect, Trigger } from './types';
import { checkBattlefieldFilter, checkProtectionTypes } from './validate-attach';
import { isCount, isOneOf, kindOf } from './validate-base';
import {
  type AstIssue,
  checkCondition,
  checkCosts,
  checkFilter,
  checkManaSpentType,
  checkReplacementToken,
  checkStateAmount,
  filterSome,
  issue,
} from './validate-parts';
import { checkPlainCondition } from './validate-static-condition';

/** The predefined tokens a replacement of "one of each" may make: the ones that enter with no question and need no object (a Wicked Role is attached to a creature). */
const EACH_OF_TOKENS: readonly string[] = [
  'Treasure',
  'Food',
  'Clue',
  'Gold',
  'Map',
  'Gingerbrute',
  'Incubator',
  'Lander',
  'Junk',
  'Mutagen',
];

/** The trigger kinds D-149 adds. True when `t` is one of them (it was checked here). */
export function checkAngelsTrigger(t: Trigger, path: string, out: AstIssue[]): boolean {
  switch (t?.kind) {
    case 'countersPut':
      // CR 122.6, 603.2c: "whenever you put one or more counters on a permanent or player".
      if (t.by !== 'you') issue(out, `${path}.by`, 'countersPut is by "you"');
      return true;
    case 'lifeGained':
    case 'investigated':
    case 'energyGained':
    case 'lifeLost':
      if (!isOneOf(t.who, ['you', 'opponent', 'any'])) {
        issue(out, `${path}.who`, `unknown player ${String(t.who)}`);
      }
      if (t.kind !== 'energyGained' && t.firstEachTurn !== undefined && t.firstEachTurn !== true) {
        issue(out, `${path}.firstEachTurn`, 'firstEachTurn must be true when present');
      }
      if (t.kind === 'energyGained' && t.duringTurn !== undefined && t.duringTurn !== 'you') {
        issue(out, `${path}.duringTurn`, 'duringTurn must be "you" when present');
      }
      if (t.kind === 'lifeLost' && t.duringTheirTurn !== undefined) {
        if (t.duringTheirTurn !== true) {
          issue(out, `${path}.duringTheirTurn`, 'duringTheirTurn must be true when present');
        }
        if (t.batch === true) {
          issue(out, `${path}.duringTheirTurn`, 'duringTheirTurn does not go with batch');
        }
      }
      if (t.kind === 'lifeLost' && t.batch !== undefined) {
        if (t.batch !== true) issue(out, `${path}.batch`, 'batch must be true when present');
        if (t.who === 'you')
          issue(out, `${path}.batch`, 'a batch of life loss is of other players');
        if (t.firstEachTurn === true) {
          issue(out, `${path}.batch`, 'batch does not go with firstEachTurn');
        }
      }
      return true;
    case 'lastCounterRemoved':
      // CR 702.63a: the permanent the ability belongs to, and the kind of counter it is about.
      if ((t.what as { kind?: unknown } | null)?.kind !== 'this') {
        issue(out, `${path}.what`, 'lastCounterRemoved names this permanent');
      }
      if (typeof t.counter !== 'string' || t.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      return true;
    case 'countersRemoved':
      // CR 122.1: the permanent the ability belongs to, and optionally the kind of counter.
      if ((t.what as { kind?: unknown } | null)?.kind !== 'this') {
        issue(out, `${path}.what`, 'countersRemoved names this permanent');
      }
      if (t.counter !== undefined && (typeof t.counter !== 'string' || t.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty when present');
      }
      return true;
    case 'countersAdded':
      checkCountersAddedSubject(t, path, out);
      if (t.counter !== undefined && (typeof t.counter !== 'string' || t.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty when present');
      }
      if (!isOneOf(t.by, ['you', 'opponent', 'any'])) {
        issue(out, `${path}.by`, `unknown player ${String(t.by)}`);
      }
      // Issue 121: "When the twelfth hour counter is put on ~": a kind of counter and a number of 2 or more.
      if (t.reaches !== undefined) {
        if (!Number.isSafeInteger(t.reaches) || t.reaches < 2) {
          issue(out, `${path}.reaches`, 'reaches is a whole number of 2 or more');
        }
        if (t.counter === undefined) {
          issue(out, `${path}.counter`, 'reaches needs the kind of counter');
        }
      }
      // Bold Plagiarist: "an opponent puts one or more counters on a creature they control".
      if (t.byControls !== undefined) {
        if (t.byControls !== true)
          issue(out, `${path}.byControls`, 'byControls must be true when present');
        if (t.by !== 'opponent') issue(out, `${path}.byControls`, "byControls needs by 'opponent'");
      }
      // Flourishing Defenses: "Whenever a -1/-1 counter is put on a creature" triggers once for each counter.
      if (t.each !== undefined) {
        if (t.each !== true) issue(out, `${path}.each`, 'each must be true when present');
        if (t.reaches !== undefined) issue(out, `${path}.each`, 'each does not go with reaches');
      }
      // Invisible Woman, Sue Storm (CR 603.2c): "on one or more other Heroes you control" triggers once for one run of events.
      if (t.batch !== undefined) {
        if (t.batch !== true) issue(out, `${path}.batch`, 'batch must be true when present');
        if (t.each !== undefined || t.reaches !== undefined) {
          issue(out, `${path}.batch`, 'batch does not go with each or reaches');
        }
        if ((t.what as { kind?: unknown } | null)?.kind === 'this') {
          issue(out, `${path}.batch`, 'batch names a group of permanents, not this one');
        }
      }
      return true;
    case 'playerAttacksOpponent':
      // D-648: only `oneOrMore`, true when present.
      if (t.oneOrMore !== undefined && t.oneOrMore !== true) {
        issue(out, `${path}.oneOrMore`, 'oneOrMore is true when present');
      }
      return true;
    case 'unblockedAttackBatch':
      // CR 509.1h: the creatures of an opponent attacking you.
      if (t.who !== 'opponent') {
        issue(out, `${path}.who`, "unblockedAttackBatch is about the creatures of an 'opponent'");
      }
      return true;
    case 'attackBatch':
      if (!isOneOf(t.who, ['you', 'opponent', 'any'])) {
        issue(out, `${path}.who`, `unknown player ${String(t.who)}`);
      }
      // D-187: "Whenever you attack" is one or more creatures declared: `atLeast` 1.
      if (!isCount(t.atLeast) || t.atLeast < 1) {
        issue(out, `${path}.atLeast`, 'atLeast is a whole number of 1 or more');
      }
      if (
        t.totalPowerAtLeast !== undefined &&
        (!isCount(t.totalPowerAtLeast) || t.totalPowerAtLeast < 1)
      ) {
        issue(out, `${path}.totalPowerAtLeast`, 'totalPowerAtLeast is a whole number of 1 or more');
      }
      if (t.exactly !== undefined && t.exactly !== true) {
        issue(out, `${path}.exactly`, 'exactly must be true when present');
      }
      if (t.exactly === true && t.totalPowerAtLeast !== undefined) {
        issue(out, `${path}.exactly`, 'exactly does not go with totalPowerAtLeast');
      }
      if (t.attackedEnchantedPlayer !== undefined && t.attackedEnchantedPlayer !== true) {
        issue(
          out,
          `${path}.attackedEnchantedPlayer`,
          'attackedEnchantedPlayer is true when present',
        );
      }
      if (t.attackedYou !== undefined && t.attackedYou !== true) {
        issue(out, `${path}.attackedYou`, 'attackedYou is true when present');
      }
      if (
        t.attackedYou === true &&
        (t.attackedEnchantedPlayer === true || t.eachAttackedPlayer === true)
      ) {
        issue(
          out,
          `${path}.attackedYou`,
          'attackedYou does not go with attackedEnchantedPlayer or eachAttackedPlayer',
        );
      }
      if (t.attackedYouOrPlaneswalkers !== undefined && t.attackedYouOrPlaneswalkers !== true) {
        issue(
          out,
          `${path}.attackedYouOrPlaneswalkers`,
          'attackedYouOrPlaneswalkers is true when present',
        );
      }
      if (
        t.attackedYouOrPlaneswalkers === true &&
        (t.attackedYou === true ||
          t.attackedEnchantedPlayer === true ||
          t.attackedInitiativeHolder === true ||
          t.eachAttackedPlayer === true ||
          t.eachAttackedOpponent === true ||
          t.who === 'you')
      ) {
        issue(
          out,
          `${path}.attackedYouOrPlaneswalkers`,
          'attackedYouOrPlaneswalkers is about the attackers of another player and does not go with attackedYou, attackedEnchantedPlayer, attackedInitiativeHolder, eachAttackedPlayer or eachAttackedOpponent',
        );
      }
      if (t.attackedPlaneswalkers !== undefined && t.attackedPlaneswalkers !== true) {
        issue(out, `${path}.attackedPlaneswalkers`, 'attackedPlaneswalkers is true when present');
      }
      if (
        t.attackedPlaneswalkers === true &&
        (t.attackedYou === true ||
          t.attackedYouOrPlaneswalkers === true ||
          t.attackedEnchantedPlayer === true ||
          t.attackedInitiativeHolder === true ||
          t.eachAttackedPlayer === true ||
          t.eachAttackedOpponent === true ||
          t.who !== 'opponent')
      ) {
        issue(
          out,
          `${path}.attackedPlaneswalkers`,
          "attackedPlaneswalkers is about the attacks of an 'opponent' and does not go with attackedYou, attackedYouOrPlaneswalkers, attackedEnchantedPlayer, attackedInitiativeHolder, eachAttackedPlayer or eachAttackedOpponent",
        );
      }
      if (t.attackedInitiativeHolder !== undefined && t.attackedInitiativeHolder !== true) {
        issue(
          out,
          `${path}.attackedInitiativeHolder`,
          'attackedInitiativeHolder is true when present',
        );
      }
      if (
        t.attackedInitiativeHolder === true &&
        (t.attackedYou === true ||
          t.attackedEnchantedPlayer === true ||
          t.eachAttackedPlayer === true ||
          t.eachAttackedOpponent === true)
      ) {
        issue(
          out,
          `${path}.attackedInitiativeHolder`,
          'attackedInitiativeHolder does not go with attackedYou, attackedEnchantedPlayer, eachAttackedPlayer or eachAttackedOpponent',
        );
      }
      if (t.attackedOtherOpponent !== undefined && t.attackedOtherOpponent !== true) {
        issue(out, `${path}.attackedOtherOpponent`, 'attackedOtherOpponent is true when present');
      }
      if (
        t.attackedOtherOpponent === true &&
        (t.attackedYou === true ||
          t.attackedYouOrPlaneswalkers === true ||
          t.attackedEnchantedPlayer === true ||
          t.attackedInitiativeHolder === true ||
          t.eachAttackedPlayer === true ||
          t.eachAttackedOpponent === true ||
          t.who !== 'opponent')
      ) {
        issue(
          out,
          `${path}.attackedOtherOpponent`,
          "attackedOtherOpponent is about the attacks of an 'opponent' and does not go with attackedYou, attackedYouOrPlaneswalkers, attackedEnchantedPlayer, attackedInitiativeHolder, eachAttackedPlayer or eachAttackedOpponent",
        );
      }
      if (t.eachAttackedPlayer !== undefined && t.eachAttackedPlayer !== true) {
        issue(out, `${path}.eachAttackedPlayer`, 'eachAttackedPlayer is true when present');
      }
      if (t.attackedYou !== undefined && t.attackedYou !== true) {
        issue(out, `${path}.attackedYou`, 'attackedYou is true when present');
      }
      if (
        t.attackedYou === true &&
        (t.eachAttackedPlayer === true || t.attackedEnchantedPlayer === true)
      ) {
        issue(
          out,
          `${path}.attackedYou`,
          'attackedYou does not go with eachAttackedPlayer or attackedEnchantedPlayer',
        );
      }
      if (t.eachAttackedPlayer === true && t.attackedEnchantedPlayer === true) {
        issue(
          out,
          `${path}.eachAttackedPlayer`,
          'eachAttackedPlayer does not go with attackedEnchantedPlayer',
        );
      }
      if (t.eachAttackedOpponent !== undefined && t.eachAttackedOpponent !== true) {
        issue(out, `${path}.eachAttackedOpponent`, 'eachAttackedOpponent is true when present');
      }
      if (
        t.eachAttackedOpponent === true &&
        (t.eachAttackedPlayer === true ||
          t.attackedEnchantedPlayer === true ||
          t.attackingYourOpponents === true ||
          t.who !== 'you')
      ) {
        issue(
          out,
          `${path}.eachAttackedOpponent`,
          "eachAttackedOpponent is about the creatures of 'you' and does not go with eachAttackedPlayer, attackedEnchantedPlayer or attackingYourOpponents",
        );
      }
      if (t.attackedPlayers !== undefined && t.attackedPlayers !== true) {
        issue(out, `${path}.attackedPlayers`, 'attackedPlayers is true when present');
      }
      if (
        t.attackedPlayers === true &&
        (t.who !== 'you' ||
          t.eachAttackedPlayer === true ||
          t.eachAttackedOpponent === true ||
          t.attackedEnchantedPlayer === true ||
          t.attackedEnchantedPlayerOrPlaneswalkers === true ||
          t.attackingYourOpponents === true ||
          t.attackedYou === true ||
          t.attackedYouOrPlaneswalkers === true ||
          t.attackedPlaneswalkers === true ||
          t.attackedOtherOpponent === true ||
          t.attackedInitiativeHolder === true)
      ) {
        issue(
          out,
          `${path}.attackedPlayers`,
          "attackedPlayers is about the creatures of 'you' and does not go with another attacked-player condition",
        );
      }
      if (t.includesSource !== undefined && t.includesSource !== true) {
        issue(out, `${path}.includesSource`, 'includesSource is true when present');
      }
      if (t.includesSource === true && t.who !== 'you') {
        issue(out, `${path}.includesSource`, "includesSource is about the creatures of 'you'");
      }
      if (t.includesEquipped !== undefined && t.includesEquipped !== true) {
        issue(out, `${path}.includesEquipped`, 'includesEquipped is true when present');
      }
      if (t.includesEquipped === true && (t.who !== 'any' || t.includesSource === true)) {
        issue(
          out,
          `${path}.includesEquipped`,
          "includesEquipped is about the creatures of 'any' and does not go with includesSource",
        );
      }
      if (t.attackingYourOpponents !== undefined && t.attackingYourOpponents !== true) {
        issue(out, `${path}.attackingYourOpponents`, 'attackingYourOpponents is true when present');
      }
      if (
        t.attackingYourOpponents === true &&
        (t.eachAttackedPlayer === true || t.attackedEnchantedPlayer === true)
      ) {
        issue(
          out,
          `${path}.attackingYourOpponents`,
          'attackingYourOpponents does not go with eachAttackedPlayer or attackedEnchantedPlayer',
        );
      }
      if (t.what !== undefined) {
        checkFilter(t.what, `${path}.what`, out, undefined, undefined, { sourceOk: true });
        if (
          filterSome(
            t.what,
            (f) =>
              f.zone !== undefined ||
              f.owner !== undefined ||
              f.stackKind !== undefined ||
              f.attacking !== undefined ||
              f.attackingYou !== undefined ||
              f.attackingOpponents !== undefined ||
              f.attackingOrBlocking !== undefined ||
              f.blocking !== undefined ||
              f.blockingAttached !== undefined ||
              f.blockedBySource !== undefined ||
              f.unblocked !== undefined,
          )
        ) {
          issue(
            out,
            `${path}.what`,
            'the creatures are the ones declared as attackers: no zone, owner, stackKind or attacking',
          );
        }
      }
      return true;
    default:
      return false;
  }
}

function checkCountersAddedSubject(
  t: Extract<Trigger, { kind: 'countersAdded' }>,
  path: string,
  out: AstIssue[],
): void {
  // Danny Pink: "for the first time each turn" is of the first counters on the permanent, whoever put them and whatever their kind.
  if (
    t.firstTimeEachTurn !== undefined &&
    (t.firstTimeEachTurn !== true ||
      t.by !== 'any' ||
      t.counter !== undefined ||
      t.each !== undefined ||
      t.batch !== undefined ||
      t.reaches !== undefined)
  ) {
    issue(
      out,
      `${path}.firstTimeEachTurn`,
      'firstTimeEachTurn is true and goes with `by: any` alone',
    );
  }
  const what = t.what as unknown;
  if (what === null || typeof what !== 'object') {
    issue(out, `${path}.what`, 'countersAdded names the permanent that gets the counters');
    return;
  }
  const kind = (what as { kind?: unknown }).kind;
  if (kind === 'this') return;
  if (kind === 'attached') {
    issue(out, `${path}.what`, 'countersAdded names this permanent or a filter');
    return;
  }
  checkFilter(what as never, `${path}.what`, out);
}

/** The replacement kinds D-149 adds. True when `r` is one of them (it was checked here). */
export function checkAngelsReplacement(r: Replacement, path: string, out: AstIssue[]): boolean {
  switch (r?.kind) {
    case 'lifeGainBonus':
      if (!isCount(r.amount) || r.amount < 1) {
        issue(out, `${path}.amount`, 'the extra life is a positive whole number');
      }
      return true;
    case 'loseGameInstead':
      // CR 614.1a, 119.5 (The Golden Throne): the life total the player has instead.
      if (!isCount(r.lifeTotal) || r.lifeTotal < 1) {
        issue(out, `${path}.lifeTotal`, 'the life total is a positive whole number');
      }
      return true;
    case 'energyGainBonus':
      // CR 614.1a, 122.1 (Izzet Generatorium): the extra energy counters.
      if (!isCount(r.amount) || r.amount < 1) {
        issue(out, `${path}.amount`, 'the extra energy is a positive whole number');
      }
      return true;
    case 'lifeGainNone':
      if (r.players !== 'all') issue(out, `${path}.players`, 'players must be all');
      return true;
    case 'lifeGainToLoss':
      if (r.players !== 'opponents') issue(out, `${path}.players`, 'players must be opponents');
      return true;
    case 'lifeLossDouble':
      // CR 614.1a (Bloodletter of Aclazotz): only the life the opponents lose during the turn of the controller.
      if (r.players !== 'opponents') issue(out, `${path}.players`, 'players must be opponents');
      if (r.during !== 'yourTurn') issue(out, `${path}.during`, 'during must be yourTurn');
      return true;
    case 'millPlus':
      // CR 701.17a, 614.1a (The Water Crystal): the opponents mill more, by a positive whole number.
      if (r.players !== 'opponents') issue(out, `${path}.players`, 'players must be opponents');
      if (r.twice === true ? r.extra !== 0 : !isCount(r.extra) || r.extra < 1) {
        issue(out, `${path}.extra`, 'the extra cards are a positive whole number (0 with twice)');
      }
      return true;
    case 'lifeGainDouble':
    case 'proliferateDouble':
    case 'coinFlipTwice':
    case 'manaDouble':
    case 'exploreAgain':
    case 'energyGainDouble':
    case 'planechaseReplacement':
    case 'rollDiceExtraIgnoreLowest':
    case 'copySpellExtra':
    case 'countersHalve':
      return true;
    case 'countersDouble':
      // CR 614.1a, 122.6: the permanents whose counters of one kind are doubled.
      checkEnteringFilter(r.what, `${path}.what`, out);
      if (r.counter !== undefined && (typeof r.counter !== 'string' || r.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (r.byYou !== undefined && r.byYou !== true) issue(out, `${path}.byYou`, 'must be true');
      if (r.players !== undefined && r.players !== true) {
        issue(out, `${path}.players`, 'must be true');
      }
      // Innkeeper's Talent: the counters put on players are doubled only for the player who puts them.
      if (r.players === true && r.byYou !== true) {
        issue(out, `${path}.players`, 'counters put on players are doubled only with byYou');
      }
      return true;
    case 'countersPlus':
      // CR 614.1a, 122.6: the permanents that get more counters of one kind, and how many more.
      checkEnteringFilter(r.what, `${path}.what`, out);
      if (r.counter !== undefined && (typeof r.counter !== 'string' || r.counter === '')) {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (!isCount(r.extra) || r.extra < 1) {
        issue(out, `${path}.extra`, 'the extra counters are a positive whole number');
      }
      if (r.byYou !== undefined && r.byYou !== true) issue(out, `${path}.byYou`, 'must be true');
      if (r.self !== undefined && (r.self !== true || r.byYou !== true)) {
        issue(out, `${path}.self`, 'self is true, and only with byYou');
      }
      return true;
    case 'playerCountersPlus':
      // CR 614.1a, 122.1: the counters a player gets, and how many more.
      if (!isCount(r.extra) || r.extra < 1) {
        issue(out, `${path}.extra`, 'the extra counters are a positive whole number');
      }
      return true;
    case 'tokensInstead':
      // D-219: the tokens that would be created, as they would be on the battlefield; and the token that is created instead or as well.
      checkEnteringFilter(r.what, `${path}.what`, out);
      if (
        !isOneOf(r.mode, [
          'thatMany',
          'plus',
          'plusOne',
          'plusThatMany',
          'swap',
          'double',
          'triple',
          'eachOf',
          'copyChosen',
          'either',
        ])
      ) {
        issue(out, `${path}.mode`, `unknown way ${JSON.stringify(r.mode)}`);
      }
      if (r.mode === 'eachOf') {
        // CR 614.1a (Academy Manufactor): "instead create one of each": at least two different predefined tokens that make themselves with no question or target.
        const kinds: unknown = (r as { tokens?: unknown }).tokens;
        if (
          !Array.isArray(kinds) ||
          kinds.length < 2 ||
          new Set(kinds).size !== kinds.length ||
          !kinds.every((k) => isOneOf(k, EACH_OF_TOKENS))
        ) {
          issue(
            out,
            `${path}.tokens`,
            `one of each is of at least two different predefined tokens among ${EACH_OF_TOKENS.join(', ')}`,
          );
        }
        if ((r as { token?: unknown }).token !== undefined) {
          issue(out, `${path}.token`, 'a replacement of one of each makes no token of its own');
        }
      } else if (r.mode === 'either') {
        // CR 614.1a (Jinnie Fay): "you may instead create that many X tokens or that many Y tokens": at least two tokens the text describes.
        const tokens: unknown = (r as { tokens?: unknown }).tokens;
        if (!Array.isArray(tokens) || tokens.length < 2) {
          issue(out, `${path}.tokens`, 'a choice of tokens names at least two tokens');
        } else {
          for (const [i, token] of tokens.entries()) {
            checkReplacementToken(token, `${path}.tokens[${i}]`, out);
          }
        }
        if ((r as { token?: unknown }).token !== undefined) {
          issue(out, `${path}.token`, 'a choice of tokens lists them in `tokens`');
        }
      } else if (r.mode === 'copyChosen') {
        // CR 614.1a (Esix): the copies of the chosen creature replace all the tokens; no token of its own, and the tokens it applies to are any.
        if ((r as { token?: unknown }).token !== undefined) {
          issue(
            out,
            `${path}.token`,
            'a replacement by copies of a creature makes no token of its own',
          );
        }
        if (Object.keys((r as { what?: object }).what ?? {}).length > 0) {
          issue(
            out,
            `${path}.what`,
            'a replacement by copies of a creature applies to every token: no filter',
          );
        }
      } else if (r.mode === 'double' || r.mode === 'triple') {
        // D-378 (CR 614.1a): "twice (three times) that many of those tokens" makes more of the tokens `what` names, not a token of its own.
        if ((r as { token?: unknown }).token !== undefined) {
          issue(out, `${path}.token`, 'a doubling of tokens makes no token of its own');
        }
      } else {
        checkReplacementToken(r.token, `${path}.token`, out);
      }
      // CR 614.1a, 111.2: only a doubling replaces the creation of every player's tokens.
      {
        const every: unknown = (r as { everyPlayer?: unknown }).everyPlayer;
        if (every !== undefined && (every !== true || r.mode !== 'double')) {
          issue(out, `${path}.everyPlayer`, 'everyPlayer is true, for a doubling');
        }
      }
      return true;
    case 'othersEnterWithCounters':
      checkEnteringFilter(r.what, `${path}.what`, out);
      if (filterSome(r.what, (f) => f.power !== undefined || f.toughness !== undefined)) {
        issue(
          out,
          `${path}.what`,
          'a counter changes power and toughness: the permanents that get one are not chosen by them',
        );
      }
      if (typeof r.counter !== 'string' || r.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      if (['countOf', 'enteredThisTurn', 'diedThisTurn'].includes(kindOf(r.count))) {
        checkStateAmount(r.count as Amount, `${path}.count`, out, 'an enters-with count');
      } else if (
        kindOf(r.count) === 'toughnessOf' ||
        kindOf(r.count) === 'powerOf' ||
        kindOf(r.count) === 'countersOn'
      ) {
        // Arwen (CR 614.12): the toughness of the permanent with the ability; Master Biomancer: its power; Bloodspore Thrinax (CR 122.1): its counters.
        if (kindOf((r.count as { of?: unknown }).of) !== 'this') {
          issue(
            out,
            `${path}.count.of`,
            'an enters-with count reads the power, the toughness or the counters of this permanent only',
          );
        }
        const kind = (r.count as { counter?: unknown }).counter;
        if (kind !== undefined && (typeof kind !== 'string' || kind === '')) {
          issue(out, `${path}.count.counter`, 'counter name must be non-empty');
        }
      } else if (kindOf(r.count) === 'manaSpent') {
        // D-183: the mana spent to cast the entering permanent, all of it or from sources of a card type.
        checkManaSpentType(
          (r.count as { fromType?: string }).fromType,
          `${path}.count.fromType`,
          out,
          (r.count as { snow?: unknown }).snow,
        );
      } else if (!isCount(r.count) || r.count < 1) {
        issue(out, `${path}.count`, 'counter count must be a positive integer or a countOf');
      }
      // CR 614.1c, 205.1b (Master Biomancer): "and as a Mutant in addition to its other types": creature types.
      if (
        r.addSubtypes !== undefined &&
        (!Array.isArray(r.addSubtypes) ||
          r.addSubtypes.length === 0 ||
          r.addSubtypes.some((t) => typeof t !== 'string' || isNonCreatureSubtype(t)))
      ) {
        issue(out, `${path}.addSubtypes`, 'addSubtypes is a non-empty list of creature types');
      }
      return true;
    case 'skipDraw':
    case 'winInsteadOfDraw':
      // D-332: the draw of the controller; the condition is read as it would happen, for the controller, with nothing else.
      if (r.while !== undefined) checkPlainCondition(r.while, `${path}.while`, out);
      return true;
    case 'emptyLibraryDrawReturn': {
      // Out of the Tombs (CR 614.1a, 614.11): the cards of the graveyard of the controller that the filter matches; the filter names kinds of card only.
      checkFilter(r.filter, `${path}.filter`, out);
      const f = r.filter;
      if (f?.zone !== undefined || f?.controller !== undefined || f?.owner !== undefined) {
        issue(
          out,
          `${path}.filter`,
          'the cards are those of the graveyard of the controller: no zone, controller or owner',
        );
      }
      return true;
    }
    case 'keepOneLoyalty': {
      // CR 614.1a, 120.3c (Deification): the planeswalkers the controller controls, and an "as long as" the engine reads as the damage is dealt.
      checkFilter(r.planeswalkers, `${path}.planeswalkers`, out);
      if (r.planeswalkers?.controller !== 'you') {
        issue(
          out,
          `${path}.planeswalkers`,
          'the planeswalkers are those the controller controls (controller: you)',
        );
      }
      if (r.while !== undefined) checkKeepOneLoyaltyCondition(r.while, `${path}.while`, out);
      return true;
    }
    case 'drawInstead':
      // D-379 (CR 614.1a, 614.11): the draws of the controller are replaced by more draws, all but the first of each draw step or every one; `while` is read as the draw would happen.
      if (!Number.isInteger(r.count) || r.count < 2) {
        issue(out, `${path}.count`, 'the draws made instead are a whole number of two or more');
      }
      if (r.exceptFirstInDrawStep !== undefined && r.exceptFirstInDrawStep !== true) {
        issue(out, `${path}.exceptFirstInDrawStep`, 'exceptFirstInDrawStep is true when present');
      }
      if (r.while !== undefined) checkPlainCondition(r.while, `${path}.while`, out);
      return true;
    case 'drawRedirect':
      // CR 614.1a, 614.11 (Notion Thief): the draws of the opponents but the first of each of their draw steps (the only form the engine runs).
      if (r.exceptFirstInDrawStep !== true) {
        issue(
          out,
          `${path}.exceptFirstInDrawStep`,
          'only a replacement of every draw but the first of the draw step is run',
        );
      }
      return true;
    case 'drawSplit':
    case 'drawExileFromOpponent':
      // CR 614.1a, 614.11 (Alms Collector, Shared Fate): no parameters.
      return true;
    case 'drawRevealUntil':
      // CR 614.1a (Abundance): the controller's choices are made as it is used; `bottom` is only 'random' (Pavel Chekov) or absent (the owner orders the cards, CR 401.4).
      if (r.bottom !== undefined && r.bottom !== 'random') {
        issue(
          out,
          `${path}.bottom`,
          "the order of the cards put on the bottom is 'random' or absent",
        );
      }
      return true;
    case 'othersEnterAsCopyOfAttached':
      // CR 614.12 (Infinite Reflection): the permanent that enters is read as it would be on the battlefield.
      checkEnteringFilter(r.what, `${path}.what`, out);
      return true;
    case 'groupEntersUntapped':
    case 'groupEntersTapped':
      // D-179: tapped is a state, not something the entering permanent has before it enters; the other fields are read as for the counters.
      checkEnteringFilter(r.what, `${path}.what`, out);
      return true;
    case 'groupEntersAsCreature':
      checkEnteringFilter(r.what, `${path}.what`, out);
      if (!Number.isSafeInteger(r.power) || !Number.isSafeInteger(r.toughness)) {
        issue(out, `${path}.power`, 'power and toughness are whole numbers');
      }
      if (!Array.isArray(r.subtypes) || r.subtypes.some((t) => typeof t !== 'string')) {
        issue(out, `${path}.subtypes`, 'subtypes is a list of subtypes');
      }
      return true;
    default:
      return false;
  }
}

/** The filter of a replacement that reads the permanent that enters (D-149, D-179): it is not on the battlefield yet. */
function checkEnteringFilter(what: ObjectFilter, path: string, out: AstIssue[]): void {
  checkFilter(what, path, out);
  if (
    filterSome(
      what,
      (f) =>
        f.zone !== undefined ||
        f.owner !== undefined ||
        f.stackKind !== undefined ||
        f.attacking !== undefined ||
        f.attackingYou !== undefined ||
        f.attackingOpponents !== undefined ||
        f.attackingOrBlocking !== undefined ||
        f.blocking !== undefined ||
        f.unblocked !== undefined ||
        f.manaValueX !== undefined ||
        f.powerX !== undefined ||
        f.powerAtMostX !== undefined ||
        f.powerLessThanSource !== undefined ||
        f.powerAtMostSource !== undefined ||
        f.powerGreaterThanSource !== undefined ||
        f.controllerDealtDamageBySource !== undefined ||
        f.tapped !== undefined,
    )
  ) {
    issue(
      out,
      path,
      'the permanent that enters is not on the battlefield yet: no zone, owner, stackKind, tapped, X or combat',
    );
  }
}

/** The `sources` filter of a prevention: read as the damage would be dealt (`damageSourceMatches`), so it names no zone, owner or stackKind, and its controller is you or an opponent. */
function checkPreventionSources(sources: ObjectFilter, path: string, out: AstIssue[]): void {
  checkFilter(sources, path, out);
  if (
    filterSome(
      sources,
      (f) => f.zone !== undefined || f.owner !== undefined || f.stackKind !== undefined,
    )
  ) {
    issue(out, path, 'the sources of a prevention name no zone, owner or stackKind');
  }
  if (
    sources.controller !== undefined &&
    sources.controller !== 'you' &&
    sources.controller !== 'opponent'
  ) {
    issue(out, `${path}.controller`, 'the controller of the sources is you or an opponent');
  }
}

/** The static effects D-149 adds. True when `s` is one of them (it was checked here). */
export function checkAngelsStatic(s: StaticEffect, path: string, out: AstIssue[]): boolean {
  switch (s?.kind) {
    case 'preventDamageToThis':
      if (kindOf(s.subject) !== 'this' && kindOf(s.subject) !== 'attached') {
        issue(
          out,
          `${path}.subject`,
          'preventDamageToThis is about the permanent itself ("this") or the permanent it is attached to ("attached")',
        );
      }
      if (kindOf(s.subject) === 'attached' && s.removeCounter !== undefined) {
        issue(
          out,
          `${path}.removeCounter`,
          'a prevention of the attached permanent removes no counter',
        );
      }
      if (!isOneOf(s.scope, ['all', 'combat', 'noncombat'])) {
        issue(out, `${path}.scope`, `unknown scope ${JSON.stringify(s.scope)}`);
      }
      if (s.removeCounter !== undefined && !isOneOf(s.removeCounter, ['+1/+1', '-1/-1'])) {
        issue(out, `${path}.removeCounter`, 'removeCounter is a +1/+1 or a -1/-1 counter');
      }
      if (
        (s.removeThatMany !== undefined || s.giveEachPlayerPerRemoved !== undefined) &&
        s.removeCounter === undefined
      ) {
        issue(out, `${path}`, 'removeThatMany and giveEachPlayerPerRemoved need a removeCounter');
      }
      if (s.removeThatMany !== undefined && s.removeThatMany !== true) {
        issue(out, `${path}.removeThatMany`, 'removeThatMany is true or absent');
      }
      if (s.giveEachPlayerPerRemoved !== undefined && s.giveEachPlayerPerRemoved !== 'rad') {
        issue(out, `${path}.giveEachPlayerPerRemoved`, 'giveEachPlayerPerRemoved is "rad"');
      }
      if (s.giveControlToOpponent !== undefined) {
        if (s.giveControlToOpponent !== true) {
          issue(out, `${path}.giveControlToOpponent`, 'giveControlToOpponent is true or absent');
        }
        if (kindOf(s.subject) !== 'this') {
          issue(out, `${path}.giveControlToOpponent`, 'only the permanent itself gives control');
        }
        if (s.removeCounter !== undefined || s.countersPrevented !== undefined) {
          issue(
            out,
            `${path}.giveControlToOpponent`,
            'a prevention gives control, or removes or puts counters, not both',
          );
        }
      }
      if (s.sources !== undefined) {
        checkPreventionSources(s.sources, `${path}.sources`, out);
        if (
          kindOf(s.subject) !== 'this' ||
          s.removeCounter !== undefined ||
          s.countersPrevented !== undefined ||
          s.giveControlToOpponent !== undefined
        ) {
          issue(
            out,
            `${path}.sources`,
            'the sources of a prevention go with the permanent itself, with no counter or control effect',
          );
        }
      }
      if (s.countersPrevented !== undefined) {
        if (!isOneOf(s.countersPrevented, ['+1/+1', '-1/-1'])) {
          issue(
            out,
            `${path}.countersPrevented`,
            'countersPrevented is a +1/+1 or a -1/-1 counter',
          );
        }
        if (s.removeCounter !== undefined) {
          issue(
            out,
            `${path}.countersPrevented`,
            'a prevention puts counters on the permanent or removes one, not both',
          );
        }
      }
      return true;
    case 'preventDamageAround':
      if (!isOneOf(s.scope, ['all', 'combat', 'noncombat'])) {
        issue(out, `${path}.scope`, `unknown scope ${JSON.stringify(s.scope)}`);
      }
      if (
        !isOneOf(s.events, [
          'dealtByThis',
          'dealtByThisToCreatures',
          'dealtByAttached',
          'dealtToYouAndYourOtherPermanents',
          'dealtToYouAndYourPlaneswalkers',
          'dealtToYouAndYourPermanents',
          'dealtToYourOther',
          'dealtToYour',
          'dealtToYouOnly',
          'dealtByYourSpellsToOpponents',
          'dealtByYourSourcesToOpponents',
        ])
      ) {
        issue(out, `${path}.events`, `unknown events ${JSON.stringify(s.events)}`);
      }
      if (s.millOpponents !== undefined && s.events !== 'dealtByYourSourcesToOpponents') {
        issue(out, `${path}.millOpponents`, 'only the damage your sources deal to opponents');
      }
      if (s.shuffleRecipient !== undefined && s.events !== 'dealtByThisToCreatures') {
        issue(out, `${path}.shuffleRecipient`, 'only the damage this creature deals to creatures');
      }
      if (s.events === 'dealtToYourOther' || s.events === 'dealtToYour') {
        if (s.recipients === undefined) {
          issue(out, `${path}.recipients`, `${s.events} needs the filter its recipient matches`);
        } else {
          checkFilter(s.recipients, `${path}.recipients`, out);
          if (
            s.recipients.zone !== undefined ||
            s.recipients.controller !== undefined ||
            s.recipients.ownedByYou !== undefined ||
            s.recipients.stackKind !== undefined
          ) {
            issue(
              out,
              `${path}.recipients`,
              `the recipients of ${s.events} name no zone, controller, owner or stackKind`,
            );
          }
        }
      } else if (s.recipients !== undefined) {
        issue(
          out,
          `${path}.recipients`,
          'recipients goes only with dealtToYourOther and dealtToYour',
        );
      }
      if (s.keep !== undefined && (!isCount(s.keep) || s.keep < 1)) {
        issue(out, `${path}.keep`, 'the damage left is a whole number of at least 1');
      }
      if (s.half !== undefined && (s.half !== true || s.keep !== undefined)) {
        issue(out, `${path}.half`, 'half is true, and not together with keep');
      }
      if (s.prevent !== undefined) {
        if (!isCount(s.prevent) || s.prevent < 1) {
          issue(out, `${path}.prevent`, 'the damage prevented is a whole number of at least 1');
        }
        if (s.keep !== undefined || s.half !== undefined) {
          issue(out, `${path}.prevent`, 'prevent is not together with keep or half');
        }
      }
      if (s.sources !== undefined) checkPreventionSources(s.sources, `${path}.sources`, out);
      if (s.perPrevented !== undefined) {
        // CR 615.5: one token of a plain kind for each 1 damage prevented.
        checkReplacementToken(s.perPrevented.token, `${path}.perPrevented.token`, out);
        if (s.perPrevented.token.kind === 'custom' && s.perPrevented.token.ptAmount !== undefined) {
          issue(out, `${path}.perPrevented.token.ptAmount`, 'the token has no computed size');
        }
        if (s.countersPrevented !== undefined) {
          issue(out, `${path}.perPrevented`, 'name one additional effect for the prevented damage');
        }
      }
      if (s.countersPrevented !== undefined) {
        if (!isOneOf(s.countersPrevented, ['+1/+1', '-1/-1'])) {
          issue(
            out,
            `${path}.countersPrevented`,
            'countersPrevented is a +1/+1 or a -1/-1 counter',
          );
        }
        if (s.events !== 'dealtToYourOther' && s.events !== 'dealtToYour') {
          issue(
            out,
            `${path}.countersPrevented`,
            'countersPrevented goes only with dealtToYourOther and dealtToYour (the recipient is a permanent)',
          );
        }
      }
      return true;
    case 'blockTax':
      checkBlockTax(s, path, out);
      return true;
    case 'attackOnlyNearestChosen':
      // Mystic Barrier (CR 508.1a): nothing to check; the direction is the permanent's own choice.
      return true;
    case 'playerHexproof':
    case 'playerShroud': // CR 702.18b: no field
    case 'cantLoseGame':
    case 'opponentsMustAttack':
    case 'opponentsCantWin':
    case 'cantWinGame': // CR 104.2b: no field
    case 'opponentsCantLose': // CR 104.3: no field
    case 'opponentsSkipExtraTurns': // CR 614.10: no field
    case 'playersSkipExtraTurns': // CR 614.10: no field
    case 'skipsDrawStep': // CR 614.10, 504.1: no field
    case 'radiationGainsLife': // CR 728.1a: no field
      return true;
    case 'playerProtection':
      // CR 702.16 (D-376): the chosen card type (the card must ask the question, `validate-chosen.ts`) or card types it names.
      if (s.from === 'cardType') checkProtectionTypes(s.types, `${path}.types`, out);
      else if (s.from !== 'chosenCardType') {
        issue(
          out,
          `${path}.from`,
          `unknown protection quality ${String((s as { from: unknown }).from)}`,
        );
      }
      return true;
    case 'combatCreatureLimit':
      if (s.what !== 'attack' && s.what !== 'block') {
        issue(out, `${path}.what`, 'combatCreatureLimit limits attackers or blockers');
      }
      if (!isCount(s.max) || s.max < 1) {
        issue(out, `${path}.max`, 'the most creatures is a whole number of at least 1');
      }
      if (
        s.against !== undefined &&
        ((s.against !== 'this' && s.against !== 'you' && s.against !== 'yourPlaneswalkers') ||
          s.what !== 'attack')
      ) {
        issue(
          out,
          `${path}.against`,
          'only an attack limit can count the attackers of this permanent',
        );
      }
      return true;
    case 'drawLimit':
      // CR 121.2b: the opponents of the controller, or every player, and a whole number of cards of at least 1.
      if (s.who !== 'opponents' && s.who !== 'players') {
        issue(
          out,
          `${path}.who`,
          'drawLimit is said of the opponents of the controller or of the players',
        );
      }
      if (!isCount(s.max) || s.max < 1) {
        issue(out, `${path}.max`, 'the most cards drawn in a turn is a whole number of at least 1');
      }
      return true;
    case 'cantGainLife':
      // CR 119.7 (D-363): the opponents of the controller, or every player.
      if (s.who !== 'opponents' && s.who !== 'players') {
        issue(
          out,
          `${path}.who`,
          'cantGainLife is said of the opponents of the controller or of the players',
        );
      }
      return true;
    case 'loyaltyCostIncrease':
      // CR 606.4, 606.5 (Carth the Lion): an additional [+N], N a whole number from 1.
      if (!isCount(s.amount) || s.amount < 1) {
        issue(out, `${path}.amount`, 'amount is a whole number from 1');
      }
      return true;
    case 'zeroLoyaltyKept':
    case 'instantSpeedLoyalty':
      // CR 704.5i (Sanctum Lurker), CR 606.3 (Teferi, Temporal Archmage's emblem): the planeswalkers are battlefield permanents, read for the controller of the object with the ability.
      // "loyalty abilities of ~" (Teferi, Master of Time) is `isSource`, read with the permanent that has the ability as the source.
      checkFilter(s.planeswalkers, `${path}.planeswalkers`, out, undefined, undefined, {
        sourceOk: true,
      });
      if (filterSome(s.planeswalkers, (f) => f.zone !== undefined || f.stackKind !== undefined)) {
        issue(
          out,
          `${path}.planeswalkers`,
          'the planeswalkers are battlefield permanents: no zone or stackKind',
        );
      }
      return true;
    case 'damageCantBePrevented':
      if (s.sources !== undefined) checkFilter(s.sources, `${path}.sources`, out);
      return true;
    case 'cantActivateLoyaltyAbilities':
    case 'instantSpeedEquip':
    case 'firstEquipCostReplacement':
    case 'everythingIsColorless':
    case 'noCreatureEntryFromGraveyardOrLibrary':
    case 'noCastFromGraveyardOrLibrary':
    case 'damageAsThoughWither':
    case 'damageNoLifeLoss':
    case 'controlOpponentsSearching':
    case 'opponentSearchExiles':
      return true;
    case 'entersDontTrigger':
      checkFilter(s.filter, `${path}.filter`, out);
      if (filterSome(s.filter, (f) => f.zone !== undefined || f.stackKind !== undefined)) {
        issue(
          out,
          `${path}.filter`,
          'the permanents are battlefield permanents: no zone or stackKind',
        );
      }
      return true;
    case 'cantSearchLibraries':
      if (s.ownEffects !== undefined && (s.ownEffects !== true || s.opponents !== true)) {
        issue(
          out,
          `${path}.ownEffects`,
          'ownEffects is true when present, and only with opponents',
        );
      }
      if (
        s.ignore !== undefined &&
        (s.ignore.length === 0 || s.ignore.some((c) => c.kind !== 'mana'))
      ) {
        issue(out, `${path}.ignore`, 'the cost to ignore the effect is one or more mana costs');
      }
      return true;
    case 'opponentSearchTopOnly':
      if (!isCount(s.count) || s.count < 1) {
        issue(
          out,
          `${path}.count`,
          'opponentSearchTopOnly searches a whole number of cards, one or more',
        );
      }
      return true;
    case 'notesExiledManaValue':
      // CR 202.3: said of the permanent itself, with nothing to check.
      return true;
    case 'cantBeSacrificed':
      // CR 701.21a: said of the permanent itself, with nothing to check.
      return true;
    case 'cantAttackItsOwner':
      // CR 508.1a (Alexios, Deimos of Kosmos): printed on the permanent itself, with nothing to check.
      return true;
    case 'roomAbilitiesTriggerAgain':
      // CR 603.2d, 309.4c: about the dungeon of the controller, with nothing to check.
      return true;
    case 'cantHaveCounters':
      // D-380 (CR 122.6): the permanents that can't have the counter: this one, the one this is attached to, or a group on the battlefield.
      if (s.subject?.kind === 'filter') {
        checkEnteringFilter(s.subject.filter, `${path}.subject.filter`, out);
      } else if (s.subject?.kind !== 'attached' && s.subject?.kind !== 'this') {
        issue(
          out,
          `${path}.subject`,
          'the permanents are a group, this one or the one this is attached to',
        );
      }
      if (typeof s.counter !== 'string' || s.counter === '') {
        issue(out, `${path}.counter`, 'counter name must be non-empty');
      }
      return true;
    case 'doubleTriggers':
      // D-220 (CR 603.2d): the permanents whose triggered abilities trigger again: a group on the battlefield, or the permanent this is attached to.
      if (s.subject?.kind === 'filter') {
        checkEnteringFilter(s.subject.filter, `${path}.subject.filter`, out);
      } else if (
        s.subject?.kind !== 'attached' &&
        !(s.subject?.kind === 'this' && s.equipmentToo === true)
      ) {
        issue(out, `${path}.subject`, 'the permanents are a group or the one this is attached to');
      }
      if (s.spellsToo !== undefined && s.subject?.kind !== 'filter') {
        issue(out, `${path}.spellsToo`, 'spellsToo is for a group subject');
      }
      if (s.equipmentToo !== undefined && s.subject?.kind !== 'this') {
        issue(out, `${path}.equipmentToo`, 'equipmentToo is for the subject this');
      }
      // D-339 (CR 603.2d): the cause is the controller casting or copying a spell the filter names, which is a filter of spells.
      if (s.cause !== undefined) {
        if (
          kindOf(s.cause) === 'creatureAttacks' ||
          kindOf(s.cause) === 'creatureDealsCombatDamageToPlayer' ||
          kindOf(s.cause) === 'permanentTurnedFaceUp' ||
          kindOf(s.cause) === 'cardDrawn' ||
          kindOf(s.cause) === 'creatureDealtDamage' ||
          kindOf(s.cause) === 'creatureDies' ||
          kindOf(s.cause) === 'permanentEnters'
        ) {
          // Issue 81 (CR 603.2d): a creature attacking, no parameter. Issue 105: the entering permanent may be limited to card types.
          const entering = (s.cause as { entering?: unknown }).entering;
          const byYou = (s.cause as { byYou?: unknown }).byYou;
          const matching = (s.cause as { matching?: unknown }).matching;
          if (matching !== undefined) {
            if (kindOf(s.cause) !== 'permanentEnters' || entering !== undefined) {
              issue(
                out,
                `${path}.cause.matching`,
                'matching is for permanentEnters, without entering',
              );
            } else {
              checkEnteringFilter(matching as ObjectFilter, `${path}.cause.matching`, out);
            }
          }
          if (byYou !== undefined && (kindOf(s.cause) !== 'creatureAttacks' || byYou !== true)) {
            issue(out, `${path}.cause.byYou`, 'byYou is true, on the cause creatureAttacks only');
          }
          if (
            entering !== undefined &&
            (kindOf(s.cause) !== 'permanentEnters' ||
              !Array.isArray(entering) ||
              entering.length === 0 ||
              !entering.every((t) => isOneOf(t, CARD_TYPES)))
          ) {
            issue(out, `${path}.cause.entering`, 'entering is a non-empty list of card types');
          }
        } else if (kindOf(s.cause) === 'permanentEntersOrLeaves') {
          const c = s.cause as { supertypes?: unknown; types?: unknown };
          if (
            !Array.isArray(c.supertypes) ||
            !Array.isArray(c.types) ||
            c.supertypes.length + c.types.length === 0 ||
            !c.types.every((t) => isOneOf(t, CARD_TYPES))
          ) {
            issue(out, `${path}.cause`, 'supertypes and types name what enters or leaves');
          }
        } else if (kindOf(s.cause) !== 'castOrCopySpell') {
          issue(
            out,
            `${path}.cause`,
            'the cause of an additional trigger is castOrCopySpell, creatureAttacks, creatureDealsCombatDamageToPlayer, creatureDealtDamage, creatureDies, permanentTurnedFaceUp, cardDrawn or permanentEnters',
          );
        } else {
          const spell = (s.cause as Extract<typeof s.cause, { kind: 'castOrCopySpell' }>).spell;
          if (spell === undefined || spell.stackKind !== 'spell') {
            issue(
              out,
              `${path}.cause.spell`,
              'the spell is a filter of spells (stackKind "spell")',
            );
          } else {
            checkFilter(spell, `${path}.cause.spell`, out);
          }
        }
      }
      return true;
    case 'cantCastThis':
      // The condition (checked with the ability) says when; without one the card could never be cast.
      return true;
    case 'opponentsCastAtSorcerySpeed':
      return true;
    case 'opponentsCantCastOnYourTurn': {
      // D-179: an optional condition is read when a spell is cast. Grand Abolisher: the card types whose abilities the opponents can't activate either.
      const types = (s as { activateAbilitiesOf?: unknown }).activateAbilitiesOf;
      if (
        types !== undefined &&
        (!Array.isArray(types) || types.length === 0 || !types.every((t) => isOneOf(t, CARD_TYPES)))
      ) {
        issue(
          out,
          `${path}.activateAbilitiesOf`,
          'activateAbilitiesOf is a non-empty list of card types',
        );
      }
      return true;
    }
    default:
      return false;
  }
}

function checkBlockTax(
  s: Extract<StaticEffect, { kind: 'blockTax' }>,
  path: string,
  out: AstIssue[],
): void {
  if (!Array.isArray(s.cost) || s.cost.length === 0) {
    issue(out, `${path}.cost`, 'a block tax needs a cost');
    return;
  }
  checkCosts(s.cost, `${path}.cost`, out);
  let symbols = 0;
  s.cost.forEach((c, i) => {
    if (c?.kind !== 'mana') {
      issue(out, `${path}.cost[${i}]`, 'a block tax may be mana only in this engine');
    } else if (Array.isArray(c.symbols)) {
      symbols += c.symbols.length;
      if (c.symbols.includes('X'))
        issue(out, `${path}.cost[${i}]`, 'X in a block tax is not supported');
    }
  });
  if (symbols === 0 && s.cost.every((c) => c?.kind === 'mana')) {
    issue(out, `${path}.cost`, 'a block tax needs at least one mana symbol');
  }
  if (s.whileAttacking !== undefined && s.whileAttacking !== true) {
    issue(out, `${path}.whileAttacking`, 'whileAttacking is true or absent');
  }
  // Oppressive Rays (CR 509.1d): only the blockers the filter matches.
  if (s.creatures !== undefined) checkBattlefieldFilter(s.creatures, `${path}.creatures`, out);
}

const LOYALTY_FLOOR_CONDITIONS = [
  'controlsAtLeast',
  'lifeTotal',
  'controlCommander',
  'cardsInGraveyard',
  'cardsInLibrary',
  'yourTurn',
  'and',
  'or',
  'not',
] as const;

/** The `while` of a `keepOneLoyalty` (CR 614.1a): read with `evaluateCondition` for the controller of the permanent as the damage is dealt, with no trigger or earlier instruction. */
function checkKeepOneLoyaltyCondition(c: Condition, path: string, out: AstIssue[]): void {
  checkCondition(c, path, out);
  if (!(LOYALTY_FLOOR_CONDITIONS as readonly string[]).includes(c?.kind)) {
    issue(out, path, `a keepOneLoyalty condition cannot read ${kindOf(c)}`);
    return;
  }
  if (c.kind === 'and' || c.kind === 'or') {
    for (const [i, t] of (c.terms ?? []).entries()) {
      checkKeepOneLoyaltyCondition(t, `${path}.terms[${i}]`, out);
    }
  } else if (c.kind === 'not') {
    checkKeepOneLoyaltyCondition(c.term, `${path}.term`, out);
  }
}
