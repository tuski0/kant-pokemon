import { describe, expect, it } from "vitest";
import { parseCsv, parseCsvRows } from "../src/csv.js";

describe("parseCsv", () => {
  it("기본 행과 빈 필드", () => {
    expect(parseCsvRows("a,b,c\n1,,3\n")).toEqual([["a", "b", "c"], ["1", "", "3"]]);
  });
  it("따옴표 안의 쉼표·줄바꿈·이중 따옴표", () => {
    const rows = parseCsvRows('id,name\n1,"A, B"\n2,"line1\nline2"\n3,"say ""hi"""\n');
    expect(rows[1]).toEqual(["1", "A, B"]);
    expect(rows[2]).toEqual(["2", "line1\nline2"]);
    expect(rows[3]).toEqual(["3", 'say "hi"']);
  });
  it("CRLF와 마지막 줄 개행 없음, BOM", () => {
    expect(parseCsv("﻿id,v\r\n1,x\r\n2,y")).toEqual([{ id: "1", v: "x" }, { id: "2", v: "y" }]);
  });
});
