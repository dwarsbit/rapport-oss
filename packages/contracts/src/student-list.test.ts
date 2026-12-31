import { describe, expect, it } from "vitest";
import { readStudents } from "./student-list.js";

const noor = { name: "Noor El Amrani", email: "noor@student.example.edu" };

describe("a pasted list of students", () => {
  it("reads columns in any order, with a header", () => {
    expect(
      readStudents(
        "Number\tName\tEmail\n5550142\tNoor El Amrani\tNoor@student.example.edu\n",
      ),
    ).toEqual({ students: [{ ...noor, number: "5550142" }], unread: [] });
    expect(readStudents("noor@student.example.edu;Noor El Amrani").students).toEqual([
      { ...noor, number: null },
    ]);
    expect(
      readStudents('"Amrani, Noor El", noor@student.example.edu, s555').students,
    ).toEqual([{ ...noor, name: "Amrani, Noor El", number: "s555" }]);
  });

  it("reads addresses from a mail program, on one line or more", () => {
    expect(
      readStudents(
        'Noor El Amrani <noor@student.example.edu>, "Weber, Jonas" <jonas@example.edu>;\nemma@example.edu',
      ).students,
    ).toEqual([
      { ...noor, number: null },
      { name: "Weber, Jonas", email: "jonas@example.edu", number: null },
      { name: "emma", email: "emma@example.edu", number: null },
    ]);
  });

  it("counts an address once, and says which lines it can't read", () => {
    const { students, unread } = readStudents(
      "Noor El Amrani, noor@student.example.edu\nNoor, NOOR@student.example.edu\nJonas Weber\nEmma, emma@",
    );
    expect(students).toHaveLength(1);
    expect(unread).toEqual(["Jonas Weber", "Emma, emma@"]);
  });
});
