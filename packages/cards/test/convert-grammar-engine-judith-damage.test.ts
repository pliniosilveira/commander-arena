// Deck support issue 948 (damage group): the parsed text is played through the engine. SYNTHETIC cards (names start with "SYNTHETIC") carry the wording of the real cards of the
// golden corpus with the names replaced by ~ ("Hawkeye, Young Avenger", "Trance Kuja, Fate Defied", "Gandalf, Goblins' Bane"); no real card's text is claimed.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('"plus X, where X is ~\'s power" (CR 614.1a, 120.2b, 120.3)', () => {
  const archer = parsed(
    'SYNTHETIC Parsed Archer',
    'Legendary Creature — Human Archer Hero',
    "Reach\nIf a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, instead it deals that much damage plus X, where X is ~'s power.",
    { manaCost: '{3}{R}', power: '2', toughness: '4' },
  );
  const game = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .seat(0)
      .battlefield('Mountain')
      .hand(BOLT)
      .define(archer)
      .battlefield(archer.name);
    for (let s = 1; s < seats; s++) b = b.seat(s).battlefield(BEARS);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('a Bolt to an opponent deals 3 plus 2, at any seat', () => {
    for (const target of [1, 2] as const) {
      const g = game(3);
      g.act(0).cast(BOLT, { targets: [{ player: target }], pay: true });
      g.passAll();
      g.expect.life(target, 35);
    }
  });

  test('damage to the controller is not increased', () => {
    const g = game(2);
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });
});

describe('"If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead." (CR 614.1a, 120.3, 205.3m)', () => {
  const star = parsed(
    'SYNTHETIC Parsed Star',
    'Legendary Creature — Avatar Wizard',
    'If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead.',
    { power: '4', toughness: '6' },
  );
  const wizard = parsed('SYNTHETIC Parsed Wizard', 'Creature — Human Wizard', '', {
    manaCost: '{1}{U}',
    power: '1',
    toughness: '1',
  });

  test('a Wizard attacking deals double damage; another creature does not', () => {
    const g = scenario()
      .seat(0)
      .define(star)
      .define(wizard)
      .battlefield(star.name, wizard.name, BEARS)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([wizard.name, BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 36);
  });
});

describe('"~ gets +1/+1 until end of turn and deals 1 damage to each opponent" (CR 120.3, 102.2)', () => {
  const gandalf = parsed(
    'SYNTHETIC Parsed Gandalf',
    'Legendary Creature — Avatar Wizard',
    'Whenever you cast a noncreature spell, ~ gets +1/+1 until end of turn and deals 1 damage to each opponent.',
    { manaCost: '{2}{R}', power: '2', toughness: '3' },
  );

  test('a noncreature spell pumps it and every opponent takes 1', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(gandalf)
      .battlefield(gandalf.name, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.pt(gandalf.name, 3, 4);
    g.expect.life(1, 36);
    g.expect.life(2, 39);
    g.expect.life(0, 40);
  });
});

describe('a token with a quoted ability, then "Then if you control four or more Wizards, transform ~." (CR 603.4, 701.27, 608.2c)', () => {
  const FRONT = 'SYNTHETIC Genome Mage';
  const BACK = 'SYNTHETIC Trance Mage';
  const stats = { power: null, toughness: null, loyalty: null, defense: null };
  const card = {
    oracleId: null,
    name: `${FRONT} // ${BACK}`,
    layout: 'transform',
    colorIdentity: ['B', 'R'],
    edhrecRank: null,
    faces: [
      {
        ...stats,
        name: FRONT,
        manaCost: '{2}{B}{R}',
        typeLine: 'Legendary Creature — Human Mutant Wizard',
        oracleText: `At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "Whenever you cast a noncreature spell, this token deals 1 damage to each opponent." Then if you control four or more Wizards, transform ${FRONT}.`,
        power: '3',
        toughness: '4',
        colors: ['B', 'R'],
      },
      {
        ...stats,
        name: BACK,
        manaCost: '',
        typeLine: 'Legendary Creature — Avatar Wizard',
        oracleText:
          'Flare Star — If a Wizard you control would deal damage to a permanent or player, it deals double that damage instead.',
        power: '4',
        toughness: '6',
        colors: ['B', 'R'],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  const mage = result.definition;
  const WIZARD = 'SYNTHETIC Parsed Wizard';
  const wizard = parsed(WIZARD, 'Creature — Human Wizard', '', {
    manaCost: '{1}{U}',
    power: '1',
    toughness: '1',
  });

  test('both faces are supported and valid', () => {
    expect(result.support.unparsed).toEqual([]);
    expect(result.support.status).toBe('supported');
    expect(validateCard(mage)).toEqual([]);
  });

  const endStep = (wizards: number) => {
    const g = scenario()
      .define(mage)
      .define(wizard)
      .seat(0)
      .battlefield(mage.name, { label: 'mage' })
      .battlefield(...Array.from({ length: wizards }, () => WIZARD))
      .seat(1)
      .at('endOfCombat', { active: 0 })
      .build();
    g.advanceTo('end');
    g.passAll();
    return g;
  };

  test('with three other Wizards the new token makes five: it transforms', () => {
    const g = endStep(3);
    expect(g.object('mage').face).toBe(1);
  });

  test('with one other Wizard the token makes three: it stays', () => {
    const g = endStep(1);
    expect(g.object('mage').face).toBe(0);
  });
});
