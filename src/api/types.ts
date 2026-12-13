// Hand-duplicated DTOs from manga-tracker-api (Zod schemas in
// src/lib/schemas.ts and src/modules/*/**.routes.ts are the source of truth).
// Contract rule: any change there updates this file in the same commit.

// on_hold: still followed, set aside for now (the author on hiatus, or waiting
// for chapters to pile up). Manual like the rest: reading a chapter of a series
// on hold leaves it on hold.
export type MangaStatus = "reading" | "on_hold" | "completed" | "dropped";

export interface MangaDto {
  id: string;
  canonicalName: string;
  normalizedSlug: string;
  coverUrl: string | null;
  // Bumped on every cover mutation; cache-busts /cover.
  coverVersion: number;
  hasStoredCover: boolean;
  status: MangaStatus;
  tags: string[];
  createdAt: string;
  // Non-null means this manga was merged into another one and no longer owns a
  // card; the value is the canonical's normalizedSlug.
  mergedIntoSlug: string | null;
}

export interface ReadingEventDto {
  id: string;
  mangaId: string;
  chapterLabel: string;
  chapterNumber: number | null;
  sourceUrl: string;
  sourceDomain: string;
  readAt: string;
}

export interface HistoryEventDto extends ReadingEventDto {
  // Other domains where this same chapter was read. Only non-empty after a
  // merge: the chapter is listed once and this says where else it was read.
  alsoReadOn: string[];
}

export interface LibraryEntryDto {
  id: string;
  canonicalName: string;
  normalizedSlug: string;
  coverUrl: string | null;
  coverVersion: number;
  hasStoredCover: boolean;
  status: MangaStatus;
  tags: string[];
  reachedChapter: { number: number; label: string } | null;
  lastActivity: { readAt: string; chapterLabel: string } | null;
  lastSourceUrl: string | null;
  // Distinct chapters read, not event rows: a chapter read on two merged sites
  // counts once.
  readCount: number;
  sourceDomains: string[];
  // How many other mangas were merged into this card; 0 for an untouched one.
  aliasCount: number;
}

// GET /api/library/page: one page of cards, filtered, searched and ordered by
// the server. `nextCursor` is opaque — passed back as `cursor` — and null on
// the last page.
export interface LibraryPageDto {
  items: LibraryEntryDto[];
  nextCursor: string | null;
}

// oldest: least recently read first — the reverse of recent, never-read cards
// first (`before` leaves them out).
export type LibrarySort = "recent" | "oldest" | "title" | "chapters";

export interface LibraryPageQuery {
  sort?: LibrarySort;
  // 1..200; the server defaults to 60.
  limit?: number;
  cursor?: string;
  status?: MangaStatus;
  // Accent- and case-insensitive substring of the title.
  q?: string;
  domain?: string;
  // ISO instant: only cards read since then.
  since?: string;
  // ISO instant: only cards read at least once, last before then.
  before?: string;
  // A card must carry every one of them.
  tags?: string[];
}

// GET /api/library/summary: the totals and filter options, without the cards.
export interface LibrarySummaryDto {
  counts: Record<MangaStatus, number> & { all: number };
  // With ?staleBefore=: how many cards in reading were last read before then,
  // counted with the filter of the follow-up list. Null when not asked.
  stale: number | null;
  chapters: number;
  sites: number;
  activeThisWeek: number;
  domains: string[];
  tags: string[];
}

// The latest chapter read on one site.
export interface SeriesSourceDto {
  // The site as it was read, even when it has moved since.
  domain: string;
  // That chapter's link, on the host the site moved to if it moved.
  url: string;
  chapterLabel: string;
  chapterNumber: number | null;
  readAt: string;
}

export interface MangaHistoryDto {
  manga: MangaDto;
  // The mangas merged into this one. Empty for an untouched card; each can be
  // detached again from the detail view.
  aliases: MangaDto[];
  // Links served on the host their site moved to; sourceDomain stays the one
  // read on.
  events: HistoryEventDto[];
  // Where to resume: a link set by hand while it is newer than the latest
  // reading, that reading's link otherwise. Null for a card never read.
  resume: { url: string; setByHand: boolean } | null;
  // Every site the series was read on, the most recently read first.
  sources: SeriesSourceDto[];
}

// GET /api/library/activity: distinct chapters read per calendar day of the
// reader's time zone, oldest first, every day of the window present (zeros
// included).
export interface ActivityDayDto {
  // `YYYY-MM-DD`, a calendar day in `timeZone` — not an instant.
  date: string;
  chapters: number;
}

export interface LibraryActivityDto {
  timeZone: string;
  days: ActivityDayDto[];
}

export interface UpdateMangaBody {
  canonicalName?: string;
  status?: MangaStatus;
  tags?: string[];
  // string = set a manual cover; null = clear it (next reading may refill)
  coverUrl?: string | null;
  // string = resume here (http/https), for a last chapter whose link stopped
  // working; null = back to the latest reading's link. The next reading
  // replaces it anyway. Local to the machine, never synced.
  resumeUrl?: string | null;
}

