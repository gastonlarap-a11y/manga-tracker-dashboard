import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useSetAtom } from "jotai";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryEntryDto, MangaHistoryDto } from "../api/types";
import { refreshLibraryAtom } from "../state/atoms";
import {
  actAsync,
  jsonResponse,
  libraryEntry,
  mangaDto,
  renderWithProviders,
  requestBody,
} from "../test-utils";
import { MangaDetailView } from "./MangaDetailView";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const manga = mangaDto({
  id: "m1",
  canonicalName: "El Genio entrenador",
  normalizedSlug: "el-genio-entrenador",
  tags: ["accion"],
});

const history: MangaHistoryDto = {
  manga,
  aliases: [],
  events: [
    {
      id: "e1",
      mangaId: "m1",
      chapterLabel: "Cap. 122",
      chapterNumber: 122,
      sourceUrl: "https://olympusxyz.com/capitulo/130729/",
      sourceDomain: "olympusxyz.com",
      readAt: "2026-07-15T10:00:00.000Z",
      alsoReadOn: [],
    },
  ],
  resume: {
    url: "https://olympusxyz.com/capitulo/130729/",
    setByHand: false,
  },
  sources: [
    {
      domain: "olympusxyz.com",
      url: "https://olympusxyz.com/capitulo/130729/",
      chapterLabel: "Cap. 122",
      chapterNumber: 122,
      readAt: "2026-07-15T10:00:00.000Z",
    },
  ],
};

/** The tag field's form: a browser submits the form, never the input. */
function tagForm(): HTMLFormElement {
  const form = screen.getByLabelText("Nuevo tag").closest("form");
  if (!form) {
    throw new Error("the tag field is not in a form");
  }
  return form;
}

/** What LiveRefresh does when the API publishes a change. */
function RefreshLibrary() {
  const refresh = useSetAtom(refreshLibraryAtom);
  return (
    <button type="button" onClick={() => refresh()}>
      refrescar
    </button>
  );
}

function renderDetail() {
  return renderWithProviders(
    <Routes>
      <Route path="/manga/:id" element={<MangaDetailView />} />
      <Route path="/" element={<p>biblioteca-home</p>} />
    </Routes>,
    { route: "/manga/m1" },
  );
}

let lastPutBody: unknown = null;

beforeEach(() => {
  fetchMock.mockReset();
  lastPutBody = null;
  // What the API holds: an edit is still there when the page reads the
  // history again, which it does after every change to the library.
  let stored = manga;
  fetchMock.mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/mangas/m1/history") {
        return Promise.resolve(jsonResponse({ ...history, manga: stored }));
      }
      if (url === "/api/mangas/m1" && init?.method === "PUT") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        lastPutBody = body;
        stored = { ...stored, ...body };
        return Promise.resolve(jsonResponse(stored));
      }
      if (url === "/api/mangas/m1" && init?.method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.startsWith("/api/library/page")) {
        return Promise.resolve(page([]));
      }
      return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
    },
  );
});

function page(items: LibraryEntryDto[]): Response {
  return jsonResponse({ items, nextCursor: null });
}

