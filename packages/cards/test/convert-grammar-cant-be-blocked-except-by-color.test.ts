// "This creature can't be blocked except by black creatures." (Zulaport Enforcer, Dread Warlock, Prowling Nightstalker, Manta Ray) and "... except by artifact creatures and/or white creatures."
// (Amrou Seekers, Skirk Shaman; CR 509.1b, 105.1). SYNTHETIC cards with the real wording, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

type C = 'W' | 'U' | 'B' | 'R' | 'G';
const card = (name: string, text: string, colors: C[] = ['U']) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Fish', text, {
    manaCost: '{2}{U}',
    colors,
    power: '2',
    toughness: '2',
  });
const BLACK_ONLY = card('Black Only', "This creature can't be blocked except by black creatures.");
const ARTIFACT_WHITE = card(
  'Artifact White',
  "This creature can't be blocked except by artifact creatures and/or white creatures.",
);
const BLUE_ONLY = card('Blue Only', "This creature can't be blocked except by blue creatures.");
const blocker = (name: string, colors: C[], typeLine = 'Creature — Bear') =>
  parsed(`SYNTHETIC ${name}`, typeLine, 'Vigilance', {
    manaCost: colors.length === 0 ? '{3}' : '{1}{B}',
    colors,
    power: '1',
    toughness: '4',
  });
const BLACK = blocker('Black Blocker', ['B']);
const WHITE = blocker('White Blocker', ['W']);
const GREEN = blocker('Green Blocker', ['G']);
const ARTIFACT = blocker('Artifact Blocker', [], 'Artifact Creature — Golem');
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const blockers = (g: ReturnType<typeof game>, attacker: string) => {
  const d = g.state.pending;
  // No creature can block at all: the step asks nobody.
  if (d?.kind !== 'declareBlockers') return [];
  const a = g.id(attacker);
  return d.candidates.filter((c) => c.canBlock.includes(a)).map((c) => c.blocker);
};

function game(attacker: ReturnType<typeof card>) {
  const g = scenario()
    .define(attacker)
    .define(BLACK)
    .define(WHITE)
    .define(GREEN)
    .define(ARTIFACT)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(attacker.name)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BLACK.name, WHITE.name, GREEN.name, ARTIFACT.name)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack([attacker.name]);
  g.advanceTo('declareBlockers', { block: false });
  return g;
}

describe('what is read', () => {
  test.each([
    "This creature can't be blocked except by black creatures.",
    'This creature can’t be blocked except by white creatures.',
    "This creature can't be blocked except by artifact creatures and/or red creatures.",
    "This creature can't be blocked except by blue creatures.",
    "This creature can't be blocked except by green creatures.",
  ])('%s', (text) => {
    expect(validateCard(card('Read', text))).toEqual([]);
    expect(
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC X',
          typeLine: 'Creature — Fish',
          manaCost: '{2}{U}',
          oracleText: text,
          power: '2',
          toughness: '2',
        }),
      ).support.status,
    ).toBe('supported');
  });
});

describe('what stays unread, whole', () => {
  test.each([
    "This creature can't be blocked except by black and/or red creatures.",
    "This creature can't be blocked except by black or white creatures.",
    "This creature can't be blocked except by artifact creatures and/or creatures with flying.",
    "This creature can't be blocked except by nonblack creatures.",
    "This creature can't be blocked except by black.",
  ])('%s', (text) => {
    expect(
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC X',
          typeLine: 'Creature — Fish',
          manaCost: '{2}{U}',
          oracleText: text,
          power: '2',
          toughness: '2',
        }),
      ).support.status,
      text,
    ).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('"except by black creatures": only the black creature can block', () => {
    const g = game(BLACK_ONLY);
    expect(blockers(g, BLACK_ONLY.name)).toEqual([g.id(BLACK.name)]);
  });

  test('"except by blue creatures": no creature of the opponent is blue, so none can block', () => {
    expect(blockers(game(BLUE_ONLY), BLUE_ONLY.name)).toEqual([]);
  });

  test('"except by artifact creatures and/or white creatures": the artifact creature and the white creature can block, the black and the green one cannot', () => {
    const g = game(ARTIFACT_WHITE);
    expect(blockers(g, ARTIFACT_WHITE.name).sort()).toEqual(
      [g.id(ARTIFACT.name), g.id(WHITE.name)].sort(),
    );
  });
});
