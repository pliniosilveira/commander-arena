/**
 * Isengard Unleashed (CR 611.2a, 614.1a): "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead."
 * says "instead", which would read as a replacement effect of a permanent. With "this turn" it is the effect of a spell (`effect.damage-multiplier-this-turn`), alone or after
 * "Damage can't be prevented this turn."
 */
export const DAMAGE_MULTIPLIER_SPELL =
  /^(?:damage can['’]t be prevented this turn\. )?if a source you control would deal damage (?:this turn to an opponent or a permanent an opponent controls|to an opponent or a permanent an opponent controls this turn), it deals (?:double|triple) that damage instead\.$/i;
