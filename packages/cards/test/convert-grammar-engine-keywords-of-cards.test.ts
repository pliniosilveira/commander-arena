// Cairn Wanderer and Soulflayer (Symbiotic Swarm deck, issue 200), run as written: "As long as a creature card with flying is in a graveyard, this creature has flying. The same is true for
// fear, ..." and "If a creature card with flying was exiled with this creature's delve ability, this creature has flying. The same is true for ..." (CR 613.1f, 404.1, 702.66a, 607.2a, 702.14e,
// 702.16). The real cards are read through the grammar; the creature cards in the graveyards are SYNTHETIC (their names start with "SYNTHETIC"), written with the wording of real cards.
import { getView, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const CAIRN_TEXT =
  'Changeling (This card is every creature type.)\nAs long as a creature card with flying is in a graveyard, this creature has flying. The same is true for fear, first strike, double strike, deathtouch, haste, landwalk, lifelink, protection, reach, trample, shroud, and vigilance.';
const SOULFLAYER_TEXT =
  "Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nIf a creature card with flying was exiled with this creature's delve ability, this creature has flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, reach, trample, and vigilance.";

const CAIRN = parsed('Cairn Wanderer', 'Creature — Shapeshifter', CAIRN_TEXT, {
  manaCost: '{4}{B}',
  colors: ['B'],
  power: '4',
  toughness: '4',
});
const SOULFLAYER = parsed('Soulflayer', 'Creature — Demon', SOULFLAYER_TEXT, {
  manaCost: '{4}{B}{B}',
  colors: ['B'],
  power: '4',
  toughness: '4',
});

const creature = (name: string, text: string, extra: Record<string, string> = {}) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Beast', text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '1',
    ...extra,
  });
const FLYER = creature('Skyfarer', 'Flying');
const SWAMPER = creature('Marsh Stalker', 'Swampwalk');
const RED_WARD = creature('Red Warden', 'Protection from red');
const BLUE_WARD = creature('Blue Warden', 'Protection from blue');
const FEARSOME = creature('Dread Beast', 'Fear');
const GUARD = creature('Door Guard', 'Defender');
const SPRINTER = creature('Sprinter', 'Haste');
const HEXER = creature('Hexer', 'Hexproof');
const TRAMPLER = creature('Bulldozer', 'Trample');
// "As long as you control a Forest, ~ has first strike": the card gives itself the keyword, so it has none printed (ruling 2014-11-24, Battle Brawler).
const BRAWLER = creature('Brawler', 'As long as you control a Forest, ~ has first strike.');
const EXILER = parsed(
  'SYNTHETIC Exiler',
  'Instant',
  'Exile target creature card from a graveyard.',
  { manaCost: '{B}', colors: ['B'] },
);

const SEPARATE = [
  FLYER,
  SWAMPER,
  RED_WARD,
  BLUE_WARD,
  FEARSOME,
  GUARD,
  SPRINTER,
  HEXER,
  TRAMPLER,
  BRAWLER,
];

const base = (seats: 2 | 3 | 4) => {
  let b = scenario({ seats }).define(CAIRN).define(SOULFLAYER).define(EXILER);
  for (const card of SEPARATE) b = b.define(card);
  return b;
};

type Game = ReturnType<ReturnType<typeof base>['build']>;

const viewOf = (g: Game, id: ObjectId, viewer = 0) => {
  const o = getView(g.state, viewer).battlefield.find((p) => p.id === id);
  if (o === undefined) throw new Error(`${id} is not on the battlefield`);
  return o;
};
const keywordsOf = (g: Game, id: ObjectId) => [...viewOf(g, id).keywords].sort();

