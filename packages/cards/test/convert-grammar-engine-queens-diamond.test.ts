// "Spend this mana only to cast your commander." (Queen's Diamond; CR 106.6, 903.3, 903.8) after "Choose a color. Add one mana of that color for each charge counter on ~.", read by the
// grammar and run by the engine. The first block reads the REAL Oracle text from the golden corpus; the rest are SYNTHETIC cards whose only abilities are the real lines (names
// replaced by ~), run through `applyAction` with the scenario DSL. Every synthetic name starts with "SYNTHETIC".
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const LINE =
  '{T}: Choose a color. Add one mana of that color for each charge counter on ~. Spend this mana only to cast your commander.';

describe('the real card, whole', () => {
  test("Queen's Diamond is supported: a mana ability restricted to the commander", () => {
    const card = GOLDEN.find((c) => c.name === "Queen's Diamond");
    if (card === undefined) throw new Error("Queen's Diamond is not in the golden corpus");
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    const mana = imported.definition.faces[0]?.abilities.find((a) => a.kind === 'mana');
    expect(mana).toMatchObject({
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: {
        kind: 'anyColorAmount',
        amount: { kind: 'countersOn', counter: 'charge' },
      },
      spendOnly: { commander: true },
    });
  });
});

describe('lines that are not read', () => {
  const status = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Refused',
        typeLine: 'Artifact',
        oracleText: text.replaceAll('~', 'SYNTHETIC Parsed Refused'),
      }),
    ).support.status;

  test('the same shape is supported, and each near miss changes one thing', () => {
    expect(status(LINE)).toBe('supported');
  });

  test.each([
    LINE.replace('your commander', 'a commander'),
    LINE.replace('your commander', 'your commanders'),
    LINE.replace('your commander', 'your commander spell'),
    LINE.replace('your commander', "an opponent's commander"),
    '{T}: Add {G}. Spend this mana only to cast your commander and draw a card.',
  ])('is not supported: %s', (text) => {
    expect(status(text)).not.toBe('supported');
  });
});

describe('the engine runs what the grammar lowered', () => {
  const diamond = parsed('SYNTHETIC Parsed Diamond', 'Artifact', LINE, { manaCost: '{4}' });
  const general = parsed('SYNTHETIC Parsed General', 'Creature — Elf', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const bear = parsed('SYNTHETIC Parsed Bear', 'Sorcery', 'You gain 1 life.', {
    manaCost: '{1}{G}',
    colors: ['G'],
  });
  const gadget = parsed('SYNTHETIC Parsed Gadget', 'Artifact', '{1}, {T}: You gain 1 life.');
  const LIB = Array.from({ length: 12 }, () => 'Plains');

  const game = (charge: number) =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIB)
      .define(diamond)
      .define(general)
      .define(bear)
      .define(gadget)
      .commander(general.name)
      .hand(bear.name)
      .battlefield(diamond.name, { counters: { charge } })
      .battlefield(gadget.name)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .seat(0)
      .at('precombatMain')
      .build();

  test('two charge counters: GG pays the commander from the command zone', () => {
    const g = game(2);
    g.act(0).tapForMana(diamond.name, { color: 'G' });
    g.expect.pool(0, 'GG');
    g.act(0).cast(general.name, { pay: true });
    g.passAll();
    g.expect.zone(general.name, 'battlefield');
  });

  test('the mana pays for no other spell', () => {
    const g = game(2);
    g.act(0).tapForMana(diamond.name, { color: 'G' });
    g.expect.pool(0, 'GG');
    expect(g.act(0).try.cast(bear.name).ok).toBe(false);
    g.expect.zone(bear.name, 'hand');
  });

  test('the mana pays for no ability', () => {
    const g = game(2);
    g.act(0).tapForMana(diamond.name, { color: 'G' });
    expect(g.act(0).try.activate(gadget.name).ok).toBe(false);
  });

  test('one counter is one mana, too little for the commander; no counters, no mana', () => {
    const one = game(1);
    one.act(0).tapForMana(diamond.name, { color: 'G' });
    one.expect.pool(0, 'G');
    expect(one.act(0).try.cast(general.name).ok).toBe(false);
    // No counters: it can make no mana (CR 106.1), so the ability is not offered.
    expect(game(0).act(0).try.tapForMana(diamond.name, { color: 'G' }).ok).toBe(false);
  });
});
