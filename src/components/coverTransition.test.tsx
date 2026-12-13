import { fireEvent, screen } from "@testing-library/react";
import { useAtomValue } from "jotai";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test-utils";
import { coverMorphAtom, useMarkCover } from "./coverTransition";

function Probe() {
  const named = useAtomValue(coverMorphAtom);
  const markCover = useMarkCover();
  return (
    <>
      <button type="button" onClick={(event) => markCover(event, "grid:m1")}>
        abrir
      </button>
      <output>{named ?? "ninguna"}</output>
    </>
  );
}

describe("useMarkCover", () => {
  it("names the clicked cover for the morph", async () => {
    await renderWithProviders(<Probe />);
    fireEvent.click(screen.getByRole("button", { name: "abrir" }));
    expect(screen.getByRole("status").textContent).toBe("grid:m1");
  });

  it("names nothing for a click that opens a new tab", async () => {
    await renderWithProviders(<Probe />);
    fireEvent.click(screen.getByRole("button", { name: "abrir" }), {
      metaKey: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "abrir" }), {
      button: 1,
    });
    expect(screen.getByRole("status").textContent).toBe("ninguna");
  });
});
