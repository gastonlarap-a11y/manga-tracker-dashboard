import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LinkResolverSettingsDto } from "../../api/types";
import { actAsync, jsonResponse, renderWithProviders } from "../../test-utils";
import { AiSearchTile, MODEL_PATTERN } from "./AiSearchTile";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const UNSET: LinkResolverSettingsDto = {
  agent: null,
  claude: { model: null, effort: null },
  codex: { model: null, effort: null },
};

let installed: string[];
let stored: LinkResolverSettingsDto;
let puts: unknown[];

beforeEach(() => {
  fetchMock.mockReset();
  installed = ["claude", "codex"];
  stored = UNSET;
  puts = [];
  fetchMock.mockImplementation(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/link-resolver/agents") {
        return Promise.resolve(
          jsonResponse({
            agents: installed.map((name) => ({ name })),
            preferred: stored.agent,
          }),
        );
      }
      if (url === "/api/link-resolver/settings") {
        if (init?.method === "PUT") {
          stored = JSON.parse(String(init.body));
          puts.push(stored);
        }
        return Promise.resolve(jsonResponse(stored));
      }
      return Promise.resolve(jsonResponse({ error: "unexpected" }, 500));
    },
  );
});

function renderTile() {
  return renderWithProviders(
    <Suspense fallback={<p>cargando</p>}>
      <AiSearchTile />
    </Suspense>,
  );
}

describe("AiSearchTile", () => {
  it("saves the agent, and each agent's model and effort", async () => {
    await renderTile();
    await screen.findByText("Búsqueda con IA");
    const [claudeModel, codexModel] = screen.getAllByLabelText("Modelo");
    const [claudeEffort] = screen.getAllByLabelText("Esfuerzo");

    fireEvent.change(screen.getByLabelText("Agente que busca"), {
      target: { value: "codex" },
    });
    fireEvent.change(claudeModel as HTMLElement, {
      target: { value: " opus " },
    });
    fireEvent.change(claudeEffort as HTMLElement, {
      target: { value: "high" },
    });
    fireEvent.change(codexModel as HTMLElement, {
      target: { value: "gpt-6.2-sol" },
    });
    await actAsync(() =>
      fireEvent.click(screen.getByRole("button", { name: "Guardar" })),
    );

    await waitFor(() =>
      expect(puts).toEqual([
        {
          agent: "codex",
          claude: { model: "opus", effort: "high" },
          codex: { model: "gpt-6.2-sol", effort: null },
        },
      ]),
    );
    expect(await screen.findByText("Guardado")).toBeDefined();
  });

  it("leaves each agent's own configuration while nothing is chosen", async () => {
    await renderTile();
    await screen.findByText("Búsqueda con IA");

    expect(
      screen.getByRole("button", { name: "Guardar" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getAllByPlaceholderText("El de su configuración"),
    ).toHaveLength(2);
  });

  it("refuses a model written like a flag before asking the API", async () => {
    await renderTile();
    await screen.findByText("Búsqueda con IA");

    fireEvent.change(screen.getAllByLabelText("Modelo")[0] as HTMLElement, {
      target: { value: "--dangerously-skip-permissions" },
    });

    expect(screen.getByText(/va como lo escribe el agente/)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Guardar" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(puts).toEqual([]);
  });

  it("offers only the agents installed, and says so when there is none", async () => {
    installed = ["claude"];
    await renderTile();
    await screen.findByText("Búsqueda con IA");
    expect(screen.queryByLabelText("Agente que busca")).toBeNull();
    expect(screen.getAllByLabelText("Modelo")).toHaveLength(1);
  });

  it("explains what it is for when no agent is installed", async () => {
    installed = [];
    await renderTile();
    expect(
      await screen.findByText(/No hay ningún agente de IA instalado/),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
  });
});

describe("MODEL_PATTERN", () => {
  it("takes aliases and model ids, never a flag or a sentence", () => {
    for (const model of [
      "opus",
      "sonnet[1m]",
      "gpt-6.2-sol",
      "claude-opus-5-5",
    ]) {
      expect(MODEL_PATTERN.test(model)).toBe(true);
    }
    for (const model of ["-m", "--model", "two words", "", "a;b"]) {
      expect(MODEL_PATTERN.test(model)).toBe(false);
    }
  });
});
