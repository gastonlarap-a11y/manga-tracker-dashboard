import { useSetAtom } from "jotai";
import { ExternalLink, Link2, Sparkles, Undo2, X } from "lucide-react";
import {
  startTransition,
  useActionState,
  useEffect,
  useState,
  useTransition,
} from "react";
import { getLinkAgents, resolveLink, updateManga } from "../../api/client";
import type {
  AgentName,
  MangaHistoryDto,
  ResolveOutcomeDto,
  ResolveScope,
} from "../../api/types";
import { AGENT_LABELS } from "../../components/agentNames";
import { formatDate, relativeDate } from "../../lib/dates";
import { refreshLibraryAtom } from "../../state/atoms";

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Where the series can be read: the latest chapter on every site it was read
 * on, and the ways to fix the link to resume at when it stopped working — by
 * hand, or by asking an AI agent installed on this machine to look it up.
 * Every fix is a new revision of the library, so the page refetches itself.
 */
export function ReadingSources({ history }: { history: MangaHistoryDto }) {
  const { manga, resume, sources } = history;
  const [mode, setMode] = useState<"idle" | "fixing" | "searching">("idle");

  if (sources.length === 0) {
    return null;
  }

  return (
    <section
      className="tile reading-sources"
      aria-labelledby="reading-sources-title"
    >
      <header className="tile-head">
        <h2 id="reading-sources-title" className="tile-title">
          Dónde leerla
        </h2>
      </header>
      <ul className="source-list">
        {sources.map((source) => {
          const servedOn = hostOf(source.url);
          return (
            <li key={source.domain}>
              <a href={source.url} target="_blank" rel="noreferrer">
                <span className="source-domain">{source.domain}</span>
                <span className="source-chapter">{source.chapterLabel}</span>
                <ExternalLink aria-hidden="true" />
              </a>
              <span className="meta" title={formatDate(source.readAt)}>
                {relativeDate(source.readAt)}
                {servedOn !== null && servedOn !== source.domain && (
                  <> · se mudó a {servedOn}</>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {resume?.setByHand && (
        <HandSetResume mangaId={manga.id} url={resume.url} />
      )}
      {mode === "idle" && (
        <div className="row">
          <button
            type="button"
            className="ghost small"
            onClick={() => setMode("fixing")}
          >
            <Link2 aria-hidden="true" />
            Corregir enlace…
          </button>
          <button
            type="button"
            className="ghost small"
            onClick={() => setMode("searching")}
          >
            <Sparkles aria-hidden="true" />
            Buscar con IA…
          </button>
        </div>
      )}
      {mode === "fixing" && (
        <ResumeUrlForm mangaId={manga.id} onClose={() => setMode("idle")} />
      )}
      {mode === "searching" && (
        <LinkSearch mangaId={manga.id} onClose={() => setMode("idle")} />
      )}
    </section>
  );
}

/** "Seguir leyendo" goes to a link set by hand: said, and undoable. */
function HandSetResume({ mangaId, url }: { mangaId: string; url: string }) {
  const refreshLibrary = useSetAtom(refreshLibraryAtom);
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function clear(): void {
    startSaving(async () => {
      setError(null);
      const result = await updateManga(mangaId, { resumeUrl: null });
      startTransition(() => {
        if (result.ok) {
          refreshLibrary();
        } else {
          setError(result.error);
        }
      });
    });
  }

  return (
    <p className="hand-set">
      <span>
        «Seguir leyendo» abre un enlace corregido a mano ({hostOf(url) ?? url})
        hasta la próxima lectura.
      </span>
      <button
        type="button"
        className="ghost small"
        disabled={saving}
        onClick={clear}
      >
        <Undo2 aria-hidden="true" />
        Volver al de la última lectura
      </button>
      {error !== null && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </p>
  );
}

/** Controlled, like the cover's: a refused URL stays in the field to fix. */
function ResumeUrlForm({
  mangaId,
  onClose,
}: {
  mangaId: string;
  onClose: () => void;
}) {
  const refreshLibrary = useSetAtom(refreshLibraryAtom);
  const [value, setValue] = useState("");
  const [error, save, saving] = useActionState(
    async (_previous: string | null, resumeUrl: string) => {
      const result = await updateManga(mangaId, { resumeUrl });
      if (!result.ok) {
        return result.error;
      }
      startTransition(() => {
        onClose();
        refreshLibrary();
      });
      return null;
    },
    null,
  );

  return (
    <div className="resume-form">
      <form
        action={() => {
          const trimmed = value.trim();
          if (trimmed.length > 0) {
            save(trimmed);
          }
        }}
      >
        <input
          type="url"
          aria-label="Enlace del capítulo"
          placeholder="https://…/capitulo/190"
          value={value}
          disabled={saving}
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="row">
          <button type="submit" className="primary small" disabled={saving}>
            Guardar
          </button>
          <button
            type="button"
            className="ghost small"
            disabled={saving}
            onClick={onClose}
          >
            Cancelar
          </button>
        </div>
      </form>
      <p className="meta">
        Hasta que leas el siguiente capítulo, «Seguir leyendo» abre este enlace.
      </p>
      {error !== null && !saving && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

type SearchState =
  | { kind: "loading-agents" }
  | { kind: "no-agents" }
  | { kind: "ready"; agents: AgentName[] }
  | { kind: "searching"; agents: AgentName[] }
  | { kind: "done"; agents: AgentName[]; outcome: ResolveOutcomeDto }
  | { kind: "error"; agents: AgentName[]; error: string };

const REASONS: Record<string, string> = {
  "it is the link that stopped working":
    "es el mismo enlace que ya no funciona",
  "the page did not answer": "la página no respondió",
  "too many redirects": "demasiadas redirecciones",
  "not a public https address": "no es una dirección https pública",
  "it is on the site that stopped working":
    "está en el sitio que dejó de funcionar",
};

function reasonText(reason: string): string {
  const status = /^the page answered (\d+)$/.exec(reason);
  if (status !== null) {
    return `la página respondió ${status[1]}`;
  }
  return REASONS[reason] ?? reason;
}

/**
 * Asks an AI agent installed where the API runs (Claude Code, Codex) where the
 * chapter is now. Nothing is saved until "Usar este enlace": the agent can be
 * wrong, and the API's check of the page is shown as it came back.
 */
function LinkSearch({
  mangaId,
  onClose,
}: {
  mangaId: string;
  onClose: () => void;
}) {
  const refreshLibrary = useSetAtom(refreshLibraryAtom);
  const [state, setState] = useState<SearchState>({ kind: "loading-agents" });
  const [agent, setAgent] = useState<AgentName | null>(null);
  const [scope, setScope] = useState<ResolveScope>("same-site");
  const [using, startUsing] = useTransition();
  const [useError, setUseError] = useState<string | null>(null);

  // Asked when the search opens, not with the page: finding the agents looks
  // through the disk, and most visits never need one.
  useEffect(() => {
    let cancelled = false;
    void getLinkAgents().then((result) => {
      if (cancelled) {
        return;
      }
      const agents = result.ok
        ? result.data.agents.map((found) => found.name)
        : [];
      // The agent chosen on the Extensión page, the first one otherwise.
      if (result.ok && result.data.preferred !== null) {
        setAgent(result.data.preferred);
      }
      setState(
        agents.length === 0 ? { kind: "no-agents" } : { kind: "ready", agents },
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function search(
    chosen: AgentName,
    agents: AgentName[],
    where: ResolveScope,
  ): Promise<void> {
    setState({ kind: "searching", agents });
    const result = await resolveLink(mangaId, chosen, where);
    setState(
      result.ok
        ? { kind: "done", agents, outcome: result.data }
        : {
            kind: "error",
            agents,
            // 504: the agent used all its time. Worth saying so, not its log.
            error:
              result.status === 504
                ? "el agente buscó 4 minutos sin encontrar una respuesta"
                : result.error,
          },
    );
  }

  // When the site it was read on gave nothing, the next place to look is
  // another one: the site may block readers, or have closed for good.
  function searchElsewhere(chosen: AgentName, agents: AgentName[]): void {
    setScope("any-site");
    void search(chosen, agents, "any-site");
  }

  function adoptLink(url: string): void {
    startUsing(async () => {
      setUseError(null);
      const result = await updateManga(mangaId, { resumeUrl: url });
      startTransition(() => {
        if (result.ok) {
          onClose();
          refreshLibrary();
        } else {
          setUseError(result.error);
        }
      });
    });
  }

  const closeButton = (
    <button
      type="button"
      className="icon-button"
      aria-label="Cerrar la búsqueda"
      title="Cerrar"
      onClick={onClose}
    >
      <X aria-hidden="true" />
    </button>
  );

  if (state.kind === "loading-agents") {
    return (
      <div className="link-search" aria-busy="true">
        <p className="meta">Buscando agentes instalados…</p>
        {closeButton}
      </div>
    );
  }
  if (state.kind === "no-agents") {
    return (
      <div className="link-search">
        <p className="meta">
          No hay ningún agente de IA instalado que pueda buscar (Claude Code o
          Codex). Podés corregir el enlace a mano.
        </p>
        {closeButton}
      </div>
    );
  }

  const { agents } = state;
  const searching = state.kind === "searching";
  const chosen = agent ?? agents[0];

  return (
    <div className="link-search">
      <div className="link-search-head">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (chosen !== undefined) {
              void search(chosen, agents, scope);
            }
          }}
        >
          {agents.length > 1 && (
            <label>
              Agente
              <select
                value={chosen}
                disabled={searching}
                onChange={(event) =>
                  setAgent(
                    agents.find((name) => name === event.target.value) ??
                      agents[0] ??
                      null,
                  )
                }
              >
                {agents.map((name) => (
                  <option key={name} value={name}>
                    {AGENT_LABELS[name]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset className="segmented" disabled={searching}>
            <legend className="visually-hidden">Dónde buscar</legend>
            <button
              type="button"
              aria-pressed={scope === "same-site"}
              className={scope === "same-site" ? "active" : ""}
              onClick={() => setScope("same-site")}
            >
              Mismo sitio
            </button>
            <button
              type="button"
              aria-pressed={scope === "any-site"}
              className={scope === "any-site" ? "active" : ""}
              onClick={() => setScope("any-site")}
            >
              Otro sitio
            </button>
          </fieldset>
          <button type="submit" className="primary small" disabled={searching}>
            <Sparkles aria-hidden="true" />
            {searching ? "Buscando…" : "Buscar"}
          </button>
        </form>
        {closeButton}
      </div>
      <p className="meta">
        Usa {agents.length === 1 && chosen ? AGENT_LABELS[chosen] : "el agente"}{" "}
        instalado en este equipo, con la cuota de tu plan. Puede tardar unos
        minutos.
      </p>
      <div aria-live="polite">
        {state.kind === "error" && (
          <p className="error" role="alert">
            No se pudo buscar: {state.error}
          </p>
        )}
        {state.kind === "done" && state.outcome.status === "not-found" && (
          <p className="meta">No lo encontró. {state.outcome.note}</p>
        )}
        {scope === "same-site" &&
          chosen !== undefined &&
          (state.kind === "error" ||
            (state.kind === "done" && state.outcome.status !== "found")) && (
            <button
              type="button"
              className="ghost small"
              onClick={() => searchElsewhere(chosen, agents)}
            >
              Buscar en otro sitio
            </button>
          )}
        {state.kind === "done" && state.outcome.status === "rejected" && (
          <p className="meta">
            Propuso <code>{state.outcome.url}</code>, pero{" "}
            {reasonText(state.outcome.reason)}: no se ofrece.
          </p>
        )}
        {state.kind === "done" && state.outcome.status === "found" && (
          <div className="link-found">
            <a href={state.outcome.url} target="_blank" rel="noreferrer">
              {state.outcome.url}
            </a>
            {state.outcome.note !== "" && (
              <p className="meta">{state.outcome.note}</p>
            )}
            <ul className="checks">
              {state.outcome.checks.reachable === "blocked" ? (
                <li>
                  El sitio no deja revisar la página: abrila para confirmar.
                </li>
              ) : (
                <>
                  <li>La página abre.</li>
                  <li>
                    {state.outcome.checks.series
                      ? "Nombra la serie."
                      : "No se encontró el título de la serie en la página."}
                  </li>
                  <li>
                    {state.outcome.checks.chapter
                      ? "Nombra el capítulo."
                      : "No se encontró el número de capítulo."}
                  </li>
                </>
              )}
            </ul>
            <div className="row">
              <button
                type="button"
                className="primary small"
                disabled={using}
                onClick={() => {
                  if (state.outcome.status === "found") {
                    adoptLink(state.outcome.url);
                  }
                }}
              >
                Usar este enlace
              </button>
              <button
                type="button"
                className="ghost small"
                disabled={using}
                onClick={() => setState({ kind: "ready", agents })}
              >
                Descartar
              </button>
            </div>
            {useError !== null && (
              <span className="error" role="alert">
                {useError}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
