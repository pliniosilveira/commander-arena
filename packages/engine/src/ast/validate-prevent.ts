/**
 * Validation of the `preventDamage` effect (CR 615): a shield on a recipient, for a scope of damage,
 * of all damage or the next N, optionally only for damage from one source (CR 609.7a). `validate.ts`
 * reaches it through `Scope.checkContinuous`, because this file needs the building blocks of
 * `validate-parts.ts`.
 */
import type { Effect } from './types';
import { isOneOf, kindOf } from './validate-base';
import {
  type AstIssue,
  checkDamageRecipient,
  checkEffect,
  checkFilter,
  checkRef,
  checkReplacementToken,
  checkSubjectRef,
  isCount,
  issue,
  type Scope,
} from './validate-parts';

type PreventNode = Extract<Effect, { kind: 'preventDamage' }>;

export function checkPreventDamage(
  e: PreventNode,
  path: string,
  scope: Scope,
  out: AstIssue[],
): void {
  if (!isOneOf(e.scope, ['all', 'combat', 'noncombat'])) {
    issue(out, `${path}.scope`, `unknown prevention scope ${JSON.stringify(e.scope)}`);
  }
  if (e.amount !== 'all' && !(isCount(e.amount) && e.amount >= 1)) {
    issue(out, `${path}.amount`, "amount must be 'all' or a positive integer");
  }
  if (e.duration === 'forAsLongAsThisRemains') {
    // D-207, CR 611.2b: "for as long as this Saga remains on the battlefield" is the duration of an ability of a permanent.
    if (scope.owner !== 'ability') {
      issue(
        out,
        `${path}.duration`,
        '"for as long as this remains on the battlefield" is the effect of an ability of a permanent',
      );
    }
  } else if (e.duration !== 'untilEndOfTurn') {
    issue(out, `${path}.duration`, "a prevention shield lasts 'untilEndOfTurn' (CR 514.2)");
  }
  // `any` is every creature, planeswalker, battle and player: nothing to look up.
  if (kindOf(e.to) !== 'any') {
    checkDamageRecipient(
      e.to as Parameters<typeof checkDamageRecipient>[0],
      `${path}.to`,
      scope,
      out,
    );
    if (e.to.kind === 'each' && e.to.filter?.owner !== undefined) {
      issue(
        out,
        `${path}.to.filter.owner`,
        'a prevention shield does not read the owner of a card',
      );
    }
    // CR 120.1: only permanents can be dealt damage, so an `each` filter looks at the battlefield.
    if (
      e.to.kind === 'each' &&
      e.to.filter?.zone !== undefined &&
      e.to.filter.zone !== 'battlefield'
    ) {
      issue(out, `${path}.to.filter.zone`, 'damage is dealt to permanents on the battlefield');
    }
  }
  if (e.by !== undefined) {
    if (kindOf(e.by) === 'each') {
      issue(out, `${path}.by`, "'by' names one source ('this' or a target), not 'each'");
    } else if (kindOf(e.by) === 'triggerSubject') {
      // CR 603.2, 609.7a (Impulsive Maneuvers): "prevent that damage" the creature of the trigger's event would deal.
      checkSubjectRef(e.by, 'permanent', `${path}.by`, scope, out);
    } else {
      checkRef(e.by, 'object', `${path}.by`, scope, out);
    }
  }
  // D-145: "by non-Spider creatures": every source a filter matches, read as the damage would be dealt (CR 611.2c).
  if (e.byFilter !== undefined) {
    if (e.by !== undefined) {
      issue(out, `${path}.byFilter`, "name the source with 'by' or with 'byFilter', not both");
    }
    if (e.byFilter === null || typeof e.byFilter !== 'object') {
      issue(out, `${path}.byFilter`, 'byFilter is a filter of the sources of the damage');
    } else {
      checkFilter(e.byFilter, `${path}.byFilter`, out);
      if (e.byFilter.zone !== undefined && e.byFilter.zone !== 'battlefield') {
        issue(out, `${path}.byFilter.zone`, 'the source of damage is read on the battlefield');
      }
    }
  }
  // CR 615.8, 615.5 (Deflecting Palm, Comeuppance): a shield used up by the first damage it prevents, and the damage the spell then deals; both with a shield that prevents all.
  if (e.once !== undefined && (e.once !== true || e.amount !== 'all')) {
    issue(out, `${path}.once`, "once is true, and goes with amount 'all' (CR 615.8)");
  }
  if (e.reflect !== undefined) {
    if (e.reflect !== 'sourceController' && e.reflect !== 'creatureOrController') {
      issue(out, `${path}.reflect`, 'reflect is sourceController or creatureOrController');
    }
    if (e.amount !== 'all') {
      issue(out, `${path}.reflect`, 'the damage dealt back goes with a shield that prevents all');
    }
    if (e.perPrevented !== undefined || e.countersPrevented !== undefined) {
      issue(out, `${path}.reflect`, 'name one additional effect for the prevented damage');
    }
    if (e.duration !== 'untilEndOfTurn') {
      issue(
        out,
        `${path}.reflect`,
        'the damage dealt back is the effect of a spell or ability that resolves',
      );
    }
  }
  // CR 603.12, 615.5 (New Way Forward): "When damage is prevented this way, ...": a triggered ability of the spell or ability that made the shield; its effect reads the damage prevented
  // (`triggerDamage`) and the controller of the source of that damage (`triggerPlayer`), and has no targets of its own.
  if (e.whenPrevented !== undefined) {
    const made = e.whenPrevented as { effect?: unknown } | null;
    if (made === null || typeof made !== 'object' || made.effect === undefined) {
      issue(out, `${path}.whenPrevented`, 'whenPrevented is the effect of a triggered ability');
    } else {
      checkEffect(
        e.whenPrevented.effect,
        `${path}.whenPrevented.effect`,
        {
          owner: scope.owner,
          targets: new Map(),
          xAllowed: false,
          triggerPlayer: true,
          triggerDamage: true,
          checkAbility: scope.checkAbility,
          checkContinuous: scope.checkContinuous,
          checkEffectExt: scope.checkEffectExt,
        },
        out,
      );
    }
    if (e.amount !== 'all') {
      issue(
        out,
        `${path}.whenPrevented`,
        'the triggered ability goes with a shield that prevents all',
      );
    }
    if (
      e.reflect !== undefined ||
      e.perPrevented !== undefined ||
      e.countersPrevented !== undefined ||
      e.gainPrevented !== undefined
    ) {
      issue(out, `${path}.whenPrevented`, 'name one additional effect for the prevented damage');
    }
    if (e.duration !== 'untilEndOfTurn') {
      issue(
        out,
        `${path}.whenPrevented`,
        'the triggered ability is made by a spell or ability that resolves',
      );
    }
  }
  // CR 615.5 (Gatta and Luzzu): "prevent that damage and put that many +1/+1 counters on it": the counters go on the permanent that would have been damaged.
  if (e.countersPrevented !== undefined) {
    if (typeof e.countersPrevented !== 'string' || e.countersPrevented === '') {
      issue(out, `${path}.countersPrevented`, 'countersPrevented names a kind of counter');
    }
    if (e.amount !== 'all') {
      issue(
        out,
        `${path}.countersPrevented`,
        'counters for prevented damage go with a shield that prevents all of it',
      );
    }
    if (e.perPrevented !== undefined) {
      issue(
        out,
        `${path}.countersPrevented`,
        'name tokens or counters for the prevented damage, not both',
      );
    }
    if (e.to?.kind !== 'target' && e.to?.kind !== 'this' && e.to?.kind !== 'each') {
      issue(
        out,
        `${path}.countersPrevented`,
        'counters are put on a permanent: the recipient is this, a target or each permanent',
      );
    }
  }
  // CR 615.5, 119.9 (Chant of Vitu-Ghazi): "You gain life equal to the damage prevented this way": the controller of the effect gains it as the damage is prevented.
  if (e.gainPrevented !== undefined) {
    if (e.gainPrevented !== true) issue(out, `${path}.gainPrevented`, 'gainPrevented is true');
    if (
      e.perPrevented !== undefined ||
      e.countersPrevented !== undefined ||
      e.reflect !== undefined
    ) {
      issue(out, `${path}.gainPrevented`, 'name one additional effect for the prevented damage');
    }
    if (e.duration !== 'untilEndOfTurn') {
      issue(
        out,
        `${path}.gainPrevented`,
        'the life gained is the effect of a spell or ability that resolves',
      );
    }
  }
  // CR 615.5: "for each 1 damage prevented this way, create a token": a predefined or a described token, made as the damage is prevented (no question can be asked).
  if (e.perPrevented !== undefined) {
    if (e.perPrevented === null || typeof e.perPrevented !== 'object') {
      issue(out, `${path}.perPrevented`, 'perPrevented is { token }');
    } else {
      checkReplacementToken(e.perPrevented.token, `${path}.perPrevented.token`, out);
      if (e.perPrevented.token.kind === 'custom' && e.perPrevented.token.ptAmount !== undefined) {
        issue(
          out,
          `${path}.perPrevented.token.ptAmount`,
          'the token made for prevented damage has a fixed power and toughness',
        );
      }
    }
  }
}
