// "This creature can't be blocked as long as defending player controls an artifact." (Bouncing Beebles, Scrapdiver Serpent, Bubbling Beebles, Neurok Spy; an untapped land, Hazy Homunculus;
// CR 508.5, 509.1b, 611.3a): a restriction on the blockers that holds while the player the creature attacks controls the permanent. SYNTHETIC cards with the real wording, played through
// applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const creature = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Beeble', text, {
    manaCost: '{2}{U}',
    colors: ['U'],
    power: '2',
    toughness: '2',
  });
const ARTIFACT_EVADER = creature(
  'Artifact Evader',
  "This creature can't be blocked as long as defending player controls an artifact.",
);
const LAND_EVADER = creature(
  'Land Evader',
  "This creature can't be blocked as long as defending player controls an untapped land.",
);
const THREE_EVADER = creature(
  'Three Evader',
  "This creature can't be blocked as long as defending player controls three or more artifacts.",
);
const WALL = parsed('SYNTHETIC Wall', 'Creature — Wall', 'Defender', {
  manaCost: '{1}',
  colors: [],
  power: '0',
  toughness: '4',
});
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

function game(
  attacker: ReturnType<typeof creature>,
  defender: readonly string[],
  tapped: readonly string[] = [],
) {
  let b = scenario()
    .define(attacker)
    .define(WALL)
    .define(TRINKET)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(attacker.name)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(WALL.name);
  for (const d of defender) b = b.battlefield(d, tapped.includes(d) ? { tapped: true } : {});
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack([attacker.name]);
  g.advanceTo('declareBlockers', { block: false });
  return g;
}

/** Whether the Wall may block the attacker, read from the declare blockers decision (none is asked when no creature can). */
const wallCanBlock = (g: ReturnType<typeof game>, attacker: string) => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') return false;
  return d.candidates.some(
    (c) => c.blocker === g.id(WALL.name) && c.canBlock.includes(g.id(attacker)),
  );
};

const status = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Creature — Beeble',
      manaCost: '{2}{U}',
      oracleText: text,
      power: '2',
      toughness: '2',
    }),
  ).support.status;

describe('what is read', () => {
  test.each([
    "This creature can't be blocked as long as defending player controls an artifact.",
    'This creature can’t be blocked as long as defending player controls an enchantment.',
    "This creature can't be blocked as long as defending player controls an untapped land.",
    "This creature can't be blocked as long as defending player controls three or more artifacts.",
  ])('%s', (text) => {
    expect(validateCard(creature('Read', text))).toEqual([]);
    expect(status(text)).toBe('supported');
  });
});

describe('what stays unread, whole', () => {
  test.each([
    "This creature can't be blocked as long as defending player controls a Swamp and an artifact.",
    "This creature can't be blocked as long as defending player controls an artifact you control.",
    "This creature can't be blocked as long as defending player controls no artifacts.",
    "This creature can't be blocked as long as defending player controls more artifacts than you.",
    "This creature can't be blocked as long as defending player controls two artifacts.",
  ])('%s', (text) => {
    expect(status(text), text).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('an artifact of the defending player: the Wall cannot block; without one it can', () => {
    const with1 = game(ARTIFACT_EVADER, [TRINKET.name]);
    expect(wallCanBlock(with1, ARTIFACT_EVADER.name)).toBe(false);
    const without = game(ARTIFACT_EVADER, []);
    expect(wallCanBlock(without, ARTIFACT_EVADER.name)).toBe(true);
  });

  test("the artifact of the attacker does not count: only the defending player's", () => {
    const g = scenario()
      .define(ARTIFACT_EVADER)
      .define(WALL)
      .define(TRINKET)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ARTIFACT_EVADER.name, TRINKET.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([ARTIFACT_EVADER.name]);
    g.advanceTo('declareBlockers', { block: false });
    expect(wallCanBlock(g, ARTIFACT_EVADER.name)).toBe(true);
  });

  test('"an untapped land": a tapped land does not count, an untapped one does', () => {
    expect(wallCanBlock(game(LAND_EVADER, ['Island'], ['Island']), LAND_EVADER.name)).toBe(true);
    expect(wallCanBlock(game(LAND_EVADER, ['Island']), LAND_EVADER.name)).toBe(false);
  });

  test('"three or more artifacts": two do not make it unblockable, three do', () => {
    expect(wallCanBlock(game(THREE_EVADER, [TRINKET.name, TRINKET.name]), THREE_EVADER.name)).toBe(
      true,
    );
    expect(
      wallCanBlock(
        game(THREE_EVADER, [TRINKET.name, TRINKET.name, TRINKET.name]),
        THREE_EVADER.name,
      ),
    ).toBe(false);
  });
});
