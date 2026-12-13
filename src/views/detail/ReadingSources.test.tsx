import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MangaHistoryDto, ResolveOutcomeDto } from "../../api/types";
import {
  actAsync,
  jsonResponse,
  mangaDto,
  renderWithProviders,
} from "../../test-utils";
import { ReadingSources } from "./ReadingSources";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const BROKEN =
  "https://olympus.example/series/comic-secta-20261206-080442117/capitulo/190";
const CURRENT =
  "https://olympus.example/series/comic-secta-20261213-080420183/capitulo/190";

const history: MangaHistoryDto = {
  manga: mangaDto({ id: "m1", canonicalName: "Secta de la montaña" }),
  aliases: [],
  events: [],
  resume: { url: BROKEN, setByHand: false },
  sources: [
    {
      domain: "olympus.example",
      url: BROKEN,
      chapterLabel: "Capítulo 190",
      chapterNumber: 190,
      readAt: "2026-12-06T10:00:00.000Z",
    },
    {
      domain: "old.example",
      url: "https://new.example/secta/36",
      chapterLabel: "Capítulo 36",
      chapterNumber: 36,
      readAt: "2026-07-01T10:00:00.000Z",
    },
  ],
};

let puts: unknown[] = [];
let searches: unknown[] = [];

function answer(
  agents: string[],
  outcome: ResolveOutcomeDto | { error: string; status: number },
  preferred: string | null = null,
) {
  fetchMock.mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/link-resolver/agents") {
        return Promise.resolve(
          jsonResponse({
            agents: agents.map((name) => ({ name })),
            preferred,
          }),
        );
      }
      if (url === "/api/mangas/m1/resolve-link") {
        searches.push(JSON.parse(String(init?.body)));
        return Promise.resolve(
          "error" in outcome
            ? jsonResponse({ error: outcome.error }, outcome.status)
            : jsonResponse(outcome),
        );
      }
      if (url === "/api/mangas/m1" && init?.method === "PUT") {
        puts.push(JSON.parse(String(init.body)));
        return Promise.resolve(jsonResponse(history.manga));
      }
      return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
    },
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  puts = [];
  searches = [];
  answer([], { status: "not-found", note: "" });
});

function sources() {
  return within(screen.getByRole("region", { name: "Dónde leerla" }));
}

describe("ReadingSources", () => {
  it("lists every site with its latest chapter, and a site that moved", async () => {
    await renderWithProviders(<ReadingSources history={history} />);

    const links = sources().getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      BROKEN,
      "https://new.example/secta/36",
    ]);
    expect(sources().getByText(/se mudó a new\.example/)).toBeDefined();
  });

  it("saves a link pasted by hand as the one to resume at", async () => {
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Corregir enlace/ })),
    );
    fireEvent.change(screen.getByLabelText("Enlace del capítulo"), {
      target: { value: ` ${CURRENT} ` },
    });
    const form = screen.getByLabelText("Enlace del capítulo").closest("form");
    if (!form) {
      throw new Error("the link field is not in a form");
    }
    await actAsync(() => fireEvent.submit(form));

    await waitFor(() => expect(puts).toEqual([{ resumeUrl: CURRENT }]));
  });

  it("says when the link to resume at was set by hand, and undoes it", async () => {
    await renderWithProviders(
      <ReadingSources
        history={{ ...history, resume: { url: CURRENT, setByHand: true } }}
      />,
    );

    expect(screen.getByText(/enlace corregido a mano/)).toBeDefined();
    await actAsync(() =>
      fireEvent.click(
        screen.getByRole("button", { name: "Volver al de la última lectura" }),
      ),
    );
    await waitFor(() => expect(puts).toEqual([{ resumeUrl: null }]));
  });

  it("offers what an installed agent found, and uses it only when asked", async () => {
    answer(["claude"], {
      status: "found",
      url: CURRENT,
      chapterLabel: "Capítulo 190",
      note: "La URL cambió de sello",
      checks: { reachable: "ok", series: true, chapter: true },
    });
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Buscar con IA/ })),
    );
    expect(await screen.findByText(/Claude Code/)).toBeDefined();
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Buscar" })),
    );

    expect(
      (await screen.findByRole("link", { name: CURRENT })).getAttribute("href"),
    ).toBe(CURRENT);
    expect(screen.getByText("Nombra el capítulo.")).toBeDefined();
    expect(puts).toEqual([]);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Usar este enlace" })),
    );
    await waitFor(() => expect(puts).toEqual([{ resumeUrl: CURRENT }]));
  });

  it("starts with the agent chosen on the Extensión page", async () => {
    answer(
      ["claude", "codex"],
      { status: "not-found", note: "No está." },
      "codex",
    );
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Buscar con IA/ })),
    );
    const picker = await screen.findByLabelText("Agente");
    expect((picker as HTMLSelectElement).value).toBe("codex");
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Buscar" })),
    );

    await screen.findByText(/No está/);
    expect(searches).toEqual([{ agent: "codex", scope: "same-site" }]);
  });

  it("shows a page the agent proposed that does not open, without offering it", async () => {
    answer(["claude"], {
      status: "rejected",
      url: BROKEN,
      reason: "the page answered 404",
      note: "",
    });
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Buscar con IA/ })),
    );
    await screen.findByText(/Claude Code/);
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Buscar" })),
    );

    expect(await screen.findByText(/la página respondió 404/)).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Usar este enlace" }),
    ).toBeNull();
  });

  it("looks on another site when the one it was read on gave nothing", async () => {
    answer(["claude"], { status: "not-found", note: "El sitio responde 403." });
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Buscar con IA/ })),
    );
    await screen.findByText(/Claude Code/);
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Buscar" })),
    );
    expect(await screen.findByText(/El sitio responde 403/)).toBeDefined();

    answer(["claude"], { error: "timed out", status: 504 });
    await actAsync(() =>
      fireEvent.click(
        screen.getByRole("button", { name: "Buscar en otro sitio" }),
      ),
    );

    expect(
      await screen.findByText(/buscó 4 minutos sin encontrar una respuesta/),
    ).toBeDefined();
    expect(searches).toEqual([
      { agent: "claude", scope: "same-site" },
      { agent: "claude", scope: "any-site" },
    ]);
    expect(
      screen
        .getByRole("button", { name: "Otro sitio" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // Already elsewhere: no button to go elsewhere again.
    expect(
      screen.queryByRole("button", { name: "Buscar en otro sitio" }),
    ).toBeNull();
  });

  it("points to the manual fix when no agent is installed", async () => {
    await renderWithProviders(<ReadingSources history={history} />);

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: /Buscar con IA/ })),
    );
    expect(
      await screen.findByText(/No hay ningún agente de IA instalado/),
    ).toBeDefined();
  });
});
