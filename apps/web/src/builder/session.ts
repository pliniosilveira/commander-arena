/**
 * The state the deck builder's tools act on (issue 1174): the cards seen so far with their support status, the
 * commander, Claude's picks and the current deck. Claude chooses; this code checks. Every deck it returns comes from
 * `fillDeck` (only supported, legal cards inside the commander's color identity) and carries `checkDeck`'s report.
 *
 * No SDK and no page globals: the card search, the name lookup and the support check are passed in, so the tests run
 * it with fakes. The tool results are plain objects; the agent sends them to Claude as JSON.
 */
import {
  type CandidateCard,
  type CardSearch,
  type ColorLetter,
  cardRoles,
  checkDeck,
  choosesCommanderColor,
  type DeckReport,
  type DeckTargets,
  fillDeck,
  identityOf,
  isBasicLand,
  normalizeNameKey,
  type ScryfallClient,
  type SkippedCard,
  type StoredCard,
  type SupportReport,
  validateDeck,
} from '@commander-arena/cards';

export interface BuilderDeps {
  readonly search: CardSearch;
  readonly client: ScryfallClient;
  readonly support: (card: StoredCard) => Promise<SupportReport>;
  /** Lets the page breathe between support checks of a long list. Default: none. */
  readonly yieldNow?: () => Promise<void>;
}

/** What `build_deck` takes: names, as Claude writes them. */
export interface BuildRequest {
  readonly commanders: readonly string[];
  readonly picks?: readonly string[];
  readonly mustInclude?: readonly string[];
  readonly exclude?: readonly string[];
  readonly targets?: Partial<DeckTargets>;
}

/**
 * Caps Claude cannot lift: the campaign's enemy decks (issue 1175) get no Game Changers and no tutors, a boss at most a
 * few. Every build is held to them, whatever targets Claude asks for.
 */
export interface DeckLimits {
  readonly maxGameChangers: number;
  readonly maxTutors: number;
}

/** The targets of a request, held to the limits. */
export function limitedTargets(
  targets: Partial<DeckTargets> | undefined,
  limits: DeckLimits | null,
): Partial<DeckTargets> | undefined {
  if (limits === null) return targets;
  const cap = (asked: number | null | undefined, limit: number) =>
    asked === null || asked === undefined ? limit : Math.min(asked, limit);
  return {
    ...targets,
    maxGameChangers: cap(targets?.maxGameChangers, limits.maxGameChangers),
    maxTutors: cap(targets?.maxTutors, limits.maxTutors),
  };
}

/** One card as a search result shows it to Claude. */
export interface CardLine {
  readonly name: string;
  readonly cost: string;
  readonly type: string;
  readonly roles: readonly string[];
  readonly supported: boolean;
  readonly rank: number | null;
  readonly gameChanger?: true;
}

export interface CardDetail extends CardLine {
  readonly text: string;
  /** The rules text the engine cannot play, when the card is unsupported. */
  readonly unsupportedText?: readonly string[];
  readonly reasons?: readonly string[];
}

export interface DeckResult {
  readonly commanders: readonly string[];
  /** The deck without its commanders, "1 Sol Ring" style, lands last. */
  readonly deck: readonly string[];
  readonly skipped: readonly SkippedCard[];
  readonly shortfalls: readonly string[];
  /** The nonbasic cards the game added to fill the deck, not named in picks or must_include: what Claude reviews before `finish`. */
  readonly addedByGame: readonly string[];
  readonly report: DeckReport;
}

export class BuilderError extends Error {}

/** The cards the builder looks at for every deck of an identity besides Claude's own searches: this many pages of the most popular cards. */
export const STAPLE_PAGES = 3;
const BASIC_NAMES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Wastes'];
const ALL_COLORS: readonly ColorLetter[] = ['W', 'U', 'B', 'R', 'G'];
/** The most results one search shows Claude; the rest stay in the pool. */
export const SEARCH_RESULTS_SHOWN = 60;

function costOf(card: StoredCard): string {
  return card.faces
    .map((face) => face.manaCost)
    .filter((cost) => cost !== '')
    .join(' // ');
}

function typeOf(card: StoredCard): string {
  return card.faces.map((face) => face.typeLine).join(' // ');
}

/** Whether Claude's spelling names this card: the whole name or one face, any case. */
function sameName(written: string, name: string): boolean {
  const key = normalizeNameKey(written);
  return [name, ...name.split(' // ')].some((n) => normalizeNameKey(n) === key);
}

export class BuilderSession {
  private readonly pool = new Map<string, CandidateCard>();
  private readonly reports = new Map<string, SupportReport>();
  private readonly loadedIdentities = new Set<string>();
  private request: BuildRequest | null = null;
  private result: DeckResult | null = null;
  private commanderCards: CandidateCard[] = [];
  private limits: DeckLimits | null = null;

