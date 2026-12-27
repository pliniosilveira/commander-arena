/**
 * Triggered abilities that read the object whose event caused them (`triggerSubject`): Ward counts
 * the spell or ability that targeted its permanent, a copying trigger the permanent that entered, and
 * Evolve's intervening "if" the creature that entered (D-120). Only those abilities carry the subject on
 * the stack (`StackData.triggerSubject`) and take it into the identity of their triggers
 * (rules/trigger-stack.ts), so every other triggered ability looks and behaves exactly as before.
 */
import type { Ability } from '../ast/types';

/** Whether the triggered ability's effect names the `triggerSubject` object reference. */
export function readsTriggerSubject(ability: Ability): boolean {
  if (ability.kind !== 'triggered') return false;
  // Riku of Many Paths (CR 700.2): the most modes is read from the spell that triggered the ability.
  if (ability.chooseModes?.maxTriggerSpellModes === true) return true;
  // A modal ability keeps its effects in the modes (D-114).
  // CR 603.3d: so does a target filter that reads the triggering object ("with mana value less than or equal to that spell's mana value").
  const effects = JSON.stringify([ability.effect, ability.modes ?? [], ability.targets ?? []]);
  if (effects.includes('"triggerSubject"') || effects.includes('"triggerCard"')) return true;
  // CR 120.2, 603.2 (Ghyrson Starn): "that permanent or player" is the permanent the damage went to, when it went to one.
  if (effects.includes('"triggerDamagedRecipient"')) return true;
  // CR 508.5, 603.3d (Elite Scaleguard): "tap target creature defending player controls" of a creature that is not this one attacking reads the player that creature attacks,
  // as the targets are chosen and again as the ability resolves.
  if (effects.includes('"defendingPlayer"')) return true;
  // CR 702.60a (Ripple): "with the same name as that spell" reads the name of the spell that was cast as the ability resolves.
  if (effects.includes('"sameNameAsSubject"')) return true;
  // CR 400.7, 603.10a (Puca's Covenant): "another target permanent card" leaves out the card the permanent that died became, read as the targets are chosen and checked again.
  if (effects.includes('"notTriggerCard"') || effects.includes('"otherThanTriggerSubject"'))
    return true;
  // CR 110.4 (Cloudstone Curio): "that shares a permanent type with it" reads the permanent that entered as the ability resolves.
  if (effects.includes('"sharesPermanentTypeWith"')) return true;
  // CR 603.10a, 608.2h (Auntie Ool): "draw a card if you control that creature" reads the permanent the trigger is about, as the ability resolves.
  if (
    effects.includes('"subjectControlledByYou"') ||
    effects.includes('"subjectHadToAttack"') ||
    effects.includes('"subjectEnlisted"') ||
    effects.includes('"subjectMatches"') ||
    effects.includes('"subjectStat"') ||
    // Selvala: "if its power is greater than each other creature's power" reads the creature that entered as the ability resolves.
    effects.includes('"subjectGreaterThanEach"') ||
    // Shelinda: "if its power is less than ~'s power" reads the creature that entered as the ability resolves.
    effects.includes('"subjectPowerLessThanThis"')
  )
    return true;
  // CR 509.1h, 702.23b (Rampage): "for each creature blocking it" counts the blockers of the attacker the trigger is about, as the ability resolves.
  if (effects.includes('"blockersOfTriggerSubject"')) return true;
  // D-654 (CR 603.10a): "for each Aura you controlled that was attached to it" reads the Auras of the creature the trigger is about, from its last-known information.
  if (effects.includes('"aurasAttachedToTriggerSubject"')) return true;
  // CR 614.1c, 122.6 (Yuna, Grand Summoner): "that creature enters with two additional +1/+1 counters" is about the spell that was cast.
  if (effects.includes('"spellEntersWithCounters"')) return true;
  // CR 107.3, 113.7a (Quandrix Unlimited group E): "put X +1/+1 counters" of a cast trigger reads the X of the spell that was cast, as the ability resolves.
  if (effects.includes('"triggerSpellX"')) return true;
  // CR 601.2h, 608.2c: "If five or more mana was spent to cast that spell, ... instead" is a condition of the effect, read as the effect resolves from the spell that
  // caused the trigger, so the subject stays on the stack as it does for the intervening "if" below.
  if (effects.includes('"manaSpentAtLeast"') || effects.includes('"manaSpentFromSubtype"')) {
    return true;
  }
  // D-196: the Ring's sacrifice at end of combat is about the creature that blocked the Ring-bearer.
  if (ability.effect.kind === 'delayedSacrifice' && ability.effect.of !== 'this') return true;
  // CR 702.100a (D-120): the intervening "if" of Evolve compares the creature that entered with the source,
  // as it triggers and again as the ability resolves, so the subject stays on the stack.
  // CR 601.2h, 603.4 (D-206): the intervening "if" of Sahagin reads the mana spent on the spell that caused the trigger, again as the ability resolves.
  const condition = JSON.stringify(ability.interveningIf ?? null);
  // D-229: the intervening "if" of Archaeomancer's Map reads the controller of the land that entered, again as the ability resolves.
  return (
    condition.includes('"subjectGreaterPt"') ||
    // Massacre Girl: the toughness the creature that died had, read again as the ability resolves.
    condition.includes('"subjectStat"') ||
    condition.includes('"subjectControlledByYou"') ||
    condition.includes('"subjectHadToAttack"') ||
    // Aradesh, the Founder: the creature that attacked enlisted a creature this combat, read again as the ability resolves.
    condition.includes('"subjectEnlisted"') ||
    // Endless Evil: the type the creature that died had, read again as the ability resolves.
    condition.includes('"subjectMatches"') ||
    // Guardian Project: the name of the creature that entered, read again as the ability resolves.
    condition.includes('"subjectSharesNameWith"') ||
    // Galadriel group 1: the creature the Ring tempted its controller to choose, read again as the ability resolves.
    condition.includes('"ringBearerChosen"') ||
    condition.includes('"manaSpentAtLeast"') ||
    condition.includes('"manaSpentLessThanManaValue"') ||
    condition.includes('"manaSpentMoreThanSourcePower"') ||
    condition.includes('"manaSpentFromSubtype"') ||
    condition.includes('"subjectControllerHasMore"')
  );
}

