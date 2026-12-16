import { useState } from "react";

export function AttributeFilter({ label, options, selected, disabled, onChange }: {
  label: string; options: string[]; selected: string[]; disabled: boolean; onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = options.filter(option => option.toLowerCase().includes(query.trim().toLowerCase()));
  return <details className="purchasing-attribute">
    <summary>{label}{selected.length ? ` (${selected.length} selected)` : ""}</summary>
    <div className="purchasing-options">
      <input type="search" aria-label={`Search ${label.toLowerCase()} options`} placeholder={`Search ${label.toLowerCase()}`}
        value={query} onChange={event => setQuery(event.target.value)} disabled={disabled} />
      <fieldset disabled={disabled}><legend className="sr-only">{label} options</legend>
        {!matches.length && <small>No matching options.</small>}
        {matches.map(option => <label key={option}><input type="checkbox" checked={selected.includes(option)}
          onChange={event => onChange(event.target.checked ? [...selected, option] : selected.filter(value => value !== option))} />{option}</label>)}
      </fieldset>
      {selected.length > 0 && <button type="button" disabled={disabled} onClick={() => onChange([])}>Clear {label.toLowerCase()}</button>}
    </div>
  </details>;
}
