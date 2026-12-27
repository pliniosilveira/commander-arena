/**
 * Checks of the damage redirection slice (D-192): the replacement `redirectDamage` ("All damage that would be dealt to you and other
 * permanents you control is dealt to this creature instead", CR 614.9) and the static `keepsDamage` ("Damage isn't removed from this creature
 * during cleanup steps", CR 514.2). `validate.ts` calls into this file for the kinds it does not know itself.
 */
import type { CardFace } from '../cards/definition';
import type { Replacement, StaticEffect } from './types';
import { isCount, isOneOf, kindOf } from './validate-base';
import { type AstIssue, checkFilter, filterSome, issue } from './validate-parts';

/** "If a red source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead" (CR 614.1a). */
function checkDamageBonus(
  r: Extract<Replacement, { kind: 'damageBonus' | 'damageDouble' | 'damageMill' }>,
  path: string,
  out: AstIssue[],
): void {
  if (
    r.kind === 'damageBonus' &&
    !(
      typeof r.amount === 'object' &&
      r.amount !== null &&
      (r.amount.kind === 'thisPower' ||
        r.amount.kind === 'atLeastThisPower' ||
        (r.amount.kind === 'thisCounters' && r.amount.counter !== ''))
    ) &&
    (!isCount(r.amount) || r.amount < 1)
  ) {
    issue(
      out,
      `${path}.amount`,
      'the extra damage is a positive whole number, { kind: "thisPower" }, { kind: "atLeastThisPower" } or { kind: "thisCounters", counter }',
    );
  }
  if (r.sources === null || typeof r.sources !== 'object') {
    issue(out, `${path}.sources`, 'sources is a filter of the sources of the damage');
    return;
  }
  if (r.kind === 'damageBonus') {
    for (const flag of ['noncombatOnly', 'opponentPlayersOnly', 'anyRecipient'] as const) {
      if (r[flag] !== undefined && r[flag] !== true) {
        issue(out, `${path}.${flag}`, `${flag} must be true when present`);
      }
    }
    // CR 102.2, 614.1a: "to an opponent" and "to a permanent or player" name different recipients; one rules out the other.
    if (r.anyRecipient === true && r.opponentPlayersOnly === true) {
      issue(
        out,
        `${path}.anyRecipient`,
        'anyRecipient cannot be combined with opponentPlayersOnly',
      );
    }
  }
  // CR 120.2b (Solphim, Mayhem Dominus): only noncombat damage; CR 614.1a (Fiery Emancipation): triple instead of double.
  if (r.kind === 'damageDouble') {
    if (r.noncombatOnly !== undefined && r.noncombatOnly !== true) {
      issue(out, `${path}.noncombatOnly`, 'noncombatOnly must be true when present');
    }
    if (r.factor !== undefined && r.factor !== 3) {
      issue(out, `${path}.factor`, 'factor is 3 (triple) when present; double is the default');
    }
  }
  // CR 614.1a, 120.3 (Undead Alchemist): the damage a source of the controller would deal to a player is replaced by milling.
  if (r.kind === 'damageMill' && r.combatOnly !== undefined && r.combatOnly !== true) {
    issue(out, `${path}.combatOnly`, 'combatOnly must be true when present');
  }
  if (r.kind === 'damageMill' && r.itself !== undefined && r.itself !== true) {
    issue(out, `${path}.itself`, 'itself must be true when present');
  }
  if (r.kind === 'damageMill' && r.counters !== undefined && r.counters !== '+1/+1') {
    issue(out, `${path}.counters`, 'counters is "+1/+1" when present');
  }
  checkFilter(r.sources, `${path}.sources`, out);
  if (r.kind === 'damageDouble' && r.recipients !== undefined) {
    if (
      !isOneOf(r.recipients, [
        'opponents',
        'opponentPlayers',
        'chosenPlayer',
        'betweenChosenPlayers',
      ])
    ) {
      issue(out, `${path}.recipients`, `unknown recipients ${JSON.stringify(r.recipients)}`);
    }
    // Twinflame Tyrant, Solphim (CR 614.1a, 102.2): "a source you control ... to an opponent or a permanent an opponent controls": the controller's own sources, or any source.
    const opponentSide = r.recipients === 'opponents' || r.recipients === 'opponentPlayers';
    if (r.sources.controller !== undefined && !(opponentSide && r.sources.controller === 'you')) {
      issue(
        out,
        `${path}.sources.controller`,
        opponentSide
          ? 'with recipients of the opponents the source is any source or one the controller controls ("you")'
          : 'with recipients of chosen players the source is any source: no controller',
      );
    }
  } else if (r.kind === 'damageDouble' && r.sources.controller === undefined) {
    // "If a source would deal damage to a permanent or player, it deals double that damage ... instead" (Dictate of the Twin Gods, CR 614.1a, 120.3): any source, whoever
    // controls it, to any recipient. A filter of a color or type without a controller is read the same way (`damageSourceMatches` with no controller test).
  } else if (r.sources.controller !== 'you') {
    issue(
      out,
      `${path}.sources.controller`,
      'the sources are the controller\'s own: controller must be "you"',
    );
  }
  if (
    filterSome(
      r.sources,
      (f) =>
        // CR 109.2: "a creature you control" doubles the damage of permanents only (`damageDouble` with `zone: 'battlefield'` at the top of the filter).
        (f.zone !== undefined &&
          !(r.kind === 'damageDouble' && f === r.sources && f.zone === 'battlefield')) ||
        f.owner !== undefined ||
        f.stackKind !== undefined ||
        f.manaValueX !== undefined ||
        f.powerX !== undefined ||
        f.powerAtMostX !== undefined ||
        f.controllerDealtDamageBySource !== undefined ||
        f.controllerDealtCombatDamageByAtLeast !== undefined ||
        f.putFromBattlefieldThisTurn !== undefined ||
        f.putIntoGraveyardThisTurn !== undefined ||
        f.discardedOrFromLibraryThisTurn !== undefined ||
        f.putFromLibraryThisTurn !== undefined ||
        f.milledThisTurn !== undefined ||
        f.drawnThisTurn !== undefined ||
        f.enteredThisTurn !== undefined ||
        f.notEnteredThisTurn !== undefined ||
        f.dealtDamageThisTurn !== undefined ||
        f.dealtDamageBySourceThisTurn !== undefined ||
        f.dealtDamageThisTurnBy !== undefined ||
        f.turnedFaceUpThisTurn !== undefined ||
        f.attackedThisTurn !== undefined ||
        f.notAttackedThisTurn !== undefined ||
        f.dealtDamageToYouThisTurn !== undefined,
    )
  ) {
    issue(
      out,
      `${path}.sources`,
      'the sources are read as the damage would be dealt: no zone (but the battlefield, for a doubling), owner, stackKind, X or "this turn" reading',
    );
  }
}