describe('the grammar reads the real cards', () => {
  test.each([
    ['Cairn Wanderer', 'Creature — Shapeshifter', CAIRN_TEXT, '{4}{B}', 'allGraveyards'],
    ['Soulflayer', 'Creature — Demon', SOULFLAYER_TEXT, '{4}{B}{B}', 'delved'],
  ])(
    '%s is fully supported through the grammar only',
    (name, typeLine, oracleText, manaCost, cards) => {
      const imported = parseOnly(
        syntheticCard({ name, typeLine, oracleText, manaCost, power: '4', toughness: '4' }),
      );
      expect(imported.support.status).toBe('supported');
      expect(imported.support.unparsed).toEqual([]);
      const text = JSON.stringify(imported.definition.faces[0]?.abilities);
      expect(text).toContain('"kind":"grantKeywordsOfCards"');
      expect(text).toContain(`"cards":"${cards}"`);
    },
  );

  test('the list of Cairn Wanderer names the kinds in the order written, the variants are read from the cards', () => {
    const face = CAIRN.faces[0];
    const grant = face?.abilities.find(
      (a) => a.kind === 'static' && a.static.kind === 'grantKeywordsOfCards',
    );
    expect(grant?.kind === 'static' && grant.static.kind === 'grantKeywordsOfCards').toBe(true);
    if (grant?.kind !== 'static' || grant.static.kind !== 'grantKeywordsOfCards') return;
    expect(grant.static.keywords).toEqual([
      'flying',
      'fear',
      'firstStrike',
      'doubleStrike',
      'deathtouch',
      'haste',
      'landwalk',
      'lifelink',
      'protection',
      'reach',
      'trample',
      'shroud',
      'vigilance',
    ]);
  });

  test('one keyword with no second sentence reads too, and a different keyword in the two halves does not', () => {
    const lone = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lone Wanderer',
        typeLine: 'Creature — Shapeshifter',
        oracleText:
          'As long as a creature card with flying is in a graveyard, this creature has flying.',
        manaCost: '{4}{B}',
        power: '4',
        toughness: '4',
      }),
    );
    expect(lone.support.status).toBe('supported');
    const mixed = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Mixed Wanderer',
        typeLine: 'Creature — Shapeshifter',
        oracleText:
          'As long as a creature card with flying is in a graveyard, this creature has reach. The same is true for fear.',
        manaCost: '{4}{B}',
        power: '4',
        toughness: '4',
      }),
    );
    expect(mixed.support.status).toBe('unsupported');
  });
});

