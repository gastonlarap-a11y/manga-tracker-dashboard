import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteMovesDto } from "../../api/types";
import { actAsync, jsonResponse, renderWithProviders } from "../../test-utils";
import { hostFromInput, SiteMovesTile } from "./SiteMovesTile";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

let stored: SiteMovesDto;
let calls: { method: string; url: string; body: unknown }[] = [];

beforeEach(() => {
  fetchMock.mockReset();
  calls = [];
  stored = {
    sites: [
      {
        host: "zonaolympus.example",
        series: 2,
        lastReadAt: "2026-12-06T10:00:00.000Z",
        movedTo: null,
      },
      {
        host: "olympus-old.example",
        series: 40,
        lastReadAt: "2026-12-03T10:00:00.000Z",
        movedTo: null,
      },
    ],
    decisions: [],
    suggestions: [
      {
        fromHost: "olympus-old.example",
        toHost: "zonaolympus.example",
        series: 2,
      },
    ],
  };
  fetchMock.mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/site-moves" && method === "GET") {
        return Promise.resolve(jsonResponse(stored));
      }
      if (url.startsWith("/api/site-moves/")) {
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ method, url, body });
        const fromHost = decodeURIComponent(url.split("/").at(-1) ?? "");
        const toHost = method === "PUT" ? (body.toHost as string | null) : null;
        stored = {
          sites: stored.sites.map((site) =>
            site.host === fromHost ? { ...site, movedTo: toHost } : site,
          ),
          decisions:
            method === "PUT"
              ? [{ fromHost, toHost, decidedAt: "2026-12-13T10:00:00.000Z" }]
              : [],
          suggestions: [],
        };
        return Promise.resolve(
          method === "DELETE"
            ? new Response(null, { status: 204 })
            : jsonResponse(stored.decisions[0]),
        );
      }
      if (url.startsWith("/api/library")) {
        return Promise.resolve(jsonResponse({ items: [], nextCursor: null }));
      }
      return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
    },
  );
});

function renderTile() {
  return renderWithProviders(
    <Suspense fallback={<p>cargando</p>}>
      <SiteMovesTile />
    </Suspense>,
  );
}

describe("SiteMovesTile", () => {
  it("asks about a suggested move and records the answer", async () => {
    await renderTile();
    expect(await screen.findByText(/pasaron de uno a otro/)).toBeDefined();

    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Sí, se mudó" })),
    );

    await waitFor(() =>
      expect(calls).toEqual([
        {
          method: "PUT",
          url: "/api/site-moves/olympus-old.example",
          body: { toHost: "zonaolympus.example" },
        },
      ]),
    );
    expect(
      await screen.findByRole("button", {
        name: "Deshacer lo decidido sobre olympus-old.example",
      }),
    ).toBeDefined();
  });

  it("records a move typed by hand, from a pasted address", async () => {
    await renderTile();
    await screen.findByText("zonaolympus.example", { selector: ".site-host" });

    const moveButtons = screen.getAllByRole("button", { name: "Se mudó a…" });
    await actAsync(() => fireEvent.click(moveButtons[0] as HTMLElement));
    fireEvent.change(
      screen.getByLabelText("Dominio nuevo de zonaolympus.example"),
      {
        target: {
          value: "https://zonaolympus.gettocaboca.example/series/x",
        },
      },
    );
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Guardar" })),
    );

    await waitFor(() =>
      expect(calls[0]).toEqual({
        method: "PUT",
        url: "/api/site-moves/zonaolympus.example",
        body: { toHost: "zonaolympus.gettocaboca.example" },
      }),
    );
  });
});

describe("hostFromInput", () => {
  it("reads a host out of a host or an address", () => {
    expect(hostFromInput("nuevo.example")).toBe("nuevo.example");
    expect(hostFromInput(" https://WWW.Nuevo.example/x/1 ")).toBe(
      "nuevo.example",
    );
    expect(hostFromInput("nuevo")).toBeNull();
    expect(hostFromInput("")).toBeNull();
  });
});
