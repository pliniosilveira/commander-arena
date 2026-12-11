// Scavenge (CR 702.97a) and a characteristic-defining power (CR 604.3): the REAL Oracle text of Dodgy Jalopy (the Scryfall data of the deck support issue, the same line as the golden
// corpus) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text
// are what the engine runs. Helper cards are real fixtures.
import {
  type CardDefinition,
  getLegalActions,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  '{"oracleId":"469d820d-b7a6-414a-af18-71c1b1e42da5","name":"Dodgy Jalopy","layout":"normal","colorIdentity":["G"],"edhrecRank":18094,"faces":[{"name":"Dodgy Jalopy","manaCost":"{2}{G}","typeLine":"Artifact — Vehicle","oracleText":"Trample\\nDodgy Jalopy\'s power is equal to the greatest mana value among creatures you control.\\nCrew 3\\nScavenge {2}{G} ({2}{G}, Exile this card from your graveyard: Put a number of +1/+1 counters equal to this card\'s power on target creature. Scavenge only as a sorcery.)","power":"*","toughness":"5","loyalty":null,"defense":null,"colors":["G"]}],"source":"deck-support workflow (Scryfall API), issue #175","acceptance":true}',
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the test data`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const jalopy = real('Dodgy Jalopy');
const JALOPY = jalopy.name;
const FILLER = Array.from({ length: 14 }, () => 'Forest');
const GG = ['Forest', 'Forest', 'Forest'];
const BEARS = 'Grizzly Bears'; // {1}{G}, mana value 2

/** The index of the ability the graveyard card can activate (Crew is the other activated ability, and works only from the battlefield). */
const scavengeIndex = (g: ReturnType<ReturnType<typeof scenario>['build']>): number => {
  const a = getLegalActions(g.state, 0).find((x) => x.kind === 'activate');
  if (a?.kind !== 'activate') throw new Error('no activation is legal');
  return a.abilityIndex;
};

describe('Dodgy Jalopy', () => {
  test('is valid and reads as supported', () => {
    expect(validateCard(jalopy)).toEqual([]);
  });

  test('scavenged from the graveyard: its power is the greatest mana value among creatures its controller has (2), the counters go on a creature of an opponent at a 3-seat table', () => {
    const g = scenario({ seats: 3 })
      .define(jalopy)
      .seat(0)
      .graveyard(JALOPY)
      .battlefield(...GG, BEARS)
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(getView(g.state, 0).seats[0]?.graveyard.find((o) => o.name === JALOPY)?.power).toBe(2);
    g.act(0).activate(JALOPY, {
      ability: scavengeIndex(g),
      targets: ['Llanowar Elves'],
      pay: true,
    });
    g.expect.zone(JALOPY, 'exile', { seat: 0 });
    g.passAll();
    g.expect.counters('Llanowar Elves', { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('with no creature of its controller it scavenges for 0 counters, and not from the hand', () => {
    const g = scenario()
      .define(jalopy)
      .seat(0)
      .graveyard(JALOPY)
      .battlefield(...GG)
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(JALOPY, {
      ability: scavengeIndex(g),
      targets: ['Llanowar Elves'],
      pay: true,
    });
    g.passAll();
    g.expect.counters('Llanowar Elves', {});
    const h = scenario()
      .define(jalopy)
      .seat(0)
      .hand(JALOPY)
      .battlefield(...GG, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    h.expect.illegal(0, { activate: JALOPY });
  });
});
