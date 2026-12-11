// "Whenever you cast an instant or sorcery spell, that spell gains deathtouch and lifelink." (CR 613.1f, 702.2, 702.15, 400.7): a keyword given to the spell on the stack is read from
// the abilities the spell has when it deals damage (CR 120.3: damage is dealt by the spell, a source with deathtouch and lifelink). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const BOOSTER = 'SYNTHETIC Spell Booster';
const BOLT = 'Lightning Bolt';
const SPIDER = 'Giant Spider'; // 2/4

const game = () =>
  scenario()
    .seat(0)
    .hand(BOLT, 'Murder')
    .battlefield(BOOSTER, 'Mountain', 'Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .battlefield(SPIDER, { label: 'spider' })
    .build();

test('the card is valid', () => {
  expect(validateCard(syntheticCard(BOOSTER))).toEqual([]);
});

describe('the spell gains the keywords as the trigger resolves', () => {
  test('a Lightning Bolt for 3 at a 2/4 kills it through deathtouch and gains 3 life through lifelink', () => {
    const g = game();
    g.act(0).cast(BOLT).targets(['spider']).pay();
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('without the creature the same spell does neither', () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(1)
      .battlefield(SPIDER, { label: 'spider' })
      .build();
    g.act(0).cast(BOLT).targets(['spider']).pay();
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.life(0, 40);
  });

  test('damage to a player gains life too', () => {
    const g = game();
    g.act(0)
      .cast(BOLT)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.life(1, 37);
    g.expect.invariants();
  });
});
