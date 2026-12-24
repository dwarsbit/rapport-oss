import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collect,
  messagesIn,
  untranslated,
  updateCatalog,
} from "../scripts/extract.mjs";

describe("messagesIn", () => {
  it("finds t, msg, rich and tn messages", () => {
    const source = `
      t("Open");
      msg("Light");
      rich("Press <0>Cmd</0>", []);
      tn(n, "{count} file", "{count} files");
      t(variable);
    `;
    expect(messagesIn(source).map((m) => m.message)).toEqual([
      "Open",
      "Light",
      "Press <0>Cmd</0>",
      "{count} files",
    ]);
  });
});

describe("collect", () => {
  it("takes from an entry only what it loads of its own package", () => {
    const dir = mkdtempSync(join(tmpdir(), "i18n-"));
    const write = (name: string, text: string) => writeFileSync(join(dir, name), text);
    try {
      write("parts.ts", 'export { Sheet } from "./Sheet.js"; import "react";');
      write("Sheet.tsx", 'import type { Page } from "./Page"; t("Undo");');
      write("Page.tsx", 't("Settings");');
      expect([...collect(join(dir, "parts.ts")).keys()]).toEqual(["Undo"]);
      expect([...collect(dir).keys()].sort()).toEqual(["Settings", "Undo"]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe("updateCatalog", () => {
  const messages = new Map([
    ["Open", { where: [] }],
    [
      "{count} files",
      { plural: { one: "{count} file", other: "{count} files" }, where: [] },
    ],
  ]);

  it("lists the English as the source", () => {
    expect(updateCatalog("en", messages)).toEqual({
      Open: "Open",
      "{count} files": { one: "{count} file", other: "{count} files" },
    });
  });

  it("keeps translations, adds new messages empty and drops old ones", () => {
    const catalog = updateCatalog("nl", messages, { Open: "Openen", Gone: "Weg" });
    expect(catalog).toEqual({
      Open: "Openen",
      "{count} files": { one: "", other: "" },
    });
    expect(untranslated(catalog)).toBe(1);
  });

  it("asks for every plural form the language has", () => {
    expect(
      Object.keys(updateCatalog("fr", messages)["{count} files"] as object).sort(),
    ).toEqual(Object.keys({ many: "", one: "", other: "" }).sort());
  });

  it("lists the plural forms in CLDR's order, whatever Node's version", () => {
    const forms = (language: string) =>
      Object.keys(updateCatalog(language, messages)["{count} files"] as object);
    expect(forms("fr")).toEqual(["one", "many", "other"]);
    expect(forms("pl")).toEqual(["one", "few", "many", "other"]);
    expect(forms("ar")).toEqual(["zero", "one", "two", "few", "many", "other"]);
  });
});