  constructor(private readonly deps: BuilderDeps) {}

  /** Holds every later build to these caps (null: none). */
  setLimits(limits: DeckLimits | null): void {
    this.limits = limits;
  }

  /** The current deck, or null before the first `build_deck`. */
  get current(): DeckResult | null {
    return this.result;
  }

  /**
   * The commander's color identity, or all five colors before a commander is chosen and for a commander whose color the deck decides (CR 903.4b: `build_deck` takes the color most of the
   * cards named need).
   */
  get identity(): readonly ColorLetter[] {
    const commanders = this.commanderCards.map((c) => c.stored);
    return commanders.length === 0 || commanders.some(choosesCommanderColor)
      ? ALL_COLORS
      : identityOf(commanders);
  }

  private async add(cards: readonly StoredCard[]): Promise<CandidateCard[]> {
    const added: CandidateCard[] = [];
    for (const [i, stored] of cards.entries()) {
      const key = normalizeNameKey(stored.name);
      let candidate = this.pool.get(key);
      if (candidate === undefined) {
        const report = await this.deps.support(stored);
        this.reports.set(key, report);
        candidate = { stored, supported: report.status === 'supported' };
        this.pool.set(key, candidate);
        for (const face of stored.faces) {
          const faceKey = normalizeNameKey(face.name);
          if (!this.pool.has(faceKey)) this.pool.set(faceKey, candidate);
        }
        if (i % 25 === 24) await this.deps.yieldNow?.();
      }
      added.push(candidate);
    }
    return added;
  }

  private line(candidate: CandidateCard): CardLine {
    const { stored } = candidate;
    return {
      name: stored.name,
      cost: costOf(stored),
      type: typeOf(stored),
      roles: cardRoles(stored),
      supported: candidate.supported,
      rank: stored.edhrecRank,
      ...(stored.gameChanger === true ? { gameChanger: true as const } : {}),
    };
  }

  /** Looks names up (the pool first, then Scryfall) and adds what it finds; returns the names nothing matched. */
  private async lookUp(
    names: readonly string[],
  ): Promise<{ found: CandidateCard[]; missing: string[] }> {
    const unknown = names.filter((name) => !this.pool.has(normalizeNameKey(name)));
    const missing: string[] = [];
    if (unknown.length > 0) {
      const resolved = await this.deps.client.resolveNames(unknown);
      await this.add([...resolved.found.values()]);
      // A close match is not the card Claude named: it stays missing, so Claude sees the problem.
      missing.push(...resolved.notFound, ...resolved.fuzzy.map((f) => f.requested));
      missing.push(...resolved.failures.map((f) => f.requested));
    }
    const found: CandidateCard[] = [];
    for (const name of names) {
      const hit = this.pool.get(normalizeNameKey(name));
      if (hit !== undefined && !found.includes(hit)) found.push(hit);
    }
    return { found, missing: [...new Set(missing)] };
  }

  /** `search_cards`: one page of a Scryfall search inside the commander's identity, most popular first. */
  async searchCards(query: string, page = 1) {
    const result = await this.deps.search.search(query, { identity: this.identity, page });
    if (result.failure !== undefined) return { error: result.failure };
    const cards = await this.add(result.cards);
    return {
      total: result.total,
      page,
      more: result.hasMore,
      cards: cards.slice(0, SEARCH_RESULTS_SHOWN).map((c) => this.line(c)),
    };
  }

  /** `card_details`: the rules text and support of named cards. */
  async cardDetails(names: readonly string[]) {
    const { found, missing } = await this.lookUp(names);
    const cards: CardDetail[] = found.map((candidate) => {
      const key = normalizeNameKey(candidate.stored.name);
      const report = this.reports.get(key);
      const unparsed = report?.unparsed.map((u) => u.text) ?? [];
      return {
        ...this.line(candidate),
        text: candidate.stored.faces.map((face) => face.oracleText).join('\n//\n'),
        ...(unparsed.length > 0 ? { unsupportedText: unparsed } : {}),
        ...(report !== undefined && report.reasons.length > 0 ? { reasons: report.reasons } : {}),
      };
    });
    return { cards, notFound: missing };
  }

  /** The most popular cards of an identity, nonbasic lands and the basic lands, once per identity. */
  private async loadStaples(identity: readonly ColorLetter[]): Promise<void> {
    const key = identity.join('');
    if (this.loadedIdentities.has(key)) return;
    for (let page = 1; page <= STAPLE_PAGES; page += 1) {
      const result = await this.deps.search.search('', { identity, page });
      await this.add(result.cards);
      if (!result.hasMore) break;
    }
    const lands = await this.deps.search.search('t:land -t:basic', { identity });
    await this.add(lands.cards);
    await this.lookUp(BASIC_NAMES);
    this.loadedIdentities.add(key);
  }