describe("MangaDetailView", () => {
  it("renders the header, tags and full history", async () => {
    await renderDetail();

    expect(
      await screen.findByRole("heading", { name: "El Genio entrenador" }),
    ).toBeDefined();
    const history = within(screen.getByRole("region", { name: "Historial" }));
    expect(history.getByText("Cap. 122")).toBeDefined();
    expect(
      history
        .getByRole("link", { name: "Abrir Cap. 122" })
        .getAttribute("href"),
    ).toBe("https://olympusxyz.com/capitulo/130729/");
    expect(screen.getByText("accion")).toBeDefined();
    expect(
      screen.getByRole("link", { name: "Seguir leyendo" }).getAttribute("href"),
    ).toBe("https://olympusxyz.com/capitulo/130729/");
  });

  it("keeps the slug out of the way, under the technical details", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    const slug = screen.getByText("el-genio-entrenador");
    expect(slug.closest("details")?.querySelector("summary")?.textContent).toBe(
      "Detalles técnicos",
    );
  });

  it("shows what the library already knows while the history loads", async () => {
    let releaseHistory: () => void = () => {};
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/mangas/m1/history") {
        return new Promise<Response>((resolve) => {
          releaseHistory = () => resolve(jsonResponse(history));
        });
      }
      if (url.startsWith("/api/library/page")) {
        return Promise.resolve(
          page([
            libraryEntry({ id: "m1", canonicalName: "El Genio entrenador" }),
          ]),
        );
      }
      return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
    });

    await renderDetail();

    expect(await screen.findByText("El Genio entrenador")).toBeDefined();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    await actAsync(() => releaseHistory());
    expect(
      await screen.findByRole("heading", { name: "El Genio entrenador" }),
    ).toBeDefined();
  });

  it("renames the manga through the inline form", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    fireEvent.click(screen.getByText("Renombrar"));
    fireEvent.change(screen.getByLabelText("Nuevo nombre"), {
      target: { value: "El Genio" },
    });
    await actAsync(() => {
      fireEvent.click(screen.getByText("Guardar"));
    });

    expect(
      await screen.findByRole("heading", { name: "El Genio" }),
    ).toBeDefined();
    expect(lastPutBody).toEqual({ canonicalName: "El Genio" });
  });

  it("changes the reading status from the segmented control", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    await actAsync(() => {
      fireEvent.click(screen.getByRole("button", { name: "Terminado" }));
    });

    expect(lastPutBody).toEqual({ status: "completed" });
    const button = screen.getByRole("button", { name: "Terminado" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("puts a series on hold, among every status there is", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    const picker = screen
      .getByRole("button", { name: "En pausa" })
      .closest(".segmented");
    expect(
      [...(picker?.querySelectorAll("button") ?? [])].map(
        (choice) => choice.textContent,
      ),
    ).toEqual(["Leyendo", "En pausa", "Terminado", "Abandonado"]);

    await actAsync(() => {
      fireEvent.click(screen.getByRole("button", { name: "En pausa" }));
    });

    expect(lastPutBody).toEqual({ status: "on_hold" });
    expect(
      screen
        .getByRole("button", { name: "En pausa" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("adds and removes tags through the editor", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    fireEvent.change(screen.getByLabelText("Nuevo tag"), {
      target: { value: "Reencarnación" },
    });
    await actAsync(() => {
      fireEvent.submit(tagForm());
    });
    expect(lastPutBody).toEqual({ tags: ["accion", "reencarnación"] });

    await actAsync(() => {
      fireEvent.click(screen.getByLabelText("Quitar reencarnación"));
    });
    expect(lastPutBody).toEqual({ tags: ["accion"] });
  });

  it("sets a manual cover through the cover editor", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    fireEvent.click(screen.getByText("Cambiar imagen…"));
    fireEvent.change(screen.getByLabelText("URL de la imagen"), {
      target: { value: "https://cdn.example.com/portada.jpg" },
    });
    await actAsync(() => {
      fireEvent.click(screen.getByText("Guardar"));
    });

    expect(lastPutBody).toEqual({
      coverUrl: "https://cdn.example.com/portada.jpg",
    });
    expect(screen.getByText("Quitar imagen")).toBeDefined();
  });

  it("clears the manual cover", async () => {
    fetchMock.mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/mangas/m1/history") {
          return Promise.resolve(
            jsonResponse({
              ...history,
              manga: { ...manga, coverUrl: "https://cdn.example.com/x.jpg" },
            }),
          );
        }
        if (url === "/api/mangas/m1" && init?.method === "PUT") {
          lastPutBody = JSON.parse(String(init.body));
          return Promise.resolve(jsonResponse({ ...manga, coverUrl: null }));
        }
        if (url.startsWith("/api/library/page")) {
          return Promise.resolve(page([]));
        }
        return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
      },
    );

    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    await actAsync(() => {
      fireEvent.click(screen.getByText("Quitar imagen"));
    });

    expect(lastPutBody).toEqual({ coverUrl: null });
  });

  it("deletes the manga after an explicit confirmation", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    fireEvent.click(screen.getByText("Borrar manga…"));
    await actAsync(() => {
      fireEvent.click(screen.getByText("Sí, borrar"));
    });

    const deleteCall = fetchMock.mock.calls.find(
      (call) => (call[1] as RequestInit | undefined)?.method === "DELETE",
    );
    expect(deleteCall?.[0]).toBe("/api/mangas/m1");
    expect(await screen.findByText("biblioteca-home")).toBeDefined();
  });

  it("shows the API error when the manga does not exist", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: "Manga not found" }, 404)),
    );

    await renderDetail();

    expect(await screen.findByText(/Manga not found/)).toBeDefined();
  });

  it("shows the latest readings first and the rest on request", async () => {
    const events = Array.from({ length: 400 }, (_, index) => ({
      ...history.events[0],
      id: `e${index}`,
      chapterLabel: `Cap. ${400 - index}`,
      chapterNumber: 400 - index,
      readAt: new Date(Date.UTC(2026, 6, 15) - index * 3_600_000).toISOString(),
    })) as MangaHistoryDto["events"];
    fetchMock.mockImplementation((input: RequestInfo | URL) =>
      String(input) === "/api/mangas/m1/history"
        ? Promise.resolve(jsonResponse({ ...history, events }))
        : Promise.resolve(page([])),
    );

    await renderDetail();
    const region = within(
      await screen.findByRole("region", { name: "Historial" }),
    );
    expect(region.getAllByRole("link", { name: /^Abrir Cap/ })).toHaveLength(
      150,
    );

    await actAsync(() => {
      fireEvent.click(
        region.getByRole("button", {
          name: "Mostrar 150 más · quedan 250 capítulos",
        }),
      );
    });

    expect(region.getAllByRole("link", { name: /^Abrir Cap/ })).toHaveLength(
      300,
    );
    expect(
      region.getByRole("button", {
        name: "Mostrar 100 más · quedan 100 capítulos",
      }),
    ).toBeDefined();
  });

  it("follows a chapter read elsewhere without going back to the skeleton", async () => {
    await renderWithProviders(
      <>
        <RefreshLibrary />
        <Routes>
          <Route path="/manga/:id" element={<MangaDetailView />} />
        </Routes>
      </>,
      { route: "/manga/m1" },
    );
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    const read: MangaHistoryDto = {
      ...history,
      events: [
        {
          ...history.events[0],
          id: "e2",
          chapterLabel: "Cap. 123",
          chapterNumber: 123,
          readAt: "2026-07-16T10:00:00.000Z",
        },
        ...history.events,
      ],
    };
    let releaseHistory: () => void = () => {};
    fetchMock.mockImplementation((input: RequestInfo | URL) =>
      String(input) === "/api/mangas/m1/history"
        ? new Promise<Response>((resolve) => {
            releaseHistory = () => resolve(jsonResponse(read));
          })
        : Promise.resolve(page([])),
    );

    await actAsync(() => {
      fireEvent.click(screen.getByText("refrescar"));
    });
    // Still the page, not the skeleton, while the new history is on its way.
    expect(
      screen.getByRole("heading", { name: "El Genio entrenador" }),
    ).toBeDefined();

    await actAsync(() => releaseHistory());
    const region = within(screen.getByRole("region", { name: "Historial" }));
    expect(region.getByText("Cap. 123")).toBeDefined();
  });

  it("keeps the page on screen when a refetch fails", async () => {
    await renderWithProviders(
      <>
        <RefreshLibrary />
        <Routes>
          <Route path="/manga/:id" element={<MangaDetailView />} />
        </Routes>
      </>,
      { route: "/manga/m1" },
    );
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    fetchMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ error: "offline" }, 503)),
    );
    await actAsync(() => {
      fireEvent.click(screen.getByText("refrescar"));
    });

    expect(
      screen.getByRole("heading", { name: "El Genio entrenador" }),
    ).toBeDefined();
    expect(screen.queryByText(/offline/)).toBeNull();
  });
});

