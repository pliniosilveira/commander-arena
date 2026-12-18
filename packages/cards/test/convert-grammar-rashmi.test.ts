// The Rashmi deck (issue 1121): the REAL Oracle text of each card of the request, from the golden corpus, read whole, and the node each new line lowers to. The engine runs
// the nodes in the scenario tests named next to each block.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const SUPPORTED = [
  'Geyser Drake',
  'Naiad of Hidden Coves',
  'Edgar, Moonlit Sovereign',
  'Voidmage Husher',
  'Stable Wormhole',
  'Samut, Tyrant of Naktamun',
  'Final Frontier',
];

describe('the real cards, whole', () => {
  test.each(SUPPORTED)('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

// Engine: packages/engine/test/scenario-xx-cost-reduction-not-your-turn.test.ts.
test('Geyser Drake: the reduction holds while it is not the turn of its controller', () => {
  const [, reduction] = real('Geyser Drake').definition.faces[0]?.abilities ?? [];
  expect(reduction).toMatchObject({
    kind: 'static',
    static: { kind: 'costReduction', amount: 1, spells: { controller: 'you' } },
    condition: { kind: 'not', term: { kind: 'yourTurn' } },
  });
});

// Engine: packages/engine/test/scenario-xx-end-step-no-spell.test.ts.
test("Edgar: the end step trigger's intervening if is that its controller cast no spell this turn", () => {
  const [, trigger] = real('Edgar, Moonlit Sovereign').definition.faces[0]?.abilities ?? [];
  expect(trigger).toMatchObject({
    kind: 'triggered',
    interveningIf: { kind: 'not', term: { kind: 'spellsCastThisTurn', atLeast: 1 } },
  });
});

// Engine: packages/engine/test/scenario-xx-counter-activated-ability.test.ts.
test('Voidmage Husher: the enters trigger counters one target activated ability on the stack', () => {
  const [, enters] = real('Voidmage Husher').definition.faces[0]?.abilities ?? [];
  expect(enters).toMatchObject({
    kind: 'triggered',
    targets: [
      { what: { kind: 'object', filter: { zone: 'stack', stackKind: 'activatedAbility' } } },
    ],
    effect: { kind: 'counter' },
  });
});

describe('Stable Wormhole: "Whenever you attack, create a tapped Planet land token named New Planet with "{T}: Add one mana of any color.""', () => {
  const WORMHOLE = real('Stable Wormhole').definition;
  const table = () =>
    scenario({ seats: 3 })
      .define(WORMHOLE)
      .seat(0)
      .battlefield(WORMHOLE.name, 'Grizzly Bears')
      .library('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest', 'Forest')
      .seat(2)
      .library('Forest', 'Forest', 'Forest')
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();

  test('attacking any opponent creates one tapped colorless Planet land named New Planet (CR 508.1, 111.4, 110.5b)', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: 'Grizzly Bears', seat: 0 }], { player: 2 });
    g.passAll();
    g.expect.zone('New Planet', 'battlefield', { seat: 0 });
    g.expect.tapped('New Planet', true);
    const planet = Object.values(g.state.objects).find(
      (o) => o.token?.characteristics.name === 'New Planet',
    );
    expect(planet?.token?.characteristics).toMatchObject({
      types: ['land'],
      subtypes: ['Planet'],
      colors: [],
    });
    expect(planet?.token?.abilities).toMatchObject([
      { kind: 'mana', production: { kind: 'anyColor' } },
    ]);
    g.expect.invariants();
  });

  test('no attack, no token', () => {
    const g = table();
    g.advanceTo('declareAttackers', { attack: false });
    g.passAll();
    expect(
      Object.values(g.state.objects).some((o) => o.token?.characteristics.name === 'New Planet'),
    ).toBe(false);
  });
});

// Engine: packages/engine/test/scenario-xx-split-second-grant.test.ts.
test('Samut: the instant and sorcery spells its controller controls have split second, copies too', () => {
  const [grant] = real('Samut, Tyrant of Naktamun').definition.faces[0]?.abilities ?? [];
  expect(grant).toMatchObject({
    kind: 'static',
    static: {
      kind: 'grantKeywordToSpells',
      keyword: { kind: 'splitSecond' },
      controlled: true,
      what: { controller: 'you' },
    },
  });
});

// Engine: packages/engine/test/scenario-xx-beam-me-up.test.ts.
test("Final Frontier: beam me up is flashback whose cost also returns a creature you control to its owner's hand", () => {
  const abilities = real('Final Frontier').definition.faces[0]?.abilities ?? [];
  expect(abilities).toContainEqual(
    expect.objectContaining({
      kind: 'keyword',
      keyword: expect.objectContaining({
        kind: 'flashback',
        beamMeUp: true,
        cost: expect.arrayContaining([
          expect.objectContaining({ kind: 'returnToHand', what: { types: ['creature'] } }),
        ]),
      }),
    }),
  );
});
