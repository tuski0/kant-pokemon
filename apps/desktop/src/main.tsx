import { StrictMode } from "react";
import { installKeyCounter } from "./keycount";
import { createRoot } from "react-dom/client";
import { Frame } from "./Frame";

installKeyCounter();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Frame />
  </StrictMode>,
);
