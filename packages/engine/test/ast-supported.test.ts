// The "can the engine run it" gate of validateCard (SPEC 17.2 A7, D-007).
import { describe, expect, test } from 'vitest';
import { SUPPORTED_FEATURES } from '../src/ast/features';
import type { Keyword } from '../src/ast/types';
import { validateCard, validateCardStructure } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { FIXTURE_CARDS, fixtureCard, syntheticCard } from '../src/cards/fixtures/index';

/** The executable keywords (CR 702), each proven by a scenario test (see the list below). */
const EXECUTABLE_KEYWORDS = [
  'crew', // scenario-xx-crew
  'station', // scenario-xx-station
  'deathtouch', // scenario-05, scenario-xx-combat-deathtouch
  'defender', // scenario-xx-combat-attack-restrictions
  'doubleStrike', // scenario-06
  'enchant', // scenario-xx-auras
  'equip', // scenario-xx-equipment
  'fortify', // scenario-xx-fortification
  'entwine', // scenario-xx-entwine
  'escalate', // scenario-xx-escalate
  'firstStrike', // scenario-06
  'flash', // scenario-xx-flash
  'flashback', // scenario-xx-flashback
  'flying', // scenario-07
  'cycling', // scenario-xx-cycling
  'haste', // scenario-xx-combat-attack-restrictions
  'hexproof', // scenario-xx-hexproof-shroud
  'hexproofFrom', // convert-grammar-veil-of-summer (CR 702.11d, hexproof from blue and from black)
  'hideaway', // scenario-xx-hideaway
  'vanishing', // convert-grammar-engine-squirreled-away-g3 (CR 702.63a, Vanishing 3 on the real card)
  'indestructible', // scenario-xx-combat-deathtouch
  'kicker', // scenario-xx-kicker
  'lifelink', // scenario-xx-combat-lifelink
  'menace', // scenario-07
  'prowess', // scenario-20
  'protection', // convert-grammar-engine-p68 (D-229)
  'reach', // scenario-07
  'shroud', // scenario-xx-hexproof-shroud
  'trample', // scenario-05
  'vigilance', // scenario-xx-combat-attack-restrictions
  'ward', // scenario-19-ward
  'landwalk', // scenario-xx-landwalk
  'fear', // scenario-xx-fear-intimidate
  'intimidate', // scenario-xx-fear-intimidate
  'shadow', // scenario-xx-shadow
  'horsemanship', // scenario-xx-horsemanship
  'changeling', // scenario-xx-changeling-devoid
  'devoid', // scenario-xx-changeling-devoid
  'partner', // scenario-xx-changeling-devoid
  'partnerWith', // scenario-xx-gisa-g3-sacrifice-x
  'deckLimit', // convert-grammar-engine-witch-king (a deck-construction line, no effect in a game)
  'chooseBackground', // scenario-xx-choose-background
  'partnerCharacterSelect', // scenario-xx-partner-character-select
  'partnerFriendsForever', // scenario-xx-partner-friends-doctor
  'doctorsCompanion', // scenario-xx-partner-friends-doctor
  'companion', // parser-companion (CR 702.139a: functions outside the game, no effect in a game)
  'canBeCommander', // scenario-xx-planeswalker-commander
  'ascend', // scenario-xx-ascend
  'storied', // scenario-xx-enduring-story
  'soulbond', // scenario-xx-soulbond (D-286)
  'daybound', // scenario-xx-day-night
  'nightbound', // scenario-xx-day-night
  'exalted', // scenario-xx-exalted-annihilator
  'annihilator', // scenario-xx-exalted-annihilator
  'firebending', // scenario-xx-firebending (CR 702.189a)
  'afflict', // scenario-xx-gisa-g1-afflict (D-472)
  'dredge', // convert-grammar-engine-sultai-arisen (issue 102, Dredge 3)
  'mobilize', // convert-grammar-engine-mardu-surge (issue 101, on the real cards)
  'afterlife', // scenario-xx-afterlife (CR 702.135)
  'soulshift', // scenario-xx-soulshift (CR 702.46)
  'modular', // scenario-xx-modular (CR 702.43)
  'fading', // scenario-xx-keyword-batch-2 (CR 702.32)
  'rampage', // scenario-xx-keyword-batch-2 (CR 702.23)
  'ingest', // scenario-xx-keyword-batch-2 (CR 702.115)
  'renown', // scenario-xx-renown (CR 702.112)
  'saddle', // scenario-xx-saddle (CR 702.171)
  'fabricate', // convert-grammar-engine-mardu-surge (issue 101, on the real card)
  'graft', // scenario-xx-graft (CR 702.58)
  'bloodthirst', // cards convert-grammar-engine-eldrazi-incursion-e1 (CR 702.54)
  'backup', // convert-grammar-engine-p69 (Guardian Scalelord, on the real card)
  'persist', // scenario-xx-persist-undying
  'undying', // scenario-xx-persist-undying
  'infect', // scenario-xx-infect-toxic
  'wither', // scenario-xx-infect-toxic
  'toxic', // scenario-xx-infect-toxic
  'splitSecond', // scenario-xx-split-second
  'startYourEngines', // scenario-xx-speed-s144
  'typecycling', // scenario-xx-typecycling
  'transmute', // scenario-xx-transmute
  'outlast', // scenario-xx-outlast
  'ninjutsu', // scenario-xx-ninjutsu (CR 702.49a, unverified)
  'offering', // convert-grammar-engine-mishra-d-hellkite (CR 702.48)
  'multikicker', // scenario-xx-multikicker
  'kickerAndOr', // scenario-kicker-and-or
  'buyback', // scenario-xx-galadriel-g3-spells
  'offspring', // scenario-xx-offspring
  'squad', // scenario-xx-squad
  'splice', // scenario-splice
  'skulk', // scenario-xx-keywords2-combat
  'battleCry', // scenario-xx-keywords2-combat
  'mentor', // scenario-xx-keywords2-combat
  'evolve', // scenario-xx-keywords2-combat
  'bushido', // scenario-xx-keywords2-combat
  'flanking', // ast-abzan-armor-validate
  'extort', // scenario-xx-keywords2-extort
  'affinity', // scenario-xx-keywords2-affinity
  'undaunted', // scenario-xx-undaunted, scenario-undaunted
  'convoke', // scenario-xx-pay-options
  'improvise', // scenario-xx-pay-options
  'delve', // scenario-xx-pay-options
  'cascade', // scenario-xx-cascade
  'casualty', // convert-grammar-engine-maestros-g1
  'conspire', // convert-grammar-engine-arcane-g11
  'demonstrate', // scenario-xx-prismari-g3-demonstrate (D-665)
  'retrace', // scenario-xx-prismari-g3-retrace (D-667)
  'jumpStart', // scenario-xx-jump-start
  'exploit', // scenario-xx-exploit
  'champion', // scenario-xx-champion
  'ravenous', // scenario-xx-family-matters-a
  'plot', // scenario-xx-plot
  'compleated', // convert-grammar-engine-blight-curse-oneoffs-b
  'aftermath', // scenario-xx-aftermath
  'unearth', // scenario-xx-unearth
  'encore', // scenario-xx-encore
  'scavenge', // scenario-mutant-menace-misc-r2 (cards)
  'eternalize', // scenario-xx-hashaton-g5
  'embalm', // scenario-xx-embalm
  'devour', // scenario-xx-devour-riot
  'riot', // scenario-xx-devour-riot
  'unleash', // scenario-xx-unleash
  'sunburst', // convert-grammar-engine-sunburst (Counter Intelligence deck, group 1)
  'echo', // scenario-xx-echo
  'suspend', // scenario-xx-suspend
  'cumulativeUpkeep', // scenario-xx-cumulative-upkeep
  'storm', // scenario-xx-storm
  'gravestorm', // convert-grammar-engine-issue58-d
  'replicate', // scenario-xx-replicate
  'gift', // scenario-xx-gift
  'livingWeapon', // scenario-xx-living-weapon
  'jobSelect', // convert-grammar-engine-p49 (Job select, D-206)
  'forMirrodin', // convert-grammar-engine-rebellion-g1 (For Mirrodin!, CR 702.163)
  'fuse', // scenario-xx-fuse, convert-grammar-engine-fuse (Fuse, CR 702.102)
  'readAhead', // scenario-xx-read-ahead
  'rebound', // convert-grammar-engine-scions-e
  'recover', // cards: convert-grammar-engine-deathdancer-g1
  'cipher', // scenario-xx-cipher
  'paradigm', // scenario-xx-paradigm
  'reconfigure', // scenario-xx-reconfigure
  'reinforce', // scenario-guided-nature-b
  'levelUp', // scenario-xx-leveler
  'dethrone', // scenario-xx-extra-combat
  'melee', // convert-grammar-engine-limit-break-g4 (Tifa, Martial Artist)
  'training', // convert-grammar-engine-fallout-keywords (Elder Arthur Maxson)
  'enlist', // convert-grammar-engine-fallout-keywords (Aradesh, the Founder)
  'myriad', // scenario-xx-extra-combat
  'decayed', // scenario-xx-gisa-g5-decayed (D-478)
];