describe('Cairn Wanderer', () => {
  const cairnId = (g: Game, seat = 0): ObjectId =>
    g.id({ name: 'Cairn Wanderer', zone: 'battlefield', seat });

  test('takes the keywords of the creature cards of every graveyard, landwalk and protection as the cards have them (4 seats)', () => {
    const g = base(4)
      .seat(0)
      .battlefield('Cairn Wanderer')
      .graveyard(RED_WARD.name, GUARD.name)
      .seat(1)
      .graveyard(SWAMPER.name)
      .seat(2)
      .graveyard(FLYER.name, BRAWLER.name)
      .seat(3)
      .graveyard(FEARSOME.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = cairnId(g);
    // `landwalk` is listed once, whatever the land types (CR 702.14e); the keyword is there with the variant of the card.
    expect(keywordsOf(g, id)).toEqual(['changeling', 'fear', 'flying', 'landwalk', 'protection']);
    expect(viewOf(g, id).landwalks).toEqual(['Swamp']);
    // Defender is not in the list, and the Brawler gives itself first strike, which it does not print.
    expect(keywordsOf(g, id)).not.toContain('defender');
    expect(keywordsOf(g, id)).not.toContain('firstStrike');
    g.expect.invariants();
  });

  test('protection from red is protection from red: a red spell cannot target it, with protection from blue it can', () => {
    const game = (ward: string) =>
      base(2)
        .seat(0)
        .battlefield('Cairn Wanderer')
        .graveyard(ward)
        .seat(1)
        .hand('Lightning Bolt')
        .battlefield('Mountain')
        .at('precombatMain', { active: 1, turn: 3 })
        .build();
    expect(() =>
      game(RED_WARD.name)
        .act(1)
        .cast('Lightning Bolt', { targets: ['Cairn Wanderer'], pay: true }),
    ).toThrow();
    const g = game(BLUE_WARD.name);
    g.act(1).cast('Lightning Bolt', { targets: ['Cairn Wanderer'], pay: true });
    g.passAll();
    g.expect.damage('Cairn Wanderer', 3);
  });

  test('a card leaving the graveyard takes its keyword away, and a card arriving brings it (3 seats)', () => {
    const g = base(3)
      .seat(0)
      .hand(EXILER.name)
      .battlefield('Cairn Wanderer', 'Swamp')
      .graveyard(FLYER.name)
      .seat(2)
      .graveyard(SPRINTER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const id = cairnId(g);
    expect(keywordsOf(g, id)).toEqual(['changeling', 'flying', 'haste']);
    g.act(0).cast(EXILER.name, { targets: [FLYER.name], pay: true });
    g.passAll();
    g.expect.zone(FLYER.name, 'exile', { seat: 0 });
    expect(keywordsOf(g, id)).toEqual(['changeling', 'haste']);
    g.expect.invariants();
  });

  test('creature cards on the battlefield or in a hand are not in a graveyard, and a keyword that is not listed gives nothing', () => {
    const g = base(2)
      .seat(0)
      .battlefield('Cairn Wanderer', FLYER.name)
      .hand(TRAMPLER.name)
      .graveyard(GUARD.name)
      .seat(1)
      .exile(SPRINTER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(keywordsOf(g, cairnId(g))).toEqual(['changeling']);
  });

  test('two Wanderers each have the keywords of the cards only: no loop, nothing copied from each other (3 seats)', () => {
    const g = base(3)
      .seat(0)
      .battlefield('Cairn Wanderer', 'Cairn Wanderer')
      .graveyard(TRAMPLER.name)
      .seat(1)
      .graveyard(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    for (const w of g.find({ name: 'Cairn Wanderer', zone: 'battlefield' })) {
      expect(keywordsOf(g, w.id)).toEqual(['changeling', 'flying', 'trample']);
    }
    g.expect.invariants();
  });

  test('it counts in no zone but the battlefield: in a hand it has only what it prints', () => {
    const g = base(2)
      .seat(0)
      .hand('Cairn Wanderer')
      .graveyard(FLYER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(g.view(0).seats[0]?.hand?.find((o) => o.name === 'Cairn Wanderer')?.keywords).toEqual([
      'changeling',
    ]);
  });
});

describe('Soulflayer', () => {
  const flayerId = (g: Game): ObjectId =>
    g.id({ name: 'Soulflayer', zone: 'battlefield', seat: 0 });

  const swamps = ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'];

  test('has the keywords of the creature cards it exiled with delve, and no others (3 seats)', () => {
    const g = base(3)
      .seat(0)
      .hand('Soulflayer')
      .battlefield(...swamps)
      // Exiled (at most four, the generic mana of the cost): a flyer, a haste card, a hexproof card and a defender (not in the list). Left in the graveyard: a Brawler that gives itself
      // first strike, a trampler.
      .graveyard(FLYER.name, SPRINTER.name, HEXER.name, GUARD.name, BRAWLER.name, TRAMPLER.name)
      .seat(1)
      .graveyard(FEARSOME.name, SWAMPER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Soulflayer', {
      payOptions: [FLYER.name, SPRINTER.name, HEXER.name, GUARD.name],
      pay: true,
    });
    g.passAll();
    const id = flayerId(g);
    expect(keywordsOf(g, id)).toEqual(['delve', 'flying', 'haste', 'hexproof']);
    g.expect.invariants();
  });

  test('the keywords of its list only: protection and swampwalk are not in it, so exiling them gives nothing', () => {
    const g = base(2)
      .seat(0)
      .hand('Soulflayer')
      .battlefield(...swamps)
      .graveyard(RED_WARD.name, SWAMPER.name, FEARSOME.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Soulflayer', {
      payOptions: [RED_WARD.name, SWAMPER.name, FEARSOME.name],
      pay: true,
    });
    g.passAll();
    expect(keywordsOf(g, flayerId(g))).toEqual(['delve']);
  });

  test('cast without delve, a Soulflayer has nothing, whatever is in the graveyards or in exile', () => {
    const g = base(2)
      .seat(0)
      .hand('Soulflayer')
      .battlefield(...swamps)
      .graveyard(FLYER.name)
      .exile(SPRINTER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Soulflayer', { payOptions: [], pay: true });
    g.passAll();
    expect(keywordsOf(g, flayerId(g))).toEqual(['delve']);
  });
});
