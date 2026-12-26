// "If Clara Oswald is your commander, choose a color before the game begins. Clara Oswald is the chosen color." (CR 604.3, 607.2p, 613.3, 903.4b), with the real card from the golden corpus
// beside a Doctor as the second commander (CR 702.124m), on three seats: the color in every zone, the mana her color identity allows, what a copy has (CR 607.5a, 707.6), and the same card when
// she is not the commander. The spells that are not real cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  deckOf,
  getLegalActions,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario, startGame } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  fromGoldenCard,
  importCard,
  parseGolden,
  type StoredCard,
  validateDeck,
} from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';
import { basicLand } from './validate-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const stored = (name: string) => {
  const found = GOLDEN.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  return fromGoldenCard(found);
};
const real = (name: string) => importCard(stored(name), undefined, NO_OVERRIDES);

const CLARA = 'Clara Oswald';
const DOCTOR = 'The Twelfth Doctor';
const clara = real(CLARA).definition;
const doctor = real(DOCTOR).definition;
const tower = real('Command Tower').definition;
const signet = real('Arcane Signet').definition;

const spell = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Sorcery', text, { manaCost: '{0}' });
const twin = spell('Twin', 'Create a token that’s a copy of target creature.');
const echo = parsed('SYNTHETIC Echo', 'Instant', 'Copy target creature spell you control.', {
  manaCost: '{0}',
});
const kill = spell('Kill', 'Destroy target creature.');
const bounce = spell('Bounce', 'Return target creature to its owner’s hand.');
const recolor = spell('Recolor', 'Target creature becomes red until end of turn.');
const strip = spell('Strip', 'Target creature loses all abilities until end of turn.');

