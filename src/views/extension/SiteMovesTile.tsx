import { useAtomValue, useSetAtom } from "jotai";
import { ArrowRight, Globe, Undo2 } from "lucide-react";
import { startTransition, useState } from "react";
import { decideSiteMove, undoSiteMove } from "../../api/client";
import type { ReadingSiteDto } from "../../api/types";
import { formatDate, relativeDate } from "../../lib/dates";
import { refreshLibraryAtom, siteMovesAtom } from "../../state/atoms";

/** A host out of what was typed: a bare host, or a URL pasted from the site. */
export function hostFromInput(text: string): string | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === "") {
    return null;
  }
  try {
    const url = new URL(
      trimmed.includes("://") ? trimmed : `https://${trimmed}`,
    );
    const host = url.hostname.replace(/^www\./, "");
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

type Work =
  | { kind: "idle" }
  | { kind: "editing"; host: string; draft: string }
  | { kind: "saving"; host: string }
  | { kind: "error"; error: string };

/**
 * The sites read on, and the ones that moved. A site that moves its whole
 * catalogue to a new domain keeps its paths, so a move recorded here makes
 * every link read on the old domain open on the new one. Suggested from the
 * history, never applied without a yes: reading one series on two sites is
 * normal. Local to this computer.
 */
export function SiteMovesTile() {
  const overview = useAtomValue(siteMovesAtom);
  const refreshMoves = useSetAtom(siteMovesAtom);
  const refreshLibrary = useSetAtom(refreshLibraryAtom);
  const [work, setWork] = useState<Work>({ kind: "idle" });

  async function run(
    host: string,
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
  ): Promise<void> {
    setWork({ kind: "saving", host });
    const result = await action();
    if (!result.ok) {
      setWork({ kind: "error", error: `${host}: ${result.error}` });
      return;
    }
    setWork({ kind: "idle" });
    startTransition(() => {
      refreshMoves();
      // Every card's link may have changed host.
      refreshLibrary();
    });
  }

  const decide = (from: string, to: string | null) =>
    run(from, () => decideSiteMove(from, to));
  const undo = (from: string) => run(from, () => undoSiteMove(from));

  if (!overview.ok) {
    return (
      <section className="tile site-moves" aria-labelledby="site-moves-title">
        <TileHead />
        <p className="tile-note error" role="alert">
          No se pudieron leer los sitios: {overview.error}
        </p>
      </section>
    );
  }

  const { sites, decisions, suggestions } = overview.data;
  const turnedDown = new Set(
    decisions
      .filter((decision) => decision.toHost === null)
      .map((decision) => decision.fromHost),
  );
  const busy = work.kind === "saving";

  return (
    <section className="tile site-moves" aria-labelledby="site-moves-title">
      <TileHead />
      {suggestions.length > 0 && (
        <ul className="move-suggestions">
          {suggestions.map((suggestion) => (
            <li key={suggestion.fromHost}>
              <p>
                ¿<strong>{suggestion.fromHost}</strong> se mudó a{" "}
                <strong>{suggestion.toHost}</strong>?{" "}
                <span className="tile-note">
                  {suggestion.series === 1
                    ? "Una serie pasó de uno a otro"
                    : `${suggestion.series} series pasaron de uno a otro`}{" "}
                  y no leés en el primero desde entonces.
                </span>
              </p>
              <div className="row">
                <button
                  type="button"
                  className="primary small"
                  disabled={busy}
                  onClick={() =>
                    void decide(suggestion.fromHost, suggestion.toHost)
                  }
                >
                  Sí, se mudó
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy}
                  onClick={() => void decide(suggestion.fromHost, null)}
                >
                  No
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sites.length === 0 ? (
        <p className="tile-note">Todavía no leíste en ningún sitio.</p>
      ) : (
        <ul className="site-list">
          {sites.map((site) => (
            <SiteRow
              key={site.host}
              site={site}
              turnedDown={turnedDown.has(site.host)}
              work={work}
              onEdit={() =>
                setWork({ kind: "editing", host: site.host, draft: "" })
              }
              onDraft={(draft) =>
                setWork({ kind: "editing", host: site.host, draft })
              }
              onCancel={() => setWork({ kind: "idle" })}
              onMove={(to) => void decide(site.host, to)}
              onUndo={() => void undo(site.host)}
            />
          ))}
        </ul>
      )}
      {work.kind === "error" && (
        <p className="tile-note error" role="alert">
          {work.error}
        </p>
      )}
      <p className="tile-note">
        Cuando un sitio se muda a otro dominio con las mismas direcciones, sus
        enlaces se abren en el nuevo. Solo en esta computadora; deshacerlo los
        deja como se leyeron.
      </p>
    </section>
  );
}

function TileHead() {
  return (
    <header className="tile-head">
      <h2 id="site-moves-title" className="tile-title">
        <Globe aria-hidden="true" />
        Sitios
      </h2>
    </header>
  );
}

function SiteRow({
  site,
  turnedDown,
  work,
  onEdit,
  onDraft,
  onCancel,
  onMove,
  onUndo,
}: {
  site: ReadingSiteDto;
  turnedDown: boolean;
  work: Work;
  onEdit: () => void;
  onDraft: (draft: string) => void;
  onCancel: () => void;
  onMove: (to: string) => void;
  onUndo: () => void;
}) {
  const busy = work.kind === "saving";
  const editing = work.kind === "editing" && work.host === site.host;
  const target = editing ? hostFromInput(work.draft) : null;

  return (
    <li className="site-row">
      <div className="site-facts">
        <span className="site-host">{site.host}</span>
        {site.movedTo !== null && (
          <span className="site-moved">
            <ArrowRight aria-label="se mudó a" />
            {site.movedTo}
          </span>
        )}
        <span className="tile-note" title={formatDate(site.lastReadAt)}>
          {site.series === 1 ? "1 serie" : `${site.series} series`} · última
          lectura {relativeDate(site.lastReadAt)}
        </span>
      </div>
      {editing ? (
        <form
          className="move-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (target !== null && target !== site.host) {
              onMove(target);
            }
          }}
        >
          <input
            aria-label={`Dominio nuevo de ${site.host}`}
            placeholder="nuevo-dominio.com"
            value={work.draft}
            onChange={(event) => onDraft(event.target.value)}
          />
          <button
            type="submit"
            className="primary small"
            disabled={target === null || target === site.host}
          >
            Guardar
          </button>
          <button type="button" className="ghost small" onClick={onCancel}>
            Cancelar
          </button>
        </form>
      ) : site.movedTo !== null || turnedDown ? (
        <button
          type="button"
          className="ghost small"
          disabled={busy}
          onClick={onUndo}
          aria-label={`Deshacer lo decidido sobre ${site.host}`}
        >
          <Undo2 aria-hidden="true" />
          {turnedDown ? "No se mudó · deshacer" : "Deshacer"}
        </button>
      ) : (
        <button
          type="button"
          className="ghost small"
          disabled={busy}
          onClick={onEdit}
        >
          Se mudó a…
        </button>
      )}
    </li>
  );
}
