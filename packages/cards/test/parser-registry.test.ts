// The three meta tests over the phrase-rule registry (D-065, proposal 3.9), and the checks that
// keep the registry honest: ids are unique and carry their family, every example is read by its own
// rule alone (so rule order never carries meaning), every `rejects` line is refused, and every
// rule is reached by the full pipeline.
import { describe, expect, test } from 'vitest';
import {
  ALL_RULES,
  buildRuleSet,
  compileLine,
  type PhraseRule,
  runDetailed,
  segment,
} from '../src/convert/parser/index';
import { DIGITS, firstWord, SYMBOL } from '../src/convert/parser/rules/registry';

const RULES: readonly PhraseRule<unknown>[] = ALL_RULES;
const SET = buildRuleSet(RULES);

/** Whether `rule` reads the whole of `text` (the rules of other families are available to it). */
function reads(rule: PhraseRule<unknown>, text: string) {
  return runDetailed(rule.parse, text, 0, text.length, SET);
}

describe('the first-word index', () => {
  // The index must give, for every family and word, exactly the rules that can start with that word, in registration order (the try order): a word
  // in `leading`, a class (DIGITS, SYMBOL) the word belongs to, an em-dash prefix it starts with, or no `leading` at all. Checked for every word a
  // rule names, a word none names, an empty position, digits, symbols and dash words.
  const canStart = (rule: PhraseRule<unknown>, first: string) =>
    rule.leading.length === 0 ||
    rule.leading.some(
      (entry) =>
        entry === first ||
        (entry === DIGITS && /^[0-9]/.test(first)) ||
        (entry === SYMBOL && first.startsWith('{')) ||
        (entry.endsWith('—') && first.startsWith(entry)),
    );

  test('the candidates are the rules of the family that can start with the word, in registration order', () => {
    const words = [
      ...new Set(RULES.flatMap((r) => r.leading)),
      'zzzz',
      '',
      '{t}',
      '{2}{b}',
      '3',
      '12',
      'x',
      '~',
      'kicker—pay',
      'ward—{2}',
      'slivercycling',
    ];
    for (const [family, list] of SET.byFamily) {
      for (const word of words) {
        const text = `${word} rest`;
        // What a rule is compared with: the first word as the parser reads it (a `leading` entry of several words never matches it).
        const first = firstWord(text, 0);
        const scanned = list.filter((r) => canStart(r, first)).map((r) => r.id);
        expect(
          SET.candidates(family, text, 0).map((r) => r.id),
          `${family} "${word}"`,
        ).toEqual(scanned);
      }
    }
  });

  test('a rule list is indexed once: the same list gives the same set', () => {
    expect(buildRuleSet(RULES)).toBe(SET);
  });
});

describe('registration', () => {
  test('ids are unique, start with their family, and every rule documents itself', () => {
    const ids = RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const rule of RULES) {
      expect(rule.id.startsWith(`${rule.family}.`), rule.id).toBe(true);
      expect(rule.examples.length, `${rule.id} has examples`).toBeGreaterThan(0);
      expect((rule.rejects ?? []).length, `${rule.id} has rejects`).toBeGreaterThan(0);
      expect(rule.cites.length, `${rule.id} cites the CR`).toBeGreaterThan(0);
      for (const cite of rule.cites) expect(cite, rule.id).toMatch(/^CR \d/);
    }
  });

  test('a rule can start where its `leading` words say (dispatch never hides an example)', () => {
    for (const rule of RULES) {
      for (const example of rule.examples) {
        const tried = SET.candidates(rule.family, example, 0).map((r) => r.id);
        expect(tried, `${rule.id} on "${example}"`).toContain(rule.id);
      }
    }
  });
});

describe('meta test 1: each example is read completely by exactly one rule of its family', () => {
  test.each(RULES.map((r) => [r.id, r] as const))('%s', (_id, rule) => {
    for (const example of rule.examples) {
      const readers = RULES.filter((q) => q.family === rule.family && reads(q, example).ok).map(
        (q) => q.id,
      );
      expect(readers, `"${example}"`).toEqual([rule.id]);
    }
  });

  test('the node a rule builds carries the rule id', () => {
    for (const rule of RULES) {
      for (const example of rule.examples) {
        const run = reads(rule, example);
        if (!run.ok) throw new Error(`${rule.id} does not read "${example}"`);
        const value = run.value as unknown;
        const nodes = Array.isArray(value) ? value : [value];
        for (const node of nodes) {
          const rule_ = (node as { rule?: string }).rule;
          // Amounts are spans without a rule id: their id is on the match list instead.
          if (rule_ !== undefined) expect(rule_, `${rule.id} on "${example}"`).toBe(rule.id);
          else expect(run.recognised, `${rule.id} on "${example}"`).toContain(rule.id);
        }
      }
    }
  });
});

describe('meta test 2: every rejects line fails its own rule', () => {
  test.each(RULES.map((r) => [r.id, r] as const))('%s', (_id, rule) => {
    for (const text of rule.rejects ?? []) {
      expect(reads(rule, text).ok, `"${text}"`).toBe(false);
    }
  });
});

/**
 * Meta test 3: every rule is reached by the full pipeline (segment, read, bind, lower), through a
 * line that contains one of its examples. A new rule must say how to embed its examples: the test
 * fails on a rule it has no embedding for.
 */
type Embed = { readonly face: 'spell' | 'permanent'; readonly line: (example: string) => string };

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const spell = (line: (example: string) => string): Embed => ({ face: 'spell', line });
const asIs: Embed = { face: 'permanent', line: (example) => example };

const permanent = (line: (example: string) => string): Embed => ({ face: 'permanent', line });
/** A trigger example is the condition only: it is embedded after "Whenever" and before a body. */
const whenever = permanent((e) => `Whenever ${e}, you gain 1 life.`);
const asChapter = permanent((e) => `${e} — You gain 1 life.`);
const atStep = permanent((e) => `At ${e}, you gain 1 life.`);