/** The replacement kinds D-192 and `damageBonus` add. True when `r` is one of them (it was checked here). */
export function checkRedirectReplacement(r: Replacement, path: string, out: AstIssue[]): boolean {
  if (r?.kind === 'damageBonus' || r?.kind === 'damageDouble' || r?.kind === 'damageMill') {
    checkDamageBonus(r, path, out);
    return true;
  }
  if (r?.kind !== 'redirectDamage') return false;
  if (typeof r.you !== 'boolean') issue(out, `${path}.you`, 'you is true or false');
  if (r.to === 'sourceController') {
    // Harsh Judgment (CR 614.9, 120.3): damage some sources would deal to the controller is dealt to the controller of the source.
    if (r.you !== true || r.permanents !== undefined) {
      issue(
        out,
        path,
        'a redirection to the controller of the source covers "you" alone: you true, no permanents',
      );
    }
    if (r.sources === null || typeof r.sources !== 'object') {
      issue(
        out,
        `${path}.sources`,
        'sourceController needs the filter of the sources it redirects',
      );
      return true;
    }
    checkFilter(r.sources, `${path}.sources`, out);
    if (
      filterSome(
        r.sources,
        (f) =>
          f.owner !== undefined ||
          f.controller !== undefined ||
          f.manaValueX !== undefined ||
          f.powerX !== undefined ||
          f.powerAtMostX !== undefined,
      )
    ) {
      issue(
        out,
        `${path}.sources`,
        'the sources of a redirection to their controller name no owner, controller or X',
      );
    }
    return true;
  }
  if (r.sources !== undefined) {
    issue(out, `${path}.sources`, 'sources goes only with to: "sourceController"');
  }
  if (r.to !== undefined) {
    if (r.to !== 'attached')
      issue(out, `${path}.to`, `unknown destination ${JSON.stringify(r.to)}`);
    if (r.you !== true || r.permanents !== undefined) {
      issue(
        out,
        path,
        'a redirection to the attached permanent covers "you" alone: you true, no permanents',
      );
    }
    return true;
  }
  if (r.permanents === undefined) {
    if (r.you !== true) {
      issue(out, path, 'a redirection names at least one recipient: "you" or permanents');
    }
    return true;
  }
  checkFilter(r.permanents, `${path}.permanents`, out);
  if (r.permanents.controller !== 'you') {
    // The creature that gets the damage must be controlled by the player who chooses the order (CR 616.1): the recipients are the
    // controller's own, so redirecting to a creature controlled by another player does not arise.
    issue(
      out,
      `${path}.permanents.controller`,
      'the permanents a redirection covers are the controller\'s own: controller must be "you"',
    );
  }
  if (
    filterSome(
      r.permanents,
      (f) =>
        f.zone !== undefined ||
        f.owner !== undefined ||
        f.stackKind !== undefined ||
        f.manaValueX !== undefined ||
        f.powerX !== undefined ||
        f.powerAtMostX !== undefined ||
        f.controllerDealtDamageBySource !== undefined ||
        f.controllerDealtCombatDamageByAtLeast !== undefined ||
        f.putFromBattlefieldThisTurn !== undefined ||
        f.putIntoGraveyardThisTurn !== undefined ||
        f.discardedOrFromLibraryThisTurn !== undefined ||
        f.putFromLibraryThisTurn !== undefined ||
        f.milledThisTurn !== undefined ||
        f.drawnThisTurn !== undefined ||
        f.enteredThisTurn !== undefined ||
        f.notEnteredThisTurn !== undefined ||
        f.dealtDamageThisTurn !== undefined ||
        f.dealtDamageBySourceThisTurn !== undefined ||
        f.dealtDamageThisTurnBy !== undefined ||
        f.turnedFaceUpThisTurn !== undefined ||
        f.attackedThisTurn !== undefined ||
        f.notAttackedThisTurn !== undefined ||
        f.dealtDamageToYouThisTurn !== undefined,
    )
  ) {
    issue(
      out,
      `${path}.permanents`,
      'the recipients are permanents on the battlefield: no zone, owner, stackKind, X or "this turn" reading',
    );
  }
  return true;
}

