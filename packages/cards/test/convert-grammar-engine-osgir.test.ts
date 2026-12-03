// Lorehold Legacies deck: Osgir, the Reconstructor. "Vigilance / {1}, Sacrifice an artifact: Target creature you control gets +2/+0 until end of turn. / {X}, {T}, Exile an artifact
// card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a sorcery." (CR 107.3a, 601.2b, 602.2b: X is announced first and
// is the mana value of the card exiled as a cost; CR 707.2 and 111.4: a token that is a copy has the copiable values of the card; CR 400.7: the card exiled is a new object, which the
// effect reads in exile; CR 602.5d: only as a sorcery). The cards are SYNTHETIC stand-ins carrying the Oracle text of the real card (the golden corpus holds the real one), read through
// the grammar only and played through applyAction. CR text unverified (absent from the checkout).
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const OSGIR = parsed(
  'SYNTHETIC Parsed Osgir',
  'Legendary Creature — Giant Artificer',
  'Vigilance\n{1}, Sacrifice an artifact: Target creature you control gets +2/+0 until end of turn.\n{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a sorcery.',
  { manaCost: '{2}{R}{W}', power: '4', toughness: '4', colors: ['R', 'W'] },
);
const GADGET = (name: string, manaCost: string) =>
  parsed(name, 'Artifact', 'When ~ enters, you gain 1 life.', { manaCost });
const G2 = GADGET('SYNTHETIC Parsed Gadget Two', '{2}');
const G3 = GADGET('SYNTHETIC Parsed Gadget Three', '{3}');
const G3B = GADGET('SYNTHETIC Parsed Gadget Three B', '{1}{1}{1}');
const G4 = GADGET('SYNTHETIC Parsed Gadget Four', '{4}');
const G0 = GADGET('SYNTHETIC Parsed Gadget Zero', '{0}');
const HUSK = parsed('SYNTHETIC Parsed Husk', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

const defineAll = (g: ReturnType<typeof scenario>) =>
  [G0, G2, G3, G3B, G4, HUSK, OSGIR].reduce((acc, card) => acc.define(card), g);

const start = (
  mine: readonly string[],
  opts: {
    theirs?: readonly string[];
    board?: readonly string[];
    seats?: 2 | 3;
    lands?: number;
    step?: 'precombatMain' | 'beginningOfCombat';
  } = {},
) => {
  const g = defineAll(scenario(opts.seats === 3 ? { seats: 3 } : {}))
    .seat(0)
    .library(...FILLER)
    .graveyard(...mine)
    .battlefield(
      OSGIR.name,
      ...(opts.board ?? []),
      ...Array.from({ length: opts.lands ?? 6 }, () => 'Plains'),
    )
    .seat(1)
    .library(...FILLER)
    .graveyard(...(opts.theirs ?? []));
  return (opts.seats === 3 ? g.seat(2).library(...FILLER) : g)
    .at(opts.step ?? 'precombatMain', { active: 0, turn: 3 })
    .build();
};

const bf = (name: string) => ({ name, zone: 'battlefield', seat: 0 }) as const;
const tokensNamed = (g: ScenarioGame, name: string) =>
  g.find({ name, zone: 'battlefield', seat: 0 }).filter((o) => o.token !== null);

describe('the text is read, and the readings are not guessed', () => {
  const read = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Probe',
        typeLine: 'Artifact Creature — Construct',
        manaCost: '{4}',
        power: '1',
        toughness: '1',
        oracleText: text,
      }),
    );

  test('the real ability is supported', () => {
    expect(
      read(
        '{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a sorcery.',
      ).support.status,
    ).toBe('supported');
  });

  test('a mana value that is not X, a count of X, or a card of another zone is not read', () => {
    for (const text of [
      '{X}, {T}, Exile an artifact card with mana value 3 from your graveyard: Create two tokens that are copies of the exiled card.',
      '{X}, {T}, Exile X artifact cards with mana value X from your graveyard: Create two tokens that are copies of the exiled card.',
      '{X}, {T}, Exile an artifact card with mana value X from an opponent’s graveyard: Create two tokens that are copies of the exiled card.',
      '{X}, {T}, Exile an artifact card with mana value X from your hand: Create two tokens that are copies of the exiled card.',
    ]) {
      expect(read(text).support.status, text).toBe('unsupported');
    }
  });

  test('"the exiled card" with a cost that exiles nothing is refused', () => {
    expect(
      read('{X}, {T}: Create two tokens that are copies of the exiled card.').support.status,
    ).toBe('unsupported');
  });

  test('"with mana value X" needs an X in the cost of the ability', () => {
    expect(
      read(
        '{3}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card.',
      ).support.status,
    ).toBe('unsupported');
  });
});