const EMBED: Readonly<Record<string, Embed>> = {
  'effect.copy-each-entered': permanent(
    (e) => `Whenever one or more tokens your opponents control enter, ${e}.`,
  ),
  'effect.lead-gains-keywords-and-quoted': spell((e) => `${e}`),
  'effect.exile-one-of-each': permanent((e) => `III — You may ${e}. If you do, draw a card.`),
  'trigger.cast-or-activate-self': whenever,
  'replacement.enters-as-copy-keeps-own-abilities': asIs,
  'trigger.opponents-tokens-enter': whenever,
  'static.draw-from-bottom': asIs,
  'static.first-spell-from-elsewhere-has-demonstrate': asIs,
  // The Sagas and Missy group.
  'noun.target-token-that-entered': spell((e) => `Create a token that's a copy of ${e}.`),
  'noun.each-destroyed-creature-controller': spell(
    (e) =>
      `Destroy all creatures. ${cap(e)} creates a 3/3 green Mutant creature token with deathtouch.`,
  ),
  'noun.target-named': spell((e) => `Target creature fights ${e}.`),
  'noun.library-card-list': spell(
    (e) =>
      `Reveal cards from the top of your library until you reveal ${e}. Put that card into your hand and the rest on the bottom of your library in a random order.`,
  ),
  // The goad, copy and shuffle cards of the Masters of Evil group.
  'replacement.enchanted-deals-double-combat': asIs,
  'replacement.enters-as-copy-artifact-myriad': asIs,
  'replacement.enters-as-copy-of-exiled-takeover': asIs,
  'static.prevent-and-shuffle': asIs,
  'static.creature-tokens-safe-from-own-triggers': asIs,
  'noun.target-face-up-card-they-own-in-exile': permanent(
    (e) => `Whenever ~ deals combat damage to a player, put ${e} on the bottom of their library.`,
  ),
  'static.play-historic-from-top-once': asIs,
  // Time Travel themes (Donna Noble, The Eleventh Hour).
  'keyword.vanishing-unnumbered': asIs,
  'static.self-exiled-card-abilities-and-bonus': asIs,
  'effect.untap-phase-out-while-tapped': permanent(
    (e) => `{T}: ${e.charAt(0).toUpperCase()}${e.slice(1)}.`,
  ),
  'effect.exile-until-legendary-play-while-remains': permanent((e) => `When ~ enters, ${e}.`),
  'effect.choose-up-to-then-exile-others': permanent((e) => `When ~ enters, ${e}.`),
  'effect.delayed-combat-time-travel': permanent((e) => `When ~ enters, ${e}.`),
  'trigger.opponent-with-named-acts': whenever,
  'trigger.phase-out-or-exiled-batch': whenever,
  'trigger.self-becomes-untapped-in-untap-step': whenever,
  'replacement.enters-as-copy-vanishing': asIs,
  'trigger.self-or-paired-dealt-damage': whenever,
  'token.copy-except-legendary-named': permanent((e) => `Whenever you attack, create ${e}.`),
  'keyword.enchant-creature-planeswalker-or-clue': asIs,
  'keyword.enchant-creature-or-vehicle': asIs,
  'replacement.lose-game-instead': asIs,
  'replacement.enters-as-copy-except-triggered': asIs,
  'replacement.enters-as-copy-except-triggered-controlled': asIs,
  // Faceless Menace deck (issue 202, Vesuvan Shapeshifter).
  'replacement.enters-or-turned-up-as-copy': asIs,
  'replacement.life-gain-double': asIs,
  'replacement.life-gain-to-loss': asIs,
  'replacement.life-gain-none': asIs,
  'static.opponents-must-attack': asIs,
  // Issue 114 (Aether Refinery, Izzet Generatorium): the energy a player gets.
  'replacement.energy-gain-double': asIs,
  'replacement.energy-gain-bonus': asIs,
  'replacement.mill-plus': asIs,
  'replacement.planechase': asIs,
  'replacement.exile-instead-of-your-graveyard': asIs,
  'replacement.roll-dice-extra-ignore-lowest': asIs,
  'replacement.copy-spell-extra': asIs,
  // Counter Intelligence deck, group 2 (Tekuthal).
  'replacement.proliferate-twice': asIs,
  'replacement.flip-two-coins-ignore-one': asIs,
  'replacement.mana-double': asIs,
  // Explorers of the Deep deck (Topography Tracker).
  'replacement.explore-again': asIs,
  'keyword.line': asIs,
  'replacement.enters-tapped': asIs,
  'replacement.enters-with-counters': asIs,
  'replacement.enters-with-counter-choice': asIs,
  'replacement.enters-with-counter-list': asIs,
  // Issue 245 (Vivid Grove).
  'replacement.enters-tapped-with-counters': asIs,
  'replacement.enters-tapped-unless': asIs,
  // Issue 144 (Den of the Bugbear).
  'replacement.enters-tapped-if': asIs,
  'replacement.enters-tapped-unless-pays': asIs,
  'replacement.may-enter-tapped-for-rad': asIs,
  'replacement.enters-tapped-unless-reveals': asIs,
  'replacement.enters-tapped-unless-reveals-or': asIs,
  'replacement.enters-prepared': asIs,
  'replacement.as-turned-face-up-counters': asIs,
  'replacement.as-turned-face-up-attach': asIs,
  'replacement.as-transforms-copy-linked': asIs,
  'replacement.as-transforms-emblem': asIs,
  // Danitha deck, group 4 (D-417): the keyword line of an Aura.
  'replacement.umbra-armor': asIs,
  // Gisa deck, group 5 (D-482).
  'replacement.escapes-with-counters': asIs,
  'static.no-maximum-hand-size': asIs,
  'static.each-creature-spell-has-blitz': asIs,
  'static.blitz-costs-cost-less': asIs,
  'static.devotion-bonus': asIs,
  // Stage P24: the play rules are lines of their own.
  'static.additional-land': asIs,
  'static.look-at-top': asIs,
  'static.reveal-top': asIs,
  'static.play-lands-from-top': asIs,
  'static.play-lands-and-cast-from-top': asIs,
  'static.play-lands-and-cast-from-top-for-life': asIs,
  'static.cast-once-each-turn': asIs,
  'static.cast-from-hand-free': asIs,
  'static.play-lands-from-graveyard': asIs,
  'static.play-exiled-by-you-with-counters': asIs,
  'static.play-owned-exiled-with-counters': asIs,
  'static.graveyard-play-each-type': asIs,
  // Issue 345: the play-from-the-top lines are lines of their own.
  'static.look-and-play-lands-from-top': asIs,
  'static.activate-as-though-haste': asIs,
  'static.loyalty-activation-limit': asIs,
  'static.boast-activation-limit': asIs,
  'static.attack-tax': asIs,
  'static.attack-tax-counters': asIs,
  'static.attack-tax-x': asIs,
  'static.stun-counters-cant-be-removed': asIs,
  'static.optional-untap': asIs,
  'static.reveal-first-draw': asIs,
  'keyword.enchant': asIs,
  'keyword.enchant-player': asIs,
  'keyword.enchant-opponent': asIs,
  'keyword.equip': asIs,
  'keyword.equip-or-remove-counter': asIs,
  // Creative Energy deck, group F (Salvation Colossus, Razorfield Ripper).
  'keyword.unearth-energy': asIs,
  'keyword.reconfigure-or-energy': asIs,
  'keyword.kicker': asIs,
  'keyword.kicker-and-or': asIs,
  // Grand Larceny deck, group D1 (Thieving Skydiver).
  'keyword.kicker-x': asIs,
  'keyword.multikicker': asIs,
  'keyword.flashback': asIs,
  'keyword.beam-me-up': asIs,
  // Stage P22: the named alternative costs are lines of their own.
  'keyword.overload': asIs,
  'keyword.evoke': asIs,
  'keyword.evoke-exile': asIs,
  'keyword.dash': asIs,
  'keyword.warp': asIs,
  'keyword.bestow': asIs,
  'keyword.mutate': asIs,
  // Eldrazi Incursion deck, group F (Elder Deep-Fiend).
  'keyword.emerge': asIs,
  'keyword.offering': asIs,
  // Stage P23: Spectacle, Unearth and Escape are lines of their own.
  'keyword.spectacle': asIs,
  'keyword.freerunning': asIs,
  'keyword.prowl': asIs,
  'keyword.unearth': asIs,
  // Stage P40: Encore is a line of its own, like Unearth.
  'keyword.encore': asIs,
  'keyword.scavenge': asIs,
  // Hashaton deck group 5 (D-384): Eternalize is a line of its own, like Encore.
  'keyword.eternalize': asIs,
  // Issue 104: Embalm is a line of its own, like Eternalize.
  'keyword.embalm': asIs,
  'keyword.reconfigure': asIs,
  'keyword.escape': asIs,
  'keyword.impending': asIs,
  // Awaken (CR 702.113a): the keyword line stands alone.
  'keyword.awaken': asIs,
  'keyword.blitz': asIs,
  'keyword.blitz-discard': asIs,
  'keyword.mayhem': asIs,
  'keyword.sneak': asIs,
  'keyword.web-slinging': asIs,
  'static.eminence-cost-reduction': asIs,
  'static.each-spell-cost-reduction': asIs,
  // Stage P25: Echo and Cumulative upkeep are lines of their own.
  'keyword.echo': asIs,
  'keyword.cumulative-upkeep': asIs,
  'keyword.cumulative-upkeep-pay-life': asIs,
  'keyword.cumulative-upkeep-flip-coin': asIs,
  'keyword.cumulative-upkeep-graveyard-pairs': asIs,
  // Stage P26: Suspend, Madness and Foretell are lines of their own.
  'keyword.suspend': asIs,
  'keyword.madness': asIs,
  'keyword.madness-life': asIs,
  'keyword.miracle': asIs,
  'keyword.harmonize': asIs,
  'keyword.disturb': asIs,
  'keyword.foretell': asIs,
  // Morph (CR 702.37) is a line of its own.
  'keyword.morph': asIs,
  'keyword.morph-sacrifice': asIs,
  'keyword.morph-return': asIs,
  'keyword.megamorph': asIs,
  'keyword.disguise': asIs,
  // Stage P27: Storm and Replicate are lines of their own.
  'keyword.storm': asIs,
  'keyword.gravestorm': asIs,
  'effect.delayed-combat-prepare': permanent(
    (e) => `Whenever you attack, target creature gains deathtouch until end of turn. ${cap(e)}.`,
  ),
  'effect.delayed-combat-flicker': permanent(
    (e) => `When ~ enters, target creature you control can't be blocked this turn. ${cap(e)}.`,
  ),
  'trigger.dies-own-graveyard': whenever,
  // D-654: "an enchanted creature dies".
  'trigger.enchanted-creature-dies': whenever,
  // Kestia, the Cultivator: "an enchanted creature or enchantment creature you control attacks".
  'trigger.enchanted-or-enchantment-creature-attacks': whenever,
  'trigger.aura-becomes-attached': whenever,
  'trigger.self-becomes-unattached': whenever,
  'keyword.replicate': asIs,
  'keyword.replicate-tap': asIs,
  'keyword.ward': asIs,
  'keyword.crew': asIs,
  'keyword.saddle': asIs,
  'keyword.station': asIs,
  // Fumiko the Lowblood (CR 702.45a): the card's own bushido line.
  'keyword.self-has-bushido-x': asIs,
  // Level up (CR 702.87a): the keyword line stands alone.
  'keyword.level-up': asIs,
  'token.base-pt-equal': permanent(
    (e) => `Whenever one or more nontoken creatures you control die, create ${e}.`,
  ),
  'token.copy': spell((e) => `Create ${e}.`),
  // Tempestra (CR 707.9b): a token copy of a creature, except it isn't legendary.
  'token.copy-it-not-legendary': spell((e) => `Create ${e}.`),
  // Irenicus's Vile Duplication (CR 707.9b): a token copy that has keywords and isn't legendary.
  'token.copy-token-has-and-not-legendary': spell((e) => `Create ${e}.`),
  // Kiki-Jiki, Adagia (CR 707.9b): a token copy with haste, or that is legendary.
  'token.copy-except-has-haste': spell((e) => `Create ${e}.`),
  'token.copy-except-has-haste-and-quoted': spell((e) => `Create ${e}.`),
  'token.copy-except-legendary': spell((e) => `Create ${e}.`),
  // Littjara Mirrorlake (CR 707.9b, 614.1c): a token copy that enters with an additional +1/+1 counter.
  'token.copy-enters-counter': spell((e) => `Create ${e}.`),
  'token.copy-that-creature': permanent((e) => `Whenever another creature enters, create ${e}.`),
  'token.copy-that-card': permanent((e) => `Whenever another creature enters, create ${e}.`),
  // Mishra deck, group C (Mirrorworks, Mishra, Eminent One).
  'token.copy-that-artifact': permanent((e) => `Whenever another artifact enters, create ${e}.`),
  'token.copy-except-name-additive': permanent(
    (e) => `Whenever you discard a creature card, create ${e}.`,
  ),
  // Hashaton deck group 5 (D-382): a copy with exceptions of characteristics.
  'token.copy-except': permanent((e) => `Whenever you discard a creature card, create ${e}.`),
  // Issue 103 (Will of the Temur): the same copy with exceptions that are in addition to what it copies.
  // Endless Evil: a copy of the enchanted creature with a set power and toughness.
  // Family Matters deck, group C: a copy with one exception (Helm of the Host, Echoing Assault).
  'token.copy-token-not-legendary': permanent(
    (e) => `At the beginning of your upkeep, create ${e}.`,
  ),
  'token.copy-except-one-one': permanent((e) => `Whenever you attack a player, create ${e}.`),
  'noun.target-creature-attacking-that-player': permanent(
    (e) => `Whenever you attack a player, choose ${e}.`,
  ),
  // Plasma Caster: the creature blocking the creature the Equipment is attached to.
  'noun.target-creature-blocking-attached': permanent((e) => `Pay {E}{E}: Choose ${e}. Exile it.`),
  // Serene Master: the creature the source is blocking, read by the exchange of power.
  'noun.target-creature-it-blocks': permanent(
    (e) => `Whenever ~ blocks, exchange its power and the power of ${e} until end of combat.`,
  ),
  'noun.enchanted-opponent': permanent((e) => `When ~ enters, ${e} creates a Junk token.`),
  'effect.player-creates-three-tokens': permanent((e) => `When ~ enters, ${e}.`),
  'noun.the-chosen-creature': permanent((e) => `Pay {E}{E}: Choose target creature. Exile ${e}.`),
  // Swallowed by Leviathan (issue 1101).
  'noun.the-chosen-spell': spell(
    (e) =>
      `Choose target spell. Surveil 2, then counter ${e} unless its controller pays {1} for each card in your graveyard.`,
  ),
  'noun.other-creatures-you-control-attacking-that-player': permanent(
    (e) => `Whenever ~ attacks a player, ${e} get +2/+0 until end of turn.`,
  ),
  'token.copy-except-pt': permanent((e) => `At the beginning of your upkeep, create ${e}.`),
  // Nightmare Shepherd: a copy with a set power and toughness and one more creature type.
  'token.copy-except-pt-subtype': permanent(
    (e) => `Whenever another creature enters, create ${e}.`,
  ),
  // Brenard, Ginger Sculptor: the same, with an artifact creature type and an ability in quotes.
  'token.copy-except-additive-quoted': permanent(
    (e) => `Whenever another creature enters, create ${e}`,
  ),
  // Anikthea, Hand of Erebos: the same, with the color the copy has instead of its own.
  'token.copy-not-legendary-adds-color': permanent(
    (e) => `Whenever another creature you control dies, create ${e}.`,
  ),
  'token.copy-except-added-colors': spell((e) => `Create ${e}.`),
  'token.copy-except-additive-colored': permanent(
    (e) => `Whenever you discard a creature card, create ${e}.`,
  ),
  'token.copy-except-additive': permanent(
    (e) => `Whenever you discard a creature card, create ${e}.`,
  ),
  // Dungeons of Death deck (issue 184, Phantom Steed): a copy with one more creature type.
  'token.copy-adds-subtype': permanent((e) => `Whenever ~ attacks, create ${e}.`),
  'token.copies-except-additive': permanent(
    (e) => `Whenever you discard a creature card, create ${e}.`,
  ),
  'replacement.enters-with-counters-kicked': asIs,
  // Dust Animus (issue 1148).
  'replacement.enters-with-counters-if': asIs,
  'replacement.enters-with-counters-unless-cast-from-hand': asIs,
  'replacement.enters-with-counters-if-cast-from-hand': asIs,
  'replacement.as-enters-choose': asIs,
  'replacement.enters-under-opponent-control': asIs,
  'replacement.as-enters-pay-life': asIs,
  'replacement.as-enters-remove-counters': asIs,
  'replacement.as-enters-remove-all-counters': asIs,
  'replacement.as-enters-roll-dice': asIs,
  'static.self-chosen-type': asIs,
  'static.attached': asIs,
  'static.attached-keywords-if': asIs,
  'static.monarch-controls-attached': asIs,
  'static.you-control-attached': asIs,
  'static.group-then-conditional-also': asIs,
  'static.attached-then-conditional-more': asIs,
  'static.attached-chosen-name-and-type': asIs,
  'static.group-also-conditional-suffix': asIs,
  // Seht's Tiger (issue 147): the clauses are read inside an enters trigger.
  'effect.you-gain-protection-from-chosen-color': permanent((e) => `When ~ enters, ${e}.`),
  'effect.defender-gets-rad-whenever-they-cast': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'static.permanents': asIs,
  'static.self': asIs,
  // Stage P13: what a spell costs. The statements are lines of their own.
  'static.self-cost-reduction': asIs,
  'static.self-cost-reduction-this-way': asIs,
  'static.self-cost-reduction-life-below-starting': asIs,
  'static.spells-cost-reduction': asIs,
  'static.chosen-color-cost-reduction': asIs,
  'static.first-x-spell-cost-reduction': asIs,
  'static.nth-spell-cost-reduction': asIs,
  'static.first-typed-spell-cost-reduction': asIs,
  'static.pay-life-alt-cost': asIs,
  'static.opponent-gains-life-alt-cost': asIs,
  'static.exile-hand-alt-cost': asIs,
  'static.pay-mana-alt-cost': asIs,
  'static.grant-mana-alt-cost': asIs,
  'static.spells-have-affinity': asIs,
  // Long-Lost Lances (CR 301.5): the creatures of a group that have an Equipment attached.
  'noun.creatures-that-are-equipped': permanent((e) => `${cap(e)} have first strike.`),
  'noun.target-attached-to-creature': spell((e) => `Attach ${e} to target creature you control.`),
  'noun.each-creature-enchanted-by-you': permanent(
    (e) => `${cap(e)} can't attack you or planeswalkers you control.`,
  ),
  'noun.creature-with-another-aura': permanent((e) => `Enchant ${e}`),
  'static.additional-cost': asIs,
  'static.bargain': asIs,
  'static.free-cast': asIs,
  // Stage P20: power and toughness from a count; the statements are lines of their own.
  'static.pt-count': asIs,
  'static.defines-pt': asIs,
  // Phyrexian Ingester: the value reads the cards a linked ability of the permanent exiles (CR 607.2a).
  'static.pt-exiled-creature-card': permanent((e) => e),
  'static.enter-as-copy-of-enchanted': permanent((e) => e),
  'static.self-and-enchanted-pt-count': asIs,
  'static.self-and-enchanted-pt-amount': asIs,
  'cost.discard-mana-value-x': permanent((e) => `${e}: Counter target spell with mana value X.`),
  'cost.discard': permanent((e) => `${e}: Draw a card.`),
  'cost.discard-hand': permanent((e) => `${e}: Draw a card.`),
  'cost.mill': permanent((e) => `{T}, ${e}: Add {C}.`),
  // Stage P51 (D-209): the energy cost is the payment of an "unless you pay" of a spell.
  // The Aetherdrift energy deck (issue 105).
  'trigger.permanent-put-into-graveyard': permanent((e) => `Whenever ${e}, you gain 1 life.`),
  'trigger.permanent-put-into-opponents-graveyard': permanent(
    (e) => `Whenever ${e}, that player loses 1 life.`,
  ),
  'cost.pay-energy-amount': permanent(
    (e) => `At the beginning of your upkeep, you may ${e}. If you do, draw a card.`,
  ),
  'effect.delayed-tap-when-control-lost': spell(
    (e) => `Gain control of target creature until end of turn. ${cap(e)}.`,
  ),
  'noun.target-spell-activated-or-triggered-ability': spell((e) => `Counter ${e}.`),
  'noun.target-instant-sorcery-spell-or-ability': spell((e) => `Counter ${e}.`),
  'static.triggers-additional-time-entering-types': asIs,
  'static.triggers-additional-time-entering-land': asIs,
  'static.triggers-additional-time-entering-land-or-type': asIs,
  'static.pay-energy-alt-cost-permanents': asIs,
  'static.pay-zero-alt-cost-creatures-from-exile': asIs,
  'static.pay-zero-alt-cost-colorless-from-hand': asIs,
  'static.pay-zero-alt-cost-mana-value-counters': asIs,
  'static.pay-zero-alt-cost-typed-creature-spells': asIs,
  'effect.each-player-may-choose': permanent(
    (e) => `When ~ enters, ${e}. Destroy each permanent chosen this way.`,
  ),
  'effect.each-player-chooses-and-counters': permanent((e) => `When ~ enters, ${e}.`),
  'effect.cast-instant-or-sorcery-from-linked': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'effect.destroy-chosen-this-way': permanent(
    (e) =>
      `When ~ enters, starting with you, each player may choose an artifact you don't control. ${cap(e)}.`,
  ),
  'token.copy-except-additive-types': spell((e) => `Create ${e}.`),
  'token.copy-except-pt-added-subtype': spell((e) => `Create ${e}.`),
  'modal.choose-bare': permanent(
    (e) => `{4}, {T}: ${e}. Activate only as a sorcery.\n• Draw a card.\n• You gain 1 life.`,
  ),
  'cost.pay-energy': permanent((e) => `${e}: Draw a card.`),
  'cost.pay-x-energy': permanent((e) => `{T}, ${e}: Draw X cards.`),
  'cost.energy': spell((e) => `Draw a card. Then discard a card at random unless you pay ${e}.`),
  // Kytheon, Hero of Akros (CR 508.1, 603.4): the creature and others attacked this combat, as an intervening "if".
  'condition.self-and-others-attacked-this-combat': permanent(
    (e) => `At end of combat, if ${e}, you gain 1 life.`,
  ),
  // Chandra, Fire of Kaladesh (CR 120.3, 603.4): the damage the permanent dealt this turn, as an intervening "if".
  'condition.self-has-dealt-damage-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  // Temple of Power (CR 120.2b): the noncombat damage of your red sources, as an activation restriction.
  'condition.your-noncombat-damage-this-turn': permanent(
    (e) => `{T}: Draw a card. Activate only if ${e}.`,
  ),
  // Wave of Rats (CR 510.2, 603.10a): "it" is the creature of its own dies ability.
  'condition.self-dealt-combat-damage-to-player-this-turn': permanent(
    (e) => `When ~ dies, if ${e}, you gain 1 life.`,
  ),
  // Agent Frank Horrigan (CR 508.1, 611.3a): the permanent attacked this turn, as the condition of a static ability.
  'condition.self-attacked-this-turn': permanent((e) => `~ has indestructible as long as ${e}.`),
  // Marcus, Mutant Mayor (CR 122.1, 608.2c): the creature a trigger is about has a counter.
  'condition.object-has-counter': permanent(
    (e) =>
      `Whenever a creature you control deals combat damage to a player, draw a card if ${e}. If it doesn't, put a +1/+1 counter on it.`,
  ),
  // Jason Bright, Glowing Prophet (CR 208.4b, 603.4): an intervening "if" about the creature that died.
  'condition.its-power-differs-from-base': permanent(
    (e) => `Whenever a Zombie or Mutant you control dies, if ${e}, draw a card.`,
  ),
  'condition.control-commander': permanent(
    (e) => `If ${e}, you may cast ~ without paying its mana cost.`,
  ),
  'amount.for-each': spell((e) => `Draw a card ${e}.`),
  // Galadriel deck, group 2 (D-539): two counts added.
  'amount.for-each-and-each': permanent((e) => `~ gets +1/+1 ${e}.`),
  'amount.for-each-died': permanent(
    (e) => `Nontoken creatures you control enter with an additional +1/+1 counter on them ${e}.`,
  ),
  // Flint deck (issue 685): the count of the spell's own cost reduction.
  'amount.for-each-opponents-life-lost': spell((e) => `~ costs {1} less to cast ${e}.`),
  'amount.for-each-life-gained': spell((e) => `~ costs {1} less to cast ${e}.`),
  // Cradle of Vitality: the life of the event that caused the trigger.
  'amount.for-each-life-gained-event': permanent(
    (e) => `Whenever you gain life, put a +1/+1 counter on target creature ${e}.`,
  ),
  'amount.for-each-creature-attacked': spell((e) => `~ costs {1} less to cast ${e}.`),
  'amount.number-of-opponents-attacked': permanent(
    (e) => `{T}: Choose a color. Add an amount of mana of that color equal to ${e}.`,
  ),
  'amount.for-each-opponent-you-attacked': spell((e) => `Create a Junk token ${e}.`),
  'amount.for-each-creature-dealt-combat-damage': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-opponent-attacked': spell((e) => `~ costs {1} less to cast ${e}.`),
  'amount.for-each-token': spell((e) => `~ costs {1} less to cast ${e}.`),
  // Issue 114 (Blaster Hulk, CR 107.14).
  'amount.for-each-energy-paid-or-lost': spell((e) => `~ costs {1} less to cast ${e}.`),
  // Celeborn the Wise (issue 98): the cards of the scry that caused the trigger.
  'amount.for-each-scried': permanent(
    (e) => `Whenever you scry, ~ gets +1/+1 until end of turn ${e}.`,
  ),
  'amount.number-of': spell((e) => `You gain life ${e}.`),
  // Living Lore: the mana value of the exiled card, read by the characteristic-defining ability.
  'amount.exiled-card-mana-value': permanent((e) => `~'s power and toughness are each ${e}.`),
  // Crackling Drake: the cards you own in two zones, read by the characteristic-defining ability.
  'amount.number-of-owned-in-zones': permanent((e) => `~'s power is ${e}.`),
  // Commander Spock: the limit of a mana value, read by the amount family inside its instruction.
  'amount.number-of-different-names': spell(
    (e) =>
      `Reveal the top card of your library. You may cast that card without paying its mana cost if that spell’s mana value is equal to or less than ${e}. If it’s a land card, you may put it onto the battlefield tapped. If that card is still on top of your library, draw a card.`,
  ),
  'amount.number-of-different-powers': spell(
    (e) =>
      `Search your library for up to X basic land cards, where X is ${e}. Put those cards onto the battlefield tapped, then shuffle.`,
  ),
  'cost.tap': { face: 'permanent', line: (e) => `${e}: Add {G}.` },
  'cost.mana': permanent((e) => `${e}, {T}: Add {G}.`),
  // Stage P14: a hybrid symbol is a cost of a mana ability, and "Activate only if" ends one.
  'cost.mana-hybrid': permanent((e) => `${e}, {T}: Add {G}.`),
  'restriction.if': permanent((e) => `{T}: Add {G}. ${cap(e)}`),
  'cost.sacrifice': permanent((e) => `${e}: Draw a card.`),
  'cost.pay-life': permanent((e) => `${e}: Draw a card.`),
  // Stage P16: X in the cost of an activated ability, read with an X in its effect.
  'cost.mana-x': permanent((e) => `${e}, {T}: Draw X cards.`),
  'effect.cast-face-down-masked': permanent((e) => `{X}: ${cap(e)}.`),
  'cost.pay-x-life': permanent((e) => `${e}: Draw X cards.`),
  // Group 10 of the Hashaton deck (D-386): "discard X cards" is an additional cost of a spell, and "X target creature cards" the targets that read the X it announces.
  'cost.discard-x': permanent((e) => `${e}: Draw X cards.`),
  'noun.x-target-graveyard-cards': spell((e) => `Return ${e} to your hand.`),
  // Issue 104: the number of targets of a triggered ability, set by the X its sentence defines.
  'noun.up-to-x-target-graveyard-cards': permanent(
    (e) =>
      `When ~ enters, return ${e} to the battlefield, where X is the number of opponents you have.`,
  ),
  'cost.remove-counters': permanent((e) => `${e}: Draw a card.`),
  'cost.remove-all-counters': permanent((e) => `${e}: Draw a card.`),
  'cost.remove-any-number-counters': permanent((e) => `${e}: Draw a card.`),
  'cost.roll-die': permanent((e) => `${e}: Draw a card.`),
  // Arm for Battle deck (Sunforger): the cost of an activated ability of an Equipment.
  'cost.unattach-this': permanent((e) => `{R}, ${e}: You gain 3 life.`),
  // Issue 144 (Arena of Glory).
  'cost.exert': permanent((e) => `{R}, ${e}: Draw a card.`),
  'restriction.sorcery': permanent((e) => `{1}: Draw a card. ${cap(e)}`),
  // "Activate only as an instant." (Lion's Eye Diamond) is read on a mana ability.
  'restriction.instant': permanent((e) => `{T}: Add {C}. ${cap(e)}`),
  // Feather deck, group 2 (D-444): the two restrictions in the order of Hall of Oracles.
  'restriction.sorcery-and-if': permanent((e) => `{1}: Draw a card. ${cap(e)}`),
  // Issue 345: the sorcery timing and the count of one sentence.
  'restriction.sorcery-once-each-turn': permanent((e) => `{1}: Draw a card. ${cap(e)}`),
  // Gisa deck, group 4 (D-459 to D-462): the restriction of the turn and the cost of the reveal of Tetzimoc, the reduction of Embalmer's Tools, and the sentences of Whip of
  // Erebos and Ghost Vacuum that need the instruction before them (a return from the graveyard, the exile that links).
  'restriction.during-your-turn': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.during-your-turn-once-each-turn': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.during-your-turn-and-if': permanent((e) => `{1}: Draw a card. ${e}`),
  // Defenders of Humanity: the mirror order, the condition first.
  'restriction.if-and-during-your-turn': permanent((e) => `{1}: Draw a card. ${e}`),
  // Dungeons of Death deck (issue 184, Eternal Dragon): the restriction of the upkeep.
  'restriction.during-your-upkeep': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.during-end-of-combat-step': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.during-your-turn-before-attackers': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.not-during-combat': permanent((e) => `{1}: Draw a card. ${cap(e)}`),
  // Ancestral Communion: "copy ~" is the spell of its own cast trigger.
  'effect.copy-spell': permanent((e) => `When you cast this spell, ${e}.`),
  'effect.copy-spell-per-earlier-spell': permanent(
    (e) => `Whenever you cast an instant or sorcery spell, ${e}.`,
  ),
  'restriction.opponents-only': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.any-player': permanent((e) => `{1}: Draw a card. ${e}`),
  'cost.reveal-this': permanent((e) => `{B}, ${e}: Draw a card.`),
  // Stalking Leonin: the cost of the ability that reveals the player the permanent chose secretly.
  'cost.reveal-chosen-player': permanent((e) => `${e}: Draw a card.`),
  'static.creature-ability-cost-reduction-floor': asIs,
  'static.creature-ability-cost-reduction-power': asIs,
  'static.graveyard-ability-cost-reduction': asIs,
  'static.graveyard-ability-cost-reduction-floor': asIs,
  // Food and Fellowship deck, group B: the reduction of the abilities of a group of permanents (Sam).
  'static.permanent-ability-cost-reduction': asIs,
  'static.first-artifact-ability-cost-reduction': asIs,
  // Prismari deck, group 1 (D-638, D-641, D-644): strive is the line of a sorcery, "X tokens that are copies of ..." follows "create", and the triggers are read after "Whenever".
  'static.cost-per-extra-target': spell((e) => e),
  'static.spells-cost-increase-targeting-self': asIs,
  'static.opponents-spells-from-graveyard-or-exile-cost-increase': asIs,
  'static.opponents-spells-cost-increase': asIs,
  'static.spells-cost-increase-except-casters-turn': asIs,
  'static.spells-cost-increase': asIs,
  'static.spells-cost-increase-targeting-kind': asIs,
  'static.abilities-cost-increase-targeting-kind': asIs,
  'static.opponents-tax-during-your-turn': asIs,
  'token.copies-x': permanent(
    (e) =>
      `At the beginning of combat on your turn, create ${e}, where X is the number of creatures you control.`,
  ),
  'trigger.cast-from-hand': whenever,
  'trigger.cast-from-graveyard': whenever,
  'trigger.cast-from-your-graveyard': whenever,
  'trigger.cast-from-your-library': whenever,
  'trigger.cast-from-exile': whenever,
  // Grand Larceny deck, group D1 (Ghostly Pilferer).
  'trigger.cast-not-from-hand': whenever,
  'trigger.cast-with-keyword': whenever,
  'trigger.cast-or-land-enters-from-exile': whenever,
  'trigger.land-enters-or-cast-not-from-hand': whenever,
  'trigger.token-combat-damage-batch': whenever,
  // Teenage Mutant Ninja Turtles Commander deck (Heroes in a Half Shell, Raphael, Vigor).
  'trigger.combat-damage-batch-subtypes': whenever,
  'replacement.damage-double-counters': asIs,
  'static.prevent-to-other-put-counters': asIs,
  'static.prevent-spell-damage-create-tokens': asIs,
  'static.prevent-to-attached-put-counters': asIs,
  'static.damage-to-self-put-counters': asIs,
  'static.prevent-n-from-opponent-source': asIs,
  'static.prevent-n-from-creature': asIs,
  'static.prevent-damage-to-self-by-sources': asIs,
  'trigger.enters-and-token-damage': permanent((e) => `When ${e}, you gain 1 life.`),
  'effect.exile-instead-when-leaving': permanent(
    (e) => `{T}: Return target creature card from your graveyard to the battlefield. ${cap(e)}.`,
  ),
  'effect.put-exiled-with-battlefield': permanent((e) => `{6}, {T}, Sacrifice ~: ${cap(e)}.`),
  'effect.put-target-exiled-with-battlefield': permanent((e) => `{6}, {T}: ${cap(e)}.`),
  // Sauron, the Necromancer: the delayed sentence that exiles the token it made.
  'effect.exile-made-token-unless-ring-bearer': spell(
    (e) =>
      `Create a 1/1 white Soldier creature token. At the beginning of the next end step, ${e}.`,
  ),
  // Saw in Half.
  'condition.dies-this-way': spell(
    (e) => `Destroy target creature. If ${e}, its controller gains 1 life.`,
  ),
  'token.copies-half-pt': spell(
    (e) => `Destroy target creature. If that creature dies this way, its controller creates ${e}.`,
  ),
  // Subterfuge: one target creature gains a keyword and a triggered ability for the turn.
  'effect.gain-keyword-and-ability': permanent((e) => `When ~ enters, ${e}.`),
  // Undying Malice: a creature or a group is given a triggered ability for the turn.
  'effect.gains-triggered-ability-until-end-of-turn': spell((e) => `${cap(e)}.`),
  'effect.gain-ability-all-until-end-of-turn': spell((e) => `${cap(e)}.`),
  'effect.choose-player-most-life': permanent(
    (e) => `{1}{B}, {T}: ${cap(e)}. Target creature can't be blocked this turn.`,
  ),
  'effect.cant-be-blocked-by-that-players-creatures': permanent(
    (e) => `{1}{B}, {T}: Choose a player with the most life or tied for most life. ${cap(e)}.`,
  ),
  'duration.until-end-of-turn': permanent((e) => `{1}: ~ gets +1/+1 ${e}.`),
  'keyword.cycling': asIs,
  // Stage P17: typecycling is a keyword line, the count of kicks follows a quantity of one.
  'keyword.typecycling': asIs,
  'noun.plain-permanents': spell((e) => `${cap(e)} get +1/+1 until end of turn.`),
  // A pronoun needs an antecedent: a target before it.
  'noun.it': spell((e) => `Put a +1/+1 counter on target creature. Put a +1/+1 counter on ${e}.`),
  'noun.attached-permanent': permanent((e) => `${cap(e)} gets +1/+1.`),
  'noun.other-permanents': permanent((e) => `${cap(e)} get +1/+1.`),
  'noun.other-subtype-permanents': permanent((e) => `${cap(e)} get +1/+1.`),
  'noun.bare-permanent': permanent((e) => `Enchant ${e}`),
  'noun.bare-two-colors-creature': permanent((e) => `Enchant ${e}`),
  'noun.bare-land-type': permanent((e) => `Enchant ${e}`),
  'noun.bare-land-type-you-control': permanent((e) => `Enchant ${e}`),
  // "Its controller": the pronoun needs a target before it (CR 109.4).
  'noun.its-controller': spell((e) => `Destroy target creature. ${cap(e)} gains 4 life.`),
  'noun.its-controller-or-that-player': spell(
    (e) => `~ deals 1 damage to any target. ${cap(e)} creates a 1/1 green Squirrel creature token.`,
  ),
  // Issue 279 (Curse of the Swine).
  'noun.each-exiled-controller': spell(
    (e) => `Exile X target creatures. ${cap(e)} creates a 2/2 green Boar creature token.`,
  ),
  // Terastodon: the sentence after a destroy.
  'noun.each-graveyarded-controller': spell(
    (e) =>
      `Destroy target noncreature permanent. ${cap(e)} creates a 3/3 green Elephant creature token.`,
  ),
  'noun.library-card': spell(
    (e) =>
      `Search your library for ${e}, put ${e.startsWith('up to') ? 'them' : 'it'} into your hand, then shuffle.`,
  ),
  'noun.library-cards-counted': spell(
    (e) => `Search your library for ${e}, put them into your hand, then shuffle.`,
  ),
  'noun.library-card-mana-value-n': spell(
    (e) => `Search your library for ${e} and put it onto the battlefield.`,
  ),
  'noun.library-card-mana-value-bound': spell(
    (e) => `Search your library for ${e}, reveal it, put it into your hand, then shuffle.`,
  ),
  'noun.library-card-pt-bound': spell(
    (e) => `Search your library for ${e}, reveal it, put it into your hand, then shuffle.`,
  ),
  // Urza's Saga: the cost itself, not the mana value.
  'noun.library-card-mana-cost': spell(
    (e) => `Search your library for ${e} and put it onto the battlefield.`,
  ),
  // Bag of Tricks: the mana value is the result of the die rolled before the reveal.
  'noun.library-card-mana-value-result': spell(
    (e) =>
      `Roll a d8. Reveal cards from the top of your library until you reveal ${e}. Put that card onto the battlefield and the rest on the bottom of your library in a random order.`,
  ),
  // Reality Scramble: the permanent put away is the one target of the spell.
  'noun.library-card-shares-type-with-that-permanent': spell(
    (e) =>
      `Put target permanent you own on the bottom of your library. Reveal cards from the top of your library until you reveal ${e}. Put that card onto the battlefield and the rest on the bottom of your library in a random order.`,
  ),
  'noun.library-card-mana-value-x': spell(
    (e) => `Search your library for ${e} and put it onto the battlefield.`,
  ),
  'noun.library-card-mana-value-below-power': spell(
    (e) => `Search your library for ${e} and put it onto the battlefield.`,
  ),
  'trigger.enters': whenever,
  'trigger.dies': whenever,
  'trigger.destroyed-by-spell-or-ability': whenever,
  'trigger.attacks': whenever,
  'trigger.becomes-tapped': whenever,
  'trigger.plural-self-becomes-tapped': whenever,
  'trigger.plural-self-becomes-untapped': whenever,
  // Stage P21: blocks and becomes blocked.
  'trigger.attacks-alone': whenever,
  'trigger.self-or-commander-attacks-alone': whenever,
  'trigger.blocks': whenever,
  'trigger.blocks-a-creature': whenever,
  'trigger.becomes-blocked': whenever,
  'trigger.attacks-unblocked': whenever,
  'trigger.or': whenever,
  'trigger.cast-or-enters': whenever,
  'trigger.landfall': whenever,
  // Brainstealer Dragon.
  'trigger.enters-under-your-control-opponent-owned': whenever,
  'trigger.attack-with-opponent-owned': whenever,
  'trigger.creature-not-owned-dies': whenever,
  'trigger.permanent-owned-by-another-dies': whenever,
  'trigger.creature-dealt-damage-by-self-dies': whenever,
  // Shelob, Child of Ungoliant: the source a Spider its controller controlled as it dealt the damage.
  'trigger.creature-dealt-damage-by-kind-dies': whenever,
  'trigger.sacrifice': whenever,
  // Ordeal of Nylea (CR 701.21a, 603.10a): "When you sacrifice this Aura".
  'trigger.sacrifice-self': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.sacrifice-one-or-more': permanent((e) => `Whenever ${e}, you gain 1 life.`),
  'trigger.or-subjects': whenever,
  'trigger.dies-or-subjects': whenever,
  'trigger.attached-or-another': whenever,
  'trigger.self-dies-or-another': whenever,
  'trigger.enters-from-graveyard': whenever,
  'trigger.enters-from-your-hand': whenever,
  // Infinite Reflection: "that creature" of the body is the one the Aura entered attached to.
  'trigger.enters-attached': whenever,
  'trigger.cast': whenever,
  'trigger.becomes-target': whenever,
  'trigger.upkeep': atStep,
  'trigger.enchanted-first-upkeep': atStep,
  'trigger.end-step': atStep,
  'trigger.step-of-enchanted-controller': atStep,
  // Stage P18: the other steps, a card drawn, combat damage dealt, leaving the battlefield.
  'trigger.step': atStep,
  'trigger.drawn': whenever,
  'trigger.combat-damage': whenever,
  'trigger.leaves': whenever,
  // "Unless a player pays" ends the one instruction of a triggered ability's body.
  // Crooked Scales: only an activated ability's sentence reads the repeating payment.
  'condition.unless-pays-repeat': permanent(
    (e) => `{1}, {T}: Destroy target creature you control ${e}.`,
  ),
  // Craig Boone: the damage of a reflexive ability that its target's controller may take themselves.
  'condition.unless-controller-has-source-deal-damage': permanent(
    (e) =>
      `Whenever you attack with two or more creatures, put two quest counters on ~. When you do, ~ deals 2 damage to up to one target creature ${e}.`,
  ),
  // Moon-Circuit Hacker: the discard of a combat damage trigger, skipped when the permanent entered this turn.
  'condition.unless-this-entered-this-turn': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, you may draw a card. If you do, discard a card ${e}.`,
  ),
  // Esper Sentinel: the payment is the power of the permanent with the ability.
  'condition.unless-pays-x-power': permanent(
    (e) => `Whenever an opponent casts a spell, draw a card ${e}.`,
  ),
  'condition.unless-pays': permanent(
    (e) => `Whenever an opponent casts a spell, you may draw a card ${e}.`,
  ),
  // A Saga's chapter symbol (CR 714.2): the numerals, an em dash and the effect.
  'trigger.chapter': asChapter,
  'condition.control-at-least': permanent((e) => `~ enters tapped unless ${e}.`),
  // Arvinox, the Mind Flail.
  'condition.control-at-least-not-owned': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-at-most': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-a': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-a-list': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-exact-pt-creature': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-land-kinds': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.opponent-and-you-control-lands': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.control-land-type': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.opponents-at-least': permanent((e) => `~ enters tapped unless ${e}.`),
  // An intervening "if" (CR 603.4): the condition follows the trigger, after "if".
  'condition.control-none': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.none-on-battlefield': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.no-creatures-attacked': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.prowl-cost-paid': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'amount.damage-dealt-to-opponents-this-turn': permanent(
    (e) =>
      `At the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to ${e}, return it to the battlefield.`,
  ),
  'condition.madness-cost-paid': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.kicked': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Stage P23: "unless it escaped" ends the sacrifice of a permanent in its own enters trigger.
  'condition.unless-escaped': permanent((e) => `When ~ enters, sacrifice it ${e}.`),
  'condition.unless-mana-color-spent': permanent((e) => `When ~ enters, sacrifice it ${e}.`),
  // Stage P21: "If you do," follows an offer to pay in a triggered ability's body.
  'condition.if-you-do': permanent(
    (e) => `Whenever an opponent casts a spell, you may pay {1}. If ${e}, draw a card.`,
  ),
  // Vault 112: Sadistic Simulation: "If you paid one or more {E} this way," after "Pay any amount of {E}."
  'condition.if-you-paid-energy': permanent(
    (e) =>
      `When ~ enters, pay any amount of {E}. If ${e}, create a number of 1/1 white Soldier creature tokens equal to that many.`,
  ),
  // Behemoth of Vault 0: the amount of energy paid is the mana value of the target.
  'amount.mana-value-of-target': permanent(
    (e) => `When ~ dies, you may pay an amount of {E} ${e}. When you do, destroy that permanent.`,
  ),
  // Dazzling Reflection: the life gained is the power of the target creature.
  'amount.power-of-target': spell((e) => `You gain life ${e}.`),
  'token.predefined': spell((e) => `Create ${e}.`),
  'token.custom': spell((e) => `Create ${e}.`),
  'token.custom-all-colors': spell((e) => `Create ${e}.`),
  'token.number-of': permanent((e) => `When ~ dies, create ${e}.`),
  'noun.self': spell((e) => `Put a +1/+1 counter on ${e}.`),
  'noun.a-permanent': spell((e) => `Sacrifice ${e}.`),
  'noun.each-of-up-to-permanents': spell((e) => `Put a +1/+1 counter on ${e}.`),
  // Issue 144 (Fountainport).
  'noun.a-token': permanent((e) => `Sacrifice ${e}: Draw a card.`),
  'noun.up-to-one-permanent': spell((e) => `Put two +1/+1 counters on ${e}.`),
  'noun.up-to-graveyard-cards': spell((e) => `Return ${e} to your hand.`),
  'noun.any-target': spell((e) => `~ deals 1 damage to ${e}.`),
  'noun.player': spell((e) => `~ deals 1 damage to ${e}.`),
  'noun.target-spell': spell((e) => `Counter ${e}.`),
  'noun.target-graveyard-card': spell((e) => `Exile ${e}.`),
  // Power Pack: the one card a trigger picks at random.
  'noun.target-graveyard-card-at-random': permanent((e) => `Whenever ~ attacks, exile ${e}.`),
  // Froghemoth: the targets of a combat damage trigger, as many as the damage dealt.
  'noun.up-to-that-many-target-graveyard-cards': permanent(
    (e) => `Whenever ~ deals combat damage to a player, exile ${e}.`,
  ),
  // Maestros Massacre deck, group 3 (issue 173).
  'noun.target-card-named-self': permanent(
    (e) => `At the beginning of your upkeep, return ${e} to the battlefield.`,
  ),
  'effect.copy-each-plain': spell((e) => `${cap(e)}.`),
  'token.copy-card-exiled-with-self': permanent((e) => `{3}, {T}: Create ${e}.`),
  // Skyclave Relic (CR 707.2, 110.5b): tapped token copies of the permanent itself.
  'token.copies-of-self-tapped': permanent((e) => `When ~ enters, create ${e}.`),
  'effect.counter-that-unless-life': permanent(
    (e) =>
      `Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls, ${e}.`,
  ),
  'effect.return-other-exiled-with-self-to-graveyard': permanent(
    (e) => `Whenever a nontoken creature dies, you may exile that card. If you do, ${e}.`,
  ),
  // Waste Management (CR 115.1, 404.1): up to two cards of one graveyard.
  'noun.target-cards-single-graveyard': spell((e) => `Exile ${e}.`),
  // Group 8 of the Hashaton deck (D-362): the same cards said with "in", the chosen cards, the discard condition and the rider of the cast permission.
  'noun.target-cards-in-your-graveyard': spell((e) => `Choose ${e}.`),
  'noun.up-to-n-target-cards-in-your-graveyard-total-mana-value': spell((e) => `Choose ${e}.`),
  // Sudden Salvation: cards of any graveyards that were put there from the battlefield this turn.
  'noun.target-cards-in-graveyards-put-from-battlefield': spell((e) => `Choose ${e}.`),
  'noun.the-chosen-cards': spell(
    (e) =>
      `Choose two target creature cards in your graveyard. Sacrifice a creature. If you do, return ${e} to the battlefield.`,
  ),
  'condition.discarded-spell-this-way': permanent(
    (e) => `{T}: Draw a card, then discard a card. If ${e}, you gain 1 life.`,
  ),
  'effect.may-cast': spell((e) => `${cap(e).replace('. if that', '. If that')}.`),
  'effect.may-cast-spells': spell((e) => `${cap(e)}.`),
  'effect.return-parity-graveyard-card': spell((e) => `${cap(e)}.`),
  'effect.may-cast-any-graveyard': spell((e) => `${cap(e).replace('. when', '. When')}.`),
  'noun.target-card-in-a-graveyard': spell((e) => `You may cast ${e} this turn.`),
  // The Mutant Menace deck, group "milled": the cards milled this turn, a mill trigger of each card or of the whole batch, and the player an Aura enchants.
  'noun.target-card-in-a-graveyard-milled': spell((e) => `Put ${e} onto the battlefield.`),
  'noun.enchanted-player': permanent((e) => `At the beginning of your upkeep, ${e} mills a card.`),
  'trigger.milled-each-card': whenever,
  'trigger.milled-together': whenever,
  'noun.player-graveyard': spell((e) => `Exile ${e}.`),
  // Federation Fleet deck, group F (Stonespeaker Crystal).
  'noun.any-number-target-players-graveyards': spell((e) => `Exile ${e}.`),
  'noun.all-graveyard-cards': spell((e) => `Exile ${e}.`),
  'noun.all-graveyards': spell((e) => `Exile ${e}.`),
  'noun.target-creature-attacking-you': permanent((e) => `{W}, Sacrifice ~: Exile ${e}.`),
  'noun.target-creature-attacking-you-plain': permanent(
    (e) => `Whenever you gain life, choose ${e}.`,
  ),
  'noun.target-creature-dealt-damage-to-you': permanent((e) => `{W}, {T}: Destroy ${e}.`),
  'noun.target-permanent': spell((e) => `Destroy ${e}.`),
  'noun.all-permanents': spell((e) => `Destroy ${e}.`),
  'noun.all-tokens': spell((e) => `Destroy ${e}.`),
  'noun.each-permanent': spell((e) => `Destroy ${e}.`),
  // Rampaging Yao Guai (CR 115.1, 202.3): any number of targets with a total mana value limit.
  'noun.any-number-targets-total-mana-value': spell((e) => `Destroy ${e}.`),
  // The Great Work: the permission and its exile rider are two sentences of one chapter or ability.
  'effect.cast-from-any-graveyard-and-exile': permanent((e) => `III — ${e}.`),
  // Ancient Brass Dragon: the X the sentence defines is the result of its own die.
  'noun.any-number-target-graveyard-cards-total-mana-value': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, roll a d20. When you do, put ${e} onto the battlefield under your control, where X is the result.`,
  ),
  'amount.number': spell((e) => `Draw ${e} cards.`),
  'amount.x': spell((e) => `Draw ${e} cards.`),
  // Quandrix Unlimited deck, group D2: the rounding of "half X" is written next to the X.
  'amount.half-x': spell((e) => `You gain ${e} life.`),
  'amount.twice-x': spell((e) => `You gain ${e} life.`),
  // Crackle with Power (CR 107.3a): read as the amount of a damage clause.
  'amount.times-x': spell((e) => `~ deals ${e} damage to each opponent.`),
  'amount.x-plus': spell((e) => `~ deals ${e} damage to each opponent.`),
  'amount.article': spell((e) => `Draw ${e} card.`),
  'amount.power-of': spell((e) => `Exile target creature. You gain life ${e}.`),
  'amount.that-spells-mana-value': permanent(
    (e) =>
      `Whenever you cast a spell, return up to one target nonland permanent an opponent controls with mana value less than or equal to ${e} to its owner's hand.`,
  ),
  'amount.mana-value-of': spell((e) => `Exile target creature. You lose life ${e}.`),
  'amount.times-kicked': spell((e) => `Draw a card ${e}.`),
  // Feather deck group 1 (D-450): the count of a pump, or of a draw, after "for each".
  // Meren of Clan Nel Toth: experience counters.
  'amount.experience-counters': permanent(
    (e) =>
      `At the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to ${e}, return it to the battlefield.`,
  ),
  'amount.for-each-experience-counter': spell((e) => `Draw a card ${e}.`),
  // Insatiable Hemophage: the times the creature has mutated.
  'amount.times-mutated': permanent(
    (e) =>
      `At the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to ${e}, return it to the battlefield.`,
  ),
  // Mariposa Military Base (CR 122.1i): the rad counters a player has, as an amount.
  'amount.for-each-rad-counter': spell((e) => `Draw a card ${e}.`),
  'amount.rad-counters': spell(
    (e) =>
      `At the beginning of your end step, choose target creature card in your graveyard. If that card's mana value is less than or equal to ${e}, return it to the battlefield.`,
  ),
  'condition.has-rad-counter': permanent((e) => `~ can’t be blocked as long as ${e}.`),
  'condition.they-have-no-rad-counters': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, that player gets two rad counters if ${e}. Otherwise, proliferate.`,
  ),
  'static.radiation-gains-life': asIs,
  'amount.for-each-counter-among-players-and-permanents': spell(
    (e) => `~ costs {1} less to cast ${e}.`,
  ),
  'amount.for-each-card-drawn': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-card-discarded': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-spell-cast': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-opponent-dealt-damage': permanent(
    (e) =>
      `Whenever one or more Pirates you control deal damage to your opponents, you create a Treasure token ${e}.`,
  ),
  'amount.for-each-spell-color': permanent(
    (e) => `Whenever you cast a spell, you gain 1 life ${e}.`,
  ),
  // Lock and Load (issue 121): the count of the other instants and sorceries cast this turn.
  'amount.for-each-other-spell-cast': spell((e) => `Draw a card ${e}.`),
  // Stage P28 (D-131): the amounts that read the game, the conditions about the state of the game and the player nouns.
  'amount.equal-to': spell((e) => `Exile target creature. You gain life ${e}.`),
  'amount.where-x': spell((e) => `Exile target creature. Draw X cards, ${e}.`),
  // Endurance Bobblehead: the number of targets of an activated ability, read as it is activated.
  'amount.where-x-as-activated': permanent(
    (e) => `{3}, {T}: Up to X target creatures you control get +1/+0 until end of turn, ${e}.`,
  ),
  'amount.for-each-counter-among': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-counter': spell((e) => `Draw a card ${e}.`),
  // Blitzball Stadium: the cards a creature draws when it deals combat damage.
  'amount.for-each-counter-kind': permanent(
    (e) => `Whenever ~ deals combat damage to a player, draw a card ${e}.`,
  ),
  'amount.for-each-opponent': spell((e) => `Draw a card ${e}.`),
  'amount.for-each-this-way': spell((e) => `Draw a card ${e}.`),
  // Kaima, the Fractured Calm (CR 701.15a, 608.2c): the creatures the goad before it goaded.
  'amount.for-each-goaded-this-way': spell((e) => `Goad target creature. Draw a card ${e}.`),
  'effect.put-from-among-those-cards-onto-battlefield': spell(
    () =>
      'Exile the top four cards of your library. You may put a land card from among those cards onto the battlefield.',
  ),
  'effect.put-any-number-from-among-them-onto-battlefield': spell(
    () =>
      'Exile the top four cards of your library. You may put any number of land cards from among them onto the battlefield.',
  ),
  'effect.exile-until-put-rest-bottom': spell((e) => `${cap(e)}.`),
  'effect.exile-until-put-battlefield-or-hand': spell((e) => `${cap(e)}.`),
  'effect.may-play-this-way-free': spell(
    (e) =>
      `Exile the top three cards of your library. Until the end of your next turn, you may play those cards. If ~ was cast from a graveyard, ${e}.`,
  ),
  'effect.add-mana-combination-of-two-colors': spell(
    () =>
      'Add X mana in any combination of {R} and/or {G}, where X is the number of creatures you control.',
  ),
  'effect.put-all-permanent-cards-exiled-with-then-sacrifice': permanent(
    () =>
      'At the beginning of your upkeep, exile the top four cards of your library. Put all permanent cards exiled with ~ onto the battlefield, then sacrifice it.',
  ),
  'effect.return-all-exiled-with-to-battlefield': permanent(
    (e) => `When ~ leaves the battlefield, ${e}.`,
  ),
  'effect.put-each-permanent-card-exiled-with-owner': permanent((e) => `When ~ dies, ${e}.`),
  'effect.return-n-exiled-with-rest-bottom': permanent((e) => `When ~ dies, ${e}.`),
  'amount.for-each-creature-card-among-those-cards': spell(
    (e) =>
      `Exile the top four cards of your library. Create a 1/1 blue Faerie creature token ${e}.`,
  ),
  'condition.designation': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.completed-dungeon': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.amount-count': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Deathbringer Regent (CR 603.4): the count of every player's permanents on the battlefield.
  'condition.amount-count-battlefield': permanent(
    (e) => `When ~ enters, if ${e}, you gain 1 life.`,
  ),
  'condition.amount-count-are': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Into the Story (Scions of Spellcraft deck, group D): an opponent's graveyard in an intervening "if".
  'condition.opponent-cards-in-graveyard': permanent(
    (e) => `When ~ enters, if ${e}, you gain 1 life.`,
  ),
  // Nezumi Graverobber: "that graveyard" is that of the card the sentence before exiled.
  'condition.no-cards-in-that-graveyard': permanent(
    (e) => `{1}: Exile target card from an opponent's graveyard. If ${e}, draw a card.`,
  ),
  'condition.total-stat': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.counters-among': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Selvala: the creature the trigger is about, against every other creature, at the end of a sentence.
  'condition.its-stat-greater-than-each-other': permanent(
    (e) => `Whenever another creature enters, its controller draws a card if ${e}.`,
  ),
  'condition.opponent-has-more': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Slithermuse: the player a sentence before it chose, and the difference in the stat it compared.
  'condition.chosen-player-has-more': permanent(
    (e) => `When ~ enters, choose an opponent. If ${e}, you gain 1 life.`,
  ),
  'amount.equal-to-the-difference': permanent(
    (e) =>
      `When ~ enters, choose an opponent. If that player has more cards in hand than you, draw cards ${e}.`,
  ),
  'noun.you-and-player': spell((e) => `${cap(e)} draw a card.`),
  // Zurzoth, Chaos Rider: the players of an "attack one or more players" trigger.
  'noun.you-and-those-players': permanent(
    (e) => `Whenever one or more Devils you control attack one or more players, ${e} draw a card.`,
  ),
  'noun.each-other-player': spell((e) => `${cap(e)} draws a card.`),
  'noun.each-of-your-opponents': spell((e) => `${cap(e)} draws a card.`),
  'noun.defending-player': spell((e) => `${cap(e)} draws a card.`),
  // Federation Fleet deck, group B: "each player other than its controller" after a target ("Exile target nonland permanent. ...").
  'noun.each-player-other-than-target-player': spell(
    (e) => `${cap(e)} creates a 5/5 red Dragon creature token with flying.`,
  ),
  'noun.each-player-other-than-its-controller': spell(
    (e) => `Exile target nonland permanent. ${cap(e)} creates a Treasure token.`,
  ),
  // Bounty Board: the opponents of the controller of the creature that died.
  'noun.each-of-its-controllers-opponents': permanent(
    (e) => `Whenever a creature dies, ${e} draws a card.`,
  ),
  'noun.player-to-your-right': spell((e) => `${cap(e)} draws a card.`),
  'noun.entered-chosen-player': spell((e) => `~ deals 2 damage to ${e}.`),
  // Sower of Discord: the subject of the life loss of a damage trigger.
  'noun.other-entered-chosen-player': permanent(
    (e) => `Whenever damage is dealt to one of the chosen players, ${e} also loses that much life.`,
  ),
  // Stage P21: the life lost by the instruction before it.
  'amount.life-lost-this-way': spell((e) => `Each opponent loses 1 life. You gain life ${e}.`),
  // Blood Tyrant: the counters put for each 1 life the loss before it made players lose.
  'amount.for-each-life-lost-this-way': permanent(
    (e) =>
      `At the beginning of your upkeep, each player loses 1 life. Put a +1/+1 counter on ~ ${e}.`,
  ),
  // Stage P19: the header line of a modal spell, followed by two bullets.
  // Stage P29 (D-133): the subjects of triggers and statics, "that player", "that much", the costs that tap permanents, the
  // conditions of a static ability, the death replacement and the permission to cast from the graveyard.
  'trigger.attacks-you': whenever,
  // The Spear of Bashenga (CR 725.1, 508.1b): "equipped creature attacks the monarch".
  'trigger.attacks-the-monarch': whenever,
  // M'Baku, Jabari Chieftain (CR 725.1, 603.4): the intervening "if" of an attack on one of the controller's opponents.
  'condition.attacked-player-is-monarch': permanent(
    (e) => `Whenever a creature attacks one of your opponents, if ${e}, you gain 1 life.`,
  ),
  'trigger.dealt-damage': whenever,
  'noun.that-player': permanent((e) => `Whenever an opponent draws a card, ${e} loses 1 life.`),
  'noun.that-attacking-player': permanent(
    (e) => `Whenever a player attacks one of your opponents, ${e} draws a card.`,
  ),
  'noun.the-attacking-player': permanent((e) => `Whenever a player attacks, ${e} draws a card.`),
  'amount.that-much': permanent((e) => `Whenever ~ is dealt damage, you gain ${e} life.`),
  'noun.subtype-union': permanent((e) => `${cap(e)} get +1/+1.`),
  'noun.self-and-group': permanent((e) => `${cap(e)} get +1/+1.`),
  'cost.tap-permanents': permanent((e) => `${e}: Draw a card.`),
  'cost.untap': permanent((e) => `${e}: Draw a card.`),
  'cost.forage': permanent((e) => `{2}, ${e}: Draw a card.`),
  'cost.untap-permanents': permanent((e) => `{T}, ${e}: Draw a card.`),
  'cost.tap-permanents-x': permanent((e) => `{T}, ${e}: Add X mana in any combination of colors.`),
  'condition.control-your-commander': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  'condition.life-total': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  // Survival Cache (CR 102.2).
  'condition.you-have-more-life': spell((e) => `You gain 2 life. Then if ${e}, draw a card.`),
  // Oloro (CR 113.6b, 603.4).
  'condition.this-in-command-zone': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, you gain 2 life.`,
  ),
  'condition.life-totals-both': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  'condition.life-below-half-starting': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  'condition.this-tapped': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  // Hidden Gibbons (CR 603.4): the intervening "if" of a trigger of the permanent itself.
  'condition.this-is-type': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.your-permanent-is-attacking': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  // Azula deck (issue 597): "~ is attacking", the "while" of a cast trigger; Thousand-Faced Shadow: "it's attacking", the intervening "if" of the creature's own enters trigger.
  'condition.this-attacking': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Tromokratis (CR 506.4): "it's attacking or blocking", the condition of a static ability.
  'condition.this-attacking-or-blocking': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  // CR 602.5b: "Activate only if ~ has a +1/+1 counter on it." is read after "if", like every condition.
  'condition.this-has-counter': permanent((e) => `{2}, {T}: Draw a card. Activate only if ${e}.`),
  // Issue 114 (Izzet Generatorium, CR 107.14, 602.5b).
  'condition.energy-paid-or-lost-at-least': permanent(
    (e) => `{T}: Draw a card. Activate only if ${e}.`,
  ),
  // Quandrix Unlimited deck, group F (Mana Bloom): the counters of ~ all gone, in the intervening "if" of an upkeep trigger.
  'condition.this-has-no-counters': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, return ~ to its owner's hand.`,
  ),
  // Unstoppable Slasher, Phelia, Battle Angels of Tyr: the intervening "if" of a death, a card returned by a delayed ability and "that player has more".
  'condition.it-had-no-counters': permanent(
    (e) => `When ~ dies, if ${e}, return it to the battlefield.`,
  ),
  'condition.it-entered-under-your-control': permanent(
    (e) =>
      `Whenever ~ attacks, exile target nonland permanent. At the beginning of the next end step, return that card to the battlefield under its owner's control. If ${e}, put a +1/+1 counter on ~.`,
  ),
  'condition.that-player-has-most': permanent(
    (e) => `Whenever ~ deals combat damage to a player, draw a card if ${e}.`,
  ),
  // Primordial Hydra: the count of one kind of counter on ~, after "as long as".
  'condition.this-has-counter-count': permanent((e) => `~ has trample as long as ${e}.`),
  // CR 603.4: "Whenever you cast an instant or sorcery spell, if ~ has fewer than three charge counters on it, ..." is read after "if", like every condition.
  'condition.this-counter-count': permanent(
    (e) => `Whenever you cast a spell, if ${e}, draw a card.`,
  ),
  // Prize Pig: the counters of one kind on ~, in the "Then if" sentence after the counters an instruction put on.
  'condition.there-are-counters-on-self': permanent(
    (e) => `Whenever you gain life, put that many +1/+1 counters on ~. Then if ${e}, draw a card.`,
  ),
  // Treasure Map: the counters of one kind on "it", in the "Then if" sentence after the counter an instruction put on.
  'condition.there-are-kind-counters-on-it': permanent(
    (e) => `Whenever you gain life, put that many +1/+1 counters on ~. Then if ${e}, draw a card.`,
  ),
  // Jace, Reality Sculptor: the counters of one kind among a group of permanents, as an activation restriction.
  'condition.there-are-counters-among': permanent((e) => `{T}: Add {G}. Activate only if ${e}.`),
  'condition.this-is-token': permanent((e) => `When ~ enters, if ${e}, draw a card.`),
  'static.each': asIs,
  'static.conditional-prefix': asIs,
  'static.conditional-suffix': asIs,
  'static.self-isnt-creature-unless': asIs,
  'static.attacks-most-life-opponent-unless': asIs,
  'static.cast-from-graveyard': asIs,
  'replacement.would-die': asIs,
  'replacement.exile-instead-of-opponent-graveyard': asIs,
  'replacement.exile-linked-instead-of-opponent-graveyard': asIs,
  'replacement.exile-instead-of-own-graveyard': asIs,
  'replacement.life-loss-double': asIs,
  'replacement.shuffle-into-library-instead-of-own-graveyard': asIs,
  'replacement.exile-uncycled-cycling-card-instead-of-graveyard': asIs,
  'replacement.exile-instead-of-entering-uncast': asIs,
  'replacement.exile-uncast-creature': asIs,
  // Stage P30 (D-135, D-136): the recursion slice. "Gift a card" is a line of its own; the conditions begin a sentence or follow the
  // trigger; "enters untapped" and "dies or is put into exile" are triggers; the reduction of a cost ends an activated ability.
  'keyword.gift': asIs,
  'keyword.split-second-if-kicked': asIs,
  // Pyroblast (CR 608.2c): the color of the target of an instruction before it.
  'condition.it-is-color': spell((e) => `Counter target spell if ${e}.`),
  'condition.it-matches': spell(
    (e) => `Return target creature card from your graveyard to your hand. If ${e}, draw a card.`,
  ),
  // Issue 128 (Tezzeret, Betrayer of Flesh): "If it isn't a Vehicle, ..." after an instruction that named a target.
  'condition.it-isnt-a': spell(
    (e) => `Return target creature card from your graveyard to your hand. If ${e}, draw a card.`,
  ),
  // Sauron deck (Uglúk of the White Hand): the creature that died, said as one of two creature types.
  'condition.that-was-either': permanent(
    (e) =>
      `Whenever another creature you control dies, put a +1/+1 counter on ~. If ${e}, put two +1/+1 counters on ~ instead.`,
  ),
  // Undead Unleashed deck (Wilhelt, the Rotcleaver; Prowling Geistcatcher): what a creature that died had been, as it last was.
  'condition.it-had-keyword': permanent(
    (e) => `Whenever another creature you control dies, if ${e}, you gain 1 life.`,
  ),
  'condition.that-was-token': permanent(
    (e) => `Whenever you sacrifice another creature, exile it. If ${e}, put a +1/+1 counter on ~.`,
  ),
  'condition.it-is-not-a-type': permanent(
    (e) => `When ~ dies, if ${e}, return it to the battlefield under its owner's control.`,
  ),
  'effect.choose-creatures-pay-copy-spell': permanent(
    (e) =>
      `Whenever you cast a noncreature spell that targets only ~, ${/^you may/i.test(e) ? e : `you may ${e}`}.`,
  ),
  'condition.returned-land-had-nonbasic-land-type': permanent(
    (e) =>
      `{T}, Return a land you control to its owner's hand: Draw a card. Then discard a card unless ${e}.`,
  ),
  'condition.discarded-card-matches': permanent(
    (e) => `{T}, Discard a card: Draw a card. If ${e}, you gain 1 life.`,
  ),
  // Nasty End: the test of an instruction of a spell whose additional cost sacrificed a creature (the cost is its own line).
  'condition.sacrificed-permanent-matches': spell(
    (e) => `Draw a card. If ${e}, draw two cards instead.`,
  ),
  'condition.gift-promised': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Issue 100 (Transcendent Dragon): the intervening "if" of an enters trigger of the permanent itself.
  'condition.was-cast': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Amped Raptor: the "if" of an instruction of an enters trigger about the permanent itself.
  'condition.was-cast-from-hand': permanent(
    (e) => `When ~ enters, you gain 1 life. Then if ${e}, draw a card.`,
  ),
  // Phage the Untouchable: the intervening "if" of an enters trigger of the permanent itself.
  'condition.was-not-cast': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.opponent-controls-at-least': permanent(
    (e) =>
      `{4}{B}{B}: Return this card from your graveyard to the battlefield. This ability costs {4} less to activate if ${e}.`,
  ),
  // Oakhame Adversary: a permanent of an opponent, in the condition of a reduction of the spell's own cost.
  'condition.opponent-controls-a': permanent((e) => `~ costs {2} less to cast if ${e}.`),
  // Hagra Mauling: an opponent without a basic land, in the condition of a reduction of the spell's own cost.
  'condition.opponent-controls-none': permanent((e) => `~ costs {1} less to cast if ${e}.`),
  'condition.life-at-most-half-starting': permanent((e) => `~ costs {2} less to cast if ${e}.`),
  'restriction.cost-reduction': permanent(
    (e) => `{4}{B}{B}: Return this card from your graveyard to the battlefield. ${e}`,
  ),
  'trigger.enters-state': whenever,
  'trigger.leaves-to': whenever,
  'trigger.enters-kind-or-subtype': whenever,
  'trigger.self-or-other-leaves-to': whenever,
  'noun.any-number-permanents': spell((e) => `Sacrifice ${e}.`),
  // V.A.T.S. (CR 115.1): "any number of target creatures with equal toughness" is the target of a destroy of the chosen creatures.
  'noun.any-number-targets-equal-toughness': spell(
    (e) => `Choose ${e}. Destroy the chosen creatures.`,
  ),
  // Secret Tunnel (CR 115.1, 205.3m): the targets of an evasion grant.
  'noun.targets-share-creature-type': spell((e) => `${e} can't be blocked this turn.`),
  'noun.a-greatest-permanent': spell((e) => `Target opponent sacrifices ${e}.`),
  'noun.a-fraction-of-permanents-they-control': spell((e) => `Each opponent sacrifices ${e}.`),
  'amount.that-many': spell(
    (e) => `Sacrifice any number of other permanents, then draw ${e} cards.`,
  ),
  'cost.pay-life-amount': permanent((e) => `${e}: Draw a card.`),
  'modal.choose': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.`),
  'modal.choose-commander': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.`),
  // Season of Gathering: each bullet starts with its pawprints.
  'modal.choose-pawprints': spell((e) => `${e}\n• {P} — Draw a card.\n• {P}{P} — You gain 1 life.`),
  'modal.choose-commander-trigger': permanent(
    (e) => `At the beginning of combat on your turn, ${e}\n• Draw a card.\n• You gain 1 life.`,
  ),
  // Stage P31 (D-139, D-140): the Artifacts slice. Living weapon is a line of its own; the costs come after {T} or a mana symbol; the
  // triggers, the condition after a trigger, the restrictions after an effect, the nouns in the instruction that reads them.
  'keyword.living-weapon': asIs,
  // Stage P47: "~ can be your commander." is a line of its own.
  'keyword.can-be-commander': asIs,
  // Issue 144 (CR 702.179a): "Start your engines!" is a line of its own.
  'keyword.start-your-engines': asIs,
  'cost.loyalty': permanent((e) => `${e}: Draw a card.`),
  'cost.put-counters': permanent((e) => `{T}, ${e}: Draw a card.`),
  'cost.return-to-hand': permanent((e) => `{U}, ${e}: Draw a card.`),
  'cost.exile-face-down-permanent': permanent((e) => `{U}, ${e}: Draw a card.`),
  'trigger.combat-damage-batch': whenever,
  'trigger.combat-damage-batch-goaded': whenever,
  'trigger.damage-batch': whenever,
  'trigger.tapped-for-mana': whenever,
  'trigger.land-adds-chosen-color': whenever,
  'trigger.basic-land-tapped-for-chosen-color': whenever,
  'trigger.taps-for-mana': whenever,
  'trigger.you-tap-self-for-mana': whenever,
  'trigger.state': whenever,
  // Counter Intelligence deck, group 3 (Darksteel Reactor): "~ has twenty or more charge counters on it".
  'trigger.state-has': whenever,
  // Krav & Regna deck: "you control seven or more Thrulls".
  'trigger.state-control': whenever,
  'trigger.enters-during': whenever,
  'condition.control-a-greatest-among': permanent(
    (e) => `When ~ enters, if ${e}, you gain 1 life.`,
  ),
  'amount.for-each-different-power': spell(
    (e) => `Target creature gets +1/+1 until end of turn ${e}.`,
  ),
  'condition.control-greatest': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'restriction.once-each-turn': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.no-more-than-each-turn': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.once': permanent((e) => `{1}: Draw a card. ${e}`),
  'restriction.battlefield-or-graveyard': permanent(
    (e) => `{2}{W}: Return ~ to its owner's hand. ${e}`,
  ),
  'restriction.x-not-zero': permanent((e) => `{X}{G}: Draw a card. ${e}`),
  'restriction.attacked-player-only': permanent((e) => `{2}: Draw a card. ${e}`),
  'restriction.cost-reduced-by': permanent((e) => `{4}: Draw a card. ${e}`),
  'restriction.cost-increased-by': permanent((e) => `{4}: Draw a card. ${e}`),
  'noun.attacked-by-it': permanent((e) => `Whenever ~ attacks, ~ deals 1 damage to ${e}.`),
  'noun.that-permanent-or-player': permanent(
    (e) =>
      `Whenever another source you control deals damage to a permanent or player, ~ deals 1 damage to ${e}.`,
  ),
  'noun.all-they-control': spell((e) => `Each player sacrifices ${e}.`),
  'static.cast-as-though-flash': asIs,
  'static.unlock-cost-reduction': asIs,
  'static.opposing-creatures-lose-hexproof-and-ward': asIs,
  'static.return-alt-cost': asIs,
  'static.linked-exile': asIs,
  'static.attached-unless-monarch': asIs,
  // Stage P32 (D-145, D-147): the Dinosaurs slice. Escalate and the statics are lines of their own; the trigger follows "Whenever"; the
  // conditions follow "if" (an intervening "if", or the sentence about a creature that deals damage); the nouns are operands.
  'keyword.escalate': asIs,
  'keyword.entwine': asIs,
  'static.cant-attack-block-unless': asIs,
  'static.cant-attack-block-alone': asIs,
  'static.self-plain': asIs,
  'static.cant-attack-unless-defending-player': asIs,
  'static.creatures-with-less-power-cant-block': asIs,
  'static.attached-becomes': asIs,
  'static.attached-becomes-with-ability': asIs,
  'static.attached-becomes-vehicle': asIs,
  'static.attached-becomes-land': asIs,
  'static.attached-land-creature': asIs,
  'static.attached-basic-land-type': asIs,
  'static.pt-amount': asIs,
  'trigger.attacks-while': whenever,
  'trigger.cast-above-experience': whenever,
  'trigger.cast-while': whenever,
  'trigger.dies-while-in-graveyard': permanent(
    (e) =>
      `Whenever ${e}, you may pay {1}. If you do, return ~ from your graveyard to the battlefield.`,
  ),
  'trigger.cast-self-while': permanent((e) => `When ${e}, you gain 1 life.`),
  'condition.dont-control-a': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.object-has-keyword': spell(
    (e) =>
      `Target creature you control deals damage equal to its power to target creature you don't control. If ${e}, excess damage is dealt to that creature's controller instead.`,
  ),
  'noun.target-commander': spell((e) => `Destroy ${e}.`),
  'noun.any-number-targets-you-own': spell((e) => `Return ${e} to your hand.`),
  'noun.any-number-targets': spell((e) => `~ deals X damage divided as you choose among ${e}.`),
  'noun.any-number-target-spells': spell((e) => `Exile ${e}.`),
  'noun.each-of-any-number-targets': spell((e) => `Put a +1/+1 counter on ${e}.`),
  // Prismari deck, group 2 (D-656, D-657): "creatures named ~" is the group of a restriction, "any number of targets" the targets of a divided damage.
  // Rite of the Raging Storm: a static ability of a group named by name (a card name cannot be the tilde here).
  'noun.creatures-of-players-who-chose': permanent((e) => `${cap(e)} get +3/+0.`),
  'noun.creatures-named': permanent(
    (e) => `${cap(e)} can't attack you or planeswalkers you control.`,
  ),
  'noun.creatures-named-self': permanent((e) => `{2}{U}: ${cap(e)} can't be blocked this turn.`),
  // Issue 145 (Gruff Triplets): "each creature you control named ~" is the objects of a counters effect.
  'noun.each-creature-you-control-named-self': permanent(
    (e) => `When ~ dies, put a +1/+1 counter on ${e}.`,
  ),
  'noun.any-number-of-targets': spell((e) => `~ deals 4 damage divided as you choose among ${e}.`),
  // Stage P33 (D-149, D-150): the Angels slice. The statements and the replacement are lines of their own; the triggers follow "Whenever";
  // the conditions follow "if" (an intervening "if", a trailing "if" or the "Activate only if" of an ability); the nouns are operands.
  'replacement.counters-plus': asIs,
  'replacement.counters-plus-each-kind': asIs,
  'replacement.player-counters-plus': asIs,
  'replacement.counters-double': asIs,
  'replacement.counters-double-each-kind': asIs,
  'replacement.counters-double-you-put': asIs,
  'replacement.counters-halve': asIs,
  'replacement.counters-plus-you-put': asIs,
  // Springheart Nantuko: the offer is a landfall trigger's "you may".
  'effect.may-pay-if-attached-copy-else-token': permanent(
    (e) => `Whenever a land you control enters, you may ${e}.`,
  ),
  'replacement.life-gain-bonus': asIs,
  'static.player-hexproof': asIs,
  'static.cant-lose-win': asIs,
  'static.prevent-damage-to-attached': asIs,
  'static.prevent-damage-to-self': asIs,
  'static.prevent-damage-to-self-while': asIs,
  'static.prevent-damage-around': asIs,
  'static.draw-limit': asIs,
  'static.combat-creature-limit': asIs,
  'static.combat-creature-limit-planeswalkers': asIs,
  'static.all-able-block-self': asIs,
  'static.all-able-block-self-or-enchanted': asIs,
  'static.prevent-all-but': asIs,
  'static.prevent-all-but-to-other': asIs,
  'static.prevent-damage-to-your-group': asIs,
  'static.prevent-half': asIs,
  'static.prevent-damage-to-self-remove-counter': asIs,
  'static.prevent-damage-to-self-give-control': asIs,
  'static.prevent-damage-to-self-remove-that-many-counters': asIs,
  'static.graveyard-sacrifice-alt-cost': asIs,
  'static.sacrifice-alt-cost': asIs,
  // Issue 144 (Goblin Negotiation): the number of tokens follows "create a number of ... tokens".
  'amount.excess-damage-dealt-this-way': spell(
    (e) =>
      `~ deals 3 damage to target creature. Create a number of 1/1 red Goblin creature tokens ${e}.`,
  ),
  // Science! (Fallout) deck (Bottle-Cap Blast): the tokens follow the damage of the same spell.
  'effect.if-excess-damage-create-that-many': spell(
    (e) => `~ deals 5 damage to any target. ${cap(e)}.`,
  ),
  'amount.damage-dealt-this-way': spell(
    (e) => `~ deals 3 damage to target creature. You gain life ${e}.`,
  ),
  'static.cant-cast-early': asIs,
  'static.cant-cast-unless-opponent-lost-life': asIs,
  'static.cast-only-during-step': asIs,
  // Hashaton deck, group 2 (D-363 to D-365): the static is a line of its own; the amount follows "loses life"; the cost follows "you may" in a life gain trigger.
  'static.opponents-cant-gain-life': asIs,
  'static.damage-no-life-loss': asIs,
  'static.opponents-skip-extra-turns': asIs,
  'static.players-skip-extra-turns': asIs,
  'static.skip-your-draw-step': asIs,
  // Everlasting Torment: each line stands alone.
  'static.players-cant-gain-life': asIs,
  'static.damage-cant-be-prevented': asIs,
  'static.combat-damage-by-your-creatures-cant-be-prevented': asIs,
  'static.base-pt-equal': asIs,
  'static.no-creature-entry-from-graveyard-or-library': asIs,
  'static.no-casting-from-graveyards-or-libraries': asIs,
  'static.everything-is-colorless': asIs,
  'static.prevent-your-source-damage-mill': asIs,
  'static.all-damage-as-though-wither': asIs,
  'static.creatures-entering-dont-trigger': asIs,
  'static.permanents-entering-dont-trigger-opponents': asIs,
  // Phyrexian Revoker: the line stands alone.
  'static.activated-abilities-of-chosen-name': asIs,
  'static.players-cant-activate-loyalty-abilities': asIs,
  'static.loyalty-cost-increase': asIs,
  'static.zero-loyalty-kept': asIs,
  'static.activate-loyalty-at-instant-speed': asIs,
  'static.activate-equip-at-instant-speed': asIs,
  // Sludge Monster: the line stands alone.
  'static.group-loses-abilities-base-pt': asIs,
  // Toxicrene: the line stands alone.
  'static.group-has-mana-ability-and-loses-others': asIs,
  // Curse of Conformity: the line stands alone.
  'static.group-base-pt-loses-creature-types': asIs,
  'static.opponent-search-top-only': asIs,
  'static.players-cant-search': asIs,
  'static.control-opponents-searching': asIs,
  'static.opponent-search-exiles': asIs,
  'static.opponents-who-cast-cant-attack': asIs,
  'static.opponents-who-attacked-cant-cast': asIs,
  'static.players-cant-cast-during-combat': asIs,
  'static.opponents-cant-search': asIs,
  'static.opponents-cant-cause-own-search': asIs,
  'static.self-protection-chosen-color': asIs,
  'static.self-protection-chosen-player': asIs,
  // Hashaton deck, group 6 (D-377): the statement is a line of its own.
  'static.you-and-creatures-protection-chosen-type': asIs,
  'static.you-planeswalkers-creatures-hexproof': asIs,
  'static.you-and-group-hexproof': asIs,
  'amount.attackers-of-affected': permanent(
    (e) => `At the beginning of each end step, each opponent loses life ${e}.`,
  ),
  'amount.life-lost-this-turn': permanent(
    (e) => `At the beginning of each end step, each opponent loses life ${e}.`,
  ),
  'cost.pay-life-that-much': permanent(
    (e) => `Whenever you gain life, you may ${e.toLowerCase()}. If you do, draw that many cards.`,
  ),
  'static.block-tax': asIs,
  'static.others-enter-with-counters': asIs,
  'static.others-enter-with-counters-equal-to': asIs,
  'static.others-enter-with-x-counters': asIs,
  'static.face-down-enter-with-counter': asIs,
  'static.triggers-additional-time-turned-face-up': asIs,
  'static.triggers-additional-time-drawn': asIs,
  'static.tap-alt-cost': asIs,
  'trigger.life-gained': whenever,
  'trigger.investigates': whenever,
  'trigger.life-lost': whenever,
  'trigger.energy-gained': whenever,
  'trigger.counters-added': whenever,
  // All Will Be One: counters on a permanent or a player.
  'trigger.counters-put': whenever,
  // Midnight Clock (issue 121): the Nth counter of a kind put on the permanent.
  'trigger.nth-counter-put': whenever,
  'trigger.attack-batch': whenever,
  'trigger.attack-total-power': whenever,
  'trigger.attack-with-self-or-commander': whenever,
  'effect.its-controller-may-pay-draw': permanent(
    (e) => `Whenever a creature deals combat damage to a player, ${e}.`,
  ),
  'effect.exile-top-of-target-library': permanent((e) => `{T}: ${cap(e)}.`),
  'effect.may-play-lands-cast-spells-free': permanent(
    (e) => `{T}: Exile the top two cards of your library. ${cap(e)}.`,
  ),
  'effect.exile-top-equal-to-different-names': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'effect.may-play-during-commander-attack-turns': permanent(
    (e) => `Whenever ~ attacks, exile the top two cards of your library. ${cap(e)}.`,
  ),
  'effect.may-play-during-token-attack-turns': permanent(
    (e) => `Whenever ~ attacks, exile the top card of your library. ${cap(e)}.`,
  ),
  'effect.opponents-may-create-tokens': spell((e) => `${cap(e)}.`),
  // Draconic Dissent deck, group control (Reins of Power): "that opponent" is the player a sentence before it chose as a target.
  'effect.exchange-control-of-all': spell((e) => `Target opponent loses 1 life. ${cap(e)}.`),
  'effect.double-tokens-this-turn': permanent((e) => `When ~ enters, ${e}.`),
  'trigger.opponents-dealt-combat-damage': whenever,
  // Blame Game deck (Nelly Borca, Impulsive Accuser): the combat damage the creatures of the opponents deal to the other opponents.
  'trigger.opponents-creatures-damage-opponents': whenever,
  // Corrupting Influence deck (Norn's Decree): the combat damage the creatures of the opponents deal to you.
  'trigger.opponents-creatures-damage-you': whenever,
  // Blame Game deck (Hot Pursuit): "two or more players have lost the game" in an intervening "if".
  'condition.players-have-lost': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.damage-dealt-by-type': permanent(
    (e) => `Whenever your opponents are dealt combat damage, if ${e}, you gain 1 life.`,
  ),
  'trigger.opponent-attacks': whenever,
  'trigger.player-attacks-opponent': whenever,
  'trigger.player-attacks-one-or-more-opponents': whenever,
  'trigger.unblocked-opponent-attackers': whenever,
  'trigger.player-chooses-targets': whenever,
  'trigger.you-counter-a-spell': whenever,
  'trigger.creature-blocks-self': whenever,
  'trigger.creature-deals-damage-to-self': whenever,
  'trigger.becomes-blocked-by': whenever,
  'trigger.blocks-or-becomes-blocked-by': whenever,
  'trigger.enchanted-tapped-for-mana': whenever,
  'trigger.linked-name-tapped-for-mana': whenever,
  'trigger.fortified-tapped-for-mana': whenever,
  // Lorwyn Eclipsed (Blight Curse deck): the conditions and the noun of the counter group.
  'condition.control-that-creature': permanent(
    (e) => `Whenever one or more -1/-1 counters are put on a creature, draw a card if ${e}.`,
  ),
  'condition.that-creature-had-to-attack': permanent(
    (e) => `Whenever a creature an opponent controls dies, if ${e}, draw a card.`,
  ),
  'condition.it-enlisted-a-creature-this-combat': permanent(
    (e) => `Whenever a creature you control attacks, if ${e}, draw a card.`,
  ),
  'condition.its-stat-was': permanent(
    (e) => `Whenever a creature an opponent controls dies, if ${e}, draw a card.`,
  ),
  // Wakka, Devoted Guardian: a counter put on the permanent with the ability this turn, the intervening "if" of an end step trigger.
  'condition.counter-was-put-on-self-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  // Beast, Erudite Aerialist: the counters the controller put on the permanent this turn, the condition of a keyword grant.
  'condition.you-put-counters-on-self-this-turn': permanent(
    (e) => `As long as ${e}, ~ has flying.`,
  ),
  // Shelinda, Yevon Acolyte: the creature the trigger is about against the permanent with the ability, at the end of a sentence.
  'condition.its-power-less-than-self': permanent(
    (e) => `Whenever another creature enters, its controller draws a card if ${e}.`,
  ),
  // Guardian Project: the names of the permanent the trigger is about, in the intervening "if".
  'condition.it-shares-name': permanent(
    (e) => `Whenever a nontoken creature you control enters, if ${e}, you gain 1 life.`,
  ),
  // Yuna, Grand Summoner: "that number" of the counters a permanent had, in the body of a trigger about it.
  'amount.that-number': permanent(
    (e) =>
      `Whenever another permanent you control dies, if it had one or more counters on it, put ${e} of +1/+1 counters on target creature.`,
  ),
  'condition.you-put-counter-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, ~ deals 2 damage to each opponent.`,
  ),
  'noun.its-owner': permanent((e) => `When ~ dies, ${e} draws a card.`),
  'noun.self-owner': permanent((e) => `When ~ dies, ${e} draws a card.`),
  'noun.self-controller': permanent((e) => `When ~ dies, ${e} draws a card.`),
  'condition.had-counters': permanent(
    (e) =>
      `Whenever another permanent you control leaves the battlefield, if ${e}, you gain 1 life.`,
  ),
  'condition.those-attacked-you': permanent(
    (e) => `Whenever another player attacks with two or more creatures, they draw a card if ${e}.`,
  ),
  'trigger.opponent-attacks-bare': whenever,
  'trigger.opponent-attacks-another-opponent': whenever,
  'condition.youre-defending-player': permanent(
    (e) => `Whenever a creature an opponent controls attacks, if ${e}, draw a card.`,
  ),
  'condition.they-attacked-you': permanent(
    (e) => `Whenever an opponent attacks, if ${e}, draw a card.`,
  ),
  'condition.those-attacking-you': permanent(
    (e) => `Whenever an opponent attacks with creatures, if ${e}, draw a card.`,
  ),
  // D-653: the intervening "if" of "a player attacks one of your opponents".
  'condition.attacked-has-more-life': permanent(
    (e) => `Whenever a player attacks one of your opponents, if ${e}, draw a card.`,
  ),
  // Sword Coast Sailor (CR 603.4): the intervening "if" of an attack trigger at a player.
  'condition.no-opponent-more-life-than-attacked': permanent(
    (e) => `Whenever ~ attacks a player, if ${e}, ~ can't be blocked this turn.`,
  ),
  // Norn's Decree (CR 508.1b): the intervening "if" of "a player attacks".
  'condition.attacked-players-poisoned': permanent(
    (e) => `Whenever a player attacks, if ${e}, draw a card.`,
  ),
  // Exterminator Magmarch (CR 603.4): the intervening "if" of a cast trigger about a spell that targets only a permanent an opponent controls.
  'condition.other-opponent-controls-targetable': permanent(
    (e) =>
      `Whenever you cast an instant or sorcery spell that targets only a single nonland permanent an opponent controls, if ${e}, draw a card.`,
  ),
  'condition.same-name': permanent((e) => `{2}, {T}: Draw a card. Activate only if ${e}.`),
  'noun.that-card': spell(
    (e) =>
      `Return target creature card from your graveyard to your hand. Return ${e} to the battlefield.`,
  ),
  'noun.this-card': permanent(
    (e) => `When enchanted creature dies, return ${e} to its owner's hand.`,
  ),
  'noun.those-opponents': spell(
    (e) =>
      `Choose any number of target opponents. Create X 1/1 white Soldier creature tokens, where X is the number of creatures ${e.toLowerCase()} control.`,
  ),
  // Court of Cunning: the players an "any number of target players" of the sentence before chose.
  'noun.each-of-those-players': permanent(
    (e) =>
      `At the beginning of your upkeep, any number of target players each mill two cards. If you're the monarch, ${e.toLowerCase()} mills ten cards instead.`,
  ),
  'noun.they': permanent((e) => `Whenever an opponent draws a card, ${e} lose 1 life.`),
  // Stage P34 (D-151, D-152): the Dragons slice. The statements and the replacement are lines of their own; the trigger follows "Whenever"; the
  // conditions follow "if" (an intervening "if", the trailing "if" of an activated ability) or "As long as"; the nouns are operands of damage.
  'replacement.enters-as-copy': asIs,
  'replacement.enters-as-copy-embalmed': asIs,
  'replacement.enters-as-copy-x-counters': asIs,
  'replacement.enters-as-copy-creature-bonus': asIs,
  // Issue 103 (Deceptive Frostkite).
  'replacement.enters-as-copy-except': asIs,
  'replacement.enters-as-copy-except-mana-spent': asIs,
  'replacement.enters-as-copy-extra-counters': asIs,
  'replacement.enters-as-copy-keep-name': asIs,
  'replacement.enters-as-copy-except-quoted': asIs,
  // Mystic Intellect deck (issue 204, Wall of Stolen Identity).
  'replacement.enters-as-copy-except-when-you-do-tap': asIs,
  // Dungeons of Death deck (issue 184, Phantasmal Image).
  'replacement.enters-as-copy-except-type-quoted': asIs,
  'replacement.enters-as-copy-except-not-legendary-quoted': asIs,
  'replacement.enters-as-copy-impostor': asIs,
  // Mishra deck, group C (Machine God's Effigy).
  'replacement.enters-as-copy-except-type-activated-quoted': asIs,
  'replacement.enters-as-copy-except-activated-quoted': asIs,
  'replacement.enters-as-copy-except-vehicle': asIs,
  'replacement.enters-as-copy-graveyard': asIs,
  // Issue 77 (Voq, Torchbearer).
  'replacement.enters-as-copy-graveyard-except': asIs,
  'replacement.enters-as-copy-graveyard-plain': asIs,
  'replacement.enters-exchange-text-box': asIs,
  'replacement.enters-as-copy-exile-two': asIs,
  // Counter Intelligence deck, group 3 (Phyrexian Metamorph).
  'replacement.enters-as-copy-except-types': asIs,
  // Miracle Worker deck build (issue 109), Mirrormade.
  'replacement.enters-as-copy-plain': asIs,
  'replacement.redirect-damage': asIs,
  'replacement.damage-bonus': asIs,
  'replacement.damage-bonus-counters': asIs,
  'replacement.damage-double-chosen-type': asIs,
  'replacement.damage-mill': asIs,
  'replacement.damage-mill-self': asIs,
  // Harsh Judgment (CR 614.9): damage a spell would deal to you is dealt to its controller.
  'replacement.redirect-damage-to-source-controller': asIs,
  // Saving Grace (CR 614.9): the effect of an Aura's enters trigger.
  'effect.redirect-damage-to-enchanted': permanent((e) => `When ~ enters, ${e}.`),
  'replacement.damage-bonus-noncombat': asIs,
  'replacement.damage-bonus-raise-to-power': asIs,
  'replacement.damage-bonus-another': asIs,
  'replacement.damage-bonus-power': asIs,
  'replacement.damage-double': asIs,
  'replacement.damage-double-any': asIs,
  'replacement.damage-double-opponents': asIs,
  'replacement.damage-your-sources': asIs,
  'static.unspent-mana': asIs,
  'static.attack-only-nearest-chosen': asIs,
  // Revenant Recon deck, surveil group: Enhanced Surveillance and Eye of Duskmantle say the whole ability, and the two triggers are those of Unshakable Tail and Watcher of Hours.
  'static.surveil-look-additional': asIs,
  'static.extra-vote': asIs,
  'static.extra-villainous-choice': asIs,
  'static.space-sculptor': asIs,
  'static.play-surveiled-graveyard': asIs,
  'static.play-cards-from-graveyard-your-turn': asIs,
  'trigger.enters-and-upkeep': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.upkeep-and-cast': atStep,
  'trigger.enters-and-sacrifice-self': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.remove-counter-exiled': whenever,
  'trigger.counter-removed-exiled': whenever,
  'trigger.counters-removed-self': whenever,
  'static.cast-from-top': asIs,
  'trigger.attacks-first-time': whenever,
  'condition.attacking-most-life': permanent(
    (e) => `Whenever ~ attacks, if ${e}, you gain 1 life.`,
  ),
  'condition.attackers-total-power': permanent(
    (e) => `Whenever ~ attacks, if ${e}, you gain 1 life.`,
  ),
  'condition.player-dealt-damage': permanent((e) => `{T}: Draw a card if ${e}.`),
  // Issue 41 (D-475): the intervening "if" of a second main phase trigger.
  'condition.combat-damaged-by': permanent(
    (e) => `At the beginning of your second main phase, if ${e}, you gain 1 life.`,
  ),
  // Stage P69 (D-252): the Bruna deck.
  'condition.life-above-starting': permanent(
    (e) => `At the beginning of your end step, draw a card if ${e}.`,
  ),
  // Stage P70 (D-278): the meld ability, "if you both own and control ~ and a creature named X, exile them, then meld them into Y".
  'condition.own-and-control-named': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.control-named': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'effect.meld': permanent(
    (e) =>
      `At the beginning of your end step, if you both own and control ~ and a creature named Graf Rats, ${e}.`,
  ),
  // Stage P69 (D-276): "It gains \"You can't lose the game ...\"" ends a sentence with the quote, so the line is the last of an ability.
  'effect.gain-static-ability': permanent(
    (e) => `{T}: Put a +1/+1 counter on target Angel. ${cap(e)}`,
  ),
  // Stage P69 (D-258): "sacrifice it unless you return ..." ends the one instruction of an enters trigger.
  'condition.unless-return': permanent((e) => `When ~ enters, sacrifice it ${e}.`),
  'condition.life-gained-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.you-lost-life-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.no-spell-cast-from-hand-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.entered-this-turn': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  // Whiplash Trap (CR 102.2, 400.7): the entries of one opponent alone, in an intervening "if".
  'condition.opponent-had-entered': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  // Cobra Trap (CR 701.8a): the alternative cost of mana behind the condition.
  'condition.destroyed-by-opponent': spell(
    (e) => `If ${e}, you may pay {G} rather than pay ~'s mana cost. Draw a card.`,
  ),
  // Stage P69 (D-271): the die roll and the card in the graveyard (Arden Angel).
  'effect.roll-die': spell((e) => `${cap(e)}.`),
  'effect.flip-coin-each-opponent': permanent((e) => `When ~ enters, ${e}.`),
  'effect.for-each-opponent-choose-destroy-at-random': permanent((e) => `When ~ enters, ${e}.`),
  'effect.each-player-rolls-bar-highest': permanent(
    (e) => `At the beginning of combat on your turn, ${e}.`,
  ),
  'condition.you-win-clash': spell(
    (e) => `You lose 1 life, then clash with an opponent. If ${e}, you gain 1 life.`,
  ),
  // Scattering Stroke: the sentence follows a clash; alone, "At the beginning of ..." would be a triggered ability.
  'effect.next-main-colorless-by-spell-value': spell(
    (e) => `Counter target spell. Clash with an opponent. If you win, ${e}.`,
  ),
  'effect.player-flips-coin': permanent((e) => `Whenever a player casts a spell, ${e}.`),
  'effect.counter-that-spell': permanent(
    (e) =>
      `Whenever a player casts a spell, that player flips a coin. If they lose the flip, ${e}.`,
  ),
  'effect.return-that-spell': permanent(
    (e) =>
      `Whenever you cast an instant or sorcery spell, flip a coin. If you lose the flip, ${e}.`,
  ),
  // Squee's Revenge: after the flips of a chosen number.
  'condition.you-win-all-the-flips': spell(
    (e) =>
      `Choose a number. Flip a coin that many times or until you lose a flip, whichever comes first. If ${e}, you gain 1 life.`,
  ),
  'effect.flip-coin-that-many-times-or-lose': spell((e) => `Choose a number. ${cap(e)}.`),
  'effect.flip-that-many-coins': spell((e) => `Choose a number. ${cap(e)}.`),
  'effect.extra-turn-per-heads': spell((e) => `Flip five coins. ${cap(e)}.`),
  'effect.draw-two-per-flip': spell((e) => `Flip five coins. ${cap(e)}.`),
  // Yusri: after the flips of a chosen number.
  'condition.you-won-n-flips': spell(
    (e) => `Choose a number. Flip that many coins. If ${e}, you gain 1 life.`,
  ),
  'effect.draw-per-flip-won': spell((e) => `Choose a number. Flip that many coins. ${cap(e)}.`),
  'effect.damage-per-flip-lost': spell((e) => `Choose a number. Flip that many coins. ${cap(e)}.`),
  'effect.may-cast-hand-free': spell((e) => `${cap(e)}.`),
  // Impulsive Maneuvers: about the creature a trigger is about.
  'effect.next-combat-damage-double': permanent(
    (e) => `Whenever a creature attacks, ${e.charAt(0).toLowerCase()}${e.slice(1)}.`,
  ),
  'effect.next-combat-damage-prevent': permanent(
    (e) => `Whenever a creature attacks, ${e.charAt(0).toLowerCase()}${e.slice(1)}.`,
  ),
  // Risky Move: the choice, then the hand-over, in the ability of the control trigger.
  'effect.choose-creature-and-opponent': permanent(
    (e) =>
      `When you gain control of ~ from another player, ${e.charAt(0).toLowerCase()}${e.slice(1)}.`,
  ),
  'effect.chosen-opponent-gains-control-of-chosen': permanent(
    (e) =>
      `When you gain control of ~ from another player, choose a creature you control and an opponent. ${cap(e)}.`,
  ),
  // Fiery Gambit: flips with a choice to stop.
  'effect.flip-until-lose-or-stop': spell((e) => `${cap(e)}.`),
  'effect.no-effect-after-flip-loss': spell(
    (e) => `Flip a coin until you lose a flip or choose to stop flipping. ${cap(e)}.`,
  ),
  'condition.you-win-n-or-more-flips': spell(
    (e) =>
      `Flip a coin until you lose a flip or choose to stop flipping. If ${e}, you gain 1 life.`,
  ),
  // Mirror March: after flips until the first lost one.
  'effect.for-each-flip-won': spell((e) => `Flip a coin until you lose a flip. ${cap(e)}.`),
  'condition.you-win-the-flip': spell((e) => `Flip a coin. If ${e}, you gain 1 life.`),
  'condition.die-result': spell((e) => `Roll a twenty-sided die. If ${e}, you gain 1 life.`),
  'condition.die-result-range': spell((e) => `Roll a twenty-sided die. If ${e}, you gain 1 life.`),
  // Sword of Hours: the damage dealt is the damage of the trigger that rolled the die.
  'condition.die-result-above-damage': permanent(
    (e) => `Whenever ~ deals combat damage, roll a d12. If ${e}, you gain 1 life.`,
  ),
  'condition.this-in-your-graveyard': permanent(
    (e) =>
      `At the beginning of your upkeep, if ${e}, roll a four-sided die. If the result is 1, return ~ from your graveyard to the battlefield.`,
  ),
  'noun.each-other-opponent': spell((e) => `~ deals 1 damage to ${e}.`),
  'noun.other-targets': spell((e) => `~ deals 1 damage to any target and 1 damage to ${e}.`),
  // Special Move: the second target of a bite.
  'noun.any-other-target': spell(
    (e) => `Target creature you control deals damage equal to its power to ${e}.`,
  ),
  // D-654: the Auras the controller controlled that were attached to the creature that died.
  'amount.for-each-aura-attached': permanent(
    (e) => `Whenever an enchanted creature dies, draw a card ${e}.`,
  ),
  'amount.for-each-still-exiled': spell((e) => `~ deals 2 damage to each opponent ${e}.`),
  // Stage P35 (D-176): the Korvold deck's text and token slice. The effect is a sentence of its own; the noun follows a sentence about a target.
  // Ugin, the Ineffable: the sentence about the token the instruction before it created, after an exile of the top card.
  'effect.token-leaves-return-exiled': permanent(
    (e) =>
      `+1: Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. ${cap(e)}.`,
  ),
  // Lucius the Eternal (issue 163): the sentence about the creature chosen by the instruction before it, after an exile of the card itself.
  'effect.that-creature-leaves-return-this-card': permanent(
    (e) => `When ~ dies, exile it and choose target creature an opponent controls. ${cap(e)}.`,
  ),
  'effect.it-has-ability': permanent(
    (e) =>
      `At the beginning of your upkeep, create a 0/1 colorless Eldrazi Spawn creature token. ${cap(e)}`,
  ),
  'noun.that-object': spell(
    (e) =>
      `Target creature gets +1/+1 until end of turn. ${cap(e)} gains trample until end of turn.`,
  ),
  // D-295 to D-298 (the Niv-Mizzet deck, group B): the header of a modal spell, the damage to one or two targets and the sentence about what a target was.
  'modal.choose-widen': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.\n• Scry 1.`),
  // Death Toll deck, group D: the header of a kicked modal spell, and what a destroy of the same text did.
  'modal.choose-kicked': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.\n• Scry 1.`),
  // Wail of the Forgotten: the header that widens the choice while a count of cards in a graveyard holds, and Tainted Indulgence's discard unless a count of mana values.
  'modal.choose-more-instead': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.\n• Scry 1.`),
  'condition.mana-values-among': spell((e) => `Draw two cards. Then discard a card unless ${e}.`),
  'condition.destroyed-this-way': permanent(
    (e) => `When ~ enters, you may destroy another target creature. If ${e}, you gain 1 life.`,
  ),
  'noun.one-or-two-targets': spell((e) => `~ deals 1 damage to ${e}.`),
  'noun.one-or-two-targets-bare': spell(
    (e) => `~ deals 2 damage divided as you choose among ${e}.`,
  ),
  'amount.damage-dealt-to-player-this-turn': permanent((e) => `When ~ enters, draw cards ${e}.`),
  'amount.damage-dealt-to-this-by-their-sources': permanent(
    (e) => `When ~ leaves the battlefield, each player draws cards ${e}.`,
  ),
  // Grothama, All-Devouring: the card's name inside a quotation that says "this creature" (read inside the quotation; the line is the same ability without it).
  'noun.granter': permanent((e) => `Whenever ~ attacks, you may have it fight ${e}.`),
  'noun.one-two-or-three-targets-bare': spell(
    (e) => `~ deals 3 damage divided as you choose among ${e}.`,
  ),
  // Overclocked Electromancer (issue 114): the intervening "if" of a trigger about combat damage to a creature.
  'condition.damaged-dealt-excess-this-turn': permanent(
    (e) => `Whenever ~ deals combat damage to a creature, if ${e}, you get {E}.`,
  ),
  // Blaster Hulk (issue 114): the targets of a divided damage, none to that many of any kind.
  // Batroc the Leaper (issue 83): the recipients of damage "to each of up to X targets", X being the number of times it was kicked.
  'noun.each-of-up-to-x-targets': permanent(
    (e) =>
      `When ~ enters, it deals damage equal to its power to ${e}, where X is the number of times it was kicked.`,
  ),
  // Jaya's Immolating Inferno (issue 193): the recipients of damage "to each of up to three targets".
  'noun.each-of-x-targets': spell((e) => `~ deals 2 damage to ${e}.`),
  'noun.each-of-up-to-n-targets': spell((e) => `~ deals 2 damage to ${e}.`),
  'noun.up-to-n-targets-bare': spell((e) => `~ deals 8 damage divided as you choose among ${e}.`),
  'condition.that-spells-stat': permanent(
    (e) => `Whenever you cast a creature spell, if ${e}, you gain 1 life.`,
  ),
  'condition.its-mana-value': spell(
    (e) => `Return target creature to its owner's hand. If ${e}, scry 1.`,
  ),
  'modal.choose-not-repeated': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.`),
  'modal.choose-not-repeated-source': permanent(
    (e) => `At the beginning of your end step, ${e}\n• Draw a card.\n• You gain 1 life.`,
  ),
  'modal.choose-random': permanent(
    (e) => `At the beginning of your end step, ${e}\n• Draw a card.\n• You gain 1 life.`,
  ),
  // Doom Prevails deck, group misc2 (Typhoid Mary, Fractured; Archnemesis; Stilt-Man, Towering Terror).
  'modal.choose-random-unless-discarded': permanent(
    (e) => `At the beginning of your end step, ${e}\n• Draw a card.\n• You gain 1 life.`,
  ),
  // Riku of Many Paths (CR 700.2): the modes chosen for the spell that triggered the ability.
  'modal.choose-up-to-modes-chosen': permanent(
    (e) => `Whenever you cast a modal spell, ${e}\n• Draw a card.\n• You gain 1 life.`,
  ),
  'trigger.you-attack-enchanted-player': whenever,
  'trigger.player-attacks-enchanted-player': whenever,
  'effect.gains-cant-be-sacrificed': permanent(
    (e) =>
      `Whenever one or more Villains you control deal combat damage to a player, gain control of target noncreature, nonland permanent that player controls until the end of your next turn. ${cap(e)}.`,
  ),
  // Scriv, the Obligator (CR 303.4f): an Aura token created attached to a target, and the "it's attacking one of your opponents" condition.
  'token.aura': permanent(
    (e) =>
      `Whenever ~ attacks, create ${e} attached to target creature. The token has enchant creature.`,
  ),
  'condition.it-was-attacking': permanent(
    (e) => `Whenever a creature you control dies, you gain 1 life if ${e}.`,
  ),
  'condition.not-added-mana-with-this': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, you gain 1 life.`,
  ),
  'condition.it-was-alone': permanent(
    (e) => `Whenever another creature dies, if ${e}, you gain 1 life.`,
  ),
  'condition.it-was-attached': permanent(
    (e) => `Whenever another creature you control dies, if ${e}, you gain 1 life.`,
  ),
  'condition.it-attacking-opponents': permanent(
    (e) => `Whenever enchanted creature attacks, it gets +2/+0 until end of turn if ${e}.`,
  ),
  // Shadrix Silverquill: "you may choose two" with a different player for each mode (CR 700.2d).
  'modal.choose-may-different': permanent(
    (e) =>
      `At the beginning of combat on your turn, ${e}\n• Target player draws a card and loses 1 life.\n• Target player creates a 2/1 white and black Inkling creature token with flying.`,
  ),
  'modal.choose-more-different': permanent(
    (e) =>
      `When ~ dies, ${e}\n• Target opponent discards two cards.\n• Target opponent loses 5 life.`,
  ),
  'noun.each-permanent-they-control': spell((e) => `Target player puts a +1/+1 counter on ${e}.`),
  'noun.a-permanent-they-control': permanent(
    (e) => `At the beginning of your end step, each player may put two +1/+1 counters on ${e}.`,
  ),
  // D-344 (repeatable modes, CR 700.2d): the header with no dash, its bullets after it.
  'modal.choose-repeatable': spell((e) => `${e}\n• Draw a card.\n• You gain 1 life.`),
  // Danitha deck, group 7 (D-433): Tiered, whose bullets name their mode and its cost before the effect.
  'modal.tiered': spell(
    (e) => `${e}\n• Cure — {0} — Draw a card.\n• Cura — {1} — You gain 1 life.`,
  ),
  // Issue 144: Spree, whose bullets (plus signs in the Oracle text, bullets once normalized) are the cost of the mode and its effect.
  'modal.spree': spell((e) => `${e}\n• {1} — Draw a card.\n• {2} — You gain 1 life.`),
  // Issue 144: a test of the turn before an instruction, and the doubling of the other creatures of the chosen type.
  'condition.your-combat-phase': spell((e) => `If ${e}, draw a card.`),
  // Fated Return: "If it's your turn, scry 2." before an instruction.
  'condition.your-turn': spell((e) => `Draw a card. If ${e}, scry 2.`),
  'condition.a-combat-phase': spell((e) => `If ${e}, draw a card.`),
  'static.triggers-additional-time-another': asIs,
  // Stage P37 (D-180): the Korvold deck's triggers and small statics. The statics are lines of their own; the trigger follows "When"; the
  // conditions follow "As long as" or "If"; the nouns are operands of damage; the amount follows "gets +1/+1".
  'trigger.cycled': permanent((e) => `When ${e}, you gain 1 life.`),
  // Exert (CR 701.43d): the trigger is the first sentence of a paragraph, the body follows "When you do,".
  'trigger.exerted': permanent((e) => `${cap(e)}. When you do, you gain 1 life.`),
  'trigger.exerted-once-a-turn': permanent((e) => `${cap(e)}. When you do, you gain 1 life.`),
  'trigger.self-and-others-attack': whenever,
  'trigger.attack-your-opponents': whenever,
  'condition.attached-to': permanent(
    (e) => `As long as ${e}, your opponents can't cast spells during your turn.`,
  ),
  // D-286 (CR 702.95b): the condition follows "As long as"; the noun is the subject of the grant that follows it.
  'condition.paired': permanent((e) => `As long as ${e}, ~ gets +1/+1.`),
  'noun.paired-creatures': permanent(
    (e) => `As long as ~ is paired with another creature, ${e} has flying.`,
  ),
  // Wingcrafter (CR 702.95b): the same pair with a plural verb.
  'noun.both-paired-creatures': permanent(
    (e) => `As long as ~ is paired with another creature, ${e} have flying.`,
  ),
  // Anowon, the Ruin Thief (CR 120.3, 603.2c, 701.17a): the mill of the combat damage trigger, and what it milled.
  'amount.for-each-damage-dealt-to-them': permanent(
    (e) =>
      `Whenever one or more Rogues you control deal combat damage to a player, that player mills a card ${e}.`,
  ),
  'condition.that-player-mills-this-way': permanent(
    (e) =>
      `Whenever one or more Rogues you control deal combat damage to a player, that player mills three cards. If ${e}, you draw a card.`,
  ),
  // Whispersteel Dagger (CR 601.2, 609.4b): a permission in a combat damage trigger, about the player damaged.
  'effect.cast-spell-from-that-players-graveyard-any-color': permanent(
    (e) => `Whenever equipped creature deals combat damage to a player, ${e}.`,
  ),
  // Chainer, Nightmare Adept: a permission, here in an attack trigger.
  'effect.cast-a-spell-from-your-graveyard': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'condition.milled-this-way': spell(
    (e) => `Mill three cards. If ${e}, each opponent loses 2 life.`,
  ),
  // Predict (CR 201.4, 701.17a): the name is chosen before the mill.
  'condition.chosen-name-milled-this-way': spell(
    (e) => `Choose a card name, then target player mills a card. If ${e}, you draw two cards.`,
  ),
  'condition.cast-from-graveyard-this-turn': permanent(
    (e) => `At the beginning of your end step, draw a card if ${e}.`,
  ),
  'condition.put-this-way': spell(
    (e) => `You may put a land card from your hand onto the battlefield. If ${e}, you gain 4 life.`,
  ),
  'condition.another-returned-this-way': spell(
    (e) => `Return a land you control to its owner's hand. If ${e}, you gain 4 life.`,
  ),
  'condition.exiled-this-way': spell(
    (e) => `Exile target card from a graveyard. If ${e}, draw a card.`,
  ),
  'condition.dealt-damage-this-way': spell(
    (e) => `~ deals 1 damage to target creature. If ${e}, draw a card.`,
  ),
  'noun.player-or-planeswalker': spell((e) => `~ deals 1 damage to ${e}.`),
  // All Will Be One: an opponent, or an opponent's creature or planeswalker.
  'noun.opponent-or-their-creature-or-planeswalker': spell((e) => `~ deals 1 damage to ${e}.`),
  // Issue 115 (Mutated Cultist): the target of a removal of every counter.
  'noun.permanent-or-opponent': spell((e) => `Remove all counters from ${e}.`),
  'noun.each-permanent-of-player': spell((e) => `~ deals 1 damage to target player and ${e}.`),
  // Niko Defies Destiny (CR 702.143c): the foretold cards the controller owns in exile.
  'amount.for-each-foretold': spell((e) => `You gain 2 life ${e}.`),
  // Ranar the Ever-Watchful (CR 702.143a, 116.2h).
  'static.first-foretell-free': asIs,
  // Cosmos Charger (CR 702.143a, 118.7a).
  'static.foretell-action-boost': asIs,
  // The Defiler cycle (CR 118.8, 601.2b, 601.2f).
  'static.pay-life-color-reduction': asIs,
  'static.pay-any-mana-counters': asIs,
  // The Foretold Soldier (CR 702.143d): "it" is the permanent with the ability.
  'effect.exile-it-foretold': permanent((e) => `Whenever ~ deals damage, ${e}.`),
  'amount.for-each-card-type': spell((e) => `Target creature gets +1/+1 until end of turn ${e}.`),
  // Eris (issue 121): the count of distinct mana values among the cards of a zone.
  'amount.for-each-different-mana-value': spell(
    (e) => `Target creature gets +1/+1 until end of turn ${e}.`,
  ),
  // Valiant Changeling (CR 205.3m): the distinct creature types among the permanents of a group.
  // Storm of Forms (issue 171, CR 122.1): the count of the kinds of counter among permanents.
  'amount.for-each-counter-kind-among': spell(
    (e) =>
      `When you cast this spell, copy it ${e}. You may choose new targets for the copies.\nReturn target nonland permanent to its owner's hand.`,
  ),
  'amount.for-each-creature-type': spell(
    (e) => `Target creature gets +1/+1 until end of turn ${e}.`,
  ),
  // Domain (CR 205.3i): the count of the basic land types among the lands of a group.
  'amount.for-each-basic-land-type': spell(
    (e) => `Target creature gets +1/+1 until end of turn ${e}.`,
  ),
  'amount.for-each-card-type-among-those-cards': permanent(
    (e) =>
      `Whenever one or more cards are put into your graveyard from your library, each opponent loses 1 life ${e}.`,
  ),
  'trigger.unlock-this-door': whenever,
  'trigger.fully-unlock-room': whenever,
  'trigger.or-subjects-and-unlock': whenever,
  'amount.for-each-color': permanent((e) => `Equipped creature gets +1/+1 ${e}.`),
  'static.opponents-cant-cast': asIs,
  'static.opponents-cant-cast-or-activate': asIs,
  'static.opponents-cast-at-sorcery-speed': asIs,
  'static.spend-mana-as-any-color': asIs,
  'static.first-equip-free': asIs,
  'static.self-differently-named-creature-abilities': asIs,
  'static.self-opponents-creature-abilities': asIs,
  'static.opponents-cant-cast-spells': asIs,
  'static.opponents-parity-cant-block': asIs,
  'static.players-cant-cast-more-than-one-noncreature-spell': asIs,
  'static.enchanted-player-cant-cast-more-than-one-spell': asIs,
  'static.players-cant-cast-spells-of-the-chosen-type': asIs,
  'static.opponents-cant-cast-during-combat': asIs,
  'static.opponents-cant-cast-outside-hand': asIs,
  'static.group-enters-untapped': asIs,
  'static.group-enters-tapped': asIs,
  'static.group-enters-as-creature': asIs,
  'static.spells-cant-be-countered': asIs,
  // Stage P43 (D-193): the damage that stays and the redirection of Ancient Adamantoise, lines of their own.
  'static.keeps-damage': asIs,
  'static.keeps-counters': asIs,
  'static.discard-to-library-top': asIs,
  'static.graveyard-cards-cant-be-targeted': asIs,
  'static.attached-cant-be-targeted-by-opponents': asIs,
  'static.cant-be-targeted-by-sources': asIs,
  'static.cant-activate-typed-abilities': asIs,
  // Stage P39 (D-184): the mana spent to cast a spell. The trigger follows "When"; the amount follows a quantity of counters.
  'trigger.cast-self': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.cast-self-not-from-exile': permanent((e) => `When ${e}, you gain 1 life.`),
  // Gluttonous Hellkite: the sentence after the sacrifice of the cast trigger that it counts.
  'effect.self-enters-with-counters-for-each': permanent(
    (e) => `When you cast this spell, each player sacrifices a creature. ${e}.`,
  ),
  // Coram, the Undertaker: the whole static line.
  'static.play-library-graveyards': asIs,
  'amount.for-each-mana-spent': permanent(
    (e) => `Each creature you control enters with an additional +1/+1 counter on it ${e}.`,
  ),
  // Converge (CR 105.1): the colors of the mana spent, after a quantity of counters.
  'amount.for-each-color-spent': permanent((e) => `~ enters with a +1/+1 counter on it ${e}.`),
  // Stage P41 (D-188): the expensive singles. The trigger follows "Whenever"; the condition follows a landfall trigger's comma; the noun is what a
  // sacrifice names; the static is a line of its own.
  'trigger.you-attack': whenever,
  'condition.your-main-phase': permanent(
    (e) => `Whenever a land you control enters, if ${e}, you gain 1 life.`,
  ),
  'noun.one-or-more-permanents': spell((e) => `Sacrifice ${e}.`),
  // Ravenous Rotbelly: what a player sacrifices, up to a number of Zombies, or as many creatures as the sacrifice before it.
  'noun.up-to-n-permanents': spell((e) => `Sacrifice ${e}.`),
  'noun.that-many-permanents': spell(
    (e) => `Sacrifice a Zombie. Each opponent sacrifices ${e} of their choice.`,
  ),
  // Empty the Laboratory: the sacrifice before it names the Zombies whose number the reveal counts.
  'effect.reveal-until-number-sacrificed': spell((e) => `Sacrifice X Zombies, then ${e}.`),
  'static.pt-times-attacked': asIs,
  'static.pt-shared-creature-types': asIs,
  // Stage P45 (D-197): the Ring. The trigger follows "Whenever"; the condition follows a landfall trigger's comma; the token is what "create" makes.
  'trigger.ring-tempts': whenever,
  'condition.ring-bearer': permanent(
    (e) => `Whenever a land you control enters, if ${e}, you gain 1 life.`,
  ),
  'token.named-legendary': spell((e) => `Create ${e}.`),
  // Death Toll deck, group C: a token whose own characteristic-defining ability defines its power and toughness; the card whose own ability is a creature off the battlefield.
  'token.defined-pt': spell((e) => `Create ${e}.`),
  'token.noncreature-named': spell((e) => `Create ${e}.`),
  'static.creature-off-battlefield': asIs,
  'static.begin-game-on-battlefield': asIs,
  // Stage P48 (D-205): the Vraska deck's text and token slice. The trigger follows "When"; the noun follows a sentence about several targets.
  'trigger.enters-and-cast': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.permanent-enters-and-room': whenever,
  // Sauron deck (March from the Black Gate): one ability that two events cause.
  'trigger.enters-and-attacks': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.enters-and-combat-damage': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.enters-and-first-main': permanent((e) => `When ${e}, you gain 1 life.`),
  // Carth the Lion: ~ entering or another permanent of a kind dying, in one ability.
  'trigger.enters-or-dies': whenever,
  // Issue 115 (Titans' Vanguard): a cast trigger and an attack trigger in one ability.
  'trigger.cast-self-and-attacks': permanent((e) => `When ${e}, you gain 1 life.`),
  // Desert Warfare: a sacrifice and a card put into a graveyard in one ability.
  'trigger.sacrifice-and-graveyard': whenever,
  'trigger.enters-causes-trigger': permanent((e) => `Whenever ${e}, you gain 1 life.`),
  'trigger.attacks-causes-trigger': permanent((e) => `Whenever ${e}, you gain 1 life.`),
  'noun.each-of-them': spell((e) => `Tap up to two target creatures. Put a stun counter on ${e}.`),
  'noun.them': spell(
    (e) =>
      `Choose three target creature cards in your graveyard. Return two of ${e} at random to the battlefield and put the other on the bottom of your library.`,
  ),
  // Stage P49 (D-206): the Vraska deck's triggers, conditions and statics. A trigger follows "Whenever"; a condition follows the trigger it conditions or
  // "Then if" in a spell; the static is a line of its own.
  'keyword.job-select': asIs,
  'keyword.for-mirrodin': asIs,
  'trigger.becomes-untapped': whenever,
  // Issue 103: "becomes monstrous" follows "Whenever"; the amount follows the damage to each opponent.
  'trigger.becomes-monstrous': whenever,
  'trigger.becomes-renowned': whenever,
  'trigger.becomes-crewed': whenever,
  // CR 701.40b: "is turned face up", and "you turn a permanent face up".
  'trigger.turned-face-up': whenever,
  'trigger.you-turn-face-up': whenever,
  'trigger.transforms-into-self': whenever,
  'trigger.mutates-self': whenever,
  // Narci, Fable Singer (issue 131).
  'trigger.final-chapter-resolves': whenever,
  'trigger.explores': whenever,
  'trigger.proliferate': whenever,
  'trigger.fights': whenever,
  'trigger.connives': whenever,
  'trigger.evolves': whenever,
  'amount.cards-in-hand-of-that-player': permanent(
    (e) => `At the beginning of each end step, ~ deals damage to each opponent ${e}.`,
  ),
  'trigger.dies-batch': whenever,
  'trigger.leaves-batch': whenever,
  // Gisa deck, group 2 (D-464, D-465): "you commit a crime", "you create or sacrifice a token", "Skeletons and Zombies you control".
  'trigger.commit-crime': whenever,
  'trigger.give-gift': whenever,
  'trigger.create-token': whenever,
  'trigger.create-tokens-first-time': whenever,
  'trigger.play-land': whenever,
  'trigger.play-card': whenever,
  'trigger.play-land-or-cast-spell-from-exile': whenever,
  'trigger.play-card-from-exile': whenever,
  'trigger.play-legendary-land-or-cast-legendary-spell': whenever,
  'trigger.activate-ability': whenever,
  // Limit Break deck, group 4 (issue 96): the permanent whose ability is activated, the group the targets of an activated ability are among, the power of ~ and the first combat phase of a turn.
  'trigger.activate-ability-of-kind': whenever,
  'trigger.activate-ability-of-kinds': whenever,
  'trigger.activate-any-ability': whenever,
  'trigger.activate-loyalty-ability': whenever,
  'trigger.activate-loyalty-ability-of-attached': whenever,
  'trigger.activate-ninjutsu-ability': whenever,
  // Battlemage's Bracers (CR 602.2, 301.5a): an Equipment or an Aura (the examples say "equipped" and "enchanted").
  'trigger.activate-ability-of-attached': whenever,
  'trigger.targets-activated-batch': whenever,
  'trigger.you-or-permanent-becomes-target': whenever,
  'condition.this-power': permanent((e) => `Whenever ~ attacks, draw a card if ${e}.`),
  'condition.first-combat-phase': spell((e) => `If ${e}, draw a card.`),
  'condition.first-end-step': spell((e) => `If ${e}, draw a card.`),
  'noun.all-permanents-of-that-player': permanent(
    (e) => `Whenever ~ deals combat damage to a player, gain control of ${e}.`,
  ),
  'static.first-targeting-ability-cost-reduction': asIs,
  'static.plot-cost-reduction': asIs,
  // Fblthp, Lost on the Range (CR 702.170a, 702.170f).
  'static.top-card-has-plot-mana-cost': asIs,
  'static.plot-from-top-of-library': asIs,
  // Hylda deck, group 1 (D-510, D-513): "you tap an untapped creature an opponent controls", "you scry", "it isn't being declared as an attacker".
  'trigger.tap-untapped': whenever,
  'trigger.scry': whenever,
  // Galadriel deck, group 1 (issue 43): "you scry or surveil" follows "Whenever"; the conditions follow a trigger's comma or a sentence of its body.
  'trigger.scry-or-surveil': whenever,
  'trigger.own-shuffle': whenever,
  // Galadriel deck, group 3 (issue 43): "you roll a die's highest natural result" follows "Whenever"; the copy is the token of an enters trigger; "up to one target spell" is the noun of a counter.
  'trigger.roll-highest': whenever,
  // Vrondiss, Barbarian Class (CR 706.1): "you roll one or more dice" follows "Whenever".
  'trigger.roll-dice': whenever,
  // Mr. House (CR 706.2): "you roll a 4 or higher" follows "Whenever".
  'trigger.roll-at-least': whenever,
  // Setzer, Wandering Gambler (CR 705.2): "you win a coin flip" follows "Whenever"; "flip a coin" is an instruction of a spell.
  'trigger.win-coin-flip': whenever,
  // Archivist of Oghma (CR 701.23): "an opponent searches their library" follows "Whenever".
  'trigger.searches-library': whenever,
  // Marvo, Deep Operative (CR 701.30d): "you win a clash" follows "Whenever".
  'trigger.win-clash': whenever,
  'trigger.reveal-drawn': whenever,
  // Custodi Lich (CR 725.3): "you become the monarch" follows "Whenever".
  'trigger.become-monarch': whenever,
  // Share the Spoils (CR 104.3): "an opponent loses the game" follows "Whenever".
  'trigger.lose-game': whenever,
  // Secret council (Erestor of the Council, Model of Unity): "players finish voting" follows "Whenever"; the sentences read the record of the vote that finished.
  'trigger.players-finish-voting': whenever,
  'effect.secret-vote': spell((e) => `${cap(e)}.`),
  'effect.each-player-draws-per-vote': spell((e) => `${cap(e)}.`),
  'effect.each-player-without-votes-may-put': spell((e) => `${cap(e)}.`),
  'effect.stun-voted-creatures': spell((e) => `${cap(e)}.`),
  'effect.vote-for-nonland-permanent': spell((e) => `${cap(e)}.`),
  'effect.exile-most-voted': spell((e) => `${cap(e)}.`),
  'effect.vote-for-graveyard-card': spell((e) => `${cap(e)}.`),
  'effect.return-most-voted-to-hand': spell((e) => `${cap(e)}.`),
  'effect.each-player-chooses-words': spell((e) => `${cap(e)}.`),
  'effect.gain-control-per-chooser': spell((e) => `${cap(e)}.`),
  'effect.untap-chosen-gain-haste': spell((e) => `${cap(e)}.`),
  'effect.per-chooser-draw-treasure': spell((e) => `${cap(e)}.`),
  'effect.controller-chooses-for-each-player': spell((e) => `${cap(e)}.`),
  'effect.each-chooser-copies-own-creature': spell((e) => `${cap(e)}.`),
  'effect.each-chooser-returns-own-creature': spell((e) => `${cap(e)}.`),
  'effect.per-chooser-you-and-that-player-each': spell((e) => `${cap(e)}.`),
  // Issue 115 (Benthic Anomaly): two sentences read as one instruction.
  'effect.choose-per-opponent-copy-total': permanent((e) => `When ~ enters, ${e}.`),
  'effect.voter-chooses-per-vote': spell((e) => `${cap(e)}.`),
  'effect.gain-control-chosen-cant-attack-owner': spell((e) => `${cap(e)}.`),
  'effect.then-for-each-vote-counters': spell((e) => `${cap(e)}.`),
  'effect.voters-create-treasure': spell((e) => `${cap(e)}.`),
  'effect.scry-opponents-who-voted-differently': spell((e) => `${cap(e)}.`),
  'effect.you-and-voters-may-scry': spell((e) => `${cap(e)}.`),
  'effect.flip-coin': spell((e) => `${cap(e)}.`),
  // Locke, Treasure Hunter (issue 97): a spell cast from among the cards a mill before it milled.
  'effect.may-cast-one-from-among-those': spell((e) => `${cap(e)}.`),
  'keyword.buyback': asIs,
  'keyword.recover': asIs,
  'keyword.offspring': asIs,
  'keyword.squad': asIs,
  'keyword.splice': asIs,
  'keyword.partner-character-select': asIs,
  'keyword.partner-friends-forever': asIs,
  'keyword.doctors-companion': asIs,
  // Plot (issue 121): the keyword line stands alone.
  'keyword.plot': asIs,
  // Ninjutsu (CR 702.49a): the keyword line stands alone.
  'keyword.ninjutsu': asIs,
  'keyword.commander-ninjutsu': asIs,
  'keyword.transmute': asIs,
  'keyword.outlast': asIs,
  'keyword.fortify': asIs,
  'keyword.reinforce': asIs,
  'token.equipment-named': permanent((e) => `When ~ enters, create ${e}.`),
  'token.land-named': permanent((e) => `When ~ enters, create ${e}.`),
  'token.land-every-basic-type': permanent((e) => `When ~ enters, create ${e}.`),
  'token.copy-not-legendary': permanent((e) => `When ~ enters, create ${e}.`),
  'token.copy-not-legendary-adds-types': permanent((e) => `When ~ enters, create ${e}.`),
  'token.copy-not-legendary-adds-subtype': permanent((e) => `When ~ enters, create ${e}.`),
  'noun.target-activated-or-triggered-ability': spell((e) => `Counter ${e}.`),
  'noun.target-activated-ability': spell((e) => `Counter ${e}.`),
  'noun.target-loyalty-ability': spell((e) => `Counter ${e}.`),
  'noun.target-ability-from-source': spell((e) => `Counter ${e}.`),
  'noun.all-abilities': spell((e) => `Counter ${e}.`),
  'noun.all-other-spells': spell((e) => `Exile ${e}.`),
  'effect.destroy-countered-ability-source': spell(
    () =>
      "Counter target activated or triggered ability from an artifact source. If a permanent's ability is countered this way, destroy that permanent.",
  ),
  'noun.up-to-one-target-spell': spell(
    (e) =>
      `Counter ${e} unless its controller pays mana equal to the greatest power among creatures you control.`,
  ),
  'static.crew-saddle-bonus': asIs,
  'static.crew-bonus': asIs,
  'static.spells-you-cast-have-keyword': asIs,
  'static.spells-you-control-have-split-second': asIs,
  'static.first-historic-spell-has-convoke': asIs,
  'noun.target-activated-planeswalker-or-tapped-creature': spell((e) => `Destroy ${e}.`),
  'effect.owners-put-linked-exile-on-bottom': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'static.spells-you-control-have-deathtouch': asIs,
  'static.first-spell-from-exile-has-cascade': asIs,
  'static.first-spell-with-treasure-mana-has-cascade': asIs,
  'static.first-spell-has-cascade': asIs,
  'static.first-spell-has-casualty': asIs,
  'static.each-spell-you-cast-has-conspire': asIs,
  'static.each-spell-you-cast-has-replicate': asIs,
  'static.permanent-spells-from-hand-gain-evoke': asIs,
  'static.colorless-spells-from-hand-have-double-cascade': asIs,
  'static.spells-from-hand-with-mana-value-x-have-cascade': asIs,
  'static.spells-you-cast-gain-offspring': asIs,
  'static.spells-you-cast-have-replicate': asIs,
  'static.legend-rule-doesnt-apply': asIs,
  'static.groups-are-the-chosen-type': asIs,
  'static.creatures-are-types-everywhere': asIs,
  'static.creatures-are-the-chosen-type': asIs,
  'static.graveyard-cards-have-encore': asIs,
  'static.graveyard-cards-have-unearth': asIs,
  'static.every-creature-type': asIs,
  'static.hand-cards-have-cycling': asIs,
  'static.hand-cards-have-ninjutsu': asIs,
  'static.group-is-equipment': asIs,
  'static.graveyard-cards-have-flashback': asIs,
  'static.cards-have-keyword-from-mana-cost': asIs,
  'static.graveyard-cards-have-encore-mana-cost': asIs,
  'static.graveyard-cards-have-scavenge-mana-cost': asIs,
  'static.nonland-cards-in-hand-have-miracle-cost': asIs,
  'static.subtype-cards-have-retrace': asIs,
  'static.nonland-permanent-cards-have-retrace': asIs,
  'static.subtype-cards-have-madness': asIs,
  'condition.activated-times': permanent(
    (e) =>
      `{R}: ~ gets +1/+0 until end of turn. If ${e}, sacrifice ~ at the beginning of the next end step.`,
  ),
  'condition.resolved-times': permanent(
    (e) => `Whenever a creature you control enters, scry 1. If ${e}, you gain 1 life.`,
  ),
  'condition.chose-ring-bearer': permanent((e) => `Whenever the Ring tempts you, if ${e}, scry 3.`),
  // Food and Fellowship deck, group C: Revolt, the Ring-bearer and the times the Ring has tempted, "two or more creatures you control attack a player", the counters on ~.
  'condition.permanent-left-under-control': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.subtype-died': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'trigger.cast-subtype-or-artifact-creature': whenever,
  'condition.this-is-ring-bearer': permanent(
    (e) => `Whenever ~ attacks, draw a card. Then if ${e}, scry 1.`,
  ),
  'condition.ring-tempted-times': permanent(
    (e) => `Whenever ~ attacks, draw a card. Then if ${e}, scry 1.`,
  ),
  'condition.ring-bearer-and-tempted': permanent(
    (e) => `Whenever ~ attacks, draw a card. Then if ${e}, scry 1.`,
  ),
  'trigger.n-or-more-attack-a-player': whenever,
  'trigger.n-or-more-kind-attack': whenever,
  'trigger.you-attack-player-with-one-or-more': whenever,
  'static.pt-counters-on-source': asIs,
  'static.self-pt-counters-on-it': asIs,
  'static.pt-counters-on-affected': asIs,
  'static.pt-attached-to-affected': asIs,
  'static.pt-same-name': asIs,
  'condition.not-declared-attacker': permanent(
    (e) => `Whenever a creature becomes tapped, if ${e}, you gain 1 life.`,
  ),
  'condition.didnt-activate-loyalty': permanent(
    (e) => `At the beginning of your end step, if ${e}, you lose 2 life.`,
  ),
  // Kiora of Salt and Sand: the intervening "if" of "Whenever you attack".
  'condition.activated-loyalty-this-turn': permanent(
    (e) => `Whenever you attack, if ${e}, untap target attacking creature.`,
  ),
  // Twilight Diviner: the intervening "if" of a trigger about one or more creatures entering.
  'condition.entered-from-graveyard': permanent(
    (e) => `Whenever one or more creatures you control enter, if ${e}, you gain 1 life.`,
  ),
  // Kodama of the East Tree: the intervening "if" of a trigger about another permanent that enters.
  'condition.not-put-with-this-ability': permanent(
    (e) =>
      `Whenever another permanent you control enters, if ${e}, you may put a permanent card with equal or lesser mana value from your hand onto the battlefield.`,
  ),
  // Rapid Augmenter: the intervening "if" of a trigger about another creature that enters.
  'condition.not-cast': permanent(
    (e) => `Whenever another creature you control enters, if ${e}, you gain 1 life.`,
  ),
  'noun.subtype-pair': permanent((e) => `${cap(e)} get +1/+1.`),
  'noun.other-subtype-pair': permanent((e) => `${cap(e)} get +1/+1.`),
  // Miracle Worker deck (issue 109, Secret Arcade).
  'noun.nonland-permanents-and-permanent-spells': permanent(
    (e) => `${cap(e)} are enchantments in addition to their other types.`,
  ),
  'noun.permanents-and-cards-off-battlefield': permanent(
    (e) => `${cap(e)} are Deserts in addition to their other types.`,
  ),
  'noun.creatures-subtype-and-or-tokens': permanent((e) => `${cap(e)} get +1/+1.`),
  // Hylda deck, group 3 (issue 42): "any number of target tapped creatures with different controllers".
  'noun.any-number-targets-controllers': spell((e) => `Destroy ${e}.`),
  'trigger.discarded': whenever,
  'trigger.milled': whenever,
  'trigger.cycled-or-discarded': whenever,
  'trigger.cycles-a-card': whenever,
  'trigger.cycled-this-or-another': whenever,
  'condition.mana-spent-at-least': permanent(
    (e) => `Whenever you cast a noncreature spell, if ${e}, you gain 1 life.`,
  ),
  // Issue 1125 (Inga and Esika): "mana from creatures" spent on the spell that caused the cast trigger.
  'condition.mana-from-type-spent': permanent(
    (e) => `Whenever you cast a creature spell, if ${e}, draw a card.`,
  ),
  // Issue 25 (the Niv-Mizzet deck): the condition leads the "instead" sentence of a trigger about a spell that was cast.
  'condition.spells-cast-this-turn': permanent((e) => `{T}: Add {G}. Activate only if ${e}.`),
  'condition.opponent-cast-spell-this-turn': permanent(
    (e) => `{T}: Add {G}. Activate only if ${e}.`,
  ),
  'condition.cycled-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.spells-cast-last-turn': permanent(
    (e) => `At the beginning of each upkeep, if ${e}, you gain 1 life.`,
  ),
  // Conduit of Worlds: the condition leads the sentence that offers to cast the card.
  'condition.no-spell-cast-this-turn': permanent((e) => `{T}: Add {G}. Activate only if ${e}.`),
  // Issue 279 (Windfall).
  'amount.discarded-most-this-way': spell(
    (e) => `Each player discards their hand, then draws cards ${e}.`,
  ),
  // Fortune Teller's Talent: the "as long as" of a static ability that lets the controller play from the top of the library.
  'condition.cast-a-spell-this-turn': permanent(
    (e) => `As long as ${e}, you may play lands and cast spells from the top of your library.`,
  ),
  // Issue 279 (Windbrisk Heights).
  'condition.attacked-with-creatures': permanent(
    (e) => `{W}, {T}: You may play the exiled card without paying its mana cost if ${e}.`,
  ),
  // Miracle Worker deck (issue 109, Ancient Cellarspawn): the intervening "if" of a trigger about a spell that was cast.
  'condition.mana-spent-less-than-mana-value': permanent(
    (e) => `Whenever you cast a spell, if ${e}, you gain 1 life.`,
  ),
  // Boromir, Warden of the Tower: the intervening "if" of a trigger about a spell an opponent cast.
  'condition.no-mana-spent': permanent(
    (e) => `Whenever an opponent casts a spell, if ${e}, counter that spell.`,
  ),
  // Starting Town: the condition of an "enters tapped unless" replacement.
  'condition.own-early-turn': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.mana-spent-or-more': permanent(
    (e) =>
      `Whenever you cast an instant or sorcery spell, you gain 1 life. If ${e}, you gain 3 life instead.`,
  ),
  // Flint deck (issue 685): the rider of the permission before it (the sentence leads with "When", which reads as a trigger alone).
  'effect.owner-loses-life-for-spell-cast-this-way': spell(
    (e) =>
      `Exile the top card of your library. Until end of turn, you may play that card. ${e[0]?.toUpperCase()}${e.slice(1)}.`,
  ),
  // Flint deck (issue 685): the intervening "if" of a trigger about a spell that was cast.
  'condition.discarded-card-has-madness': permanent(
    (e) => `Whenever you discard a card, if ${e}, you gain 1 life.`,
  ),
  'condition.treasure-mana-spent': permanent(
    (e) => `Whenever you cast a spell, if ${e}, you gain 1 life.`,
  ),
  // Prismari deck, group 2 (D-646): the condition leads the "instead" sentence of a trigger about a spell that was cast.
  'condition.spell-mana-value-or-more': permanent(
    (e) =>
      `Whenever you cast an instant or sorcery spell, you gain 1 life. If ${e}, you gain 3 life instead.`,
  ),
  // Prismari deck, group 3 (D-661): the condition leads the sentence that casts the spells, after the exile.
  'condition.total-mana-value-exiled-this-way': spell(
    (e) =>
      `As many times as you choose, you may exile the top card of your library. If ${e}, you may cast any number of spells from among those cards without paying their mana costs.`,
  ),
  // Death Toll deck, group B (CR 205.2a): the condition leads the sentence that follows a mill.
  'condition.two-milled-cards-share-all-types': spell(
    (e) => `Mill two cards. If ${e}, you gain 1 life.`,
  ),
  'condition.two-milled-nonland-cards-share-color': spell(
    (e) => `Mill two cards. If ${e}, you gain 1 life.`,
  ),
  // Prismari deck, group 3 (D-662): a delayed ability for the turn, after the exile of a card.
  'effect.delayed-combat-damage-copy-exiled': permanent(
    (e) => `Whenever you attack, target creature gains deathtouch until end of turn. ${cap(e)}.`,
  ),
  'condition.card-left-graveyard': permanent(
    (e) => `At the beginning of each end step, if ${e}, you gain 1 life.`,
  ),
  'condition.descended-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'condition.card-put-into-graveyard-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, you gain 1 life.`,
  ),
  'condition.played-land-this-turn': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  // Shellshock (CR 120.3): the creatures the damage before it was dealt to.
  // Dimension X Pizzasaur (CR 122.1, 202.3): the counters among permanents, as the limit of a mana value.
  'amount.number-of-counters-among': spell(
    (e) => `Destroy target creature with mana value less than or equal to ${e}.`,
  ),
  'amount.for-each-dealt-damage-this-way': spell(
    (e) => `~ deals 2 damage to target creature. Create a Mutagen token ${e}.`,
  ),
  'amount.for-each-nontoken-destroyed': spell(
    (e) => `Destroy all creatures. Then create a 3/2 red and white Spirit creature token ${e}.`,
  ),
  // Stage P67 (D-220): trigger doubling is a line of its own, and so is the equip of a creature type.
  'static.triggers-additional-time': asIs,
  // Issue 25 (D-339): the line of its own, with the card's wording.
  'static.triggers-additional-time-cause': asIs,
  'static.triggers-additional-time-attacking': asIs,
  // Grand Larceny deck, group D1 (Felix Five-Boots).
  'static.triggers-additional-time-damaged': asIs,
  'static.triggers-additional-time-combat-damage': asIs,
  'static.triggers-additional-time-entering': asIs,
  'static.triggers-additional-time-dying': asIs,
  'static.triggers-additional-time-legendary-or-artifact': asIs,
  'static.triggers-additional-time-colorless': asIs,
  'static.pt-unspent-mana': asIs,
  'static.unspent-mana-colorless': asIs,
  'keyword.equip-quality': asIs,
  // Stage P70 (D-259): the equip of a commander is a line of its own.
  'keyword.equip-commander': asIs,
  // Issue 345: the equip of a legendary creature is a line of its own.
  'keyword.equip-legendary': asIs,
  // Ahoy Mateys deck, group 10 (Siren Stormtamer): the target of a counter, in the activated ability that sacrifices the creature.
  'noun.target-spell-or-ability-targeting-you': permanent((e) => `{U}, Sacrifice ~: Counter ${e}.`),
  'noun.target-spell-or-ability-targeting-your-permanent': permanent(
    (e) => `{U}, Sacrifice ~: Counter ${e}.`,
  ),
  'noun.target-spell-mana-value-of-discarded': permanent(
    (e) => `Discard a card with mana value X: Counter ${e}.`,
  ),
  // Ahoy Mateys deck, group 10 (Arm-Mounted Anchor): the equip line with its cost reduction, and the condition of that reduction.
  'keyword.equip-cost-reduced': asIs,
  // Belt of Giant Strength (issue 182): the equip line whose cost the power of its target reduces.
  'keyword.equip-cost-reduced-by-target-power': asIs,
  'keyword.equip-cost-reduced-by-target-colors': asIs,
  'keyword.madness-pay-colorless': asIs,
  'condition.you-have-few-cards-in-hand': permanent(
    (e) => `Equip {2}. This ability costs {2} less to activate if ${e}.`,
  ),
  // Stage P66 (D-219): the replacement of the creation of tokens is a line of its own.
  'replacement.tokens-instead': asIs,
  // Issue 25 (D-332): the line of its own; the trigger follows "Whenever".
  'replacement.empty-library-draw-return': asIs,
  'replacement.skip-draw': asIs,
  'replacement.win-instead-of-draw': asIs,
  // Deification: the line of its own ("As long as ..." is part of the replacement).
  'replacement.keep-one-loyalty': asIs,
  // Hashaton deck, group 3 (D-378 to D-380): the two replacements of Bard and the static of Darksteel Angel are lines of their own.
  'replacement.draw-instead': asIs,
  'replacement.draw-redirect': asIs,
  'replacement.draw-exile-from-opponent': asIs,
  // Raining Cats and Dogs deck, group 3: Alms Collector's and Jinnie Fay's replacements are lines of their own.
  'replacement.draw-split': asIs,
  'replacement.tokens-either': asIs,
  'replacement.draw-reveal-until': asIs,
  'replacement.tokens-double': asIs,
  'replacement.creature-tokens-triple': asIs,
  'replacement.tokens-plus-that-many': asIs,
  // Donatello, the Brains: the line of its own.
  'replacement.tokens-plus-predefined': asIs,
  'replacement.predefined-tokens-plus-additional': asIs,
  'replacement.tokens-each-of': asIs,
  'replacement.tokens-copy-chosen': asIs,
  // Peace Offering deck, group F (Fisher's Talent): a level's replacement is a line of its own.
  'replacement.token-swap': asIs,
  'static.cant-have-counters': asIs,
  'static.cant-be-sacrificed': asIs,
  'static.is-all-colors': asIs,
  'static.each-is-all-colors': asIs,
  'static.nonbasic-lands-are': asIs,
  'static.chosen-commander-color': asIs,
  'static.pt-for-each-of-its-colors': asIs,
  'static.notes-exiled-mana-value': asIs,
  'amount.greatest-noted': permanent((e) => `~'s power is ${e}.`),
  'static.room-abilities-trigger-again': asIs,
  'static.for-each-assign-as-unblocked': asIs,
  'static.attached-assign-as-unblocked': asIs,
  'static.attached-combat-tax': asIs,
  'static.attached-ability-cost-increase': asIs,
  'static.group-have-umbra-armor': asIs,
  'noun.auras-attached-to-your-permanents': permanent((e) => `${e} have umbra armor.`),
  'static.same-name-goaded': asIs,
  'static.power-less-goaded': asIs,
  'trigger.noncombat-damage': whenever,
  'trigger.your-source-deals-damage': whenever,
  'trigger.source-deals-damage-at-least': whenever,
  'trigger.player-dealt-damage': whenever,
  'trigger.source-deals-damage-to-you': whenever,
  'trigger.damage-dealt-to-chosen-player': whenever,
  // Adarkar Valkyrie: the instruction of an activated ability.
  'effect.when-target-dies-return-under-your-control': permanent((e) => `{T}: ${cap(e)}.`),
  'trigger.damage-to-player-prevented': whenever,
  'trigger.enchanted-player-attacked': whenever,
  'trigger.enchanted-opponent-attacks': permanent((e) => `When ${e}, you gain 1 life.`),
  'trigger.player-attacks-you': whenever,
  'trigger.player-attacks-you-with-creatures': whenever,
  'trigger.player-attacks-bare': whenever,
  'condition.they-arent-attacking-you': permanent(
    (e) => `Whenever a player attacks, if ${e}, draw a card.`,
  ),
  'effect.that-player-chooses-attacking-creature': permanent(
    (e) => `Whenever a player attacks, ${e}. It gets +2/+0 until end of turn.`,
  ),
  'trigger.opponent-attacks-draws-casts': whenever,
  'trigger.opponent-attacks-you': whenever,
  'trigger.opponent-attacks-you-or-planeswalkers': whenever,
  'trigger.opponent-attacks-planeswalkers': whenever,
  'trigger.you-attack-initiative-holder': whenever,
  'trigger.you-complete-dungeon': whenever,
  'trigger.you-expend': whenever,
  'effect.opponents-attacking-do-same': spell(
    (e) => `Create a 2/2 black Zombie creature token. ${cap(e)}.`,
  ),
  // Danitha deck, group 5 (D-407, D-408): the blight cost of an ordinary ability, and the spell's own permission to be cast as though it had flash (a line of its own).
  'cost.blight': permanent((e) => `{1}, ${e}: Draw a card.`),
  'cost.waterbend': permanent((e) => `{1}, ${e}: Draw a card.`),
  // Murders at Karlov Manor (CR 701.59a): the optional additional cost of a spell.
  'cost.collect-evidence': permanent(
    (e) => `As an additional cost to cast ~, you may ${e.toLowerCase()}.`,
  ),
  'static.cast-self-as-though-flash': asIs,
  'static.cast-self-flash-sacrifice-at-cleanup': asIs,
  // Tegwyll's Scouring (issue 138): the permission is a line of a spell.
  'static.cast-self-flash-by-tapping': spell((e) => e),
  // Rout: the permission is a line of a spell.
  'static.cast-self-flash-if-pay-more': spell((e) => e),
  // Group 9 of the Hashaton deck (D-390 to D-395): the Phyrexian cost of an ordinary activation, the trigger about a source, its controller and the exile of a random card.
  'cost.mana-phyrexian': permanent((e) => `${e}: Draw a card.`),
  'trigger.source-deals-damage': whenever,
  // Issue 347: "enchanted creature deals damage to an opponent" and "Treefolk and Forests you control".
  'trigger.deals-damage': whenever,
  // Hellish Rebuke: read inside the quotation of a spell that gives the ability, where the card's name is written `¤`; the line here is the same trigger without it.
  'trigger.deals-damage-to-spell-caster': whenever,
  'noun.creature-land-pair': spell((e) => `${cap(e)} gain indestructible until end of turn.`),
  'noun.that-sources-controller': permanent(
    (e) => `Whenever a source deals damage to ~, ${e} exiles a card from their hand at random.`,
  ),
  'noun.that-spells-controller': permanent(
    (e) => `Whenever ~ becomes the target of a spell, ~ deals 2 damage to ${e}.`,
  ),
  // Mystic Intellect deck (issue 204): Refuse's target spell's controller, and Runic Repetition's exiled card with flashback.
  'noun.target-spells-controller': spell((e) => `~ deals 2 damage to ${e}.`),
  'noun.target-exiled-card': spell((e) => `Return ${e} to your hand.`),
  // Stage P65 (D-218): the batch triggers, magecraft and the attackers of the opponents.
  'trigger.attack-one-or-more': whenever,
  'trigger.enchanted-by-you-attack': whenever,
  'trigger.you-attack-with-one-or-more': whenever,
  'trigger.enters-one-or-more': whenever,
  'trigger.lands-enter-opponent-not-played': whenever,
  'trigger.cast-or-copy': whenever,
  'trigger.you-copy-a-spell': whenever,
  // D-650: "each other creature that's attacking one of your opponents".
  'noun.each-other-attacking-opponent': permanent(
    (e) => `When ~ enters, ${e} gets +1/+0 until end of turn.`,
  ),
  'noun.attacking-opponents': permanent((e) => `When ~ enters, ${e} get +1/+0 until end of turn.`),
  'noun.attacking-chosen-player': permanent((e) => `${cap(e)} have double strike.`),
  'noun.attacking-opponent-players': permanent((e) => `${cap(e)} have double strike.`),
  // Quandrix Unlimited, group D1: "Auras, Equipment, and modified creatures you control gain hexproof until end of turn."
  'noun.auras-equipment-modified': spell((e) => `${cap(e)} gain hexproof until end of turn.`),
  // Stage P64 (D-217): the nouns, effects and conditions of the Vraska EDHREC deck's second group.
  'noun.token-permanents': permanent((e) => `${cap(e)} have haste.`),
  // Deathleaper, Terror Weapon: "Creatures you control that entered this turn have double strike."
  'noun.permanents-entered-this-turn': permanent((e) => `${cap(e)} have double strike.`),
  // D-369: "Zombie tokens you control".
  'noun.subtype-token-permanents': permanent((e) => `${cap(e)} have haste.`),
  // Arterial Alchemy: "Blood tokens you control" is the group of the Equipment kit.
  'noun.artifact-subtype-token-permanents': permanent(
    (e) =>
      `${cap(e)} are Equipment in addition to their other types and have "Equipped creature gets +2/+0" and equip {2}.`,
  ),
  // Stage P63 (D-216): the Vraska EDHREC deck.
  'condition.created-token': permanent(
    (e) => `At the beginning of each end step, if ${e}, you gain 1 life.`,
  ),
  'condition.cast-from-graveyard': spell(
    (e) =>
      `Create a 3/3 blue Robot Warrior artifact creature token. Then if ${e}, put two +1/+1 counters on that token.`,
  ),
  // Transpose (CR 702.88a): the condition leads the sentence of a spell.
  'condition.cast-from-hand': spell(
    (e) => `Draw a card. If ${e}, create a 1/1 white Spirit creature token.`,
  ),
  // Approach of the Second Sun: the condition leads the sentence of a spell.
  'condition.cast-another-same-name-this-game': spell(
    (e) => `Draw a card. If ${e}, create a 1/1 white Spirit creature token.`,
  ),
  // Foretell spells: the condition leads the sentence of a spell.
  'condition.cast-from-exile': spell(
    (e) => `Draw a card. If ${e}, create a 1/1 white Spirit creature token.`,
  ),
  // Tataru Taru: the intervening "if" of a trigger about the player who drew.
  'condition.that-players-turn': permanent(
    (e) => `Whenever an opponent draws a card, if ${e}, create a tapped Treasure token.`,
  ),
  // O-Kagachi: the intervening "if" of a trigger about the player dealt combat damage.
  'condition.that-player-attacked-you-last-turn': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, if ${e}, exile target nonland permanent that player controls.`,
  ),
  // Meren of Clan Nel Toth: the condition leads the sentence that returns the card chosen before it.
  'condition.that-mana-value-at-most': permanent(
    (e) =>
      `At the beginning of your end step, choose target creature card in your graveyard. If ${e}, return it to the battlefield.`,
  ),
  // Enlightened Confidant: the condition asks about the card the surveil before it put into the graveyard.
  'condition.put-card-mana-value-at-most-into-graveyard-this-way': permanent(
    (e) => `At the beginning of your end step, surveil 1. If ${e}, put that card into your hand.`,
  ),
  // Summoner's Sending: the trailing "if" of an instruction after the exile.
  'condition.exiled-mana-value-at-least': permanent(
    (e) =>
      `At the beginning of your end step, you may exile target creature card from a graveyard. If you do, create a 1/1 white Spirit creature token. Put a +1/+1 counter on it if ${e}.`,
  ),
  // Yavimaya Bloomsage.
  'condition.that-object-power': spell(
    (e) => `Put a +1/+1 counter on target creature you control. Then if ${e}, draw a card.`,
  ),
  // Hadana's Climb.
  'condition.that-object-counters': spell(
    (e) => `Put a +1/+1 counter on target creature you control. Then if ${e}, draw a card.`,
  ),
  // Conformer Shuriken.
  'condition.that-object-greater-power-than-self': spell(
    (e) => `Tap target creature. If ${e}, draw a card.`,
  ),
  // C.A.M.P.
  'condition.shares-trigger-mana-color': spell(
    (e) => `Put a +1/+1 counter on target creature you control. If ${e}, draw a card.`,
  ),
  // Issue 233 (Martial Coup).
  'condition.x-at-least': spell(
    (e) => `Create X 1/1 white Soldier creature tokens. If ${e}, draw a card.`,
  ),
  // Multiple Choice.
  'condition.x-exactly': spell(
    (e) => `Create X 1/1 white Soldier creature tokens. If ${e}, draw a card.`,
  ),
  // Issue 244 (Return to Dust).
  'condition.cast-in-own-main-phase': spell(
    (e) => `Exile target artifact. If ${e}, exile target enchantment.`,
  ),
  // Burning Curiosity (CR 118.8, 701.68a): the optional blight of the additional cost is what the condition reads.
  // CR 702.143a: "If this spell was foretold, ... instead."
  'condition.foretold': spell((e) => `Draw a card. If ${e}, draw two cards instead.`),
  'condition.alt-cost-paid': spell((e) => `Draw a card. If ${e}, draw two cards instead.`),
  'condition.additional-cost-paid': spell((e) => `Draw a card. If ${e}, draw two cards instead.`),
  'condition.evidence-collected': spell((e) => `Draw a card. If ${e}, draw two cards instead.`),
  'condition.beheld': spell((e) => `Draw a card. If ${e}, draw two cards instead.`),
  'condition.revealed-or-controlled': permanent((e) => `When ~ enters, if ${e}, draw a card.`),
  'static.during-your-turn': asIs,
  // Final-Word Phantom (CR 513.1, 601.3b): the permission of a permanent, said for each opponent's end step.
  'static.during-opponents-end-step': asIs,
  // World Shaper deck: the permission to play the cards exiled with ~, a whole line; the condition after "as long as" of a permission to cast from the top of the library.
  'static.play-linked-exile-lands': asIs,
  'static.play-linked-exile-spells': asIs,
  'static.play-linked-exile': asIs,
  'static.play-linked-exile-for-life': asIs,
  'static.play-linked-exile-lands-and-spells': asIs,
  'static.play-linked-exile-each-turn': asIs,
  'static.cast-linked-exile-creatures-removing-counters': asIs,
  'static.play-not-owned-exiled-with-counters': asIs,
  'static.play-linked-exile-any-color': asIs,
  'static.each-player-play-exiled-by-them': asIs,
  'static.look-and-play-linked-exile': asIs,
  'replacement.as-enters-get-emblem': asIs,
  'replacement.as-enters-exile-from-graveyard': asIs,
  'replacement.as-enters-turn-face-down': asIs,
  'replacement.as-becomes-attached-choose': asIs,
  'replacement.as-enters-becomes-choice': asIs,
  'replacement.would-enter-may-discard': asIs,
  'condition.devotion': permanent((e) => `As long as ${e}, ~ has flying.`),
  'condition.control-different-powers': permanent(
    (e) => `As long as ${e}, you may cast creature spells from the top of your library.`,
  ),
  // Issue 140 (Biovisionary, Liliana's Contract, Maze's End): the intervening "if" of a trigger that wins the game.
  'condition.control-named-self': permanent(
    (e) => `At the beginning of the end step, if ${e}, you win the game.`,
  ),
  // Lyra, Tolarian Archangel (CR 121.1, 603.4): the intervening "if" of an end step trigger.
  'condition.drawn-cards-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, draw a card.`,
  ),
  'condition.control-different-names': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, you win the game.`,
  ),
  'condition.sacrificed-this-turn': permanent(
    (e) => `During your turn, as long as ${e}, you may play cards exiled with ~.`,
  ),
  // Stage P50 (D-207): the costs, nouns and conditions of the Vraska deck's third group.
  'condition.it-targets': permanent((e) => `~ costs {3} less to cast if ${e}.`),
  'condition.colorless-mana-spent-at-least': spell((e) => `Draw a card. If ${e}, you gain 3 life.`),
  'condition.color-mana-spent-at-least': spell((e) => `Draw a card. If ${e}, you gain 3 life.`),
  'condition.you-have-fewer-than-cards-in-hand': permanent(
    (e) => `When you cast this spell, if ${e}, draw a card.`,
  ),
  'condition.it-targets-spell-or-ability-targeting': permanent(
    (e) => `~ costs {3} less to cast if ${e}.`,
  ),
  'cost.discard-filtered': permanent((e) => `{1}, {T}, ${e}: Draw a card.`),
  'noun.target-triggered-ability-or-spell': spell((e) => `Counter ${e}.`),
  // Issue 26 (the Danitha deck, D-426 to D-428): the conditions about the permanent an Aura enchants, a group of the creatures that are not enchanted, and the Equip reduction.
  // Sting, the Glinting Dagger (CR 506.4, 509.1g): "it" is the permanent the Equipment is attached to.
  'condition.blocking-or-blocked-by': permanent(
    (e) => `Equipped creature has first strike as long as ${e}.`,
  ),
  // Security Bypass (CR 506.5): the creature an Aura enchants, while it is attacking alone.
  'condition.attacking-alone': permanent((e) => `As long as ${e}, it can't be blocked.`),
  'condition.host-is-attacking': permanent((e) => `As long as ${e}, it has first strike.`),
  'condition.another-player-controls-host': permanent((e) => `As long as ${e}, it can't block.`),
  'condition.host-is-either-creature-type': permanent((e) => `As long as ${e}, it gets +1/+1.`),
  'condition.host-is-color': permanent((e) => `As long as ${e}, it gets +1/+1.`),
  'condition.other-attached-to-host': permanent((e) => `As long as ${e}, it has first strike.`),
  'condition.host-is-creature': permanent((e) => `As long as ${e}, it gets +1/+1.`),
  'condition.this-enchanted-by-count': permanent((e) => `As long as ${e}, it has flying.`),
  'condition.equipment-attached-to-it': permanent((e) => `As long as ${e}, it has flying.`),
  'noun.aura-attached-to-self': permanent((e) => `Sacrifice ${e}: Draw a card.`),
  'condition.discarded-greatest-this-way': spell(
    (e) => `Each player discards a card. You gain 1 life if ${e}.`,
  ),
  'condition.its-modified': permanent((e) => `Whenever ~ attacks, if ${e}, draw a card.`),
  'condition.this-monstrous': permanent((e) => `As long as ${e}, it has flying.`),
  'condition.this-renowned': permanent((e) => `As long as ${e}, it has flying.`),
  'condition.this-saddled': permanent((e) => `Whenever ~ attacks while ${e}, you gain 1 life.`),
  'condition.this-enchanted-equipped-counter': permanent((e) => `As long as ${e}, it has flying.`),
  'condition.its-enchanted': permanent((e) => `As long as ${e}, it has flying.`),
  'condition.this-entered-this-turn': permanent(
    (e) => `As long as ${e}, enchanted creature has hexproof.`,
  ),
  'noun.all-enchanted': spell((e) => `Destroy ${e}.`),
  'noun.all-not-legendary': spell((e) => `Destroy ${e}.`),
  'static.equip-cost-reduction': asIs,
  'static.equip-cost-reduction-all': asIs,
  'static.cast-subtype-free': asIs,
  'static.spells-have-ripple': asIs,
  'static.boast-ability-cost-reduction': asIs,
  'static.cycling-ability-cost-reduction': asIs,
  'static.ninjutsu-ability-cost-reduction': asIs,
  'static.cycling-cost-replacement': asIs,
  // Stage P52 (D-210): the players an effect asks, and what the instructions before them did.
  // Issue 26 (the Danitha deck, D-403): the condition of the second sentence of an offer to put a card onto the battlefield.
  'condition.you-dont-put-it-onto-battlefield': spell(
    (e) =>
      `Choose target permanent card in your graveyard. You may put it onto the battlefield. If ${e}, put it into your hand.`,
  ),
  // Issue 26 (the Danitha deck, D-411, D-412): the riders of a choice among the cards a mill moved.
  'condition.if-you-dont': permanent(
    (e) =>
      `When ~ enters, mill three cards. You may put a land card from among them into your hand. If ${e}, put a +1/+1 counter on ~.`,
  ),
  // Eldrazi Monument: the rider of a sacrifice the controller may be unable to make.
  'condition.if-you-cant': permanent(
    (e) => `At the beginning of your upkeep, sacrifice a creature. If ${e}, sacrifice ~.`,
  ),
  'condition.if-the-player-cant': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, that player sacrifices a creature of their choice. If ${e}, you gain 1 life.`,
  ),
  'condition.control-or-returned': spell(
    (e) =>
      `Mill four cards. You may put a permanent card from among them into your hand. If ${e}, create a Food token.`,
  ),
  'condition.asked-player-does': permanent(
    (e) =>
      `Whenever a player attacks one or more of your opponents, that attacking player may discard a card. If ${e}, they draw a card.`,
  ),
  'condition.player-declines': permanent(
    (e) => `When ~ enters, target opponent may have you draw a card. If ${e}, you gain 1 life.`,
  ),
  'condition.that-player-declines': permanent(
    (e) => `When ~ enters, target opponent may have you draw a card. If ${e}, you gain 1 life.`,
  ),
  // Meren deck, Braids: the sentence for the opponents who declined starts with the words instead of an "if".
  'condition.each-opponent-declines': permanent(
    (e) =>
      `At the beginning of your end step, each opponent may discard a card. ${cap(e)}, that player loses 1 life.`,
  ),
  // Meren deck, Braids: the permanent an opponent may sacrifice after the sacrifice of the sentence before it.
  'noun.a-permanent-sharing-type': permanent(
    (e) =>
      `At the beginning of your end step, you may sacrifice a creature. If you do, each opponent may sacrifice ${e}.`,
  ),
  // Spirit-Sister's Call: what the controller may sacrifice after choosing a card of the graveyard.
  'noun.a-permanent-sharing-type-with-chosen': permanent(
    (e) =>
      `At the beginning of your end step, choose target permanent card in your graveyard. You may sacrifice ${e}. If you do, return the chosen card to the battlefield.`,
  ),
  // Spirit-Sister's Call: the replacement the returned permanent gains, in the same sentence as the return.
  'effect.it-gains-exile-instead-when-leaving': permanent(
    (e) =>
      `At the beginning of your end step, return target creature card from your graveyard to the battlefield and ${e.charAt(0).toLowerCase()}${e.slice(1)}.`,
  ),
  // Witch-king of Angmar: what an opponent sacrifices after combat damage to the controller.
  'noun.a-creature-that-dealt-damage-to-you': permanent(
    (e) =>
      `Whenever one or more creatures deal combat damage to you, each opponent sacrifices ${e}.`,
  ),
  // Echoing Return: the target card and the cards with its name, returned together.
  'noun.target-card-and-same-name': spell((e) => `Return ${e} to your hand.`),
  'noun.target-and-color-sharers': spell((e) => `~ deals 2 damage to ${e}.`),
  'noun.target-and-type-sharers': spell((e) => `~ deals 2 damage to ${e}.`),
  'noun.target-permanent-and-same-name-tokens': spell((e) => `Exile ${e}.`),
  'noun.target-permanent-and-same-name-permanents': spell((e) => `Destroy ${e}.`),
  'noun.target-permanent-and-same-name-others': spell((e) => `Exile ${e}.`),
  'noun.target-permanent-and-same-name-others-of-controller': spell((e) => `Exile ${e}.`),
  // Breaking of the Fellowship: a second target of the controller of the first.
  'noun.another-target-of-same-controller': spell(
    (e) => `Target creature an opponent controls deals damage equal to its power to ${e}.`,
  ),
  'condition.discarded-this-way': permanent(
    (e) =>
      `At the beginning of your end step, each player may discard a card. If ${e}, you gain 1 life.`,
  ),
  // Chandra, Fire of Kaladesh (CR 120.3): the players the damage before it was dealt to, as the subject of the next sentence.
  'noun.each-player-dealt-damage': permanent(
    (e) => `When ~ enters, ~ deals 1 damage to each opponent. ${cap(e)} draws a card.`,
  ),
  'noun.each-player-discarded': permanent(
    (e) =>
      `At the beginning of your end step, each player may discard a card. ${cap(e)} draws a card.`,
  ),
  // Snort (CR 701.9a): the players whose discard of their hand ran, as the recipient of the damage of the next sentence.
  'noun.each-player-discarded-their-hand': permanent(
    (e) =>
      `At the beginning of your end step, each player may discard their hand. ~ deals 1 damage to ${e}.`,
  ),
  // Creeping Dread (CR 205.2a): the opponents whose discarded card shares a card type with the controller's, as the subject of the next sentence.
  'noun.each-player-discarded-shared-type': permanent(
    (e) => `At the beginning of your upkeep, each player discards a card. ${cap(e)} loses 3 life.`,
  ),
  // CR 701.21a: the players a sacrifice found nothing to sacrifice for, as the subject of the next sentence.
  'noun.each-player-cant-sacrifice': permanent(
    (e) =>
      `When ~ enters, each player sacrifices a creature of their choice. ${cap(e)} discards a card.`,
  ),
  // CR 701.21a (Infernal Offering): the players a sacrifice took a creature from, as the subject of the next sentence.
  'noun.each-player-sacrificed': permanent(
    (e) => `When ~ enters, each player sacrifices a creature. ${cap(e)} draws a card.`,
  ),
  // D-269: the players a permanent attacked this turn, as the subject of "loses the game".
  'noun.each-player-attacked': permanent(
    (e) => `At the beginning of your end step, ${e} loses the game.`,
  ),
  // CR 120.2a: the opponents a creature of the card's name has dealt combat damage to this game, as the subject of "loses life".
  'noun.each-opponent-dealt-combat-damage-by-named': permanent(
    (e) => `At the beginning of your end step, ${e} loses 1 life.`,
  ),
  // CR 102.1: the players with a creature of power 4 or greater, as the subject of "draws a card".
  'noun.each-player-who-controls': permanent(
    (e) => `At the beginning of your end step, ${e} draws a card.`,
  ),
  // Scholarship Sponsor (CR 102.1): the players with fewer lands than the one with the most, as the subject of "draws a card".
  'noun.each-player-with-fewer-than-most': permanent(
    (e) => `At the beginning of your end step, ${e} draws a card.`,
  ),
  // Tectonic Hellion (CR 102.1): the players with as many lands as the one with the most, as the subject of "draws a card".
  'noun.each-player-with-most': permanent(
    (e) => `At the beginning of your end step, ${e} draws a card.`,
  ),
  // Song of Inspiration (issue 182, CR 202.3): the total mana value of the cards the spell targeted.
  'amount.their-total-mana-value': spell(
    (e) => `Choose up to two target permanent cards in your graveyard. You gain life ${e}.`,
  ),
  'amount.milled-value-this-way': permanent(
    (e) => `When ~ enters, you mill three cards, then ~ deals damage to target opponent ${e}.`,
  ),
  // Audacious Reshapers (CR 701.20a): the cards a reveal-until before it revealed.
  'amount.cards-revealed-this-way': permanent(
    (e) =>
      `When ~ enters, reveal cards from the top of your library until you reveal an artifact card. Put that card onto the battlefield and the rest on the bottom of your library in a random order. ~ deals damage to you ${e}.`,
  ),
  // Stage P68 (D-229): the Hofri Ghostforge deck. The triggers follow "Whenever"; the conditions follow a trigger or "As long as"; the costs are costs of an
  // activated ability; the rider follows the "Add" sentence; the amount follows a pump; the static is a line of its own.
  'trigger.cards-leave-graveyard': whenever,
  'trigger.graveyard-events': whenever,
  // Death Toll deck, group B (CR 603.2): the trigger of cards put into your graveyard.
  'trigger.put-into-graveyard': whenever,
  // Mind Flayarrrs deck, group 8 (Nihilith): "a card is put into an opponent's graveyard from anywhere", and its intervening "if this card is suspended".
  'trigger.put-into-opponent-graveyard': whenever,
  'trigger.put-into-any-graveyard': whenever,
  'trigger.put-into-any-graveyard-batch': whenever,
  'trigger.this-exploits': whenever,
  'trigger.creature-you-control-exploits': whenever,
  'trigger.gain-control-of-this-from-another-player': whenever,
  'trigger.lose-control-of-this': whenever,
  'condition.this-suspended': permanent(
    (e) =>
      `Whenever a card is put into an opponent's graveyard from anywhere, if ${e}, you may remove a time counter from this card.`,
  ),
  // From Cute to Brute deck, group F2 (Cosima): "if this card is exiled", the intervening "if" of an ability that works from exile.
  'condition.this-exiled': permanent(
    (e) => `Whenever a land you control enters, if ${e}, you may draw a card.`,
  ),
  'condition.this-exiled-with-counter': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, draw a card.`,
  ),
  'trigger.self-put-into-graveyard': whenever,
  'trigger.put-with-self-dies': whenever,
  'trigger.cards-exiled-library-graveyard': whenever,
  'trigger.commander-put-into-command-zone': whenever,
  'static.your-commander-costs-less-per-cast': asIs,
  'trigger.exiled-hand-or-by-you': whenever,
  'trigger.cast-nth': whenever,
  // CR 603.2: a spell cast in a named turn, and two events of one sentence.
  'trigger.cast-during-your-turn': whenever,
  'trigger.cast-chosen-number': whenever,
  'trigger.sacrifices-or-discards': whenever,
  'trigger.cast-during-opponent-turn': whenever,
  'trigger.or-subjects-dies-or-damage': whenever,
  'trigger.cast-turn-and-when': whenever,
  'trigger.cast-and-draw': whenever,
  'trigger.cast-x': whenever,
  // Quandrix Unlimited deck, group I (Unbound Flourishing): one trigger for a spell cast and an ability activated, and the "if" on the cost that goes with it.
  'trigger.cast-or-activate': whenever,
  'condition.cost-contains-x': permanent(
    (e) =>
      `Whenever you cast an instant or sorcery spell or activate an ability, if ${e}, copy that spell or ability.`,
  ),
  // Ashnod the Uncaring: the intervening "if" of the activation trigger.
  'condition.sacrificed-to-activate': permanent(
    (e) =>
      `Whenever you activate an ability of an artifact or creature that isn't a mana ability, if ${e}, you may copy that ability. You may choose new targets for the copy.`,
  ),
  // Verrak, Warped Sengir: the intervening "if" of the activation trigger, and its payment of life.
  'condition.life-paid-to-activate': permanent(
    (e) =>
      `Whenever you activate an ability that isn't a mana ability, if ${e}, you may pay that much life again. If you do, copy that ability. You may choose new targets for the copy.`,
  ),
  // Way of the Mind Sculptor: the intervening "if" of "Whenever you activate a loyalty ability".
  'condition.loyalty-removed-to-activate': permanent(
    (e) => `Whenever you activate a loyalty ability, if ${e}, draw a card.`,
  ),
  // Issue 100 (Baral and Kari Zev): "you cast your first instant or sorcery spell each turn".
  'trigger.cast-first-of-kind': whenever,
  'trigger.enters-one-or-more-creatures': whenever,
  'trigger.you-create-tokens': whenever,
  'condition.cards-in-graveyard': permanent((e) => `As long as ${e}, ~ has flying.`),
  'condition.subtype-cards-in-graveyard': permanent(
    (e) => `Whenever ~ attacks, if ${e}, you gain 1 life.`,
  ),
  'condition.cards-in-library': permanent((e) => `As long as ${e}, ~ has flying.`),
  'condition.opponents-control-at-least': permanent((e) => `~ enters tapped unless ${e}.`),
  'condition.defending-player-more': permanent(
    (e) => `Whenever ~ attacks, if ${e}, you gain 1 life.`,
  ),
  // Hooded Horror: an "as long as" of the attacker itself.
  'condition.defending-player-most-creatures': permanent(
    (e) => `~ can't be blocked as long as ${e}.`,
  ),
  // Bouncing Beebles: an "as long as" of the attacker itself.
  'condition.defending-player-controls': permanent((e) => `~ can't be blocked as long as ${e}.`),
  'condition.that-player-more-lands': permanent(
    (e) => `Whenever a land an opponent controls enters, if ${e}, you gain 1 life.`,
  ),
  'condition.that-player-controls-at-least': permanent(
    (e) => `Whenever a creature deals combat damage to a player, if ${e}, you gain 1 life.`,
  ),
  'cost.discard-this': permanent((e) => `{1}, ${e}: Draw a card.`),
  'cost.exile-this-from-hand': permanent((e) => `${e}: Add {R}.`),
  'cost.exile-this': permanent((e) => `{1}, {T}, ${e}: Draw a card.`),
  'cost.put-this-on-library-bottom': permanent((e) => `{1}, {T}, ${e}: Draw a card.`),
  // The card exiles itself from the graveyard as the cost of an ability it has there; Behold is an additional cost of a spell.
  'cost.exile-this-from-graveyard': permanent((e) => `{1}, ${e}: Draw a card.`),
  'cost.reveal-hand-card': spell((e) => `As an additional cost to cast ~, ${e}. Draw a card.`),
  'cost.behold': spell((e) => `As an additional cost to cast ~, ${e}. Draw a card.`),
  'cost.reveal-from-hand': spell((e) => `As an additional cost to cast ~, ${e}. Draw a card.`),
  // Group 5 (D-233): the exile of cards of the graveyard as a cost.
  'cost.exile-graveyard-cards': permanent((e) => `{1}, {T}, ${e}: Draw a card.`),
  'cost.put-linked-exile-graveyard': permanent((e) => `{1}, {T}, ${e}: Draw a card.`),
  'cost.put-opponent-exile-graveyard': permanent((e) => `{1}, ${e}: Draw a card.`),
  'cost.exile-any-hand': spell(
    (e) => `As an additional cost to cast ~, you may ${e}. Draw a card.`,
  ),
  // Jhoira of the Ghitu (issue 1130): a card of the hand exiled as the cost of an activated ability, and what the effect does to it.
  'cost.exile-hand-card': permanent((e) => `{2}, ${e}: Draw a card.`),
  'effect.put-time-counters-exiled-card-suspend': permanent(
    (e) => `{2}, Exile a nonland card from your hand: ${cap(e)}.`,
  ),
  'effect.search-target-player-library-put-battlefield': spell((e) => `${cap(e)}.`),
  'cost.exile-any-graveyard': spell(
    (e) => `As an additional cost to cast ~, you may ${e}. Draw a card.`,
  ),
  'effect.mana-rider-scry-commander': permanent((e) => `{T}: Add {G}. ${cap(e)}.`),
  // Issue 230 (Forgotten Ancient).
  'effect.move-counters-onto-others': permanent(
    (e) => `At the beginning of your upkeep, you may ${e}.`,
  ),
  // Issue 241 (Opal Palace).
  'effect.mana-rider-counters-commander': permanent((e) => `{T}: Add {G}. ${cap(e)}.`),
  'effect.mana-rider-creature-counter': permanent((e) => `{T}: Add {G}. ${cap(e)}.`),
  // Magus Lucea Kane: the delayed copy a mana ability creates (the sentence ends with its own sentence about new targets).
  'effect.next-x-cast-or-activation-copy': permanent((e) => `{T}: Add {C}{C}. ${cap(e)}.`),
  'amount.damage-dealt-by-trigger': permanent(
    (e) =>
      `Whenever one or more creatures you control deal combat damage to a player, create a 0/0 green and blue Fractal creature token. Put a number of +1/+1 counters on it ${e}.`,
  ),
  'amount.for-each-commander-cast': permanent((e) => `Creatures you control get +1/+1 ${e}.`),
  'static.untap-in-others-step': asIs,
  'trigger.class-level': permanent((e) => `When ${e}, draw a card.`),
  'trigger.ring-bearer-chosen': permanent((e) => `Whenever ${e}, draw a card.`),
  // Group 4 (D-232): the permission to play from the graveyard is a line of its own.
  'static.graveyard-play-once-each-turn': asIs,
  'static.graveyard-play-unlimited': asIs,
  'static.graveyard-play-cycling-cards': asIs,
  'static.graveyard-cast-subtype-spells': asIs,
  // Group 4 (D-208): the rider of the mana a land adds follows the "Add" sentence of its mana ability.
  'effect.mana-rider-scry': permanent((e) => `{T}: Add {G}. ${cap(e)}.`),
  // Group 3-c (D-354): the cast of a card of a graveyard is read in the body of a trigger (a second rider sentence is joined to the first).
  'effect.cast-graveyard-card': permanent((e) => `When ~ enters, ${e}.`),
  // Wrexial, the Risen Deep: the player of the event is "that player".
  'effect.cast-that-players-graveyard-card': permanent(
    (e) => `Whenever ~ deals combat damage to a player, ${e}.`,
  ),
  'effect.cast-that-players-graveyard-card-free': permanent(
    (e) => `Whenever ~ deals combat damage to a player, ${e}.`,
  ),
  // Oskar, Rubbish Reclaimer: the card a discard trigger is about.
  'effect.may-cast-discarded-card-from-graveyard': permanent(
    (e) => `Whenever you discard a nonland card, ${e}.`,
  ),
  // Skyway Robber: the cards a permanent exiled.
  'effect.cast-artifact-instant-or-sorcery-from-linked': permanent(
    (e) => `Whenever ~ deals combat damage to a player, ${e}.`,
  ),
  // Jailbreak: the card returned, and the reflexive ability of the permanent that entered.
  'effect.return-card-in-opponent-graveyard-under-their-control': spell((e) => `${cap(e)}.`),
  'effect.return-card-with-equal-or-lesser-mana-value': spell(
    (e) =>
      `Return target permanent card in an opponent's graveyard to the battlefield under their control. When that permanent enters, ${e}.`,
  ),
  'effect.cast-per-opponent-graveyard-free': permanent((e) => `When ~ enters, ${e}.`),
  // Issue 144 (Goblin Dark-Dwellers, Glimpse the Impossible, Conspicuous Snoop).
  'effect.cast-own-graveyard-card-free': permanent((e) => `When ~ enters, ${e}.`),
  // Scions & Spellcraft deck, group G: the paid cast of a card of your own graveyard.
  'effect.cast-own-graveyard-card': permanent((e) => `When ~ enters, ${e}.`),
  'effect.cast-chosen-graveyard-spell-free': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'effect.cast-any-graveyard-spell-spirits-free': permanent((e) => `Whenever ~ attacks, ${e}.`),
  'amount.for-each-card-put-into-your-graveyard': spell(
    (e) =>
      `Exile the top three cards of your library. You may play those cards this turn. At the beginning of the next end step, put them into your graveyard, then create a 0/1 colorless Eldrazi Spawn creature token ${e}.`,
  ),
  'static.top-card-abilities': asIs,
  'static.linked-exile-abilities': asIs,
  'static.self-linked-exile-abilities': asIs,
  'static.self-graveyard-abilities': asIs,
  'static.keywords-of-graveyard-cards': asIs,
  'static.keywords-of-delved-cards': asIs,
  'static.keywords-of-counter-exiled-cards': asIs,
  // Majestic Myriarch: the trigger of each combat, whose resolution tests the creatures you control.
  'effect.self-gains-keywords-if-control': permanent(
    (e) => `At the beginning of each combat, ${e}.`,
  ),
  'static.self-counter-exile-abilities': asIs,
  'static.self-owned-counter-exile-abilities': asIs,
  'static.self-battlefield-abilities': asIs,
  'static.self-abilities-any-color': asIs,
  'static.pay-life-for-colored-mana': asIs,
  // Group 7 (D-356): the additional beginning phase is said in the body of a trigger of the postcombat main phase.
  'effect.extra-beginning-phase': permanent(
    (e) => `At the beginning of each of your postcombat main phases, ${e}.`,
  ),
  // Sin Prodder (issue 1130): the four sentences follow the comma of an upkeep trigger.
  'effect.reveal-top-any-opponent-may': permanent((e) => `At the beginning of your upkeep, ${e}.`),
  // Obeka (issue 1130): the additional upkeep steps are said in the body of a combat damage trigger.
  'effect.extra-upkeep-steps': permanent(
    (e) => `Whenever ~ deals combat damage to a player, ${e}.`,
  ),
  // Group 2b-b (D-328): the rider that copies the spell the mana is spent on follows the "Add" sentence of its mana ability.
  'effect.mana-rider-copy': permanent((e) => `{T}: Add {R}. ${cap(e)}.`),
  // Sunken Palace (issue 117): the two sentences of the rider that copies a spell or an ability follow the "Add" sentence.
  'effect.mana-rider-copy-ability': permanent((e) => `{T}: Add {U}. ${cap(e)}.`),
  // Forger's Foundry (issue 121): the rider of the mana the ability before it adds.
  'effect.mana-rider-exile': permanent((e) => `{T}: Add {U}. ${cap(e)}.`),
  // Bloodthirsty Adversary (issue 121): the payment and the ability it buys.
  // The Aetherdrift energy deck (issue 105): the offer and what it buys, the amount defined by the payment.
  'effect.pay-energy-any': permanent(
    (e) => `At the beginning of your upkeep, you may ${e}. If you do, draw a card.`,
  ),
  'amount.where-x-energy-paid': permanent(
    (e) =>
      `At the beginning of your upkeep, you may pay one or more {E}. If you do, create an X/X colorless Construct artifact creature token, ${e}.`,
  ),
  'amount.where-x-mana-paid': spell(
    (e) =>
      `Starting with you, each player may pay any amount of mana. Each player draws X cards, ${e}.`,
  ),
  'effect.pay-any-number-of-times': permanent(
    (e) => `When ~ enters, you may ${e}. When you pay this cost one or more times, draw a card.`,
  ),
  'effect.exile-up-to-that-many-and-copy': permanent(
    (e) =>
      `When ~ enters, you may pay {2}{R} any number of times. When you pay this cost one or more times, ${e}.`,
  ),
  // Group 2 (D-230).
  'noun.each-permanent-that-is': spell((e) => `Put two +1/+1 counters on ${e}.`),
  // Ahoy Mateys deck, group 7.
  'noun.target-permanent-controller-dealt-damage-by': spell((e) => `Gain control of ${e}.`),
  // Ahoy Mateys deck, group 4.
  'noun.each-creature-that-is-subtype-or-subtype': permanent(
    (e) => `${e[0]?.toUpperCase()}${e.slice(1)} gets +1/+1.`,
  ),
  // Science! (Fallout) deck, group B (Paladin Danse, Shaun, Curie, Synth Infiltrator, Open the Vaults).
  'noun.each-creature-that-is-card-type-or-subtype': permanent(
    (e) => `Exile ~: ${cap(e)} gains indestructible until end of turn.`,
  ),
  'noun.all-subtype-tokens': spell((e) => `Exile ${e}.`),
  'amount.base-power-of': spell((e) => `Exile target creature. You gain life ${e}.`),
  'cost.exile-permanent-you-control': permanent((e) => `${cap(e)}: Draw a card.`),
  'effect.becomes-copy-of-exiled-with-quoted-ability': permanent(
    (e) => `{1}{U}, Exile another nontoken artifact creature you control: ${cap(e)}.`,
  ),
  'token.copy-is-not-legendary-adds-types': permanent(
    (e) => `Whenever you attack, you may create ${e}.`,
  ),
  'replacement.enters-as-copy-except-subtype-types': asIs,
  // Laughing Jasper Flint (issue 685): the same group in the plural, as a static ability.
  'noun.creatures-you-control-but-dont-own': permanent(
    (e) => `${e[0]?.toUpperCase()}${e.slice(1)} get +1/+1.`,
  ),
  'noun.each-creature-you-control-but-dont-own': permanent(
    (e) => `${e[0]?.toUpperCase()}${e.slice(1)} gets +1/+1.`,
  ),
  // Issue 110 (Brightcap Badger, Bello): "Each Fungus and Saproling you control has ...", the noun in the singular of "each".
  'noun.each-pair': permanent((e) => `${e[0]?.toUpperCase()}${e.slice(1)} gets +1/+1.`),
  'static.each-is-creature': asIs,
  // Issue 131 (Starfield of Nyx): a group that is a creature with its mana value as its base power and toughness while a condition holds.
  'static.conditional-each-is-creature-mana-value': asIs,
  // Bruna deck, Ajani (D-268).
  'noun.each-type-union': spell((e) => `Exile ${e}.`),
  'noun.type-union-plural': permanent((e) => `${cap(e)} enter tapped.`),
  // Fear, Fire, Foes! (CR 109.4): the group after a target noun of the same effect.
  'noun.each-other-of-same-controller': spell(
    (e) => `~ deals 2 damage to target creature and 1 damage to ${e}.`,
  ),
  // Squirreled Away deck, group 4 (Garruk, Cursed Huntsman).
  'noun.each-planeswalker-type': spell((e) => `Put a loyalty counter on ${e}.`),
  // D-270: a target of two zones, read by `exile`.
  'noun.target-creatures-battlefield-or-graveyard': spell((e) => `Exile ${e}.`),
  'amount.for-each-own-nontoken-destroyed': spell(
    (e) => `Destroy all creatures. Then create a 3/2 red and white Spirit creature token ${e}.`,
  ),
  // Hashaton deck group 5 (D-385): copies of the tokens of the chosen type that entered this turn.
  'effect.copy-each-token': permanent((e) => `At the beginning of your end step, ${e}.`),
  'effect.copy-each-creature-token': permanent((e) => `At the beginning of your end step, ${e}.`),
  'effect.copy-each-token-that-permanent': spell((e) => `${cap(e)}.`),
  'effect.create-copy-spirit': permanent(
    (e) => `Whenever another nontoken creature you control dies, exile it. If you do, ${e}`,
  ),
  // Blood Rites deck (issue 135, Timothar, Baron of Bats): "the exiled card" of an ability a token gains.
  // The rule is read inside the quotation a token gains, where the pipeline does not report it; as a line of its own it is recognised (then refused: no card exiled before it).
  'effect.return-exiled-card-tapped': spell((e) => `${cap(e)}.`),
  // From Cute to Brute deck, group F2 (Cosima): the amount X is defined by the "where" of the sentence.
  'effect.return-self-with-x-counters': permanent(
    (e) =>
      `Whenever a land you control enters, if this card is exiled, ${e}, where X is the number of voyage counters on it.`,
  ),
  // Gisa deck, group 3 (D-486, D-488, D-490): the subject "any number of target players each", the cost "Sacrifice X creatures" and "Partner with [name]".
  'noun.any-number-target-players': spell((e) => `${cap(e)} lose 2 life.`),
  'noun.two-target-players': spell((e) => `${cap(e)} draw a card.`),
  'noun.x-permanents': permanent((e) => `{T}, Sacrifice ${e}: Draw X cards.`),
  // Issue 258 (D-585): the sentence after "Choose a color." in an ability that sacrifices one or more artifacts.
  'effect.player-adds-chosen-color-mana': permanent(
    (e) => `{T}, Sacrifice one or more artifacts: Choose a color. ${cap(e)}.`,
  ),
  'effect.player-adds-any-one-color': permanent((e) => `{T}: ${cap(e)}.`),
  'effect.their-next-spell-has-cascade': permanent(
    (e) => `{T}: Target player adds two mana of any one color. ${cap(e)}.`,
  ),
  'effect.secret-number-guess': permanent((e) => `At the beginning of your upkeep, ${e}.`),
  'keyword.partner-with': asIs,
  'keyword.deck-limit': asIs,
  'keyword.champion': asIs,
  'keyword.companion': asIs,
  // Guided by Nature: the as-though-unblocked permission of a permanent for itself.
  'static.may-assign-as-unblocked': asIs,
  // D-492: the optional sacrifice and the copies are one statement of a spell.
  'static.additional-cost-sacrifice-copies': spell((e) => e),
  // Hierophant Bio-Titan (CR 118.8, 601.2f): the optional removal of counters and the reduction it brings are one statement of a spell.
  'static.additional-cost-remove-counters': spell((e) => e),
  // Hylda deck, group 2 (D-517, D-518, D-520, D-521, D-523): the group of a target player, the group "those creatures" says, a target of the player of the event, the card types of
  // a graveyard, the state of the permanent an Aura enchants and the cost of an ability that depends on the turn.
  'noun.all-permanents-of-target-player': spell((e) => `Tap ${e}.`),
  'noun.all-attacked-this-turn': spell((e) => `Untap ${e}.`),
  'noun.all-with-power-above-target': spell((e) => `Destroy ${e}.`),
  'noun.all-with-power-below-chosen': spell(
    (e) => `Choose target creature you control. Destroy ${e}.`,
  ),
  // Abzan Armor, group C (Expel the Interlopers, Reunion of the House, Will of the Abzan).
  'noun.all-with-power-at-least-chosen-number': spell(
    (e) => `Choose a number between 0 and 10. Destroy ${e}.`,
  ),
  // Valiant Endeavor (issue 182): the result of the die the sentence before it rolled.
  'noun.each-with-power-at-least-die-result': spell(
    (e) => `Roll two d6 and choose one result. Destroy ${e}.`,
  ),
  // Song of Inspiration (issue 182, CR 608.2c): the cards the spell targeted.
  'noun.those-cards': spell(
    (e) => `Choose up to two target permanent cards in your graveyard. Return ${e} to your hand.`,
  ),
  // Selective Obliteration (issue 115).
  'noun.each-permanent-unless-colorless-or-chosen-color': spell(
    (e) => `Each player chooses a color. Then exile ${e}.`,
  ),
  // Nightmare Unmaking (issue 138).
  'noun.each-with-power-versus-hand-size': spell((e) => `Exile ${e}.`),
  'noun.each-with-power-energy-paid': permanent(
    (e) =>
      `At the beginning of your upkeep, you may pay one or more {E}. If you do, ${e} gains indestructible until end of turn.`,
  ),
  'noun.any-number-target-graveyard-cards-total-power': spell(
    (e) => `Return ${e} to the battlefield.`,
  ),
  'noun.any-number-target-opponents-chosen': spell(
    (e) => `Choose ${e.toLowerCase()}. Create a Treasure token.`,
  ),
  'noun.any-number-target-opponents': spell((e) => `${cap(e)} lose 2 life.`),
  // Explosion of Riches: only a reflexive ability after a "may draw" takes a random target.
  'noun.target-opponent-at-random': spell(
    (e) =>
      `Draw a card, then each other player may draw a card. Whenever a card is drawn this way, ~ deals 5 damage to ${e}.`,
  ),
  'noun.each-permanent-of-target-player': spell((e) => `Goad ${e}.`),
  'noun.group-of-target-player': spell((e) => `${cap(e)} get +1/+1 until end of turn.`),
  'noun.all-nonland-they-control': spell(() => `All nonland permanents they control phase out.`),
  'noun.those-creatures': spell(
    (e) =>
      `Tap up to two target creatures. ${cap(e)} don't untap during their controllers' next untap steps.`,
  ),
  'noun.target-permanent-of-that-player': permanent(
    (e) => `At the beginning of each opponent's upkeep, tap ${e}.`,
  ),
  // Grishnákh: the target of the reflexive ability after an amass.
  'noun.target-permanent-power-at-most-amassed': permanent(
    (e) =>
      `When ~ enters, amass Orcs 2. When you do, until end of turn, gain control of ${e}. Untap that creature.`,
  ),
  // Widespread Brutality: the Army the amass before it chose.
  'noun.amassed-army': spell(
    (e) => `Amass Zombies 2, then ${e} deals damage equal to its power to each non-Army creature.`,
  ),
  'condition.card-types-among': permanent(
    (e) =>
      `At the beginning of each opponent's upkeep, if ${e}, tap target creature that player controls.`,
  ),
  'condition.opponent-poison-at-least': permanent(
    (e) => `As long as ${e}, creatures you control with toxic have lifelink.`,
  ),
  'condition.creature-died-this-turn': spell(
    (e) =>
      `Target creature gets -1/-1 until end of turn. That creature gets -13/-13 until end of turn instead if ${e}.`,
  ),
  'condition.creatures-died-at-least': permanent(
    (e) => `At the beginning of your end step, if ${e}, create a Food token.`,
  ),
  'condition.put-into-your-graveyard-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, create a Food token.`,
  ),
  'condition.no-creature-died-this-turn': permanent(
    (e) => `At the beginning of each player's end step, if ${e}, ~ deals 4 damage to that player.`,
  ),
  'condition.another-subtype-died': permanent(
    (e) => `At the beginning of your end step, if ${e}, create a Food token.`,
  ),
  // Ayara deck (issue 1143): Cult Conscript's activation restriction.
  'condition.non-subtype-creature-died': permanent(
    (e) => `At the beginning of your end step, if ${e}, create a Food token.`,
  ),
  'condition.modified-creature-died': permanent(
    (e) =>
      `At the beginning of each end step, if ${e}, create a 2/1 white and black Inkling creature token with flying.`,
  ),
  'condition.host-is-tapped': permanent((e) => `At the beginning of each upkeep, if ${e}, tap it.`),
  // Lorehold Spirit deck, group 1 (issue 86): "you search your library this way" after a search; "any number of target cards from your graveyard" of a shuffle.
  // Federation Fleet deck, group D: the cost of Ensign Harry Kim, the intervening "if" of his trigger and the second sentence of Guinan.
  'cost.remove-counters-among': permanent((e) => `{2}, ${e}: Draw a card.`),
  // Counter Intelligence deck, group 2: counters of any kind, from ~, from among permanents, or from one.
  'cost.remove-any-counters': permanent((e) => `{2}, ${e}: Draw a card.`),
  'cost.remove-counter-of-kinds': permanent((e) => `{2}, ${e}: Draw a card.`),
  'condition.it-has-greater-power': permanent(
    (e) => `Whenever another creature you control enters, if ${e}, put a +1/+1 counter on ~.`,
  ),
  'condition.put-counters-this-way': permanent(
    (e) =>
      `{1}, {T}: Put a +1/+1 counter on each creature you control that entered this turn. If ${e}, draw a card.`,
  ),
  // Flood of Tears (CR 608.2c): what the return before it put into a hand.
  'condition.returned-own-nontoken-this-way': permanent(
    (e) => `{1}, {T}: Return all nonland permanents to their owners' hands. If ${e}, draw a card.`,
  ),
  // Mr. Foxglove (CR 608.2c): what the draw before it did.
  'condition.didnt-draw-this-way': permanent(
    (e) =>
      `Whenever ~ attacks, draw cards equal to the number of cards in defending player's hand minus the number of cards in your hand. If ${e}, you may put a creature card from your hand onto the battlefield.`,
  ),
  // Bounty of the Luxa (CR 608.2c): what the removal of counters before it did.
  'condition.no-counters-removed-this-way': permanent(
    (e) =>
      `At the beginning of your upkeep, remove all flood counters from ~. If ${e}, draw a card.`,
  ),
  'condition.searched-this-way': permanent(
    (e) =>
      `When ~ enters, you may search your library for a Plains card and put it onto the battlefield tapped. If ${e}, shuffle.`,
  ),
  // Bolg of the North: after damage.
  'condition.excess-damage-this-way': spell(
    (e) =>
      `~ deals 3 damage to target creature. If ${e}, amass Goblins X, where X is that excess damage.`,
  ),
  // Elven Council deck (issue 17): what a vote came to.
  'condition.vote-result': permanent(
    (e) =>
      `When ~ enters, starting with you, each player votes for time or knowledge. If ${e}, draw a card.`,
  ),
  // Prisoner's Dilemma: what a choice came to.
  'condition.each-opponent-chose': spell(
    (e) =>
      `Each opponent secretly chooses silence or snitch, then the choices are revealed. If ${e}, ~ deals 4 damage to each of them.`,
  ),
  // Expert-Level Safe: what a choice of two players came to.
  'condition.choices-match': spell(
    (e) =>
      `You and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed. If ${e}, you gain 1 life.`,
  ),
  // Lorehold Spirit deck, group 3 (issue 86): "a player has one or fewer cards in hand" in the intervening "if" of an upkeep trigger.
  'condition.a-player-cards-in-hand': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, ~ becomes prepared.`,
  ),
  // Federation Fleet deck, group B: "the player is your opponent and has four or more cards in hand" after a draw of the player of a step.
  'condition.the-player-is-opponent-with-cards': permanent(
    (e) =>
      `At the beginning of each player's end step, that player draws a card. If ${e}, ~ deals 2 damage to that player.`,
  ),
  // Vampiric Bloodline deck, group D (Crimson Honor Guard): the damage to the player of a step is stopped when they control a commander.
  'condition.the-player-controls-commander': permanent(
    (e) =>
      `At the beginning of each player's end step, ~ deals 4 damage to that player unless ${e}.`,
  ),
  'noun.any-number-target-graveyard-cards': permanent(
    (e) => `{2}, Exile ~: Shuffle ${e} into your library.`,
  ),
  // Command the Dreadhorde (issue 948): the cards of every graveyard, chosen and then put onto the battlefield.
  'noun.any-number-target-cards-in-graveyards': spell(
    (e) => `Choose ${e.toLowerCase()}. Put them onto the battlefield under your control.`,
  ),
  // Lorehold Spirit deck, group 2 (issue 86): a card of your graveyard that is none of two types, "card exiled with ~" and the three sentences of the free cast, and the votes counted.
  'noun.target-nonmatching-graveyard-card': permanent(
    (e) => `At the beginning of your end step, exile ${e}.`,
  ),
  'noun.target-card-exiled-with-self': permanent(
    (e) => `{1}, {T}: Choose ${e}. You may cast that card this turn without paying its mana cost.`,
  ),
  'effect.cast-exiled-with-self': permanent((e) => `{1}, {T}: ${cap(e)}.`),
  'amount.for-each-vote': spell(
    (e) => `Starting with you, each player votes for past or present. You mill a card ${e}.`,
  ),
  'restriction.cost-reduction-your-turn': permanent(
    (e) => `{1}, {T}: Tap target creature. ${cap(e)}`,
  ),
  // Issue 89 (Gift of Immortality): the delayed return of the Aura's own card follows the return of the creature.
  'effect.return-this-card-attached-delayed': permanent(
    (e) =>
      `When enchanted creature dies, return that card to the battlefield under its owner's control. ${cap(e)}.`,
  ),
  // Issue 89 (Animate Dead): the Aura that enchants a creature card in a graveyard, swaps its enchant ability, returns the card and has the creature sacrificed when it leaves.
  'noun.card-in-a-graveyard': permanent((e) => `Enchant ${e}`),
  'noun.put-onto-with-self': permanent(
    (e) =>
      `When ~ enters, it loses "enchant creature card in a graveyard" and gains "enchant ${e}."`,
  ),
  'condition.self-on-battlefield': permanent(
    (e) => `{1}: If ${e}, flip a coin. If you win the flip, you gain 1 life.`,
  ),
  'condition.it-on-battlefield': permanent((e) => `When ~ enters, if ${e}, you gain 1 life.`),
  'condition.this-in-command-or-battlefield': permanent(
    (e) => `Whenever another creature you control enters, if ${e}, you gain 1 life.`,
  ),
  // Grand Larceny deck, group D1 (Smirking Spelljacker).
  'condition.a-card-exiled-with-self': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  // Grand Larceny deck, group D1 (Bladegriff Prototype).
  'noun.target-permanent-of-that-players-choice': permanent(
    (e) => `Whenever ~ deals combat damage to a player, destroy ${e}.`,
  ),
  // Issue 110 (Evercoat Ursine).
  'condition.cards-exiled-with-it': permanent(
    (e) => `Whenever ~ attacks, if ${e}, you gain 1 life.`,
  ),
  'condition.cards-exiled-with-self': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  'effect.aura-swaps-enchant': permanent((e) => `When ~ enters, ${e}`),
  'effect.it-becomes-aura-with-enchant': permanent((e) => `When ~ enters, ${e}`),
  'effect.return-enchanted-card-attach': permanent((e) => `When ~ enters, ${cap(e)}.`),
  'effect.self-base-power-count': permanent((e) => `{T}: ${cap(e)}.`),
  'effect.damage-multiplier-to-player': permanent(
    (e) => `Whenever ~ deals combat damage to a player, ${e}.`,
  ),
  'effect.controller-sacrifices-linked': permanent((e) => `When ~ leaves the battlefield, ${e}.`),
  'condition.and': permanent((e) => `At the beginning of your end step, if ${e}, draw a card.`),
  'condition.and-list': permanent(
    (e) => `At the beginning of your end step, if ${e}, draw a card.`,
  ),
  'condition.colors-among': permanent(
    (e) => `At the beginning of your end step, if ${e}, draw a card.`,
  ),
  'condition.life-total-starting': permanent(
    (e) => `At the beginning of your end step, if ${e}, draw a card.`,
  ),
  'condition.prime-number-of': permanent(
    (e) => `At the beginning of your end step, if ${e}, draw a card.`,
  ),
  'condition.number-greater-than-number': permanent(
    (e) => `At the beginning of your end step, if ${e}, draw a card.`,
  ),
  'noun.target-creature-token': spell((e) => `${cap(e)} can't be blocked this turn.`),
  'noun.commander-creatures-you-own': permanent((e) => `${cap(e)} have hexproof.`),
  'noun.commanders-you-control': permanent((e) => `${cap(e)} have hexproof.`),
  'noun.other-commanders-you-control': permanent((e) => `${cap(e)} have hexproof.`),
  'noun.that-token': spell(
    (e) =>
      `Create a 3/3 blue Robot Warrior artifact creature token. Put two +1/+1 counters on ${e}.`,
  ),
  // Ashling, the Limitless: "The token gains haste until end of turn."
  // Aradesh, the Founder: "The creature that attacked gains double strike until end of turn."
  'noun.the-creature-that-attacked': permanent(
    (e) => `Whenever a creature you control attacks, ${e} gains double strike until end of turn.`,
  ),
  'noun.the-token': spell(
    (e) =>
      `Create a 3/3 blue Robot Warrior artifact creature token. ${cap(e)} gains haste until end of turn.`,
  ),
  'amount.for-each-card-type-discarded': spell(
    (e) =>
      `Draw X cards, then discard X cards. Create a 1/1 white Spirit creature token with flying ${e}.`,
  ),
  'trigger.combat-damage-batch-to-you': permanent((e) => `Whenever ${e}, you gain 1 life.`),
  'effect.tap-and-stun-those-creatures': permanent(
    (e) =>
      `Whenever one or more creatures deal combat damage to you while you're the monarch, ${e}.`,
  ),
  'noun.target-spell-or-creature': spell((e) => `Return ${e} to its owner's hand.`),
  'noun.target-spell-or-permanent': permanent((e) => `{1}: ${e} becomes white until end of turn.`),
  'noun.target-spell-or-nonland-permanent': spell(
    (e) => `Put ${e} into its owner's library second from the top.`,
  ),
  'noun.target-spell-or-nonland-permanent-opponent-controls': spell(
    (e) => `Return ${e} to its owner's hand.`,
  ),
  // Counter Blitz deck, group C (Endless Detour).
  'noun.target-spell-permanent-or-graveyard-card': spell(
    (e) => `The owner of ${e} puts it on their choice of the top or bottom of their library.`,
  ),
  'effect.player-reveals-until-you-put': permanent((e) => `When ~ enters, ${e}.`),
  // The examples end with a sentence, or with the quote of the ability a creature spell gains.
  'effect.player-exiles-until-cast': permanent(
    (e) => `When ~ enters, ${e}${e.endsWith('"') ? '' : '.'}`,
  ),
  'effect.target-player-exiles-until-cast-bottom': permanent((e) => `When ~ enters, ${e}.`),
  'effect.controller-reveals-until-puts': spell(
    (e) => `Put target creature on the bottom of its owner's library. ${cap(e)}.`,
  ),
  'amount.where-x-exiled-creatures': spell((e) => `Exile all creatures. Incubate X, ${e}.`),
  'amount.where-x-revealed-card': spell(
    (e) => `~ deals X damage to each creature your opponents control, ${e}.`,
  ),
  'amount.where-x-destroyed-creatures': spell(
    (e) =>
      `Destroy all creatures, then create an X/X colorless Phyrexian Horror artifact creature token, ${e}.`,
  ),
  'amount.where-x-cards-revealed-this-way': spell(
    (e) =>
      `Reveal any number of black cards in your hand. Target creature gets -X/-X until end of turn, ${e}.`,
  ),
  'amount.where-x-destroyed-nonartifact-creatures': spell(
    (e) => `Destroy all creatures. Create X 1/1 colorless Borg artifact creature tokens, ${e}.`,
  ),
  'effect.incubate': spell((e) => `Exile all creatures. ${cap(e)}.`),
  // Adapt (issue 121): the keyword action stands as an instruction.
  'effect.adapt': permanent((e) => `When ~ enters, ${e}.`),
  // Issue 81 (Jace, Multiverse Architect): the payer is the player whose combat it is.
  'effect.pay-or-cant-attack-planeswalkers': permanent(
    (e) => `At the beginning of combat on each opponent's turn, ${e}.`,
  ),
  // Smothering Tithe: the payer is the player the trigger is about.
  'effect.that-player-may-pay-else-create-token': permanent(
    (e) => `Whenever an opponent draws a card, ${e}.`,
  ),
  'effect.return-to-battlefield-delayed': permanent((e) => `Whenever ~ dies, ${e}.`),
  // Multiverse Reforged deck (issue 81): "that many" is the creatures the exile before it exiled.
  'effect.reveal-until-that-many': spell((e) => `Exile all creatures you control, then ${e}.`),
  // Ahoy Mateys deck, group 8: the condition of the card's own permission to be cast from the graveyard, and the noun of the targets the choice names.
  'condition.control-at-least-subtypes': permanent(
    (e) => `You may cast this card from your graveyard as long as ${e}.`,
  ),
  // Espers to Magicite (issue 97): the noun and the token of "Exile each opponent's graveyard. When you do, choose up to one target creature card exiled this way. Create a token that's a copy of that card, except ...".
  'noun.target-card-exiled-this-way': spell(
    (e) =>
      `Exile each opponent's graveyard. When you do, choose ${e}. Create a token that's a copy of that card, except it's an artifact and it loses all other card types.`,
  ),
  'token.copy-except-set-types': spell(
    (e) =>
      `Exile each opponent's graveyard. When you do, choose up to one target creature card exiled this way. Create ${e}.`,
  ),
  // Shelob, Child of Ungoliant: a Food artifact with an ability in quotes, and no other card type.
  'token.copy-except-set-types-quoted': permanent(
    (e) => `Whenever another creature dies, create ${e}.`,
  ),
  // Feldon of the Third Path: the copy of a creature card in your graveyard, with the artifact type added.
  'token.copy-except-adds-card-type': spell((e) => `Create ${e}.`),
  // Osgir, the Reconstructor: the copy of the card the cost exiled from the graveyard.
  'token.copy-exiled-card': permanent(
    (e) => `{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create ${e}.`,
  ),
  // Cleaver Skaab: the copies of the permanent the cost sacrificed.
  'token.copy-sacrificed': permanent((e) => `{3}, {T}, Sacrifice another Zombie: Create ${e}.`),
  'noun.target-card-in-a-graveyard-this-turn': spell(
    (e) => `Choose ${e}. Put that card into its owner's hand.`,
  ),
  'noun.target-card-in-opponent-graveyard-from-library': spell(
    (e) => `Choose ${e}. Put it onto the battlefield under your control.`,
  ),
  // Scions & Spellcraft deck, group A: the life lost and the combat damage dealt this turn, by the players of a group.
  'condition.a-player-lost-life-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, you gain 1 life.`,
  ),
  // Tinybones deck (issue 1139): The Raven Man, Tinybones, Trinket Thief.
  'condition.a-player-discarded-this-turn': permanent(
    (e) => `At the beginning of each end step, if ${e}, you gain 1 life.`,
  ),
  'noun.each-player-who-lost-life': permanent(
    (e) => `At the beginning of your end step, ${e} loses 1 life.`,
  ),
  // Corrupted: the players with three or more poison counters.
  'noun.each-player-with-poison': permanent(
    (e) => `At the beginning of your end step, ${e} loses 1 life.`,
  ),
  // Tinybones, Trinket Thief (CR 402.1): the players with no cards in hand.
  'noun.each-player-with-cards-in-hand': permanent(
    (e) => `At the beginning of your end step, ${e} loses 1 life.`,
  ),
  'noun.each-player-who-dealt-combat-damage': permanent(
    (e) => `At the beginning of your end step, ${e} loses 1 life.`,
  ),
  'amount.for-each-player-who': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  // Arterial Alchemy: "for each opponent you have".
  'amount.for-each-opponent-you-have': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  // Aclazotz, Deepest Betrayal.
  'amount.for-each-opponent-who-cant': permanent(
    (e) => `Whenever ~ attacks, each opponent discards a card. You draw a card ${e}.`,
  ),
  // Sudden Salvation: the opponents who control one of the permanents the instruction before put onto the battlefield.
  'amount.for-each-opponent-who-controls-those': spell(
    (e) =>
      `Return target permanent card from a graveyard to the battlefield. You draw a card ${e}.`,
  ),
  // Counter Blitz deck, group C.
  'amount.for-each-opponent-who-controls': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  // Corrupted: the opponents with three or more poison counters.
  'amount.for-each-opponent-with-poison': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  // Bandit's Talent (CR 402.1): the opponents with one or fewer cards in hand.
  'amount.for-each-opponent-with-cards-in-hand': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  // Blame Game deck, counting group.
  'amount.for-each-opponent-with-count': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  'amount.for-each-opponent-below-half-life': permanent(
    (e) => `At the beginning of your end step, put a soul counter on ~ ${e}.`,
  ),
  'amount.for-each-player-lost': permanent((e) => `~ gets +10/+10 ${e}.`),
  'amount.for-each-same-name-as-exiled': permanent((e) => `Equipped creature gets +1/+1 ${e}.`),
  // Master's Councillors (CR 404.1, 613.4c).
  'amount.for-each-graveyard-with-cards': permanent((e) => `~ gets +2/+0 ${e}.`),
  // Dark Matter Manipulator (CR 107.1a, 613.4c).
  'amount.for-every-n': permanent((e) => `~ gets +2/+0 ${e}.`),
  // Corrupting Influence deck, group 1.
  'amount.for-each-opponents-poison': permanent((e) => `~ gets +1/+1 ${e}.`),
  'amount.for-each-its-controller-poison': spell(
    (e) => `Each creature your opponents control gets -1/-1 until end of turn ${e}.`,
  ),
  'keyword.escalate-tap': asIs,
  // Abzan Armor deck.
  // From Cute to Brute deck, group E3 (Azor's Gateway).
  'condition.different-mana-values-exiled-with-self': permanent(
    (e) => `{1}, {T}: Draw a card, then exile a card from your hand. If ${e}, you gain 1 life.`,
  ),
  'condition.n-cards-exiled-with-self': permanent(
    (e) => `At the beginning of your end step, if ${e}, you gain 1 life.`,
  ),
  // River Song's Diary (issue 1148): after the intervening "if" that counts the cards exiled with ~.
  'effect.cast-free-at-random': permanent(
    (e) => `At the beginning of your upkeep, if there are four or more cards exiled with ~, ${e}.`,
  ),
  // The Key to the Vault (issue 1148): "that many" is the damage of a combat damage trigger.
  'effect.look-that-many-exile-nonland-cast-free': permanent(
    (e) => `Whenever equipped creature deals combat damage to a player, ${e}.`,
  ),
  'noun.target-permanent-you-own': spell((e) => `Destroy ${e}.`),
  'noun.up-to-one-target-permanent-you-own': spell((e) => `Exile ${e}.`),
  'noun.target-permanent-that-isnt-subtype': permanent(
    (e) => `Whenever you attack, ${e} becomes a Demon in addition to its other types.`,
  ),
  'noun.up-to-targets-controlled-by-different-players': spell((e) => `Exile ${e}.`),
  // Oona, Queen of the Fae (issue 138): after a "Choose a color" and an exile of cards.
  'amount.for-each-chosen-color-exiled': spell(
    (e) =>
      `Choose a color. Target opponent exiles the top three cards of their library. Create a 1/1 blue Faerie creature token ${e}.`,
  ),
  // Pako, Arcane Retriever: after an exile of cards.
  'amount.for-each-non-type-card-exiled': spell(
    (e) =>
      `Target opponent exiles the top three cards of their library. Create a 1/1 blue Faerie creature token ${e}.`,
  ),
  // Vault 21: House Gambit: after a reveal of cards from the hand.
  'amount.for-each-card-sharing-mana-value': spell(
    (e) => `Reveal up to five nonland cards from your hand. Create a Treasure token ${e}.`,
  ),
  'noun.exactly-targets-controlled-by-different-players': spell(
    (e) => `Choose ${e}. Return those creatures to their owners' hands.`,
  ),
  'static.creatures-without-keywords-cant-block-low-power': asIs,
  // Jump Scare! deck, group C: a permission of the card read "as long as" the condition holds, and the card's own restriction lifted "unless" it holds.
  'condition.this-power-parity': permanent(
    (e) => `As long as ${e}, you may cast noncreature spells as though they had flash.`,
  ),
  'condition.you-have-many-cards-in-hand': permanent((e) => `~ can't attack or block unless ${e}.`),
  // Peace Offering deck: the intervening "if" of an upkeep trigger (Triskaidekaphile, Ghirapur Orrery) and the trailing "if" of an attack trigger (Twenty-Toed Toad).
  'condition.you-have-exactly-cards-in-hand': permanent(
    (e) => `At the beginning of your upkeep, if ${e}, you win the game.`,
  ),
  // Eldrazi Unbound deck (Sea Gate Wreckage): the restriction of an activated ability.
  'condition.you-have-no-cards-in-hand': permanent(
    (e) => `{T}: You gain 1 life. Activate only if ${e}.`,
  ),
  'condition.that-player-has-cards-in-hand': permanent(
    (e) => `At the beginning of each player's upkeep, if ${e}, that player draws three cards.`,
  ),
  // Guul Draz Specter (CR 402.1, 611.3a): some opponent's hand, in a static ability.
  'condition.opponent-has-cards-in-hand': permanent((e) => `~ gets +3/+3 as long as ${e}.`),
  // Davriel, Rogue Shadowmage (CR 102.1): "them" is the player of the trigger.
  'effect.damage-them': permanent(
    (e) =>
      `At the beginning of each opponent's upkeep, if that player has one or fewer cards in hand, ${e}.`,
  ),
  'condition.there-are-counters-on-it': permanent(
    (e) => `Whenever ~ attacks, you win the game if ${e}.`,
  ),
  'condition.or': permanent((e) => `Whenever ~ attacks, you win the game if ${e}.`),
  'static.maximum-hand-size': asIs,
  'static.maximum-hand-size-reduced': asIs,
  'static.opponents-maximum-hand-size-reduced': asIs,
  // The party (CR 700.8).
  'condition.full-party': permanent(
    (e) => `At the beginning of combat on your turn, if ${e}, you gain 1 life.`,
  ),
  'amount.for-each-party-creature': permanent(
    (e) => `At the beginning of your end step, you gain 1 life ${e}.`,
  ),
  'static.self-also-types': asIs,
  'static.self-every-land-type': asIs,
  'effect.delayed-mana-any-combination': spell((e) => `Counter target spell. ${cap(e)}.`),
  'effect.delayed-mana-value': spell((e) => `Counter target spell. ${cap(e)}.`),
  // Embodiment of Fury (issue 692): the offer ("you may") is read by the sentence of the triggered ability.
  'effect.may-have-target-land-become-creature': permanent(
    (e) => `Whenever a land you control enters, you may ${e}.`,
  ),
  // Crafty Cutpurse (issue 188): a line that says "would be created ... instead" is a replacement effect as a line; it is an effect of the enters trigger.
  'effect.opponent-tokens-created-under-your-control': permanent((e) => `When ~ enters, ${e}.`),
  // Explorers of the Deep deck, group D (Bygone Marvels, Memory).
  'effect.copy-this-spell-twice': spell((e) => `When you cast this spell, ${e}.`),
  // Mordenkainen (CR 701.12d): the exchange, then the shuffle that is an instruction of its own.
  'effect.exchange-hand-library': spell((e) => `${cap(e)}, then shuffle.`),
  'effect.each-player-shuffles-hand-graveyard-draws': spell((e) => `${cap(e)}.`),
  'effect.each-player-may-shuffle-hand-graveyard-draws': spell((e) => `${cap(e)}.`),
  'noun.target-graveyard-card-shared-zone': spell(
    (e) => `Return ${e} and target land card from your graveyard to the battlefield.`,
  ),
  // Avengers Assemble deck, group "counters" (She-Hulk, Captain America, Hercules): the object a trigger is about, said by "he", and the blockers of the attacker it is about.
  'noun.he': spell(
    (e) =>
      `Target creature gets +1/+1 until end of turn. ${cap(e)} gains trample until end of turn.`,
  ),
  'amount.for-each-creature-blocking-it': permanent(
    (e) => `Whenever a creature you control becomes blocked, put a +1/+1 counter on it ${e}.`,
  ),
  // New Blood (issue 135): "that creature" is the target of the line before it.
  'effect.change-text-creature-type': spell((e) => `Gain control of target creature. ${cap(e)}.`),
  // Avengers Assemble deck, group "triggers" (issue 82): attack, tap and combat triggers.
  'trigger.becomes-tapped-during-your-turn': whenever,
  'trigger.combat-damage-during-your-turn': whenever,
  'trigger.attack-with-your-commander': whenever,
  'trigger.attack-with-exactly': whenever,
  'condition.first-time-became-tapped': permanent(
    (e) => `Whenever a creature you control becomes tapped, if ${e}, untap it.`,
  ),
  'condition.self-dealt-damage-to-it': permanent(
    (e) => `Whenever a creature an opponent controls dies, if ${e}, draw a card.`,
  ),
  'effect.return-it-self-attacking': permanent(
    (e) =>
      `Whenever you attack with your commander, if this card is in your graveyard, you may ${e}.`,
  ),
  // Avengers Assemble deck (mana costs): the cost conditions of Avenge and Heroic Return, and the counters of the Hero a spell returns.
  'condition.player-attacked-you-last-turn': permanent((e) => `~ costs {2} less to cast if ${e}.`),
  'condition.creature-attacking-you': permanent((e) => `~ costs {2} less to cast if ${e}.`),
  'condition.color-creature-attacking': permanent(
    (e) => `If ${e}, you may pay {B} rather than pay ~'s mana cost.`,
  ),
  // Doom Prevails deck, group exileplay (Helmut Zemo, Superior Foes of Spider-Man).
  'condition.if-you-cast-this-way': permanent(
    (e) =>
      `Whenever ~ attacks, you may cast target instant or sorcery card from your graveyard. If ${e}, put a +1/+1 counter on ~.`,
  ),
  'effect.may-exile-top-play-until-another': permanent(
    (e) => `Whenever you cast a spell with mana value 4 or greater, ${e}.`,
  ),
  // Power Pack: the rider of the free cast at the next upkeep.
  'effect.that-spell-exile-instead': permanent(
    (e) =>
      `Whenever ~ deals combat damage to a player, exile target instant or sorcery card from your graveyard chosen at random. At the beginning of your next upkeep, you may cast that card without paying its mana cost. ${cap(e)}.`,
  ),
  // Sizzling Soloist (CR 508.1d): "that creature" is the target of the instruction before it.
  // A sorcery whose whole text is "You may cast this card from your graveyard." reads as the static ability; the effect rule is the one of a triggered ability.
  'effect.may-cast-this-from-graveyard': permanent((e) => `At the beginning of your upkeep, ${e}.`),
  'effect.restrict-next-combat': spell(
    (e) => `Target creature an opponent controls can't block this turn. ${cap(e)}.`,
  ),
  // The First Tyrannic War: the counters the card put onto the battlefield by the sentence before it enters with.
  'effect.if-x-cost-enters-with-counters-amount': spell(
    (e) => `You may put a creature card from your hand onto the battlefield. ${cap(e)}.`,
  ),
  // Urza Assembles the Titans: the permission after "you may".
  'effect.planeswalkers-loyalty-twice-this-turn': permanent((e) => `When ~ enters, you may ${e}.`),
  // Jace's Machinations: the permission of a spell, its duration said first.
  'effect.activate-loyalty-at-instant-speed': spell((e) => `${cap(e)}.`),
  // Gwenom, Remorseless: the permission of a trigger.
  'effect.may-look-and-play-top-pay-life': permanent((e) => `Whenever ~ attacks, ${e}.`),
  // Chandra, Chill of Compliance: the restriction of the mana the loyalty ability's sentence before it adds.
  'effect.spend-only-noncreature': permanent((e) => `+1: Add {U}. ${cap(e)}.`),
  'effect.if-type-enters-with-additional-counters': spell(
    (e) => `Return target creature card from your graveyard to the battlefield. ${cap(e)}.`,
  ), // Read the Runes: the count of the cards the draw before it drew.
  'effect.for-each-discard-unless-sacrifice': spell((e) => `Draw two cards. ${cap(e)}.`),
  'effect.for-each-cant-draw': permanent(
    (e) => `Whenever ~ attacks, each opponent discards a card. ${cap(e)}.`,
  ),
};

