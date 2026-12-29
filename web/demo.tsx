import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import Desk from "./components/Desk";
import Visitor from "./components/Visitor";
import sandbox, { storageKey, refreshSnapshot } from "./sandbox";
import type { Command } from "./types";

function Customer() {
  const [state, set] = useState(sandbox.load);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === storageKey) set(refreshSnapshot());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return (
    <Visitor
      key={state.workspace.id}
      state={state}
      send={(cmd: Command) => {
        const s = sandbox.send(cmd);
        set(s);
        return s;
      }}
      exit={() => {
        window.location.hash = "";
      }}
    />
  );
}
function App() {
  const [route, view] = useState(location.hash);
  useEffect(() => {
    const change = () => view(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return ["#customer", "#try"].includes(route) ? (
    <Customer key={route} />
  ) : (
    <Desk sandbox={sandbox} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