/** Whether the triggered ability reads `triggerPlayer` ("that player", D-133). */
export function readsTriggerPlayer(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    // The intervening "if" `triggerPlayerHasMore` reads the player as the ability triggers and again as it resolves, so the player stays on the stack.
    (JSON.stringify([ability.effect, ability.modes ?? [], ability.targets ?? []]).includes(
      '"triggerPlayer"',
    ) ||
      // CR 608.2c (Battle Angels of Tyr): "that player has more cards in hand than each other player" is read from the player of the event.
      JSON.stringify(ability.effect).includes('"triggerPlayerHasMost"') ||
      // CR 120.2, 603.2 (Ghyrson Starn): "that permanent or player" is the player the damage went to, when it went to one.
      JSON.stringify(ability.effect).includes('"triggerDamagedRecipient"') ||
      // Issue 159: "each opponent attacking that player" reads the player the trigger is about.
      JSON.stringify(ability.effect).includes('"opponentsAttackingTriggerPlayer"') ||
      // Issue 506 (U.S.S. Prometheus): "each other opponent" leaves out the player the event is about, so the player must stay on the stack object.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"eachOtherOpponent"') ||
      // Sower of Discord: "the other chosen player" is the chosen player the event is not about, so the player must stay on the stack object.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes(
        '"otherEnteredChosenPlayer"',
      ) ||
      // The Lord of Pain: "another target player" leaves out the player the event is about, so the player must stay on the stack object.
      JSON.stringify(ability.targets ?? []).includes('"otherThanTriggerPlayer"') ||
      JSON.stringify(ability.targets ?? []).includes('"opponentOfTriggerPlayer"') ||
      JSON.stringify(ability.interveningIf ?? null).includes('"triggerPlayerHasMore"') ||
      JSON.stringify(ability.interveningIf ?? null).includes('"triggerPlayerTurn"') ||
      JSON.stringify(ability.interveningIf ?? null).includes(
        '"triggerPlayerAttackedYouLastTurn"',
      ) ||
      // CR 603.4 (Ghirapur Orrery): "if that player has no cards in hand" is read again as the ability resolves.
      JSON.stringify(ability.interveningIf ?? null).includes('"triggerPlayerStat"') ||
      // CR 603.4 (Turf War): "if that player controls one or more lands with contested counters on them" is read again as the ability resolves.
      JSON.stringify(ability.interveningIf ?? null).includes('"triggerPlayerControlsAtLeast"'))
  );
}

