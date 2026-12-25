import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "you may have target creature get -1/-1 until end of turn" (Fourth Bridge Prowler, Battle-Rattle Shaman): the controller chooses whether the target gets the change (CR 603.5, 611.2a, 613.4c, 115.1).
describe('reads the wordings', () => {
  it.each([
    'When this creature enters, you may have target creature get -1/-1 until end of turn.',
    'Whenever you cast an enchantment spell, you may have target creature get -2/-2 until end of turn.',
    'At the beginning of combat on your turn, you may have target creature get +2/+0 until end of turn.',
    'Whenever you cast a Treefolk spell, you may have target creature get +3/-3 until end of turn.',
    'At the beginning of combat on your turn, you may have target Vampire get +2/+0 until end of turn.',
    'When this creature dies, you may have target creature get -2/-2 until end of turn.',
  ])('%s', (text) => {
    const card = parsed('SYNTHETIC Wizard', 'Creature — Wizard', text, {
      manaCost: '{2}{B}',
      power: '1',
      toughness: '1',
    });
    const json = JSON.stringify(card);
    expect(json).toContain('"modifyPt"');
    expect(json).toContain('"optional":true');
  });
  it('reads the change', () => {
    const json = JSON.stringify(
      parsed(
        'SYNTHETIC Wizard',
        'Creature — Wizard',
        'Whenever you cast a Treefolk spell, you may have target creature get +3/-3 until end of turn.',
        { manaCost: '{2}{B}', power: '1', toughness: '1' },
      ),
    );
    expect(json).toContain('"power":3');
    expect(json).toContain('"toughness":-3');
  });
});

const PROWLER = parsed(
  'SYNTHETIC Prowler',
  'Creature — Human Rogue',
  'When this creature enters, you may have target creature get -1/-1 until end of turn.',
  { manaCost: '{B}', power: '1', toughness: '1' },
);
const VICTIM = parsed('SYNTHETIC Victim', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '3',
  toughness: '3',
});
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = () =>
  scenario()
    .define(PROWLER)
    .define(VICTIM)
    .seat(0)
    .hand(PROWLER.name)
    .battlefield('Swamp')
    .library(...FILLER)
    .seat(1)
    .battlefield(VICTIM.name)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the controller chooses', () => {
  test('accepting gives the target the change until end of turn', () => {
    const g = game();
    g.act(0).cast(PROWLER.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(VICTIM.name);
    g.passAll();
    g.act(0).accept();
    g.expect.pt(VICTIM.name, 2, 2);
    g.advanceTo('cleanup');
    g.expect.pt(VICTIM.name, 3, 3);
  });
  test('declining leaves it alone', () => {
    const g = game();
    g.act(0).cast(PROWLER.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(VICTIM.name);
    g.passAll();
    g.act(0).decline();
    g.expect.pt(VICTIM.name, 3, 3);
  });
});