/** Keyword abilities that exist in the AST but that the engine does not execute yet. */
// Empty since D-229: protection from a color is executed.
const NOT_EXECUTABLE_KEYWORDS: readonly string[] = [];

function cardWithKeyword(keyword: Keyword): CardDefinition {
  const base = syntheticCard('SYNTHETIC Vanilla 2/2');
  const face = base.faces[0];
  if (!face) throw new Error('no face');
  return {
    ...base,
    faces: [{ ...face, abilities: [{ kind: 'keyword', keyword }] }],
  };
}

/** CR 702.156a: ravenous reads the X of the mana cost, so its sample has an {X} in the cost. */
function xCardWithKeyword(keyword: Keyword): CardDefinition {
  const card = cardWithKeyword(keyword);
  const face = card.faces[0];
  if (!face) throw new Error('no face');
  return { ...card, faces: [{ ...face, manaCost: ['X', '1'] }] };
}

/** CR 702.88a: rebound is on an instant or a sorcery, so its sample is a sorcery with a spell. */
function sorceryWithKeyword(keyword: Keyword): CardDefinition {
  const base = fixtureCard('Divination');
  const face = base.faces[0];
  if (!face) throw new Error('no face');
  return { ...base, faces: [{ ...face, abilities: [{ kind: 'keyword', keyword }] }] };
}