describe("MangaDetailView: edits show before the API answers", () => {
  /**
   * Holds every PUT until released, then answers it with `refusal` or, without
   * one, as the fake API does (which keeps the edit for the next read).
   */
  function holdPuts(refusal?: () => Response): () => void {
    let release: () => void = () => {};
    const api = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === "/api/mangas/m1" && init?.method === "PUT") {
          return new Promise<Response>((resolve) => {
            release = () => resolve(refusal ? refusal() : api?.(input, init));
          });
        }
        return api?.(input, init);
      },
    );
    return () => release();
  }

  it("moves the status pill at once and back when the API refuses", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    const release = holdPuts(() =>
      jsonResponse({ error: "No se pudo guardar" }, 500),
    );

    await actAsync(() => {
      fireEvent.click(screen.getByRole("button", { name: "Terminado" }));
    });
    expect(
      screen
        .getByRole("button", { name: "Terminado" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    await actAsync(() => release());
    expect(
      screen
        .getByRole("button", { name: "Terminado" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getByRole("alert").textContent).toBe("No se pudo guardar");
  });

  it("shows a new tag at once, while it is being saved", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    const release = holdPuts();

    fireEvent.change(screen.getByLabelText("Nuevo tag"), {
      target: { value: "Isekai" },
    });
    await actAsync(() => {
      fireEvent.submit(tagForm());
    });
    expect(screen.getByText("isekai")).toBeDefined();
    expect(
      (screen.getByLabelText("Nuevo tag") as HTMLInputElement).disabled,
    ).toBe(true);

    await actAsync(() => release());
    expect(screen.getByText("isekai")).toBeDefined();
    expect(
      (screen.getByLabelText("Nuevo tag") as HTMLInputElement).disabled,
    ).toBe(false);
  });

  it("keeps a refused name in the field, with the reason", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    const release = holdPuts(() =>
      jsonResponse({ error: "Nombre en uso" }, 409),
    );

    fireEvent.click(screen.getByText("Renombrar"));
    fireEvent.change(screen.getByLabelText("Nuevo nombre"), {
      target: { value: "El Genio" },
    });
    await actAsync(() => {
      fireEvent.click(screen.getByText("Guardar"));
    });
    expect((screen.getByText("Guardar") as HTMLButtonElement).disabled).toBe(
      true,
    );

    await actAsync(() => release());
    expect(screen.getByRole("alert").textContent).toBe("Nombre en uso");
    expect(
      (screen.getByLabelText("Nuevo nombre") as HTMLInputElement).value,
    ).toBe("El Genio");
    expect(
      screen.getByRole("heading", { name: "El Genio entrenador" }),
    ).toBeDefined();
  });
});

