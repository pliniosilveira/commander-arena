/**
 * Validation of the keywords of keyword batch 1 (D-110): Changeling, Devoid, Partner, Exalted, Annihilator,
 * Persist, Undying, Infect, Wither, Toxic, Split second, typecycling and Multikicker, and of batch 2 (D-120):
 * Skulk, Battle cry, Mentor, Evolve, Bushido, Extort, Affinity, Convoke, Improvise, Delve and Cascade; and
 * Unearth (D-124), Echo and Cumulative upkeep (D-127), Suspend (D-128), Storm and Replicate (D-129).
 * `validate.ts` hands each keyword to `checkBatchKeyword` and treats an unknown kind as an error.
 */
import { isNonCreatureSubtype } from '../characteristics';
import type { Keyword } from './types';
import { checkKickerCost } from './validate-cast';
import {
  type AstIssue,
  checkCosts,
  checkFilter,
  filterSome,
  isCount,
  issue,
  readsCombatOrSource,
  readsKeywords,
} from './validate-parts';

/** The keywords that take no parameter and have nothing to check. */
const PLAIN: readonly Keyword['kind'][] = [
  'changeling',
  'devoid',
  'partner',
  'chooseBackground',
  'partnerCharacterSelect',
  'partnerFriendsForever',
  'doctorsCompanion',
  'canBeCommander',
  'ascend',
  'storied',
  'startYourEngines',
  'soulbond',
  'daybound',
  'nightbound',
  'exalted',
  'persist',
  'undying',
  'infect',
  'wither',
  'splitSecond',
  'skulk',
  'battleCry',
  'mentor',
  'flanking',
  'evolve',
  'extort',
  'convoke',
  'improvise',
  'delve',
  'cascade',
  'undaunted',
  'compleated',
  'demonstrate',
  'retrace',
  'jumpStart',
  'undaunted',
  'aftermath',
  'fuse',
  'storm',
  'gravestorm',
  'rebound',
  'cipher',
  'paradigm',
  'livingWeapon',
  'exploit',
  'ravenous',
  'jobSelect',
  'forMirrodin',
  // CR 702.78a: Conspire has no parameter.
  'conspire',
];

