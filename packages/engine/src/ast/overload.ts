/**
 * Overload (CR 702.96, D-121): the text change of a spell cast for its overload cost.
 *
 * CR 702.96a: "If you chose to pay this spell's overload cost, change its text by replacing all
 * instances of the word 'target' with the word 'each.'" The result is the same spell with another
 * text (CR 702.96c, 612: a text-changing effect), not a second spell, and it needs no targets
 * (CR 702.96b); it may affect objects that could not have been chosen as targets.
 *
 * In the AST that means: every object `target` reference an effect makes becomes an `each` selector
 * with the filter of the target slot it named, the slots go, and nothing else changes. The engine makes
 * the change itself from the face's spell text, so a card needs only its overload cost (`AlternativeCost`
 * `overload`). Text the change cannot be made on is refused by `validateCard` (`overloadIssue`):
 * - a modal spell (a "target" inside a mode's text is changed too, but a mode that was chosen for its
 *   targets is a different question: `docs/ROADMAP.md`);
 * - an "any target" slot, or a player slot named anywhere but as the player of an instruction ("target player discards two
 *   cards", "deals 2 damage to target opponent"): "each player" and "each opponent" are read there (Mind Rake), but not in an
 *   amount, a filter or a condition ("cards in target player's hand", "creatures target player controls"), nor for a player slot
 *   with another filter;
 * - a slot in a zone other than the battlefield, a graveyard or the spells on the stack (a slot of abilities is refused);
 * - a `target` that is not a plain selector of an effect (an amount that reads a target's power, the
 *   owner of cards "in target player's graveyard", ...): the replaced word would not read as "each".
 * - a spell with no target, which has nothing for the cost to change.
 */
import type { SpellText, TargetSpec } from './types';

/** The marker of a replacement that cannot be made. */
const REFUSED = Symbol('overload refused');

/** The keys under which an effect holds an object selector (`target` there may become `each`). */
const SELECTOR_KEYS: ReadonlySet<string> = new Set(['objects', 'to']);

/** The keys under which an effect holds a player selector (`target player` there may become `each player`). */
const PLAYER_KEYS: ReadonlySet<string> = new Set(['player', 'to']);

/** The keys that lead from a spell's effect to the instructions inside it; a player slot is changed only along them. */
const EFFECT_KEYS: ReadonlySet<string> = new Set([
  'effect',
  'effects',
  'then',
  'else',
  'otherwise',
]);

function isTargetRef(node: unknown): node is { kind: 'target'; id: string } {
  const n = node as { kind?: unknown; id?: unknown } | null;
  return typeof n === 'object' && n !== null && n.kind === 'target' && typeof n.id === 'string';
}

/**
 * The player selector that stands for the player slot `spec` (CR 702.96a: "target player" reads "each player", "target opponent"
 * "each opponent", CR 102.2, 101.4), or REFUSED. Mind Rake's ruling (2019-06-14): overloaded, it affects all players, its caster too.
 */
function eachPlayerFor(spec: TargetSpec | undefined): unknown {
  if (spec === undefined || spec.what.kind !== 'player') return REFUSED;
  if (spec.what.filter === 'any') return { kind: 'eachPlayer' };
  if (spec.what.filter === 'opponent') return { kind: 'eachOpponent' };
  return REFUSED;
}

/** The `each` selector that stands for the target slot `spec` (CR 702.96a), or REFUSED. */
function eachFor(spec: TargetSpec | undefined): unknown {
  if (spec === undefined || spec.what.kind !== 'object') return REFUSED;
  const { filter } = spec.what;
  // CR 702.96a (Counterflux): "counter target spell you don't control" becomes "each spell you don't control", the spells on the stack; abilities on the stack are not read.
  if (filter.stackKind !== undefined) {
    if (filter.stackKind !== 'spell' || (filter.zone ?? 'stack') !== 'stack') return REFUSED;
    return { kind: 'each', filter };
  }
  // Issue 121 (Mizzix's Mastery: "Exile target card that's an instant or sorcery from your graveyard" becomes "each card that's ..."): a slot of cards in a graveyard is
  // changed to the cards there; another zone is not.
  if (filter.zone !== undefined && filter.zone !== 'battlefield' && filter.zone !== 'graveyard') {
    return REFUSED;
  }
  return { kind: 'each', filter: { ...filter, zone: filter.zone ?? 'battlefield' } };
}

/**
 * `parentInEffect`: every key from the spell's effect down to the node that holds `node` leads to an instruction (`EFFECT_KEYS`), so
 * that node is an instruction of the spell and not an amount, a filter or a condition inside one.
 */
function rewrite(
  node: unknown,
  key: string | null,
  specs: ReadonlyMap<string, TargetSpec>,
  parentInEffect: boolean,
): unknown {
  if (Array.isArray(node)) {
    const out: unknown[] = [];
    for (const item of node) {
      const changed = rewrite(item, key, specs, parentInEffect);
      if (changed === REFUSED) return REFUSED;
      out.push(changed);
    }
    return out;
  }
  if (typeof node !== 'object' || node === null) return node;
  if (isTargetRef(node)) {
    const spec = specs.get(node.id);
    // A player slot reads as "each player" only as the player of an instruction (Mind Rake: "target player discards two cards").
    if (spec?.what.kind === 'player') {
      return parentInEffect && key !== null && PLAYER_KEYS.has(key) ? eachPlayerFor(spec) : REFUSED;
    }
    // Only an effect's own selector reads as "each"; any other place a target is named does not.
    return key !== null && SELECTOR_KEYS.has(key) ? eachFor(spec) : REFUSED;
  }
  // This node is an instruction when its parent is one and the key leads to an instruction (the spell's effect itself is one).
  const inEffect = parentInEffect && (key === null || EFFECT_KEYS.has(key));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    const changed = rewrite(v, k, specs, inEffect);
    if (changed === REFUSED) return REFUSED;
    out[k] = changed;
  }
  return out;
}

/**
 * The spell text with "target" replaced by "each" (CR 702.96a): no targets, and the effect's target
 * references turned into `each` selectors. Null when the change cannot be made (see the module text).
 */
export function overloadedText(text: SpellText | null | undefined): SpellText | null {
  if (text === null || text === undefined || text.modes !== undefined) return null;
  const targets = text.targets ?? [];
  if (targets.length === 0 || text.effect === undefined) return null;
  const specs = new Map(targets.map((t) => [t.id, t] as const));
  const effect = rewrite(text.effect, null, specs, true);
  if (effect === REFUSED) return null;
  const { targets: _targets, effect: _effect, ...rest } = text;
  return { ...rest, effect: effect as NonNullable<SpellText['effect']> };
}

/**
 * Why a face's spell text cannot be overloaded, or null when it can: what `validateCard` reports for an
 * `overload` alternative cost the engine could not run.
 */
export function overloadIssue(text: SpellText | null | undefined): string | null {
  return overloadedText(text) === null
    ? 'overload needs spell text that names its targets in the instructions of one effect (no modes, no any-target slot, no player slot outside the player of an instruction, no target read for an amount); the engine cannot change this text (CR 702.96a)'
    : null;
}
