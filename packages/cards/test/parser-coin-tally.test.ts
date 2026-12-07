// The coin-counting wordings (Ral Zarek, Squee's Revenge; CR 705.2, 500.7): read through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read } from './parser-p5-helpers';

describe('coin counts', () => {
  test('flip several coins and read the tally', () => {
    expect(
      read('Flip five coins. If you win all the flips, draw a card.', 'instant').unparsed,
    ).toEqual([]);
    expect(read('Flip five coins. Draw two cards for each flip.', 'instant').unparsed).toEqual([]);
  });

  test('a chosen number bounds the flips', () => {
    expect(
      read(
        'Choose a number. Flip a coin that many times or until you lose a flip, whichever comes first. If you win all the flips, draw two cards for each flip.',
        'instant',
      ).unparsed,
    ).toEqual([]);
  });

  test('the tally is refused before any flip', () => {
    expect(
      read('If you win all the flips, draw a card.', 'instant').unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('Yusri wordings', () => {
  const YUSRI =
    'Whenever ~ attacks, choose a number between 1 and 5. Flip that many coins. For each flip you win, draw a card. For each flip you lose, ~ deals 2 damage to you. If you won five flips this way, you may cast spells from your hand this turn without paying their mana costs.';

  test('the whole ability is read', () => {
    expect(read(YUSRI, 'creature').unparsed).toEqual([]);
  });

  test('the tally sentences are refused before any flip', () => {
    expect(read('For each flip you win, draw a card.', 'instant').unparsed.length).toBeGreaterThan(
      0,
    );
    expect(
      read('If you won five flips this way, you gain 1 life.', 'instant').unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('one token for each flip won', () => {
  test('Mirror March is read whole', () => {
    expect(
      read(
        "Whenever a nontoken creature you control enters, flip a coin until you lose a flip. For each flip you won, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.",
        'enchantment',
      ).unparsed,
    ).toEqual([]);
  });

  test('the count is refused before any flip', () => {
    expect(
      read(
        "Whenever a nontoken creature you control enters, for each flip you won, create a token that's a copy of that creature.",
        'enchantment',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('flip until you lose or choose to stop', () => {
  const GAMBIT =
    'Flip a coin until you lose a flip or choose to stop flipping. If you lose a flip, ~ has no effect. If you win one or more flips, ~ deals 3 damage to target creature. If you win two or more flips, ~ deals 6 damage to each opponent. If you win three or more flips, draw nine cards and untap all lands you control.';

  test('Fiery Gambit is read whole', () => {
    expect(read(GAMBIT, 'sorcery').unparsed).toEqual([]);
  });

  test('"has no effect" with no flip before it is refused', () => {
    expect(read('If you lose a flip, ~ has no effect.', 'sorcery').unparsed.length).toBeGreaterThan(
      0,
    );
  });
});

describe('Sakashima the Impostor wording', () => {
  const SAKASHIMA =
    'You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it\'s legendary in addition to its other types, and it has "{2}{U}{U}: Return ~ to its owner\'s hand at the beginning of the next end step."';

  test('the whole replacement is read', () => {
    expect(read(SAKASHIMA, 'creature').unparsed).toEqual([]);
  });
});

describe('Mogg Assassin wording', () => {
  const MOGG =
    '{T}: You choose target creature an opponent controls, and that opponent chooses target creature. Flip a coin. If you win the flip, destroy the creature you chose. If you lose the flip, destroy the creature your opponent chose.';

  test('the whole ability is read', () => {
    expect(read(MOGG, 'creature').unparsed).toEqual([]);
  });

  test('the sentences about what each side chose are refused alone', () => {
    expect(
      read('Flip a coin. If you win the flip, destroy the creature you chose.', 'instant').unparsed
        .length,
    ).toBeGreaterThan(0);
    expect(
      read(
        'You choose target creature an opponent controls, and that opponent chooses target creature.',
        'instant',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('Impulsive Maneuvers wording', () => {
  const MANEUVERS =
    'Whenever a creature attacks, flip a coin. If you win the flip, the next time that creature would deal combat damage this turn, it deals double that damage instead. If you lose the flip, the next time that creature would deal combat damage this turn, prevent that damage.';

  test('the whole ability is read', () => {
    expect(read(MANEUVERS, 'enchantment').unparsed).toEqual([]);
  });

  test('the sentences about that creature are refused outside a trigger about a creature', () => {
    expect(
      read(
        'The next time that creature would deal combat damage this turn, prevent that damage.',
        'instant',
      ).unparsed.length,
    ).toBeGreaterThan(0);
  });
});

describe('Risky Move wording', () => {
  const RISKY =
    "At the beginning of each player's upkeep, that player gains control of ~.\nWhen you gain control of ~ from another player, choose a creature you control and an opponent. Flip a coin. If you lose the flip, that opponent gains control of that creature.";

  test('the whole text is read, and the second ability is the control trigger with the flip', () => {
    const parsed = read(RISKY, 'enchantment');
    expect(parsed.unparsed).toEqual([]);
    const triggers = parsed.abilities.flatMap((a) => (a.kind === 'triggered' ? [a.trigger] : []));
    expect(triggers.map((t) => t.kind)).toEqual(['upkeep', 'gainsControlOfThis']);
    expect(JSON.stringify(parsed.abilities[1])).toContain('"kind":"choosePlayer"');
    expect(JSON.stringify(parsed.abilities[1])).toContain('"kind":"chosenPlayer"');
  });

  test('the hand-over is refused without the choice before it, and the choice alone is read', () => {
    expect(
      read('That opponent gains control of that creature.', 'instant').unparsed.length,
    ).toBeGreaterThan(0);
    expect(
      read(
        'When you gain control of ~ from another player, that opponent gains control of that creature.',
        'enchantment',
      ).unparsed.length,
    ).toBeGreaterThan(0);
    expect(
      read('When you gain control of ~ from an opponent, draw a card.', 'enchantment').unparsed
        .length,
    ).toBeGreaterThan(0);
  });
});