/** Checks the keyword when it is one of the batch; false when it is some other keyword. */
export function checkBatchKeyword(k: Keyword, path: string, out: AstIssue[]): boolean {
  if (PLAIN.includes(k?.kind)) {
    // Molten Disaster (CR 702.61a): "if this spell was kicked, it has split second".
    if (k.kind === 'splitSecond' && k.onlyKicked !== undefined && k.onlyKicked !== true) {
      issue(out, `${path}.onlyKicked`, 'onlyKicked must be true when present');
    }
    return true;
  }
  switch (k?.kind) {
    case 'affinity':
      // CR 702.41a: "Affinity for [text]": the permanents the caster controls that the text names.
      if (k.filter === undefined || k.filter === null || typeof k.filter !== 'object') {
        issue(out, `${path}.filter`, 'affinity needs the text to count: a filter');
      } else {
        checkFilter(k.filter, `${path}.filter`, out);
        if (filterSome(k.filter, (f) => f.controller !== undefined && f.controller !== 'you')) {
          issue(out, `${path}.filter`, 'affinity counts what the caster controls');
        }
        if (filterSome(k.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(out, `${path}.filter`, 'affinity counts permanents on the battlefield');
        }
        if (filterSome(k.filter, readsCombatOrSource)) {
          issue(
            out,
            `${path}.filter`,
            'affinity does not count attacking creatures or compare power',
          );
        }
        if (filterSome(k.filter, readsKeywords)) {
          issue(out, `${path}.filter`, 'affinity does not count by keyword');
        }
        if (filterSome(k.filter, (f) => f.owner !== undefined || f.stackKind !== undefined)) {
          issue(out, `${path}.filter`, 'affinity sets neither owner nor stackKind');
        }
      }
      return true;
    case 'offering':
      // CR 702.48a: "[Quality] offering": the permanents the caster controls on the battlefield that may be sacrificed.
      if (k.filter === undefined || k.filter === null || typeof k.filter !== 'object') {
        issue(out, `${path}.filter`, 'offering needs the quality of the permanent: a filter');
      } else {
        checkFilter(k.filter, `${path}.filter`, out);
        if (filterSome(k.filter, (f) => f.controller !== undefined && f.controller !== 'you')) {
          issue(out, `${path}.filter`, 'offering sacrifices a permanent the caster controls');
        }
        if (filterSome(k.filter, (f) => f.zone !== undefined && f.zone !== 'battlefield')) {
          issue(out, `${path}.filter`, 'offering sacrifices a permanent on the battlefield');
        }
        if (filterSome(k.filter, (f) => readsCombatOrSource(f) || readsKeywords(f))) {
          issue(out, `${path}.filter`, 'offering names a quality, not combat, power or keywords');
        }
        if (filterSome(k.filter, (f) => f.owner !== undefined || f.stackKind !== undefined)) {
          issue(out, `${path}.filter`, 'offering sets neither owner nor stackKind');
        }
      }
      return true;
    case 'bloodthirst':
      // CR 702.54a: "Bloodthirst N": N is a number, at least 1.
      if (!isCount(k.count) || k.count < 1) {
        issue(out, `${path}.count`, 'bloodthirst needs a positive integer');
      }
      return true;
    case 'graft':
      // CR 702.58a: "Graft N": N is a number, at least 1.
      if (!isCount(k.count) || k.count < 1) {
        issue(out, `${path}.count`, 'graft needs a positive integer');
      }
      return true;
    case 'fabricate':
      // CR 702.123a: "Fabricate N": N is a number, at least 1.
      if (!isCount(k.count) || k.count < 1) {
        issue(out, `${path}.count`, 'fabricate needs a positive integer');
      }
      return true;
    case 'mobilize':
      // CR 702.181a: "Mobilize N": N is a number, at least 1, or the power of the creature ("mobilize X, where X is its power").
      if (k.count !== 'power' && (!isCount(k.count) || k.count < 1)) {
        issue(out, `${path}.count`, 'mobilize needs a positive integer or its power');
      }
      return true;
    case 'afflict':
    case 'afterlife':
    case 'soulshift':
    case 'modular':
    case 'fading':
    case 'rampage':
    case 'renown':
    case 'dredge':
    case 'annihilator':
    case 'casualty':
    case 'firebending':
    case 'backup':
    case 'toxic':
      // CR 702.86a, 702.45a, 702.164a, 702.46a, 702.43a: "Annihilator N", "Bushido N", "Toxic N", "Soulshift N", "Modular N", "Fading N", "Rampage N", "Renown N": N is a number, at least 1.
      if (!isCount(k.count) || k.count < 1) {
        issue(out, `${path}.count`, `${k.kind} needs a positive integer`);
      }
      return true;
    case 'bushido':
      // CR 702.45a: "Bushido N": N is a number, at least 1, or the number of attacking creatures ("bushido X, where X is the number of attacking creatures").
      if (k.count !== 'attackingCreatures' && (!isCount(k.count) || k.count < 1)) {
        issue(out, `${path}.count`, 'bushido needs a positive integer or the attacking creatures');
      }
      return true;
    case 'deckLimit':
      // CR 100.2a: how many copies a deck may hold: a whole number above the one a Commander deck holds.
      if (!isCount(k.limit) || k.limit < 2) {
        issue(out, `${path}.limit`, 'deckLimit needs a whole number of at least 2');
      }
      return true;
    case 'companion':
      // CR 702.139a: the condition is one of the closed set of companion conditions.
      if (!isCompanionCondition(k.condition)) {
        issue(out, `${path}.condition`, 'companion needs a known companion condition');
      }
      return true;
    case 'partnerWith':
      // CR 702.124j (D-490): the name of the card the other commander is, and the card the enters trigger searches for.
      if (typeof k.name !== 'string' || k.name.trim() === '') {
        issue(out, `${path}.name`, 'partner with names a card');
      }
      return true;
    case 'transmute':
      // CR 702.53a: the cost is paid like a cycling cost, and the discard is its own.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'discardThis')) {
        issue(out, `${path}.cost`, 'transmute already discards the card; do not list discardThis');
      }
      return true;
    case 'fortify':
      // Fortify (CR 702.67a, unverified): "[Cost]: Attach this permanent to target land you control."
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'discardThis')) {
        issue(out, `${path}.cost`, 'discardThis is only a cost of a card in the hand');
      }
      return true;
    case 'reinforce':
      // CR 702.77a: a whole number of counters, 1 or more, and the discard is the keyword's own.
      if (!Number.isInteger(k.count) || (k.count as number) < 1) {
        issue(out, `${path}.count`, 'reinforce needs a whole number of counters, 1 or more');
      }
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'discardThis')) {
        issue(out, `${path}.cost`, 'reinforce already discards the card; do not list discardThis');
      }
      return true;
    case 'outlast':
      // CR 702.107a: the cost is the mana; the {T} and the counter are the engine's own.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'tap')) {
        issue(out, `${path}.cost`, 'outlast already taps the creature; do not list tap');
      }
      return true;
    case 'typecycling':
      // CR 702.29e: the cost is paid like a cycling cost, and the discard is its own.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'discardThis')) {
        issue(
          out,
          `${path}.cost`,
          'typecycling already discards the card; do not list discardThis',
        );
      }
      if (k.filter === undefined || k.filter === null || typeof k.filter !== 'object') {
        issue(out, `${path}.filter`, 'typecycling needs the type to search for');
      } else {
        checkFilter(k.filter, `${path}.filter`, out);
        // As for a `search` effect: the searched zone is the player's own library.
        if (filterSome(k.filter, (f) => f.zone !== undefined || f.controller !== undefined)) {
          issue(out, `${path}.filter`, 'a typecycling filter sets neither zone nor controller');
        }
        if (filterSome(k.filter, (f) => f.tapped !== undefined || f.other === true)) {
          issue(out, `${path}.filter`, 'tapped and other do not apply to cards in a library');
        }
        if (Object.keys(k.filter).length === 0) {
          issue(
            out,
            `${path}.filter`,
            'typecycling names a type: an empty filter is plain cycling',
          );
        }
      }
      return true;
    case 'multikicker':
      // CR 702.33c: a kicker cost paid any number of times: mana or life, no X.
      checkKickerCost(k.cost, `${path}.cost`, out);
      return true;
    case 'kickerAndOr':
      // CR 702.33b: "Kicker [cost 1] and/or [cost 2]": two kicker costs, each one mana cost with no X.
      if (!Array.isArray(k.costs) || k.costs.length !== 2) {
        issue(out, `${path}.costs`, 'kicker and/or names exactly two kicker costs');
        return true;
      }
      k.costs.forEach((cost, i) => {
        checkKickerCost(cost, `${path}.costs[${i}]`, out);
        if (!Array.isArray(cost) || cost.length !== 1 || cost[0]?.kind !== 'mana') {
          issue(out, `${path}.costs[${i}]`, 'each kicker cost of kicker and/or is one mana cost');
        }
      });
      return true;
    case 'replicate':
      // CR 702.56a (D-129): the replicate cost is paid any number of times as the spell is cast: mana (no X), or on its own the tapping of untapped permanents ("Replicate—Tap an untapped
      // Horror you control", Psionic Ritual), which `tapPermanents` pays once for each time.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'replicate needs a cost to pay');
        const taps = k.cost.some((c) => c?.kind === 'tapPermanents');
        if (taps && k.cost.length > 1) {
          issue(out, `${path}.cost`, 'a replicate cost that taps permanents has no other cost');
        }
        k.cost.forEach((c, i) => {
          if (c?.kind === 'tapPermanents') return;
          if (c?.kind !== 'mana') {
            issue(
              out,
              `${path}.cost[${i}]`,
              'a replicate cost may be mana only (or, on its own, the tapping of untapped permanents) in this engine',
            );
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a replicate cost is not supported');
          }
        });
      }
      return true;
    case 'squad':
      // CR 702.157a: an additional cost paid any number of times as the spell is cast: mana (no X), discarding cards ("Squad—{1}, Discard a card.") and exiling cards from the graveyard
      // ("Squad—Exile four cards from your graveyard."), one of each at most; each is paid once for each time the caster chose.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'squad needs a cost to pay');
        const seen = new Set<string>();
        k.cost.forEach((c, i) => {
          if (c?.kind === 'mana') {
            if (c.symbols?.includes('X')) {
              issue(out, `${path}.cost[${i}]`, 'X in a squad cost is not supported');
            }
          } else if (c?.kind === 'discard') {
            if (
              c.named !== undefined ||
              c.hand !== undefined ||
              c.countX !== undefined ||
              c.manaValueOfTarget !== undefined ||
              c.filter !== undefined
            ) {
              issue(out, `${path}.cost[${i}]`, 'a squad cost discards any cards of the hand');
            }
          } else if (c?.kind === 'exileFromGraveyard') {
            if (c.countX === true || c.linked === true) {
              issue(out, `${path}.cost[${i}]`, 'a squad cost exiles a fixed number of cards');
            }
          } else {
            issue(
              out,
              `${path}.cost[${i}]`,
              'a squad cost may be mana, a discard or an exile from the graveyard in this engine',
            );
          }
          if (c?.kind !== undefined) {
            if (seen.has(c.kind)) {
              issue(out, `${path}.cost[${i}]`, `a squad cost has one ${c.kind} cost at most`);
            }
            seen.add(c.kind);
          }
        });
      }
      return true;
    case 'buyback':
      // CR 702.27a (Galadriel group 3): an additional cost paid as the spell is cast: mana with no X, or a sacrifice of permanents of a kind (Constant Mists: "Sacrifice a land").
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'buyback needs a cost to pay');
        if (k.cost.filter((c) => c?.kind === 'sacrifice').length > 1) {
          issue(out, `${path}.cost`, 'a buyback sacrifices once');
        }
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana' && c?.kind !== 'sacrifice') {
            issue(
              out,
              `${path}.cost[${i}]`,
              'a buyback cost may be mana only, or a sacrifice, in this engine',
            );
          } else if (c.kind === 'sacrifice') {
            if ('kind' in (c.what ?? {}) || c.count !== undefined || c.countX !== undefined) {
              issue(out, `${path}.cost[${i}]`, 'a buyback sacrifices one permanent of a kind');
            }
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a buyback cost is not supported');
          }
        });
      }
      return true;
    case 'recover':
      // CR 702.59a: a mana cost paid as the trigger resolves, without X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'recover needs a cost to pay');
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'a recover cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a recover cost is not supported');
          }
        });
      }
      return true;
    case 'splice':
      // CR 702.47a: the splice cost is an additional cost paid as the spell it is spliced onto is cast: mana, no X. Only "Arcane" is read.
      if (k.onto !== 'Arcane') issue(out, `${path}.onto`, 'splice is onto Arcane spells only');
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'splice needs a cost to pay');
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'a splice cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a splice cost is not supported');
          }
        });
      }
      return true;
    case 'entwine':
      // CR 702.42a: an additional cost paid as the spell is cast when every mode is chosen: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'entwine needs a cost to pay');
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'an entwine cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an entwine cost is not supported');
          }
        });
      }
      return true;
    case 'offspring':
      // CR 702.175a: an additional cost paid as the spell is cast: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'offspring needs a cost to pay');
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'an offspring cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an offspring cost is not supported');
          }
        });
      }
      return true;
    case 'escalate':
      // CR 702.120a (D-145): an additional cost for each mode chosen beyond the first: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        if (k.cost.length === 0) issue(out, `${path}.cost`, 'escalate needs a cost to pay');
        k.cost.forEach((c, i) => {
          if (c?.kind === 'tapPermanents') {
            // CR 702.120a, 118.3 (Collective Effort): "Escalate—Tap an untapped creature you control." taps `count` permanents for each mode beyond the first; the only cost of the keyword.
            if (k.cost.length !== 1) {
              issue(
                out,
                `${path}.cost[${i}]`,
                'a tap cost is the only cost of an escalate keyword',
              );
            }
          } else if (c?.kind !== 'mana') {
            issue(
              out,
              `${path}.cost[${i}]`,
              'an escalate cost may be mana or tapped permanents in this engine',
            );
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an escalate cost is not supported');
          }
        });
      }
      return true;
    case 'dethrone':
    case 'melee':
    case 'training':
    case 'enlist':
    case 'myriad':
    case 'decayed':
    case 'ingest':
      // CR 702.115a, 702.105a, 702.116a (D-151): no parameter.
      return true;
    case 'readAhead':
      // CR 702.155 (D-151): no parameter; the face is checked as a whole (`checkReadAheadFace`).
      return true;
    case 'champion': {
      // CR 702.72a: the object is named by creature types or as "a creature"; the abilities add "another" and "you control".
      const keys = k.filter === undefined ? [] : Object.keys(k.filter);
      if (keys.length !== 1 || (keys[0] !== 'subtypes' && keys[0] !== 'types')) {
        issue(
          out,
          `${path}.filter`,
          'champion names creature types or a creature, and nothing else',
        );
      } else if (keys[0] === 'types' && k.filter.types?.join() !== 'creature') {
        issue(out, `${path}.filter.types`, 'champion names a creature when it names a card type');
      } else {
        checkFilter(k.filter, `${path}.filter`, out);
      }
      return true;
    }
    case 'hideaway':
      // CR 702.75a (D-145): N is the number of cards looked at, a positive whole number.
      if (!Number.isSafeInteger(k.count) || k.count < 1) {
        issue(out, `${path}.count`, 'hideaway looks at a positive number of cards');
      }
      return true;
    case 'vanishing':
      // CR 702.63a, 702.63b: N is the number of time counters the permanent enters with, a positive whole number; left out for "Vanishing" with no number.
      if (k.count !== undefined && (!Number.isSafeInteger(k.count) || k.count < 1)) {
        issue(out, `${path}.count`, 'vanishing enters with a positive number of time counters');
      }
      return true;
    case 'encore':
      // CR 702.141a (D-185): the encore cost is paid like an activation cost from the graveyard: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'an encore cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an encore cost is not supported');
          }
        });
      }
      return true;
    case 'scavenge':
      // CR 702.97a: the scavenge cost is paid like an activation cost from the graveyard: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'a scavenge cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a scavenge cost is not supported');
          }
        });
      }
      return true;
    case 'eternalize':
      // CR 702.129a (D-384): the eternalize cost is paid like an activation cost from the graveyard: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'an eternalize cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an eternalize cost is not supported');
          }
        });
      }
      return true;
    case 'embalm':
      // CR 702.128a: the embalm cost is paid like an activation cost from the graveyard: mana, no X.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'an embalm cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an embalm cost is not supported');
          }
        });
      }
      return true;
    case 'devour':
      // CR 702.82a (D-185): N is a positive whole number.
      if (!isCount(k.count) || k.count < 1) {
        issue(out, `${path}.count`, 'devour N: N is a positive whole number');
      }
      // CR 702.82c: "Devour Food N": the quality is an artifact type (a subtype that is no creature type).
      if (k.of !== undefined && !(typeof k.of === 'string' && isNonCreatureSubtype(k.of))) {
        issue(out, `${path}.of`, 'devour [quality]: the quality is an artifact type such as Food');
      }
      return true;
    case 'unleash': // CR 702.98a: no parameter.
    case 'riot':
      // CR 702.136a (D-185): no parameter.
      return true;
    case 'sunburst':
      // CR 702.44a: no parameter.
      return true;
    case 'unearth':
      // CR 702.84a (D-124): the unearth cost is paid like an activation cost from the graveyard: mana, no X; or energy counters ("Unearth—Pay eight {E}.", CR 107.14).
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind === 'energy') return;
          if (c?.kind !== 'mana') {
            issue(
              out,
              `${path}.cost[${i}]`,
              'an unearth cost may be mana or energy only in this engine',
            );
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in an unearth cost is not supported');
          }
        });
      }
      return true;
    case 'suspend':
      // CR 702.62a, 107.3d (D-128): "Suspend N—[cost]": N time counters and a mana cost with no {X}, or "Suspend X—{X}...": the X of the cost is the number of counters.
      if (k.count !== 'X' && (!isCount(k.count) || k.count < 1)) {
        issue(out, `${path}.count`, 'suspend needs a positive number of time counters');
      }
      if (
        k.count === 'X' &&
        !(
          Array.isArray(k.cost) &&
          k.cost.some((c) => c?.kind === 'mana' && c.symbols?.includes('X'))
        )
      ) {
        issue(out, `${path}.cost`, 'a suspend X cost needs an {X}');
      }
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'a suspend cost may be mana only in this engine');
          } else if (c.symbols?.includes('X') && k.count !== 'X') {
            issue(out, `${path}.cost[${i}]`, 'X in a suspend cost needs "Suspend X"');
          }
        });
      }
      return true;
    case 'plot':
      // CR 702.170a: "Plot [cost]": a mana cost with no {X}, paid to exile the card.
      checkCosts(k.cost, `${path}.cost`, out);
      if (Array.isArray(k.cost)) {
        k.cost.forEach((c, i) => {
          if (c?.kind !== 'mana') {
            issue(out, `${path}.cost[${i}]`, 'a plot cost may be mana only in this engine');
          } else if (c.symbols?.includes('X')) {
            issue(out, `${path}.cost[${i}]`, 'X in a plot cost is not supported');
          }
        });
      }
      return true;
    case 'gift':
      // D-135, issue 57 group 5, issue 112 and issue 1165: the Food, card, tapped Fish, extra turn and Octopus gifts have engine effects (CR 702.174d to 702.174i).
      if (!['card', 'food', 'tappedFish', 'extraTurn', 'octopus'].includes(k.gift)) {
        issue(out, `${path}.gift`, `gift ${JSON.stringify(k.gift)} is not supported`);
      }
      return true;
    case 'ninjutsu':
      // CR 702.49a (unverified: the CR text is not in the repository): the cost is paid like any activation cost, and the return of an unblocked attacker is the engine's own.
      checkCosts(k.cost, `${path}.cost`, out);
      // CR 702.49d: "Commander ninjutsu" is the variant that also works from the command zone.
      if (k.commander !== undefined && k.commander !== true) {
        issue(out, `${path}.commander`, 'commander must be true when present');
      }
      if (Array.isArray(k.cost) && k.cost.some((c) => c?.kind === 'returnToHand')) {
        issue(
          out,
          `${path}.cost`,
          'ninjutsu already returns an unblocked attacker; do not list returnToHand',
        );
      }
      // CR 702.49d: "Commander ninjutsu" is the flag `commander`, true when present.
      if (k.commander !== undefined && k.commander !== true) {
        issue(out, `${path}.commander`, 'commander must be true when present');
      }
      return true;
    case 'echo':
    case 'cumulativeUpkeep':
      // CR 702.30a, 702.24a (D-127): a cost paid as the upkeep trigger resolves; there must be one to pay.
      if (!(k.kind === 'cumulativeUpkeep' && (k.flipCoin === true || k.graveyardPairs === true))) {
        checkCosts(k.cost, `${path}.cost`, out);
      }
      if (k.kind === 'cumulativeUpkeep' && k.flipCoin !== undefined && k.flipCoin !== true) {
        issue(out, `${path}.flipCoin`, 'flipCoin must be true when present');
      }
      if (
        k.kind === 'cumulativeUpkeep' &&
        k.graveyardPairs !== undefined &&
        k.graveyardPairs !== true
      ) {
        issue(out, `${path}.graveyardPairs`, 'graveyardPairs must be true when present');
      }
      if (k.kind === 'cumulativeUpkeep' && (k.flipCoin === true || k.graveyardPairs === true)) {
        // CR 702.24a, 705.2 (Karplusan Minotaur): the coin flip is the whole cost.
        if (Array.isArray(k.cost) && k.cost.length > 0) {
          issue(out, `${path}.cost`, 'a coin flip is the whole cost: cost is empty with flipCoin');
        }
      } else if (Array.isArray(k.cost) && k.cost.length === 0) {
        issue(out, `${path}.cost`, `${k.kind} needs a cost to pay`);
      }
      return true;
    default:
      return false;
  }
}

/** CR 702.139a: one of the closed set of companion conditions (`CompanionCondition`). */
function isCompanionCondition(condition: unknown): boolean {
  if (typeof condition !== 'object' || condition === null) return false;
  const c = condition as { kind?: unknown; min?: unknown; max?: unknown };
  if (c.kind === 'noRepeatedManaSymbol') return true;
  if (c.kind === 'permanentMaxManaValue') return isCount(c.max) && c.max >= 1;
  return c.kind === 'minManaValueOrLand' && isCount(c.min) && c.min >= 1;
}
