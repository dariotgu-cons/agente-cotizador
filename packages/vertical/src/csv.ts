/** Minimal RFC-4180 parser (quoted fields, "" escapes). Returns rows with their 1-based file line. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const push = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c !== "")) rows.push({ line: rowLine, cells: row });
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else { field += ch; if (ch === "\n") line++; }
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      push();
      line++;
      rowLine = line;
    } else field += ch;
  }
  if (field !== "" || row.length) push();
  return rows;
}