  /** `build_deck`: fills a whole deck from the commander and Claude's picks, and reports on it. */
  async buildDeck(
    request: BuildRequest,
  ): Promise<DeckResult | { error: string; notFound?: string[] }> {
    if (request.commanders.length === 0) return { error: 'name the commander (or two partners)' };
    const { found: commanders, missing } = await this.lookUp(request.commanders);
    if (missing.length > 0 || commanders.length !== request.commanders.length) {
      return { error: 'a commander was not found', notFound: missing };
    }
    // Alone or as a pair (CR 903.3, 702.124); the rest of the deck is checked once it is filled.
    const refused = validateDeck({
      commanders: commanders.map((c) => c.stored),
      main: [],
    }).issues.filter((issue) => issue.code === 'commander' || issue.code === 'partner');
    if (refused.length > 0) return { error: refused.map((issue) => issue.message).join(' ') };
    this.commanderCards = commanders;
    const named = [...(request.mustInclude ?? []), ...(request.picks ?? [])];
    const stored = commanders.map((c) => c.stored);
    // CR 903.4b: the color of such a commander is the one the named cards need, so they are looked up first.
    const wanted = stored.some(choosesCommanderColor) ? (await this.lookUp(named)).found : [];
    const pool = [...new Set(this.pool.values())].filter((c) => c.supported).map((c) => c.stored);
    const identity = identityOf(
      stored,
      wanted.map((c) => c.stored),
      pool,
    );
    await this.loadStaples(identity);
    const { missing: notFound } = await this.lookUp(named);

    this.request = request;
    const targets = limitedTargets(request.targets, this.limits);
    const filled = fillDeck({
      commanders: commanders.map((c) => c.stored),
      pool: [...new Set(this.pool.values())],
      mustInclude: request.mustInclude ?? [],
      picks: request.picks ?? [],
      exclude: request.exclude ?? [],
      ...(targets === undefined ? {} : { targets }),
    });
    const entries = filled.main.map((entry) => ({
      card: this.pool.get(normalizeNameKey(entry.card.name)) ?? {
        stored: entry.card,
        supported: true,
      },
      count: entry.count,
    }));
    const report = checkDeck({
      commanders,
      main: entries,
      pool: [...new Set(this.pool.values())],
      ...(targets === undefined ? {} : { targets }),
    });
    const lands = (card: StoredCard) => cardRoles(card).includes('land');
    const ordered = [...filled.main].sort((a, b) => Number(lands(a.card)) - Number(lands(b.card)));
    const result: DeckResult = {
      commanders: commanders.map((c) => c.stored.name),
      deck: ordered.map((entry) => `${entry.count} ${entry.card.name}`),
      // A name Scryfall did not know is reported once, as not found.
      skipped: filled.skipped.filter((s) => s.reason !== 'not found' || notFound.includes(s.name)),
      shortfalls: filled.shortfalls,
      addedByGame: filled.main
        .map((entry) => entry.card)
        .filter((card) => !isBasicLand(card) && !named.some((n) => sameName(n, card.name)))
        .map((card) => card.name),
      report,
    };
    this.result = result;
    return result;
  }

  /** `swap_cards`: takes cards out and puts others in, by rebuilding with the same request. */
  async swapCards(remove: readonly string[], add: readonly string[]) {
    if (this.request === null) return { error: 'build a deck first' };
    const removed = new Set(remove.map(normalizeNameKey));
    const keep = (names: readonly string[] | undefined) =>
      (names ?? []).filter((name) => !removed.has(normalizeNameKey(name)));
    // A removed basic land is not excluded: the filler would have no basic land of that type left.
    const excluded = remove.filter((name) => {
      const card = this.pool.get(normalizeNameKey(name));
      return card === undefined || !isBasicLand(card.stored);
    });
    return this.buildDeck({
      ...this.request,
      mustInclude: keep(this.request.mustInclude),
      picks: [...add, ...keep(this.request.picks)],
      exclude: [...(this.request.exclude ?? []), ...excluded],
    });
  }

  /** The current deck as a decklist the import screen reads: a `Commander` section, then `Deck`. */
  decklistText(): string | null {
    if (this.result === null) return null;
    return [
      'Commander',
      ...this.result.commanders.map((name) => `1 ${name}`),
      '',
      'Deck',
      ...this.result.deck,
      '',
    ].join('\n');
  }
}
