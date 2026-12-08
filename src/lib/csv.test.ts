import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";

describe("parseCsv", () => {
  it("parses quoted fields, commas and escaped quotes", () => {
    const rows = parseCsv('id,name,note\r\n1,"Foo, Bar","say ""hi"""\n2,Baz,\n');
    expect(rows).toEqual([
      { id: "1", name: "Foo, Bar", note: 'say "hi"' },
      { id: "2", name: "Baz", note: "" },
    ]);
  });

  it("handles a missing trailing newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([{ a: "1", b: "2" }]);
  });
});