describe('Osgir: X is the mana value of the artifact card exiled', () => {
  test('X = 3 exiles the mana value 3 artifact card, and two tokens that copy it come in', () => {
    const g = start([G2.name, G3.name, G4.name]);
    g.act(0).activate(OSGIR.name, { ability: 2, x: 3, pay: true });
    g.expect.zone(G3.name, 'exile', { seat: 0 });
    g.expect.zone(G2.name, 'graveyard', { seat: 0 });
    g.expect.zone(G4.name, 'graveyard', { seat: 0 });
    g.expect.tapped(OSGIR.name, true);
    g.passAll();
    const copies = tokensNamed(g, G3.name);
    expect(copies).toHaveLength(2);
    const shown = getView(g.state, 0).battlefield.filter((o) => o.name === G3.name);
    expect(shown.every((o) => o.isToken && o.manaCost?.join('') === '3')).toBe(true);
    g.expect.derived(
      { name: G3.name, zone: 'battlefield', seat: 0, nth: 0 },
      { types: ['artifact'] },
    );
  });

  test('both copies enter and each triggers its own enters ability', () => {
    const g = start([G3.name]);
    g.act(0).activate(OSGIR.name, { ability: 2, x: 3, pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ kind: 'orderTriggers' });
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.life(0, 42);
  });

  test('X = 0 works for a mana value 0 artifact card', () => {
    const g = start([G0.name, G3.name]);
    g.act(0).activate(OSGIR.name, { ability: 2, x: 0, pay: true });
    g.expect.zone(G0.name, 'exile', { seat: 0 });
    g.passAll();
    expect(tokensNamed(g, G0.name)).toHaveLength(2);
  });

  test('only an X that some artifact card in your graveyard has is offered', () => {
    const g = start([G2.name, G4.name, HUSK.name]);
    g.act(0).activate(OSGIR.name, { ability: 2 });
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', values: [2, 4] });
  });

  test('two cards of the same mana value: the player chooses which is exiled', () => {
    const g = start([G3.name, G3B.name]);
    g.act(0).activate(OSGIR.name, { ability: 2, x: 3, pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'exile' });
    g.act(0).chooseCards(G3B.name);
    g.expect.zone(G3B.name, 'exile', { seat: 0 });
    g.expect.zone(G3.name, 'graveyard', { seat: 0 });
    g.passAll();
    expect(tokensNamed(g, G3B.name)).toHaveLength(2);
  });

  test('a card that is not an artifact, an opponent’s graveyard, or no card at all cannot pay it', () => {
    for (const g of [start([HUSK.name]), start([], { theirs: [G3.name] }), start([])]) {
      g.expect.illegal(0, { activate: OSGIR.name, ability: 2 });
    }
  });

  test('a mana value that the mana cannot pay cannot be used', () => {
    const g = start([G4.name], { lands: 3 });
    g.expect.illegal(0, { activate: OSGIR.name, ability: 2 });
  });

  test('only as a sorcery', () => {
    const g = start([G3.name], { step: 'beginningOfCombat' });
    g.expect.illegal(0, { activate: OSGIR.name, ability: 2 });
  });

  test('three seats: only your own graveyard is read, the copies are yours', () => {
    const g = start([G3.name], { seats: 3, theirs: [G2.name] });
    g.act(0).activate(OSGIR.name, { ability: 2, x: 3, pay: true });
    g.passAll();
    expect(tokensNamed(g, G3.name)).toHaveLength(2);
    g.expect.zone(G2.name, 'graveyard', { seat: 1 });
  });
});

describe('Osgir: the other abilities', () => {
  test('{1}, sacrifice an artifact: target creature you control gets +2/+0 until end of turn', () => {
    const g = start([], { board: [G2.name] });
    g.act(0).activate(OSGIR.name, { ability: 1, targets: [bf(OSGIR.name)], pay: true });
    g.expect.zone(G2.name, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.pt(bf(OSGIR.name), 6, 4);
  });

  test('with no artifact to sacrifice it cannot be activated', () => {
    const g = start([]);
    g.expect.illegal(0, { activate: OSGIR.name, ability: 1 });
  });
});