const KEYWORD_SAMPLES: Record<string, Keyword> = {
  flying: { kind: 'flying' },
  firstStrike: { kind: 'firstStrike' },
  doubleStrike: { kind: 'doubleStrike' },
  deathtouch: { kind: 'deathtouch' },
  defender: { kind: 'defender' },
  haste: { kind: 'haste' },
  hexproof: { kind: 'hexproof' },
  hexproofFrom: { kind: 'hexproofFrom', colors: ['U', 'B'] },
  shroud: { kind: 'shroud' },
  indestructible: { kind: 'indestructible' },
  lifelink: { kind: 'lifelink' },
  menace: { kind: 'menace' },
  reach: { kind: 'reach' },
  trample: { kind: 'trample' },
  vigilance: { kind: 'vigilance' },
  flash: { kind: 'flash' },
  cycling: { kind: 'cycling', cost: [{ kind: 'mana', symbols: ['2'] }] },
  enchant: { kind: 'enchant', filter: { types: ['creature'] } },
  equip: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] },
  fortify: { kind: 'fortify', cost: [{ kind: 'mana', symbols: ['1'] }] },
  reinforce: { kind: 'reinforce', count: 1, cost: [{ kind: 'mana', symbols: ['1'] }] },
  recover: { kind: 'recover', cost: [{ kind: 'mana', symbols: ['2', 'B'] }] },
  kicker: { kind: 'kicker', cost: [{ kind: 'mana', symbols: ['2'] }] },
  prowess: { kind: 'prowess' },
  flashback: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['2'] }] },
  ward: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['2'] }] },
  crew: { kind: 'crew', power: 2 },
  station: { kind: 'station' },
  landwalk: { kind: 'landwalk', landType: 'Island' },
  fear: { kind: 'fear' },
  intimidate: { kind: 'intimidate' },
  shadow: { kind: 'shadow' },
  horsemanship: { kind: 'horsemanship' },
  soulshift: { kind: 'soulshift', count: 2 },
  modular: { kind: 'modular', count: 2 },
  fading: { kind: 'fading', count: 3 },
  rampage: { kind: 'rampage', count: 2 },
  ingest: { kind: 'ingest' },
  renown: { kind: 'renown', count: 1 },
  saddle: { kind: 'saddle', power: 2 },
  changeling: { kind: 'changeling' },
  devoid: { kind: 'devoid' },
  partner: { kind: 'partner' },
  partnerWith: { kind: 'partnerWith', name: 'SYNTHETIC Partner Quarry' },
  deckLimit: { kind: 'deckLimit', limit: 9 },
  chooseBackground: { kind: 'chooseBackground' },
  partnerCharacterSelect: { kind: 'partnerCharacterSelect' },
  partnerFriendsForever: { kind: 'partnerFriendsForever' },
  doctorsCompanion: { kind: 'doctorsCompanion' },
  companion: { kind: 'companion', condition: { kind: 'noRepeatedManaSymbol' } },
  canBeCommander: { kind: 'canBeCommander' },
  ascend: { kind: 'ascend' },
  storied: { kind: 'storied' },
  soulbond: { kind: 'soulbond' },
  daybound: { kind: 'daybound' },
  nightbound: { kind: 'nightbound' },
  exalted: { kind: 'exalted' },
  annihilator: { kind: 'annihilator', count: 2 },
  firebending: { kind: 'firebending', count: 2 },
  afflict: { kind: 'afflict', count: 3 },
  dredge: { kind: 'dredge', count: 3 },
  mobilize: { kind: 'mobilize', count: 1 },
  afterlife: { kind: 'afterlife', count: 1 },
  fabricate: { kind: 'fabricate', count: 2 },
  graft: { kind: 'graft', count: 3 },
  bloodthirst: { kind: 'bloodthirst', count: 2 },
  backup: { kind: 'backup', count: 1 },
  persist: { kind: 'persist' },
  undying: { kind: 'undying' },
  infect: { kind: 'infect' },
  wither: { kind: 'wither' },
  toxic: { kind: 'toxic', count: 1 },
  splitSecond: { kind: 'splitSecond' },
  startYourEngines: { kind: 'startYourEngines' },
  typecycling: {
    kind: 'typecycling',
    filter: { subtypes: ['Island'] },
    cost: [{ kind: 'mana', symbols: ['2'] }],
  },
  ninjutsu: { kind: 'ninjutsu', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] },
  transmute: { kind: 'transmute', cost: [{ kind: 'mana', symbols: ['1'] }] },
  outlast: { kind: 'outlast', cost: [{ kind: 'mana', symbols: ['1'] }] },
  offering: { kind: 'offering', filter: { types: ['artifact'] } },
  multikicker: { kind: 'multikicker', cost: [{ kind: 'mana', symbols: ['2'] }] },
  kickerAndOr: {
    kind: 'kickerAndOr',
    costs: [[{ kind: 'mana', symbols: ['G'] }], [{ kind: 'mana', symbols: ['1', 'U'] }]],
  },
  buyback: { kind: 'buyback', cost: [{ kind: 'mana', symbols: ['2'] }] },
  offspring: { kind: 'offspring', cost: [{ kind: 'mana', symbols: ['1'] }] },
  squad: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['1', 'W'] }] },
  splice: { kind: 'splice', onto: 'Arcane', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] },
  skulk: { kind: 'skulk' },
  battleCry: { kind: 'battleCry' },
  mentor: { kind: 'mentor' },
  evolve: { kind: 'evolve' },
  bushido: { kind: 'bushido', count: 1 },
  flanking: { kind: 'flanking' },
  extort: { kind: 'extort' },
  affinity: { kind: 'affinity', filter: { types: ['artifact'] } },
  undaunted: { kind: 'undaunted' },
  convoke: { kind: 'convoke' },
  improvise: { kind: 'improvise' },
  delve: { kind: 'delve' },
  cascade: { kind: 'cascade' },
  casualty: { kind: 'casualty', count: 2 },
  conspire: { kind: 'conspire' },
  demonstrate: { kind: 'demonstrate' },
  retrace: { kind: 'retrace' },
  jumpStart: { kind: 'jumpStart' },
  exploit: { kind: 'exploit' },
  champion: { kind: 'champion', filter: { subtypes: ['Elf'] } },
  ravenous: { kind: 'ravenous' },
  plot: { kind: 'plot', cost: [{ kind: 'mana', symbols: ['2', 'U'] }] },
  compleated: { kind: 'compleated' },
  aftermath: { kind: 'aftermath' },
  fuse: { kind: 'fuse' },
  unearth: { kind: 'unearth', cost: [{ kind: 'mana', symbols: ['R'] }] },
  encore: { kind: 'encore', cost: [{ kind: 'mana', symbols: ['3', 'R'] }] },
  scavenge: { kind: 'scavenge', cost: [{ kind: 'mana', symbols: ['2', 'G'] }] },
  eternalize: { kind: 'eternalize', cost: [{ kind: 'mana', symbols: ['5', 'U', 'U'] }] },
  embalm: { kind: 'embalm', cost: [{ kind: 'mana', symbols: ['5', 'W'] }] },
  devour: { kind: 'devour', count: 2 },
  riot: { kind: 'riot' },
  unleash: { kind: 'unleash' },
  sunburst: { kind: 'sunburst' },
  echo: { kind: 'echo', cost: [{ kind: 'mana', symbols: ['1', 'R'] }] },
  suspend: { kind: 'suspend', count: 2, cost: [{ kind: 'mana', symbols: ['R'] }] },
  cumulativeUpkeep: { kind: 'cumulativeUpkeep', cost: [{ kind: 'mana', symbols: ['1'] }] },
  storm: { kind: 'storm' },
  gravestorm: { kind: 'gravestorm' },
  replicate: { kind: 'replicate', cost: [{ kind: 'mana', symbols: ['R'] }] },
  gift: { kind: 'gift', gift: 'card' },
  livingWeapon: { kind: 'livingWeapon' },
  jobSelect: { kind: 'jobSelect' },
  forMirrodin: { kind: 'forMirrodin' },
  escalate: { kind: 'escalate', cost: [{ kind: 'mana', symbols: ['1'] }] },
  entwine: { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['2'] }] },
  hideaway: { kind: 'hideaway', count: 3 },
  vanishing: { kind: 'vanishing', count: 3 },
  dethrone: { kind: 'dethrone' },
  melee: { kind: 'melee' },
  training: { kind: 'training' },
  enlist: { kind: 'enlist' },
  readAhead: { kind: 'readAhead' },
  rebound: { kind: 'rebound' },
  cipher: { kind: 'cipher' },
  paradigm: { kind: 'paradigm' },
  reconfigure: { kind: 'reconfigure', cost: [{ kind: 'mana', symbols: ['2', 'U'] }] },
  levelUp: { kind: 'levelUp', cost: [{ kind: 'mana', symbols: ['1', 'G'] }] },
  myriad: { kind: 'myriad' },
  decayed: { kind: 'decayed' },
  protection: { kind: 'protection', from: 'color', colors: ['R'] },
};

