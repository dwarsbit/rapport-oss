import { describe, expect, it } from "vitest";
import { knownWork, rangeOf } from "./works.js";
import { schemeOf } from "./schemes.js";

const known = (author: string | string[], title: string) => {
  const work = knownWork([author].flat().filter(Boolean), title);
  return work && [work.scheme, work.short];
};

describe("known works", () => {
  it.each([
    ["Plato", "Republic", "stephanus", "Rep."],
    ["Plato", "The Republic (Penguin Classics)", "stephanus", "Rep."],
    ["Platon", "Der Staat", "stephanus", "Rep."],
    ["Jowett, Benjamin", "The Republic of Plato", "stephanus", "Rep."],
    ["Shorey, Paul", "Plato: Republic", "stephanus", "Rep."],
    ["Plato", "Alcibiades II", "stephanus", "Alc. 2"],
    ["Plato", "Five Dialogues", "stephanus", ""],
    ["Plato", "Euthyphro, Apology, Crito", "stephanus", ""],
    ["Aristotle", "Nicomachean Ethics", "bekker", "NE"],
    ["Aristoteles", "Ethica Nicomachea", "bekker", "NE"],
    ["Aristotle", "The Complete Works", "bekker", ""],
    ["Kant, Immanuel", "Critique of Pure Reason", "ab", "KrV"],
    ["Kant, Immanuel", "Groundwork of the Metaphysics of Morals", "akademie", "G"],
    ["Kant, Immanuel", "The Metaphysics of Morals", "akademie", "MS"],
    ["Kant, Immanuel", "Critique of Practical Reason", "akademie", "KpV"],
    ["Descartes, René", "Meditations on First Philosophy", "at", "Med."],
    ["Wittgenstein, Ludwig", "Philosophical Investigations", "section", "PI"],
    ["Wittgenstein, Ludwig", "Tractatus Logico-Philosophicus", "decimal", "TLP"],
    ["Aquinas, Thomas", "Summa Theologiae", "summa", "ST"],
    ["Shakespeare, William", "Hamlet", "act", "Ham."],
    ["Homer", "The Odyssey", "book", "Od."],
    ["Thucydides", "The Peloponnesian War", "book", "Thuc."],
    ["Aurelius, Marcus", "Meditations", "book", "Med."],
    ["Plutarch", "On the Control of Anger", "stephanus", "Mor."],
    ["Cicero", "De finibus bonorum et malorum", "book", "Fin."],
    ["", "The Holy Bible", "verse", ""],
    ["", "The Qur'an", "verse", "Qur."],
  ])("knows %s, %s", (author, title, scheme, short) => {
    expect(known(author, title)).toEqual([scheme, short]);
  });

  it("leaves other works alone, also those about them", () => {
    expect(known("Fine, Gail", "Knowledge and belief in Republic V–VII")).toBeNull();
    expect(known("Annas, Julia", "An Introduction to Plato's Republic")).toBeNull();
    expect(known("Annas, Julia", "Plato and the Republic")).toBeNull();
    expect(known("Okafor, Nkem", "Screen or paper")).toBeNull();
    expect(known("Smith, Zadie", "White Teeth")).toBeNull();
  });

  it("knows where a work starts and ends", () => {
    const work = knownWork(["Plato"], "Republic")!;
    expect(rangeOf(work)).toEqual({
      from: { group: "", at: [327, 1] },
      to: { group: "", at: [621, 4] },
    });
    expect(rangeOf(knownWork(["Plato"], "Dialogues")!)).toBeNull();
  });

  it("has a scheme for every work", () => {
    expect(schemeOf(knownWork(["Kant"], "Prolegomena")!.scheme).printed).toBe(true);
  });
});