/** Whether the triggered ability reads `triggerDamage` ("that much", D-133). */
export function readsTriggerDamage(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    (JSON.stringify([ability.effect, ability.modes ?? [], ability.targets ?? []]).includes(
      '"triggerDamage"',
    ) ||
      // CR 107.3f, 603.12 (Halo Forager): "with mana value X" in a target slot of the reflexive ability of "you may pay {X}" reads the number paid.
      JSON.stringify(ability.targets ?? []).includes('"manaValueTriggerAmount"') ||
      // Issue 81 (Shark Typhoon): the X of the cycling cost travels with the trigger as the number of its event.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"triggerCycleX"') ||
      // CR 706.2 (Mr. House): the die's result travels with the trigger for "if you rolled 6 or higher".
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"rolledAtLeast"') ||
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"triggerAttackerCount"') ||
      // CR 603.2c (Malcolm): the opponents dealt damage travel with the trigger as the number of its event.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes(
        '"triggerDamagedPlayerCount"',
      ) ||
      // C.A.M.P. (CR 106.12): the colors of the mana the land made travel with the trigger.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes(
        '"sharesColorWithTriggerMana"',
      ))
  );
}

/** Whether the triggered ability reads the opponents its damage batch dealt damage to (`triggerDamagedPlayers`, CR 603.2c). */
export function readsTriggerDamaged(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    JSON.stringify([ability.effect, ability.modes ?? []]).includes('"triggerDamagedPlayers"')
  );
}

/** Whether the triggered ability reads the creature its combat damage was dealt to: its excess damage (`damagedExcessThisTurn`, CR 120.10) or the creature itself (`triggerDamagedObject`). */
export function readsTriggerDamagedObject(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    JSON.stringify([ability.effect, ability.modes ?? [], ability.interveningIf ?? null]).match(
      /"damaged(Excess|DealtExcess)ThisTurn"|"triggerDamagedObject"/,
    ) !== null
  );
}

/** Whether the triggered ability reads the creatures its attack event declared (`attackersGreatestPower`, CR 508.1). */
export function readsTriggerAttackers(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    (JSON.stringify([ability.effect, ability.modes ?? [], ability.targets ?? []]).includes(
      '"attackersGreatestPower"',
    ) ||
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"attackersTotalPower"') ||
      // Champions from Beyond: "those creatures" of the attack event.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"triggerAttackers"'))
  );
}

/** Whether the triggered ability reads whom its attack event was declared at (`attackersAttackedYou`, D-149). */
export function readsTriggerAttacked(ability: Ability): boolean {
  return (
    ability.kind === 'triggered' &&
    (JSON.stringify([ability.effect, ability.modes ?? [], ability.interveningIf ?? null]).includes(
      '"attackersAttackedYou"',
    ) ||
      // D-648: "that opponent", the player the declaration attacked: kept with the trigger as it goes on the stack.
      JSON.stringify([ability.effect, ability.modes ?? [], ability.interveningIf ?? null]).includes(
        '"triggerAttackedPlayer"',
      ) ||
      // CR 508.6, 603.2c (Zurzoth): "those players", the players the counted creatures attack.
      JSON.stringify([ability.effect, ability.modes ?? []]).includes('"triggerAttackedPlayers"') ||
      // CR 508.6 (Echoing Assault): a target filter "attacking that player" reads the player the declaration attacked, as the targets are chosen and again as the ability resolves.
      JSON.stringify([ability.effect, ability.modes ?? [], ability.targets ?? []]).includes(
        '"triggerAttacked"',
      ) ||
      // CR 508.6 (Karazikar, the Eye Tyrant): a target "that player controls" of an attack at one player reads that player (`controller: 'triggerAttackedPlayer'`).
      JSON.stringify(ability.targets ?? []).includes('"triggerAttackedPlayer"') ||
      // D-643: the intervening "if" reads whom each creature attacked, as the ability triggers and again as it resolves.
      JSON.stringify(ability.interveningIf ?? null).includes('"attackersAtYouAtLeast"') ||
      // D-648: the intervening "if" reads the player attacked, as the ability triggers and again as it resolves.
      JSON.stringify(ability.interveningIf ?? null).includes(
        '"attackedHasMoreLifeThanOtherOpponent"',
      ) ||
      // CR 603.4 (Sword Coast Sailor): the intervening "if" reads the player attacked, as the ability triggers and again as it resolves.
      JSON.stringify(ability.interveningIf ?? null).includes(
        '"noOpponentHasMoreLifeThanAttacked"',
      ) ||
      // CR 508.1b (Norn's Decree): the intervening "if" reads the players the declaration attacked.
      JSON.stringify(ability.interveningIf ?? null).includes('"attackedPlayerPoisoned"') ||
      // CR 725.1, 603.4 (M'Baku): the intervening "if" reads the player attacked, as the ability triggers and again as it resolves.
      JSON.stringify(ability.interveningIf ?? null).includes('"attackedPlayerHasDesignation"'))
  );
}