function asUnsupported(card: CardDefinition): CardDefinition {
  return { ...card, support: 'unsupported' };
}

describe('supported feature gate', () => {
  test('every real fixture is executable', () => {
    for (const card of Object.values(FIXTURE_CARDS)) {
      expect(validateCard(card), card.name).toEqual([]);
    }
  });

  test('triggered abilities the engine runs are accepted', () => {
    for (const name of [
      'SYNTHETIC Welcome Gain Three',
      'SYNTHETIC Sacrifice Dragon',
      'SYNTHETIC Dies Treasure Creature',
      'SYNTHETIC Landfall Tokenmaker',
    ]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
  });

  test('cards creating a Food or a Clue token are executable', () => {
    for (const name of ['SYNTHETIC Food Maker', 'SYNTHETIC Clue Maker', 'SYNTHETIC Feast Scout']) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
  });

  test('an X spell and a modal spell are executable (D-103, D-114)', () => {
    expect(validateCard(syntheticCard('SYNTHETIC X Draw'))).toEqual([]);
    expect(validateCard(syntheticCard('SYNTHETIC Modal Choice'))).toEqual([]);
  });

  test('keyword abilities the engine executes are accepted; the others are rejected', () => {
    // SYNTHETIC Flying Lifelinker uses only flying and lifelink, which combat executes now.
    expect(validateCard(syntheticCard('SYNTHETIC Flying Lifelinker'))).toEqual([]);
    // Its activated ability ({T}: 1 damage to any target) runs since slice S3.
    expect(validateCard(syntheticCard('SYNTHETIC Pinger'))).toEqual([]);
    for (const kind of EXECUTABLE_KEYWORDS) {
      // Only an Aura has an enchant ability (CR 702.5a), so its sample is checked on one.
      // Only an instant or a sorcery has flashback (CR 702.34a).
      const card =
        kind === 'enchant'
          ? syntheticCard('SYNTHETIC Wings Aura')
          : kind === 'flashback'
            ? syntheticCard('SYNTHETIC Flash Gain')
            : // Only an instant or a sorcery has buyback (CR 702.27a).
              kind === 'buyback'
              ? syntheticCard('SYNTHETIC Buyback Peek')
              : // Splice (CR 702.47a) belongs to an instant or sorcery whose text is a plain effect.
                kind === 'splice'
                ? syntheticCard('SYNTHETIC Splice Life')
                : // Only an Equipment has living weapon (CR 702.92a).
                  kind === 'livingWeapon'
                  ? syntheticCard('SYNTHETIC Husk Blade')
                  : // Job select (CR 702.182a) is an Equipment's too.
                    kind === 'jobSelect' || kind === 'forMirrodin'
                    ? syntheticCard('SYNTHETIC Job Blade')
                    : // D-145: escalate belongs to a modal spell, Hideaway to a permanent (CR 702.120a, 702.75a).
                      kind === 'escalate'
                      ? syntheticCard('SYNTHETIC Escalating Charm')
                      : kind === 'entwine'
                        ? syntheticCard('SYNTHETIC Entwined Charm')
                        : kind === 'hideaway'
                          ? syntheticCard('SYNTHETIC Hidden Cache')
                          : // CR 702.145: daybound and nightbound belong to the faces of a transforming card.
                            kind === 'daybound' || kind === 'nightbound'
                            ? syntheticCard('SYNTHETIC Dayfang Cub // Nightfang Wolf')
                            : // D-151: read ahead belongs to a Saga with chapter abilities (CR 702.155b).
                              kind === 'aftermath'
                              ? syntheticCard('SYNTHETIC Rite // Toll')
                              : kind === 'fuse'
                                ? // CR 702.102a: fuse belongs to a split card.
                                  syntheticCard('SYNTHETIC Flare // Rust')
                                : kind === 'readAhead'
                                  ? syntheticCard('SYNTHETIC Reading Rite')
                                  : kind === 'reconfigure'
                                    ? // CR 702.151: an Equipment creature.
                                      syntheticCard('SYNTHETIC Reconfigure Blade')
                                    : kind === 'levelUp'
                                      ? // CR 702.87b: level up belongs to a leveler card.
                                        syntheticCard('SYNTHETIC Leveler')
                                      : kind === 'rebound' ||
                                          kind === 'cipher' ||
                                          kind === 'paradigm'
                                        ? sorceryWithKeyword(KEYWORD_SAMPLES[kind] as Keyword)
                                        : kind === 'ravenous'
                                          ? xCardWithKeyword(KEYWORD_SAMPLES[kind] as Keyword)
                                          : cardWithKeyword(KEYWORD_SAMPLES[kind] as Keyword);
      expect(validateCard(card), kind).toEqual([]);
    }
    for (const kind of NOT_EXECUTABLE_KEYWORDS) {
      const issues = validateCard(cardWithKeyword(KEYWORD_SAMPLES[kind] as Keyword));
      expect(
        issues.map((i) => i.message),
        kind,
      ).toEqual([expect.stringContaining(`keyword "${kind}" is not implemented`)]);
      expect(issues[0]?.path, kind).toBe('faces[0].abilities[0].keyword');
    }
  });

  test('a keyword is flagged unsupported honestly: marked unsupported, the same card has no feature issues', () => {
    const card = asUnsupported(
      cardWithKeyword({ kind: 'protection', from: 'color', colors: ['R'] }),
    );
    expect(validateCard(card)).toEqual(validateCardStructure(card));
  });

  test('the planeswalker and battle card types are executable', () => {
    expect(validateCard(syntheticCard('SYNTHETIC Vanilla Planeswalker'))).toEqual([]);
    expect(validateCard(syntheticCard('SYNTHETIC Vanilla Battle'))).toEqual([]);
  });

  test('the same cards are honest when marked unsupported: no feature issues, structure still checked', () => {
    for (const name of ['SYNTHETIC Food Maker', 'SYNTHETIC Pinger']) {
      const card = asUnsupported(syntheticCard(name));
      expect(validateCard(card)).toEqual(validateCardStructure(card));
    }
  });

  test('the registry matches what the engine implements today', () => {
    expect([...SUPPORTED_FEATURES.triggerKinds].sort()).toEqual(
      [
        'activatesAbility',
        'attackBatch',
        'attacks',
        'becomesAttached',
        'becomesUnattached',
        'becomesBlocked',
        'becomesBlockedBy',
        'becomesCrewed',
        'becomesMonarch',
        'becomesMonstrous',
        'becomesRenowned',
        'becomesTapped',
        'becomesUntapped',
        'becomesTarget',
        'becomesUnblocked',
        'blocks',
        'castSpell',
        'cleanupStep',
        'cycled',
        'chapter',
        'choosesTargets',
        // D-596: "When this Class becomes level N".
        'classLevel',
        'dealsCombatDamage',
        'dealsDamage',
        'dealtDamage',
        'combatDamageBatch',
        'damageBatch',
        // CR 903.9 (Myth Unbound): "whenever your commander is put into the command zone".
        'commanderToCommandZone',
        'countersAdded',
        'crimeCommitted',
        'destroyedByEffect',
        'dies',
        'diesBatch',
        'discarded',
        'cyclesCard',
        // CR 709.5h: "When you unlock this door".
        'doorUnlocked',
        'drawn',
        'dungeonCompleted',
        'endStep',
        'energyGained',
        'entersBatch',
        'entersBattlefield',
        'entersCausesTrigger',
        'attacksCausesTrigger',
        'evolves',
        // Glorybringer: "When you do" after exerting.
        'exerted',
        // CR 702.154a: the linked "when you do" of Enlist.
        'enlists',
        // CR 700.14: "Whenever you expend N".
        'expend',
        'exiledFromLibraryOrGraveyard',
        // CR 603.2c (Hero of Bretagard): cards put into exile from your hand or permanents your spell or ability exiles.
        'exiledBatch',
        'phasedOutBatch',
        'exploits',
        'gainsControlOfThis',
        'losesControlOfThis',
        // CR 714.2d (Narci, Fable Singer): "the final chapter ability of a Saga you control resolves".
        'finalChapterResolves',
        'connives',
        'explores',
        'fights',
        'givesGift',
        'landfall',
        'lastCounterRemoved',
        'leavesBatch',
        'countersRemoved',
        'countersSpell',
        'countersPut',
        'creatureExploits',
        'leavesBattlefield',
        'leftGraveyard',
        'lifeGained',
        // CR 701.16a (issue 128).
        'investigated',
        'lifeLost',
        'losesGame',
        'milled',
        'mutates',
        'noncombatDamageDealt',
        'ownShuffle',
        'dealtDamageToPlayer',
        'damageToPlayerPrevented',
        'permanentSacrificed',
        'putIntoGraveyard',
        // D-648: "Whenever a player attacks one of your opponents".
        'playerAttacksOpponent',
        // Watcher of Hours: "Whenever you remove a time counter from this card while it's exiled".
        'removesCounterWhileExiled',
        'ringTempted',
        'rollsAtLeast',
        // Vrondiss, Barbarian Class: "Whenever you roll one or more dice".
        'rollsDice',
        // Galadriel group 3: "Whenever you roll a die's highest natural result".
        'rollsHighest',
        'roomFullyUnlocked',
        // D-513: "Whenever you scry".
        'scries',
        'searchesLibrary',
        'sourceDealsDamage',
        'state',
        'step',
        // Galadriel group 1: "Whenever you surveil".
        'surveils',
        'tappedForMana',
        'tapsForMana',
        'tokenCreated',
        'transforms',
        'turnedFaceUp',
        'playsCard',
        'proliferates',
        'unblockedAttackBatch',
        'upkeep',
        'votingFinished',
        'winsCoinFlip',
        'winsClash',
        'revealsDrawn',
      ].sort(),
    );
    expect(SUPPORTED_FEATURES.abilityKinds).toContain('triggered');
    expect(SUPPORTED_FEATURES.abilityKinds).toContain('activated');
    expect(SUPPORTED_FEATURES.effectKinds).toContain('createToken');
    expect(SUPPORTED_FEATURES.sacrificeSelectors).toEqual([
      'this',
      'choose',
      'each',
      'moved',
      'putWithThis',
      'triggerSubject',
      'target',
    ]);
    expect(SUPPORTED_FEATURES.tokenPresets).toEqual([
      'Treasure',
      'Food',
      'Clue',
      'Gold',
      'Map',
      'Gingerbrute',
      'Tarmogoyf',
      'Incubator',
      'Lander',
      'Wicked Role',
      'Virtuous Role',
      'Monster Role',
      'Royal Role',
      'Sorcerer Role',
      'Junk',
      'Mutagen',
      'Blood',
      'Powerstone',
      'Vibranium',
    ]);
    expect(SUPPORTED_FEATURES.triggerFeatures).toEqual([
      'interveningIf',
      'alone',
      'blocksCreature',
      'blockedFilter',
      'attacksAt',
      // D-135: "enters untapped" and "dies or is put into exile".
      'entersUntapped',
      'leavesToAnyOf',
      // D-145: "attacks while you don't control another Dinosaur".
      'triggerCondition',
      // D-177: "becomes the target of a spell".
      'becomesTargetSpell',
      // Professor Hojo: "one or more creatures you control become the target of an activated ability".
      'becomesTargetActivated',
      'becomesTargetOrYou',
      'castNth',
      // Issue 100: "whenever you cast your first instant or sorcery spell each turn".
      'castFirstOfKind',
      'castNthOfKind',
      'castDuringOpponentTurn',
      'castDuringYourTurn',
      // Issue 102: "enters from a graveyard" and "leaves your graveyard during your turn".
      'entersBattlefieldFromGraveyard',
      'entersBattlefieldFromYourGraveyard',
      // Exit from Exile precon (issue 168): "a land you control enters from exile".
      'entersBattlefieldFromExile',
      // The Lost and the Damned: "a land you control enters from anywhere other than your hand".
      'entersBattlefieldNotFromYourHand',
      'entersBattlefieldFromYourHand',
      'entersBattlefieldAttachedToCreature',
      'leftGraveyardDuringYourTurn',
      // Dour Port-Mage, Three Tree Scribe: "leave the battlefield without dying".
      'leavesWithoutDying',
      // Szarel, Genesis Shepherd: "Whenever you sacrifice another nontoken permanent during your turn".
      'sacrificedDuringYourTurn',
      // Ordeal of Nylea: "When you sacrifice this Aura" (the sacrificed permanent is the source).
      'sacrificedSelf',
      'sacrificedBatch',
      // Desert Warfare: "a Desert card is put into your graveyard from your hand or library".
      'putIntoGraveyardFromHand',
      'diesToOpponentsGraveyard',
      // D-510: "Whenever you tap an untapped creature an opponent controls", "if it isn't being declared as an attacker", "one or more".
      'tappedBy',
      'notAsAttacker',
      'tapBatch',
      'becomesTappedDuringYourTurn',
      'becomesTappedFirstTime',
      'entersFromGraveyard',
      // Unbound Flourishing: "activate an ability, if that ability's activation cost contains {X}".
      'activatesAbilityX',
      // Avalanche of Sector 7: "an opponent activates an ability of an artifact they control".
      'activatesAbilityOfSource',
      'activatesAbilityLoyalty',
      'activatesAbilityNinjutsu',
      'activatesAbilitySacrificed',
      // Verrak, Warped Sengir: "if life was paid to activate it" (CR 602.2).
      'activatesAbilityLifePaid',
      // Way of the Mind Sculptor: "if you removed two or more loyalty counters to activate it" (CR 606.4).
      'activatesAbilityLoyaltyRemoved',
      // Flourishing Defenses: "Whenever a -1/-1 counter is put on a creature".
      'countersAddedEach',
      // Invisible Woman, Sue Storm: "on one or more other Heroes you control" (CR 603.2c).
      'countersAddedBatch',
      'countersAddedByOpponent',
      // "Whenever one or more opponents lose life".
      'lifeLostBatch',
      'lifeLostDuringTheirTurn',
      'lifeLostDuringYourTurn',
      // Whispering Snitch: "Whenever you surveil for the first time each turn".
      'surveilsFirstEachTurn',
      'stepMonarch',
      'stepEnchantedPlayer',
      'stepFirstEachTurn',
      'stepEnchantedController',
      'castEnchantedPlayer',
      'drawEnchantedPlayer',
      'losesGameEnchantedPlayer',
      'attackBatchEnchantedPlayer',
      'attackBatchTotalPower',
      'attackBatchExactly',
      'attackBatchAttackedPlayers',
      'playerAttacksOpponentOneOrMore',
      'dealtDamageNoncombat',
      'dealtDamageExcess',
      'dealtDamageFirstTime',
      'dealtDamageOpponentSource',
      'discardedFirstTime',
      'tokenCreatedFirstTime',
      'dealtDamageBySource',
      'drawnFirstInDrawStep',
      'drawnDuringTheirTurn',
      'castSpellDuringTheirTurn',
    ]);
    expect(SUPPORTED_FEATURES.manaAbilityCostKinds).toEqual([
      'tap',
      // Skirge Familiar: "Discard a card: Add {B}."
      'discard',
      'sacrifice',
      'mana',
      'payLife',
      // Group 4 of the Vraska deck: "{T}, Mill a card" (Millikin).
      'mill',
      // D-625: "{T}, Tap an untapped creature you control: Add one mana of any color" (Jaspera Sentinel, Holdout Settlement).
      'tapPermanents',
      // "{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors" (Hazel of the Rootbloom).
      'tapPermanentsX',
      // Issue 105: "{T}, Pay {E}: Add one mana of any color" (Aether Hub).
      'energy',
      // Issue 245 (PR #280): "{T}, Remove a charge counter from this land: Add one mana of any color" (Vivid Grove).
      'removeCounters',
      // Issue 144: "{R}, {T}, Exert this land: Add {R}{R}" (Arena of Glory).
      'exert',
      // "Put a -0/-1 counter on this creature: Add {G}" (CR 118.3, 122.1).
      'putCounters',
      // "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}." (Sunken Palace, CR 118.3, 406.1, 605.3b).
      'exileFromGraveyard',
      // "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way." (Mage-Ring Network, CR 118.3, 122.1, 605.3b).
      'removeCountersAnyNumber',
      // "Exile a creature you control: Add X mana of any one color, where X is 1 plus the exiled creature's mana value" (Food Chain).
      'exilePermanent',
      'exileThis',
    ]);
    expect([...SUPPORTED_FEATURES.keywordKinds].sort()).toEqual([...EXECUTABLE_KEYWORDS].sort());
    for (const kind of NOT_EXECUTABLE_KEYWORDS) {
      expect(SUPPORTED_FEATURES.keywordKinds).not.toContain(kind);
    }
    // Every keyword the AST knows is in exactly one of the two lists.
    expect([...EXECUTABLE_KEYWORDS, ...NOT_EXECUTABLE_KEYWORDS].sort()).toEqual(
      Object.keys(KEYWORD_SAMPLES).sort(),
    );
    expect(SUPPORTED_FEATURES.cardTypes).toEqual(
      expect.arrayContaining(['planeswalker', 'battle']),
    );
    expect(SUPPORTED_FEATURES.layouts).toEqual([
      'normal',
      'split',
      'adventure',
      'modal_dfc',
      'transform',
      'saga',
      // D-235: a Class (CR 716).
      'class',
      // CR 719 (Case).
      'case',
      // D-214: a preparation card (CR 722).
      'prepare',
      // D-277: a meld card (CR 701.42, 712.4).
      'meld',
      // CR 710: a flip card.
      'flip',
      // CR 711: a leveler card.
      'leveler',
    ]);
    expect(SUPPORTED_FEATURES.effectKinds).toEqual(expect.arrayContaining(['discard', 'search']));
    expect(SUPPORTED_FEATURES.effectKinds).toContain('modifyPt');
    expect(fixtureCard('Lightning Bolt').support).toBe('supported');
  });
});
