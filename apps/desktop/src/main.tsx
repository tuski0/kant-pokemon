import { StrictMode } from "react";
import { installKeyCounter } from "./keycount";
import { createRoot } from "react-dom/client";
import { Frame } from "./Frame";
import { ErrorBoundary } from "./ErrorBoundary";

installKeyCounter();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Frame />
    </ErrorBoundary>
  </StrictMode>,
);
