import { atom, useAtomValue, useSetAtom } from "jotai";
import { type MouseEvent, type ReactNode, ViewTransition } from "react";

/**
 * The cover morph from a card into its manga page, with React's
 * `<ViewTransition>`: the clicked cover and the page's cover share a name, and
 * React pairs them when the navigation hides the library (`<Activity>` hiding
 * is an exit) and mounts the page in the same transition.
 *
 * Named on click rather than up front, and only one: a name must be unique
 * among everything mounted, and the hidden library stays mounted with a
 * hundred covers in it. The page takes the name back once it has opened.
 */
const COVER_MORPH = "manga-cover";

/** Which cover was clicked: `<where>:<manga id>`, null when none. */
export const coverMorphAtom = atom<string | null>(null);

/** A cover a card or a recent opens its page from. */
export function MorphSource({
  morphKey,
  children,
}: {
  morphKey: string;
  children: ReactNode;
}) {
  const active = useAtomValue(coverMorphAtom) === morphKey;
  return (
    <ViewTransition
      name={active ? COVER_MORPH : undefined}
      default="none"
      share="auto"
    >
      {children}
    </ViewTransition>
  );
}

/** The manga page's cover, the end of the morph. */
export function MorphTarget({ children }: { children: ReactNode }) {
  return (
    <ViewTransition name={COVER_MORPH} default="none" share="auto">
      {children}
    </ViewTransition>
  );
}

/**
 * The click handler that names a cover for the morph. A modified or middle
 * click opens a tab instead of navigating here (react-router's own test), so
 * nothing is named for it.
 */
export function useMarkCover() {
  const mark = useSetAtom(coverMorphAtom);
  return (event: MouseEvent<HTMLElement>, morphKey: string) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey
    ) {
      return;
    }
    mark(morphKey);
  };
}
