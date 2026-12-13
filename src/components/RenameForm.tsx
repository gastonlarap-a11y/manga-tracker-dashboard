import { Pencil } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { updateManga } from "../api/client";
import type { MangaDto } from "../api/types";

interface RenameFormProps {
  mangaId: string;
  currentName: string;
  onRenamed: (manga: MangaDto) => void;
}

// Manual correction (PLAN.md phase 9): fixes only the visible canonicalName;
// the API never touches normalizedSlug, so dedup keys stay stable.
export function RenameForm({
  mangaId,
  currentName,
  onRenamed,
}: RenameFormProps) {
  const [mode, setMode] = useState<"idle" | "editing">("idle");

  if (mode === "idle") {
    return (
      <button
        type="button"
        className="ghost small"
        onClick={() => setMode("editing")}
      >
        <Pencil aria-hidden="true" />
        Renombrar
      </button>
    );
  }

  return (
    <RenameEditor
      mangaId={mangaId}
      currentName={currentName}
      onClose={() => setMode("idle")}
      onRenamed={onRenamed}
    />
  );
}

/**
 * Mounted only while editing, so an error from an earlier attempt is gone
 * when the form opens again. The input stays controlled: a form Action resets
 * uncontrolled fields once it finishes, which would throw away what was typed
 * when the API refuses it.
 */
function RenameEditor({
  mangaId,
  currentName,
  onClose,
  onRenamed,
}: {
  mangaId: string;
  currentName: string;
  onClose: () => void;
  onRenamed: (manga: MangaDto) => void;
}) {
  const [value, setValue] = useState(currentName);
  const [error, save, saving] = useActionState(
    async (_previous: string | null, canonicalName: string) => {
      const result = await updateManga(mangaId, { canonicalName });
      if (!result.ok) {
        return result.error;
      }
      // After an await the Action's transition is over: these go in a new one.
      startTransition(() => {
        onClose();
        onRenamed(result.data);
      });
      return null;
    },
    null,
  );

  return (
    <form
      className="rename"
      action={() => {
        const trimmed = value.trim();
        if (trimmed.length > 0) {
          save(trimmed);
        }
      }}
    >
      <input
        aria-label="Nuevo nombre"
        value={value}
        disabled={saving}
        onChange={(event) => setValue(event.target.value)}
      />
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
      {error !== null && !saving && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
