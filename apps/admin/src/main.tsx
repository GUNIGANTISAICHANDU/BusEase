import { createRoot } from "react-dom/client";
import { Panel } from "../../../shared/panel";
import "../../../shared/base.css";
import "../../../shared/panel.css";

createRoot(document.getElementById("root")!).render(
  <Panel
    role="ADMIN"
    base={import.meta.env.VITE_API_URL ?? "http://localhost:4000"}
  />,
);