function embedding(rule: PhraseRule<unknown>): Embed {
  const given = EMBED[rule.id];
  if (given !== undefined) return given;
  if (rule.family === 'effect') return spell((e) => `${cap(e)}.`);
  throw new Error(`no embedding for ${rule.id}: add one to EMBED`);
}

describe('meta test 3: every rule is reached by the full pipeline', () => {
  test.each(RULES.map((r) => [r.id, r] as const))('%s', (_id, rule) => {
    const { face, line } = embedding(rule);
    for (const example of rule.examples) {
      const text = line(example);
      const result = compileLine(text, { rules: SET, face });
      const recognised = result.ok ? result.recognised : result.failure.recognised;
      expect(recognised, `"${text}"`).toContain(rule.id);
    }
  });

  test('every rule id is among the ids the pipeline reports somewhere', () => {
    const seen = new Set<string>();
    for (const rule of RULES) {
      const { face, line } = embedding(rule);
      for (const example of rule.examples) {
        const result = compileLine(line(example), { rules: SET, face });
        for (const id of result.ok ? result.recognised : result.failure.recognised) seen.add(id);
      }
    }
    expect(RULES.map((r) => r.id).filter((id) => !seen.has(id))).toEqual([]);
  }, 60_000); // runs the examples of every rule; about 4 s alone, so a loaded CI runner needs room
});

describe('the segmenter and the rules agree on what a line is', () => {
  test('every example of an ability-level rule segments as the head its family implies', () => {
    for (const rule of RULES.filter((r) => r.family === 'replacement')) {
      for (const example of rule.examples) {
        expect(segment(example, 'permanent').head, example).toBe('replacement');
      }
    }
    for (const rule of RULES.filter((r) => r.family === 'keyword')) {
      for (const example of rule.examples) {
        expect(segment(example, 'permanent').head, example).toBe('other');
      }
    }
  });
});
