import { useAtom, useAtomValue } from "jotai";
import { unwrap } from "jotai/utils";
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { STATUS_NAMES, STATUSES } from "../../components/statusNames";
import {
  domainFilterAtom,
  type LibrarySort,
  librarySummaryAtom,
  SEARCH_PAUSE_MS,
  type StatusTab,
  searchAtom,
  sinceDaysAtom,
  sortAtom,
  statusTabAtom,
  tagFilterAtom,
} from "../../state/atoms";

const SINCE_OPTIONS = [
  { label: "Todo", days: null },
  { label: "Última semana", days: 7 },
  { label: "Último mes", days: 30 },
  { label: "Últimos 3 meses", days: 90 },
];

const STATUS_TABS: { value: StatusTab; label: string }[] = [
  ...STATUSES.map((status) => ({
    value: status,
    label: STATUS_NAMES[status].many,
  })),
  { value: "all", label: "Todos" },
];

// A Record, so a sort the API gains is a type error here until it has a name.
const SORTS: Record<LibrarySort, string> = {
  recent: "Recientes",
  oldest: "Menos recientes",
  title: "A–Z",
  chapters: "Más capítulos",
};

// unwrap() keeps the toolbar from suspending: no options or counts while the
// summary loads, and the previous ones while it reloads.
const summaryAtom = unwrap(librarySummaryAtom, (previous) => previous ?? null);

// What the shortcut is called on this keyboard. Either modifier works on any.
const SEARCH_KEY = /Mac|iPhone|iPad/.test(navigator.userAgent)
  ? "⌘K"
  : "Ctrl K";

/**
 * ⌘K or Ctrl+K, the shortcut search fields go by. Not a single key such as
 * "/": WCAG 2.1.4 asks a one-character shortcut to be switchable off, and a
 * modified one cannot be typed by accident.
 */
function isSearchShortcut(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === "k" &&
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey
  );
}

function isSort(value: string): value is LibrarySort {
  return Object.hasOwn(SORTS, value);
}

/**
 * Search, the status tabs and the filters. Floats above the grid while it
 * scrolls, so narrowing the library never means scrolling back up to do it.
 */
export function LibraryToolbar() {
  const [search, setSearch] = useAtom(searchAtom);
  const [statusTab, setStatusTab] = useAtom(statusTabAtom);
  const [domain, setDomain] = useAtom(domainFilterAtom);
  const [sinceDays, setSinceDays] = useAtom(sinceDaysAtom);
  const [tagFilter, setTagFilter] = useAtom(tagFilterAtom);
  const [sort, setSort] = useAtom(sortAtom);
  const summary = useAtomValue(summaryAtom);
  const domainOptions = summary?.ok ? summary.data.domains : [];
  const tagOptions = summary?.ok ? summary.data.tags : [];
  const counts = summary?.ok ? summary.data.counts : null;

  // Listening only while the library is on screen: hidden behind another page
  // (<Activity> in Layout), its effects are torn down with it.
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (!isSearchShortcut(event) || searchField.current === null) {
        return;
      }
      event.preventDefault();
      searchField.current.focus();
      searchField.current.select();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // What is typed shows at once; the grid follows once the typing pauses.
  const [typed, setTyped] = useState(search);
  useEffect(() => {
    if (typed === search) {
      return;
    }
    const timer = window.setTimeout(() => setSearch(typed), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [typed, search, setSearch]);

  function toggleTag(tag: string): void {
    setTagFilter((current) =>
      current.includes(tag)
        ? current.filter((existing) => existing !== tag)
        : [...current, tag],
    );
  }

  return (
    <div className="toolbar">
      <div className="toolbar-row">
        <label className="search">
          <Search aria-hidden="true" />
          <input
            ref={searchField}
            type="search"
            placeholder="Buscar manga…"
            aria-label="Buscar"
            aria-keyshortcuts="Meta+K Control+K"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <kbd className="search-key">{SEARCH_KEY}</kbd>
        </label>
        <div className="segmented">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={statusTab === tab.value}
              className={statusTab === tab.value ? "active" : ""}
              onClick={() => setStatusTab(tab.value)}
            >
              {tab.label}
              {/* The space is for the accessible name ("Leyendo 1", not
                  "Leyendo1"); the gap already spaces it on screen. */}
              {counts !== null && (
                <>
                  {" "}
                  <span className="count">{counts[tab.value]}</span>
                </>
              )}
            </button>
          ))}
        </div>
        <div className="toolbar-filters">
          <label className="select">
            <span>Sitio</span>
            <select
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
            >
              <option value="">Todos</option>
              {domainOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="select">
            <span>Período</span>
            <select
              value={sinceDays === null ? "" : String(sinceDays)}
              onChange={(event) =>
                setSinceDays(
                  event.target.value === "" ? null : Number(event.target.value),
                )
              }
            >
              {SINCE_OPTIONS.map((option) => (
                <option
                  key={option.label}
                  value={option.days === null ? "" : String(option.days)}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select">
            <span>Orden</span>
            <select
              value={sort}
              onChange={(event) => {
                if (isSort(event.target.value)) {
                  setSort(event.target.value);
                }
              }}
            >
              {Object.entries(SORTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {tagOptions.length > 0 && (
        <div className="tag-filter">
          {tagOptions.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={tagFilter.includes(tag)}
              className={`chip selectable ${
                tagFilter.includes(tag) ? "active" : ""
              }`}
              onClick={() => toggleTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
