import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Layout } from "./components/Layout";
import { DuplicatesView } from "./views/DuplicatesView";
import { ExtensionView } from "./views/ExtensionView";
import { FollowUpView } from "./views/FollowUpView";
import { LibraryView } from "./views/LibraryView";
import { MangaDetailView } from "./views/MangaDetailView";

/**
 * A data router, not <BrowserRouter>: `<ScrollRestoration>` exists only in this
 * mode. Its navigations run inside a React transition, which is what lets
 * React's `<ViewTransition>` morph a cover from the grid into its page
 * (components/coverTransition.tsx) — react-router's own `viewTransition` link
 * prop, deprecated in 8.5, is no longer used.
 */
const router = createBrowserRouter([
  {
    element: <Layout library={<LibraryView />} />,
    children: [
      // The library is rendered by Layout itself, which keeps it alive while
      // another page is shown; the route only has to exist.
      { index: true, element: null },
      { path: "manga/:id", element: <MangaDetailView /> },
      // Also in manga-tracker-api's SPA list (src/index.ts), or a 404 there.
      { path: "follow-up", element: <FollowUpView /> },
      { path: "duplicates", element: <DuplicatesView /> },
      { path: "extension", element: <ExtensionView /> },
      {
        path: "*",
        element: <p className="status">Página no encontrada.</p>,
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
