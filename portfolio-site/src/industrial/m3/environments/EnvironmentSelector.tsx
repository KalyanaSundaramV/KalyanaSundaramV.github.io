import type { CSSProperties } from "react";
import type { EnvironmentDefinition } from "./types";

const selectorStyle: CSSProperties = {
  position: "absolute", top: 12, left: 12, zIndex: 35,
  background: "rgba(23, 32, 41, 0.94)", color: "#f4e2ce",
  border: "1px solid #8c9ba5", borderRadius: 8,
  padding: "7px 10px", fontSize: 12, maxWidth: "min(250px, 55vw)",
};
export function EnvironmentSelector({
  environments, selectedId, onSelect, disabled = false, showTests = false,
}: {
  environments: readonly EnvironmentDefinition[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
  showTests?: boolean;
}) {
  return (
    <label style={selectorStyle} onPointerDown={event => event.stopPropagation()}>
      <span style={{display: "block", fontWeight: 650, marginBottom: 4}}>Environment</span>
      <select aria-label="Environment" data-testid="m3h-environment-select"
        value={selectedId} disabled={disabled} onChange={event => onSelect(event.currentTarget.value)}
        style={{width: "100%", background: "#1b2834", color: "#fff", borderRadius: 5, padding: 5}}>
        {environments.filter(def => showTests || def.status !== "synthetic-test").map(def => (
          <option value={def.id} key={def.id}>{def.label}{def.status === "synthetic-test" ? " (test only)" : ""}</option>
        ))}
      </select>
    </label>
  );
}
