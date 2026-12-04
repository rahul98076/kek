import { describe, expect, it } from "bun:test";

import { buildCsv, csvBool, csvNumber, csvText, formatCsvCell } from "./csv";

describe("formatCsvCell", () => {
  it("handles null, undefined, booleans, and numbers without formula prefix", () => {
    expect(formatCsvCell(csvText(null))).toBe("");
    expect(formatCsvCell(csvText(undefined))).toBe("");
    expect(formatCsvCell(csvNumber(null))).toBe("");
    expect(formatCsvCell(csvBool(true))).toBe("Yes");
    expect(formatCsvCell(csvBool(false))).toBe("No");
    expect(formatCsvCell(csvNumber(1500))).toBe("1500");
    expect(formatCsvCell(csvNumber(-250))).toBe("-250");
    expect(formatCsvCell(csvNumber(0))).toBe("0");
  });

  it("quotes cells containing commas, quotes, or newlines per RFC 4180", () => {
    expect(formatCsvCell(csvText("plain text"))).toBe("plain text");
    expect(formatCsvCell(csvText("a, b"))).toBe('"a, b"');
    expect(formatCsvCell(csvText('Penny\'s "Best" Cake'))).toBe(
      '"Penny\'s ""Best"" Cake"'
    );
    expect(formatCsvCell(csvText("line 1\nline 2"))).toBe('"line 1\nline 2"');
    expect(formatCsvCell(csvText("line 1\r\nline 2"))).toBe(
      '"line 1\r\nline 2"'
    );
  });

  it("prefixes text cells starting with formula triggers", () => {
    expect(formatCsvCell(csvText("=SUM(A1:A2)"))).toBe("'=SUM(A1:A2)");
    expect(formatCsvCell(csvText("+91 9876543210"))).toBe("'+91 9876543210");
    expect(formatCsvCell(csvText("-100 note"))).toBe("'-100 note");
    expect(formatCsvCell(csvText("@handle"))).toBe("'@handle");
    expect(formatCsvCell(csvText("\tindented"))).toBe("'\tindented");
    expect(formatCsvCell(csvText("\rleading cr"))).toBe(`"'\rleading cr"`);
    expect(formatCsvCell(csvText("\nleading lf"))).toBe(`"'\nleading lf"`);
    expect(formatCsvCell(csvText("\uFF1DSUM(A1)"))).toBe("'\uFF1DSUM(A1)");
    expect(formatCsvCell(csvText("\uFF0B100"))).toBe("'\uFF0B100");
    expect(formatCsvCell(csvText("\uFF0D100"))).toBe("'\uFF0D100");
    expect(formatCsvCell(csvText("\uFF20user"))).toBe("'\uFF20user");
    expect(formatCsvCell(csvText("=1+1, test"))).toBe(`"'=1+1, test"`);
  });
});

describe("buildCsv", () => {
  it("emits UTF-8 BOM and CRLF line endings", () => {
    const csv = buildCsv(
      ["Order No", "Customer", "Balance", "Note"],
      [
        [
          csvText("XMAS26-001"),
          csvText("Alice, Jr."),
          csvNumber(-100),
          csvText("=HYPERLINK()"),
        ],
        [csvText("XMAS26-002"), csvText("Bob"), csvNumber(500), csvText(null)],
      ]
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe(
      '\uFEFFOrder No,Customer,Balance,Note\r\nXMAS26-001,"Alice, Jr.",-100,\'=HYPERLINK()\r\nXMAS26-002,Bob,500,\r\n'
    );
  });
});