const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Three seats, Clara (her color chosen, or no choice made) and the Doctor as the commanders of seat 0, seven lands and the spells in hand. */
function table(
  where: 'command' | 'battlefield' | 'graveyard',
  color?: 'G' | 'W',
  commander = true,
) {
  const b = scenario({ seats: 3 });
  for (const def of [clara, doctor, tower, signet, twin, kill, bounce, recolor, strip, echo])
    b.define(def);
  const options = {
    ...(commander ? { commander: true } : {}),
    ...(color === undefined ? {} : { chosenColor: color }),
  };
  const seat = b.seat(0);
  if (where === 'command') seat.command(CLARA, options);
  else if (where === 'battlefield') seat.battlefield(CLARA, options);
  else seat.graveyard(CLARA, options);
  seat
    .command(DOCTOR, { commander: true })
    .battlefield('Island', { count: 8 })
    .battlefield(tower.name, signet.name)
    .hand(twin.name, kill.name, bounce.name, recolor.name, strip.name, echo.name)
    .library(...FILLER);
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

const colorsOf = (g: ScenarioGame, name: string): string[] =>
  getLegalActions(g.state, 0)
    .flatMap((a) =>
      a.kind === 'activateAbility' && g.object({ name }).id === a.source && a.color !== null
        ? [String(a.color)]
        : [],
    )
    .sort();

describe('the real card', () => {
  test('is supported and valid', () => {
    const imported = real(CLARA);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
  });

  test('the two sentences are one ability', () => {
    const { abilities } = readAll(
      'If ~ is your commander, choose a color before the game begins. ~ is the chosen color.',
      'creature',
    );
    expect(abilities).toEqual([
      expect.objectContaining({ kind: 'static', static: { kind: 'chosenCommanderColor' } }),
    ]);
  });

  test.each([
    'If ~ is your commander, choose a color before the game begins.',
    '~ is the chosen color.',
    'If ~ is your commander, choose two colors before the game begins. ~ is the chosen colors.',
  ])('not read: %s', (text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('Clara and a Doctor as the commanders', () => {
  const deck = (lands: readonly string[]) => {
    const defs: CardDefinition[] = [clara, doctor, tower];
    while (defs.length < 100) {
      const name = lands[defs.length % lands.length] ?? 'Island';
      defs.push(...deckOf([[name, 1]]));
    }
    return { cards: defs, commanders: [0, 1] };
  };
  const other = { cards: [doctor, ...deck(['Island']).cards.slice(3)], commanders: [0] };

  test('the question of a whole game: five colors when the deck needs none, one when it does', () => {
    const open = startGame({ seed: 2, decks: [deck(['Island', 'Mountain']), other, other] });
    expect(open.state.pending).toMatchObject({
      kind: 'chooseOption',
      purpose: 'commanderColor',
      seat: 0,
      sourceName: CLARA,
      options: ['W', 'U', 'B', 'R', 'G'],
    });
    const forest = startGame({ seed: 2, decks: [deck(['Island', 'Forest']), other, other] });
    expect(forest.state.pending).toMatchObject({ options: ['G'] });
    expect(() => forest.act(0).chooseOption('W')).toThrow();
    forest.act(0).chooseOption('G');
    forest.expect.pending('mulligan');
    forest.expect.derived(CLARA, { colors: ['G'] });
    forest.expect.invariants();
  });

  test('she is the color in the command zone, on the stack, on the battlefield, in the hand and in the graveyard', () => {
    const g = table('command', 'G');
    g.expect.derived(CLARA, { colors: ['G'] });
    g.act(0).cast(CLARA).pay();
    g.expect.zone(CLARA, 'stack');
    g.expect.derived(CLARA, { colors: ['G'] });
    g.passAll();
    g.expect.zone(CLARA, 'battlefield');
    g.expect.derived(CLARA, { colors: ['G'] });
    g.expect.invariants();

    const dead = table('battlefield', 'G');
    dead
      .act(0)
      .cast(kill.name, { targets: [CLARA] })
      .pay();
    dead.passAll();
    // CR 903.9a: she stays in the graveyard when her owner declines the command zone.
    dead.expect.pending('commanderZone', 0);
    dead.act(0).declineCommandZone();
    dead.expect.zone(CLARA, 'graveyard');
    dead.expect.derived(CLARA, { colors: ['G'] });

    const back = table('battlefield', 'G');
    back
      .act(0)
      .cast(bounce.name, { targets: [CLARA] })
      .pay();
    back.passAll();
    back.expect.pending('commanderZone', 0);
    back.act(0).declineCommandZone();
    back.expect.zone(CLARA, 'hand');
    back.expect.derived(CLARA, { colors: ['G'] });
  });

  test('Command Tower and Arcane Signet make her color too (CR 702.124c, 903.4b)', () => {
    const g = table('command', 'G');
    expect(colorsOf(g, tower.name)).toEqual(['G', 'R', 'U']);
    expect(colorsOf(g, signet.name)).toEqual(['G', 'R', 'U']);
    // The Doctor alone gives blue and red.
    expect(colorsOf(table('command'), tower.name)).toEqual(['R', 'U']);
  });

  test('a later color effect replaces it, and losing all abilities does not (CR 613.1e, 613.3, 613.6)', () => {
    const red = table('battlefield', 'G');
    red
      .act(0)
      .cast(recolor.name, { targets: [CLARA] })
      .pay();
    red.passAll();
    red.expect.derived(CLARA, { colors: ['R'] });
    const bare = table('battlefield', 'G');
    bare
      .act(0)
      .cast(strip.name, { targets: [CLARA] })
      .pay();
    bare.passAll();
    bare.expect.derived(CLARA, { colors: ['G'] });
  });

  test('a token copy has the ability and no choice: it is colorless (CR 607.5a, 707.6)', () => {
    const g = table('battlefield', 'G');
    g.act(0)
      .cast(twin.name, { targets: [CLARA] })
      .pay();
    g.passAll();
    // Both are legendary and hers: which one stays is asked with the two on the battlefield (CR 704.5j).
    const claras = getView(g.state, 0).battlefield.filter((o) => o.name === CLARA);
    expect(claras.map((o) => [o.isToken, o.colors, o.commanderColor])).toEqual([
      [false, ['G'], 'G'],
      [true, [], undefined],
    ]);
    g.expect.invariants();
  });

  test('a copy of the spell is colorless too, on the stack and as the token it becomes', () => {
    const g = table('command', 'G');
    g.act(0).cast(CLARA).pay();
    g.act(0)
      .cast(echo.name, { targets: [CLARA] })
      .pay();
    g.pass(0);
    g.pass(1);
    g.pass(2);
    const onStack = getView(g.state, 0).stack.filter((o) => o.name === CLARA);
    expect(onStack.map((o) => o.colors)).toEqual(expect.arrayContaining([['G'], []]));
    expect(onStack).toHaveLength(2);
    g.expect.invariants();
  });
});

describe('Clara is not the commander', () => {
  test('she is colorless in play and gives the Tower nothing', () => {
    const g = table('battlefield', undefined, false);
    g.expect.derived(CLARA, { colors: [] });
    expect(colorsOf(g, tower.name)).toEqual(['R', 'U']);
  });

  test('no question before the game', () => {
    const cards = [doctor, clara, ...deckOf([['Island', 98]])];
    const g = startGame({
      seed: 2,
      decks: [
        { cards, commanders: [0] },
        { cards, commanders: [0] },
      ],
    });
    g.expect.pending('mulligan');
  });
});

const LANDS: Readonly<Record<string, StoredCard>> = {
  Island: basicLand('Island', 'U'),
  Mountain: basicLand('Mountain', 'R'),
  Forest: basicLand('Forest', 'G'),
  Plains: basicLand('Plains', 'W'),
};

test('the real deck is legal with one more color, and not with two (CR 903.4b, 903.5c)', () => {
  const deck = (main: readonly [string, number][]) =>
    validateDeck({
      commanders: [stored(CLARA), stored(DOCTOR)],
      main: main.map(([name, count]) => ({ card: LANDS[name] ?? stored(name), count })),
    });
  expect(
    deck([
      ['Island', 50],
      ['Forest', 48],
    ]).issues,
  ).toEqual([]);
  expect(
    deck([
      ['Island', 50],
      ['Mountain', 48],
    ]).ok,
  ).toBe(true);
  const two = deck([
    ['Forest', 50],
    ['Plains', 48],
  ]);
  expect(two.ok).toBe(false);
  expect(two.issues.find((i) => i.code === 'color-identity')?.message).toContain(CLARA);
});
