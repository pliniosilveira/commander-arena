// "Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library. If that creature is a
// Demon, it deals damage equal to its power to each opponent." (Aspiring Champion, The Ruinous Powers deck: the sentences after the sacrifice), read by
// `effect.reveal-until-shuffle-rest` and run through applyAction with three seats. Pins: CR 701.20 (reveal), CR 701.24 (shuffle), CR 120.3 (the creature is the source of the
// damage), CR 608.2c and 113.7a ("that creature" is the card put). The cards are SYNTHETIC (named so) with the real Oracle sentences.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Reveal cards from the top of your library until you reveal a creature card. Put that card onto the battlefield, then shuffle the rest into your library. If that creature is a Demon, it deals damage equal to its power to each opponent.';
const SPELL = parsed('SYNTHETIC Ruinous Ascension', 'Sorcery', TEXT, { manaCost: '{B}' });
const DEMON = parsed('SYNTHETIC Brute Demon', 'Creature — Demon', '', {
  manaCost: '{4}{B}',
  power: '5',
  toughness: '5',
});
const ELF = parsed('SYNTHETIC Brute Elf', 'Creature — Elf', '', {
  manaCost: '{2}{G}',
  power: '3',
  toughness: '3',
});

describe('the lowering', () => {
  test('reveals until a creature card, puts it onto the battlefield and shuffles, then the Demon bites each opponent', () => {
    const effect = SPELL.faces[0]?.spell?.effect;
    expect(effect?.kind).toBe('sequence');
    const kinds = effect?.kind === 'sequence' ? effect.effects.map((e) => e.kind) : [];
    expect(kinds.slice(0, 2)).toEqual(['revealUntil', 'shuffle']);
    expect(JSON.stringify(effect)).toContain('"from":{"kind":"moved"}');
  });
});

describe('Ruinous Ascension style reveal (CR 701.20, 701.24, 120.3)', () => {
  test('a Demon put onto the battlefield deals damage equal to its power to each opponent', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .define(DEMON)
      .seat(0)
      .hand(SPELL.name)
      .pool('B')
      .library('Forest', DEMON.name, 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.zone(DEMON.name, 'battlefield', { seat: 0 });
    g.expect.life(0, 40);
    g.expect.life(1, 35);
    g.expect.life(2, 35);
    g.expect.invariants();
  });

  test('a creature that is not a Demon enters and deals no damage', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .define(ELF)
      .seat(0)
      .hand(SPELL.name)
      .pool('B')
      .library('Forest', ELF.name, 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.zone(ELF.name, 'battlefield', { seat: 0 });
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('the cards revealed before the creature are shuffled back into the library, not lost', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .define(ELF)
      .seat(0)
      .hand(SPELL.name)
      .pool('B')
      .library('Forest', 'Island', ELF.name, 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    for (const name of ['Forest', 'Island', 'Swamp']) {
      g.expect.zone(name, 'library', { seat: 0 });
    }
    g.expect.invariants();
  });
});