describe("MangaDetailView: joining two titles by hand", () => {
  const other = libraryEntry({ id: "m2", canonicalName: "Genius Trainer" });

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/mangas/m1/history") {
          return Promise.resolve(jsonResponse(history));
        }
        if (url.startsWith("/api/library/page")) {
          return Promise.resolve(page([libraryEntry(), other]));
        }
        if (url === "/api/duplicates/merge" && init?.method === "POST") {
          return Promise.resolve(
            jsonResponse({ canonical: manga, alias: mangaDto({ id: "m2" }) }),
          );
        }
        return Promise.resolve(jsonResponse({}));
      },
    );
  });

  it("merges a manga picked from the library, keeping the one on screen", async () => {
    // The case no heuristic can solve: two titles in different languages.
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });

    await actAsync(() => {
      fireEvent.click(screen.getByText("Es el mismo que…"));
    });
    const option = await screen.findByText("Genius Trainer");
    await actAsync(() => {
      fireEvent.click(option);
    });

    const mergeCall = fetchMock.mock.calls.find(
      (call) => String(call[0]) === "/api/duplicates/merge",
    );
    expect(requestBody(mergeCall)).toEqual({
      canonicalId: "m1",
      aliasId: "m2",
    });
  });

  it("searches the whole library for the other title, not a list in hand", async () => {
    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    await actAsync(() => {
      fireEvent.click(screen.getByText("Es el mismo que…"));
    });
    await screen.findByText("Genius Trainer");
    // The server's answer includes m1 — the manga on screen, under the
    // fixture's default name — and it is never offered as its own duplicate.
    expect(screen.queryByText("One Piece")).toBeNull();

    await actAsync(() => {
      fireEvent.change(screen.getByLabelText("Buscar el manga a unir"), {
        target: { value: "genius" },
      });
    });

    await waitFor(() =>
      expect(
        fetchMock.mock.calls
          .map((call) => new URL(String(call[0]), "http://dashboard.test"))
          .some(
            (url) =>
              url.pathname === "/api/library/page" &&
              url.searchParams.get("q") === "genius",
          ),
      ).toBe(true),
    );
  });

  it("lists the merged-in titles and can detach one again", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/mangas/m1/history") {
        return Promise.resolve(
          jsonResponse({
            ...history,
            aliases: [mangaDto({ id: "m2", canonicalName: "Genius Trainer" })],
          }),
        );
      }
      if (url.startsWith("/api/library/page")) {
        return Promise.resolve(page([]));
      }
      return Promise.resolve(jsonResponse(mangaDto({ id: "m2" })));
    });

    await renderDetail();
    await screen.findByRole("heading", { name: "El Genio entrenador" });
    expect(screen.getByText("Genius Trainer")).toBeDefined();

    await actAsync(() => {
      fireEvent.click(screen.getByText("Separar"));
    });

    const call = fetchMock.mock.calls.find(
      (entry) => String(entry[0]) === "/api/duplicates/unmerge",
    );
    expect(requestBody(call)).toEqual({ id: "m2" });
  });
});