export interface DuplicatePairDto {
  a: MangaDto;
  b: MangaDto;
  similarity: number;
  // Why the pair was flagged: "tokens", "edit-distance", "containment", "cover".
  reasons: string[];
  // The leftover words look like a season or a spin-off — merging it is a call
  // only the user can make.
  sequelSuspicion: boolean;
}

// GET /api/duplicates/dismissals: pairs dismissed as "no son el mismo", most
// recent first. A side is null when that title is not on this machine (it was
// dismissed on another one and has not synced here yet); the slug stands in.
export interface DismissalDto {
  // Both slugs, in the order the API stores them (lexicographic).
  slugA: string;
  slugB: string;
  dismissedAt: string;
  a: MangaDto | null;
  b: MangaDto | null;
}

export interface MergeResultDto {
  canonical: MangaDto;
  // Null when the two ids already belonged to the same card.
  alias: MangaDto | null;
}

interface SyncMovedDto {
  mangas: number;
  events: number;
  adapters: number;
  covers: number;
  dismissals: number;
}

// What one sync moved, in each direction. Returned by POST /api/sync/now and
// remembered in the status as `lastResult`.
export interface SyncResultDto {
  pulled: SyncMovedDto;
  pushed: SyncMovedDto;
}

// State of the two-way sync with the store the other machines share.
// enabled=false just means this install never configured MONGODB_URL.
export interface SyncStatusDto {
  enabled: boolean;
  connected: boolean;
  lastSyncAt: string | null;
  lastResult: SyncResultDto | null;
  lastError: { message: string; at: string } | null;
}

// When the browser extension counts a chapter as read (GET/PUT
// /api/extension-settings). Local to this machine; never synced.
export interface ExtensionSettingsDto {
  readingRequired: boolean;
  readMinSeconds: number;
  readMinScrollPercent: number;
}

// The part of GET /api/extension-config this page shows: which site themes the
// extension recognises without a calibration.
export interface ExtensionConfigDto {
  minExtensionVersion: string;
  themes: { name: string }[];
}

// A calibration made from the extension (GET /api/adapters): which elements of
// a site hold the title and the chapter. The part this page shows.
export interface CalibrationDto {
  domain: string;
  titleSelector: string;
  chapterSelector: string | null;
  updatedAt: string;
}

// The part of GET /api/site-rules this page shows: every site the backend has
// something to say about, curated or calibrated on this machine.
export interface SiteRuleDto {
  domain: string;
  series: unknown | null;
  titleSelector: string | null;
}

export interface ErrorResponse {
  error: string;
}

// GET /api/site-moves: the sites read on, the moves decided, and the hosts
// that look like they moved (never applied until confirmed). Local to the
// machine, never synced.
export interface ReadingSiteDto {
  host: string;
  series: number;
  lastReadAt: string;
  // Where its links are served now; null while it has not moved.
  movedTo: string | null;
}

export interface SiteMoveDecisionDto {
  fromHost: string;
  // Null: the person said this host did not move.
  toHost: string | null;
  decidedAt: string;
}

export interface SiteMoveSuggestionDto {
  fromHost: string;
  toHost: string;
  // Series read on fromHost and later picked up on toHost.
  series: number;
}

export interface SiteMovesDto {
  sites: ReadingSiteDto[];
  decisions: SiteMoveDecisionDto[];
  suggestions: SiteMoveSuggestionDto[];
}

// The AI agents installed on the API's machine that can look a chapter up.
export type AgentName = "claude" | "codex";

// GET /api/link-resolver/agents. preferred: the agent the settings start a
// search with, while it is installed.
export interface LinkAgentsDto {
  agents: { name: AgentName }[];
  preferred: AgentName | null;
}

// The efforts both CLIs take on every model. Null, everywhere below: what the
// agent's own configuration says.
export type AgentEffort = "low" | "medium" | "high";

export interface AgentTuningDto {
  // An alias or a full model id, matching the API's MODEL_PATTERN.
  model: string | null;
  effort: AgentEffort | null;
}

// GET/PUT /api/link-resolver/settings. Local to the API's machine.
export interface LinkResolverSettingsDto {
  agent: AgentName | null;
  claude: AgentTuningDto;
  codex: AgentTuningDto;
}

// same-site: the site's current address for the chapter; any-site: the same
// chapter on another site.
export type ResolveScope = "same-site" | "any-site";

// POST /api/mangas/:id/resolve-link. Nothing is stored: "found" is offered to
// the person, "rejected" is a page the agent proposed that does not open.
export type ResolveOutcomeDto =
  | {
      status: "found";
      url: string;
      chapterLabel: string | null;
      note: string;
      checks: {
        // blocked: the site refuses servers, so the page could not be read.
        reachable: "ok" | "blocked";
        series: boolean;
        chapter: boolean;
      };
    }
  | { status: "not-found"; note: string }
  | { status: "rejected"; url: string; reason: string; note: string };
