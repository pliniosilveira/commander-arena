import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wordings of Somnophore, Origin of Iron Man's chapter I and Sand Squid (CR 611.2b: the duration "for as long as"; CR 502.3: the untap step).
describe('"doesn\'t untap ... for as long as ~ remains ..."', () => {
  it('reads the battlefield duration after "That creature" (Somnophore)', () => {
    const card = parsed(
      'Somnophore',
      'Creature — Nightmare',
      "Flying\nWhenever Somnophore deals damage to a player, tap target creature that player controls. That creature doesn't untap during its controller's untap step for as long as Somnophore remains on the battlefield.",
      { manaCost: '{2}{U}', power: '2', toughness: '2' },
    );
    const text = JSON.stringify(card);
    expect(text).toContain('"doesntUntap"');
    expect(text).toContain('"forAsLongAsThisRemains"');
  });
  it('reads the tapped duration with the pronoun "It"', () => {
    const card = parsed(
      'SYNTHETIC Squid',
      'Creature — Squid',
      "When SYNTHETIC Squid enters, tap target creature. It doesn't untap during its controller's untap step for as long as SYNTHETIC Squid remains tapped.",
      { manaCost: '{2}{U}', power: '2', toughness: '2' },
    );
    expect(JSON.stringify(card)).toContain('"forAsLongAsThisRemainsTapped"');
  });
  it('reads the control duration with "It"', () => {
    const card = parsed(
      'SYNTHETIC Blocker',
      'Creature — Human',
      "When SYNTHETIC Blocker enters, tap up to one target creature. It doesn't untap during its controller's untap step for as long as you control SYNTHETIC Blocker.",
      { manaCost: '{1}{W}', power: '1', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"forAsLongAsYouControlThis"');
  });
});

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const SQUID = parsed(
  'SYNTHETIC Squid',
  'Creature — Squid',
  "{T}: Tap target creature. It doesn't untap during its controller's untap step for as long as SYNTHETIC Squid remains tapped.",
  { power: '1', toughness: '1' },
);
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });

describe('the tapped duration in play (CR 611.2b)', () => {
  test('the target stays tapped while the source stays tapped, and untaps once it untaps', () => {
    const g = scenario({ seats: 2 })
      .define(SQUID)
      .define(BEAR)
      .seat(0)
      .battlefield('SYNTHETIC Squid')
      .library(...FILLER)
      .seat(1)
      .battlefield('SYNTHETIC Bear')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate('SYNTHETIC Squid', { pay: true, targets: ['SYNTHETIC Bear'] });
    g.passAll();
    g.expect.tapped('SYNTHETIC Bear', true);
    // Seat 1's untap step: the Squid is still tapped, so the Bear stays tapped.
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.tapped('SYNTHETIC Bear', true);
    // Seat 0's untap step untaps the Squid; the effect ends, so the Bear untaps in seat 1's next untap step.
    g.advanceTo('precombatMain', { turn: 6 });
    g.expect.tapped('SYNTHETIC Bear', false);
  });
});
