import { useAtomValue, useSetAtom } from "jotai";
import { Bot, Check } from "lucide-react";
import { type FormEvent, startTransition, useId, useState } from "react";
import { saveLinkResolverSettings } from "../../api/client";
import type {
  AgentEffort,
  AgentName,
  AgentTuningDto,
  LinkResolverSettingsDto,
} from "../../api/types";
import { AGENT_LABELS } from "../../components/agentNames";
import { aiSearchAtom } from "../../state/atoms";

/** The API's MODEL_PATTERN: an alias or a model id, never something like a flag. */
export const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:[\]-]{0,63}$/;

/**
 * Suggestions, not a list to pick from: models retire every few months, so
 * any well-formed name is taken. Claude Code's aliases follow its latest
 * models; Codex's ids are the ones its documentation and its own catalog
 * (`codex debug models`) listed in December 2026.
 */
const MODEL_SUGGESTIONS: Record<AgentName, string[]> = {
  claude: ["opus", "sonnet", "haiku", "fable"],
  codex: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"],
};

const EFFORT_NAMES: Record<AgentEffort, string> = {
  low: "Bajo",
  medium: "Medio",
  high: "Alto",
};

const EFFORTS: AgentEffort[] = ["low", "medium", "high"];

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; error: string };

/**
 * Which AI agent looks a broken link up from a manga's page, and with which
 * model and effort. Empty is what the agent's own configuration says — how
 * every search ran before this. Local to the computer the API runs on, as the
 * agents are.
 */
export function AiSearchTile() {
  const { agents, settings } = useAtomValue(aiSearchAtom);
  if (!agents.ok || !settings.ok) {
    const error = agents.ok
      ? settings.ok
        ? ""
        : settings.error
      : agents.error;
    return (
      <section className="tile ai-search" aria-labelledby="ai-search-title">
        <TileHead />
        <p className="tile-note error" role="alert">
          No se pudo leer la configuración de la búsqueda con IA: {error}
        </p>
      </section>
    );
  }
  const installed = agents.data.agents.map((agent) => agent.name);
  if (installed.length === 0) {
    return (
      <section className="tile ai-search" aria-labelledby="ai-search-title">
        <TileHead />
        <p className="tile-note">
          No hay ningún agente de IA instalado en esta computadora (Claude Code
          o Codex). Con uno instalado, la página de cada manga puede pedirle que
          busque dónde sigue un capítulo cuyo enlace dejó de funcionar.
        </p>
      </section>
    );
  }
  // Not keyed by the data: the refresh after a save would remount the form
  // and take "Guardado" with it.
  return <AiSearchForm installed={installed} saved={settings.data} />;
}

function TileHead() {
  return (
    <header className="tile-head">
      <h2 className="tile-title" id="ai-search-title">
        <Bot aria-hidden="true" />
        Búsqueda con IA
      </h2>
    </header>
  );
}

function AiSearchForm({
  installed,
  saved,
}: {
  installed: AgentName[];
  saved: LinkResolverSettingsDto;
}) {
  const refresh = useSetAtom(aiSearchAtom);
  const [form, setForm] = useState(saved);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const agentId = useId();

  const changed = JSON.stringify(form) !== JSON.stringify(saved);
  const badModel = installed.find((name) => {
    const model = form[name].model;
    return model !== null && !MODEL_PATTERN.test(model);
  });

  function update(patch: Partial<LinkResolverSettingsDto>): void {
    setForm((current) => ({ ...current, ...patch }));
    setState({ kind: "idle" });
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setState({ kind: "saving" });
    const result = await saveLinkResolverSettings(form);
    if (!result.ok) {
      setState({ kind: "error", error: result.error });
      return;
    }
    setState({ kind: "saved" });
    startTransition(() => refresh());
  }

  return (
    <form
      className="tile ai-search"
      aria-labelledby="ai-search-title"
      onSubmit={(event) => void submit(event)}
    >
      <TileHead />
      <p className="tile-note">
        Para cuando el enlace de un capítulo deja de funcionar: desde la página
        del manga, "Buscar con IA" le pide a un agente instalado en esta
        computadora que lo encuentre. Vacío usa lo que diga la configuración del
        propio agente.
      </p>
      {installed.length > 1 && (
        <label className="ai-field" htmlFor={agentId}>
          <span className="field-label">Agente que busca</span>
          <select
            id={agentId}
            value={form.agent ?? ""}
            onChange={(event) =>
              update({
                agent:
                  installed.find((name) => name === event.target.value) ?? null,
              })
            }
          >
            <option value="">El primero instalado</option>
            {installed.map((name) => (
              <option key={name} value={name}>
                {AGENT_LABELS[name]}
              </option>
            ))}
          </select>
        </label>
      )}
      {installed.map((name) => (
        <AgentFields
          key={name}
          name={name}
          tuning={form[name]}
          onChange={(tuning) => update({ [name]: tuning })}
        />
      ))}
      <p className="tile-note">
        Un modelo más grande o un esfuerzo más alto busca con más cuidado, pero
        tarda más y gasta más de la cuota de tu plan.
      </p>
      <div className="form-actions">
        <button
          type="submit"
          className="primary"
          disabled={
            !changed || badModel !== undefined || state.kind === "saving"
          }
        >
          {state.kind === "saving" ? "Guardando…" : "Guardar"}
        </button>
        {state.kind === "saved" && (
          <span className="saved" role="status">
            <Check aria-hidden="true" />
            Guardado
          </span>
        )}
        {state.kind === "error" && (
          <span className="error" role="alert">
            No se pudo guardar: {state.error}
          </span>
        )}
        {badModel !== undefined && (
          <span className="error">
            El modelo de {AGENT_LABELS[badModel]} va como lo escribe el agente,
            sin espacios: por ejemplo "{MODEL_SUGGESTIONS[badModel][0]}".
          </span>
        )}
      </div>
    </form>
  );
}

function AgentFields({
  name,
  tuning,
  onChange,
}: {
  name: AgentName;
  tuning: AgentTuningDto;
  onChange: (tuning: AgentTuningDto) => void;
}) {
  const modelId = useId();
  const effortId = useId();
  const listId = useId();

  return (
    <fieldset className="ai-agent">
      <legend className="setting-label">{AGENT_LABELS[name]}</legend>
      <label className="ai-field" htmlFor={modelId}>
        <span className="field-label">Modelo</span>
        <input
          id={modelId}
          className="ai-model"
          type="text"
          list={listId}
          autoComplete="off"
          spellCheck={false}
          placeholder="El de su configuración"
          value={tuning.model ?? ""}
          onChange={(event) => {
            const model = event.target.value.trim();
            onChange({ ...tuning, model: model === "" ? null : model });
          }}
        />
        <datalist id={listId}>
          {MODEL_SUGGESTIONS[name].map((model) => (
            <option key={model} value={model} />
          ))}
        </datalist>
      </label>
      <label className="ai-field" htmlFor={effortId}>
        <span className="field-label">Esfuerzo</span>
        <select
          id={effortId}
          value={tuning.effort ?? ""}
          onChange={(event) =>
            onChange({
              ...tuning,
              effort:
                EFFORTS.find((effort) => effort === event.target.value) ?? null,
            })
          }
        >
          <option value="">El de su configuración</option>
          {EFFORTS.map((effort) => (
            <option key={effort} value={effort}>
              {EFFORT_NAMES[effort]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
