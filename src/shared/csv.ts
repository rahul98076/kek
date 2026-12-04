export type CsvCell =
  | { kind: "text"; value: string | null | undefined }
  | { kind: "number"; value: number | null | undefined }
  | { kind: "boolean"; value: boolean | null | undefined };

export const csvText = (value: string | null | undefined): CsvCell => ({
  kind: "text",
  value,
});

export const csvNumber = (value: number | null | undefined): CsvCell => ({
  kind: "number",
  value,
});

export const csvBool = (value: boolean | null | undefined): CsvCell => ({
  kind: "boolean",
  value,
});

const UTF8_BOM = "\uFEFF";
const FORMULA_INJECTION_RE = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/u;
const NEEDS_QUOTES_RE = /[",\r\n]/u;

/**
 * Formats a single CSV cell per RFC 4180 with spreadsheet formula-injection
 * protection on text cells (prefixing `'` when starting with `=`, `+`, `-`,
 * `@`, tab, or CR). Numeric cells are not prefixed.
 */
export const formatCsvCell = (cell: CsvCell): string => {
  if (cell.value === null || cell.value === undefined) {
    return "";
  }

  if (cell.kind === "number") {
    return Number.isFinite(cell.value) ? String(cell.value) : "";
  }

  if (cell.kind === "boolean") {
    return cell.value ? "Yes" : "No";
  }

  const safeText = FORMULA_INJECTION_RE.test(cell.value)
    ? `'${cell.value}`
    : cell.value;

  if (NEEDS_QUOTES_RE.test(safeText)) {
    return `"${safeText.replaceAll('"', '""')}"`;
  }

  return safeText;
};

/**
 * Serializes headers and rows into an RFC 4180 CSV string with a leading
 * UTF-8 BOM so Excel opens UTF-8 text cleanly.
 */
export const buildCsv = (
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[]
): string => {
  const lines = [
    headers.map((header) => formatCsvCell(csvText(header))).join(","),
    ...rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(",")),
  ];

  return `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
};