/** The static kinds D-192 (`keepsDamage`) and Skullbriar (`keepsCounters`) add, both about the permanent itself. True when `s` is one of them (it was checked here). */
export function checkRedirectStatic(s: StaticEffect, path: string, out: AstIssue[]): boolean {
  if (s?.kind !== 'keepsDamage' && s?.kind !== 'keepsCounters') return false;
  if (kindOf(s.subject) !== 'this') {
    issue(out, `${path}.subject`, `${s.kind} is about the permanent itself ("this")`);
  }
  return true;
}

/** What a face with a redirection must be (CR 614.9: damage is redirected to a creature, planeswalker or battle; the engine redirects to a creature). */
export function redirectFaceIssues(face: CardFace, path: string, out: AstIssue[]): void {
  face.abilities.forEach((a, i) => {
    if (a?.kind === 'replacement' && a.replacement?.kind === 'redirectDamage') {
      if (a.replacement.to === 'attached') {
        if (!face.subtypes.includes('Aura')) {
          issue(
            out,
            `${path}.abilities[${i}].replacement`,
            'a redirection to the attached permanent is the ability of an Aura (CR 303.4)',
          );
        }
        return;
      }
      // Harsh Judgment (CR 614.9): the damage goes to a player, so any permanent may have it.
      if (a.replacement.to === 'sourceController') return;
      if (face.types.includes('creature')) return;
      issue(
        out,
        `${path}.abilities[${i}].replacement`,
        'a redirection deals the damage to the permanent with it: only a creature face is run (CR 614.9)',
      );
    }
  });
}
