import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  asSrt,
  asText,
  asVtt,
  clock,
  readTranscript,
  speakersIn,
  withText,
  writeTranscript,
} from "./transcript";
import { asDocx } from "./docx";

const SOURCE =
  "---\ntranscript-of: Interview with P07.md\nlanguage: nl\nmade-by: rapport voxtral-mini-transcribe-3\n---\n\n[09:40] **You:** How many of the readings have you done?\n\n[09:44] **P07:** Maybe half?\n\n[1:02:05] **You:** Thanks.\n";

describe("transcripts", () => {
  it("reads turns and writes them back as they were", () => {
    const transcript = readTranscript(SOURCE);
    expect(transcript.turns).toEqual([
      { time: 580, speaker: "You", text: "How many of the readings have you done?" },
      { time: 584, speaker: "P07", text: "Maybe half?" },
      { time: 3725, speaker: "You", text: "Thanks." },
    ]);
    expect(writeTranscript(transcript)).toBe(SOURCE);
    expect(speakersIn(transcript.turns)).toEqual(["You", "P07"]);
  });

  it("keeps a paragraph that isn't a turn", () => {
    const source = "Notes before the start.\n\n[00:03] Words without a speaker.\n";
    expect(readTranscript(source).turns).toEqual([
      { time: null, speaker: "", text: "Notes before the start." },
      { time: 3, speaker: "", text: "Words without a speaker." },
    ]);
    expect(writeTranscript(readTranscript(source))).toBe(source);
  });

  it("changes one turn's words, on one line", () => {
    expect(withText(SOURCE, 1, "Maybe half?\nThe ones on Brightspace.")).toBe(
      SOURCE.replace("Maybe half?", "Maybe half? The ones on Brightspace."),
    );
    expect(withText(SOURCE, 9, "Nothing")).toBe(SOURCE);
  });

  it("writes times as transcripts do", () => {
    expect(clock(0)).toBe("00:00");
    expect(clock(599.9)).toBe("09:59");
    expect(clock(3725)).toBe("1:02:05");
  });

  it("downloads as text, subtitles and Word", () => {
    const { turns } = readTranscript(SOURCE);
    expect(asText(turns)).toBe(
      "[09:40] You: How many of the readings have you done?\n\n[09:44] P07: Maybe half?\n\n[1:02:05] You: Thanks.\n",
    );
    expect(asVtt(turns)).toBe(
      "WEBVTT\n\n00:09:40.000 --> 00:09:44.000\n<v You>How many of the readings have you done?\n\n00:09:44.000 --> 00:09:46.000\n<v P07>Maybe half?\n\n01:02:05.000 --> 01:02:07.000\n<v You>Thanks.\n",
    );
    expect(asSrt(turns).split("\n\n")[1]).toBe(
      "2\n00:09:44,000 --> 00:09:46,000\nP07: Maybe half?",
    );
    const files = unzipSync(asDocx("Interview with P07 & co", turns));
    expect(Object.keys(files).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "word/document.xml",
    ]);
    const document = strFromU8(files["word/document.xml"]!);
    expect(document).toContain("Interview with P07 &amp; co");
    expect(document).toContain('<w:t xml:space="preserve">P07: </w:t>');
  });

  it("subtitles a long turn a sentence at a time, two lines at most", () => {
    const { turns } = readTranscript(
      "[00:00] **Speaker 1:** Good morning, everyone. Today we look at how scholars in the early modern period read their books, and what the marks they left in the margins tell us about it. Let's start.\n\n[00:15] **Speaker 1:** So what did they write?\n",
    );
    const vtt = asVtt(turns, 20);
    expect(vtt).toBe(
      "WEBVTT\n\n" +
        "00:00:00.000 --> 00:00:02.029\n<v Speaker 1>Good morning, everyone.\n\n" +
        "00:00:02.029 --> 00:00:08.559\n<v Speaker 1>Today we look at how scholars in the\nearly modern period read their books,\n\n" +
        "00:00:08.559 --> 00:00:13.941\n<v Speaker 1>and what the marks they left in\nthe margins tell us about it.\n\n" +
        "00:00:13.941 --> 00:00:15.000\n<v Speaker 1>Let's start.\n\n" +
        "00:00:15.000 --> 00:00:17.875\n<v Speaker 1>So what did they write?\n",
    );
    for (const cue of vtt.split("\n\n").slice(1)) {
      const [, ...words] = cue.split("\n");
      expect(words.length).toBeLessThanOrEqual(2);
      for (const line of words)
        expect(line.replace(/^<v [^>]*>/, "").length).toBeLessThanOrEqual(42);
    }
    // One speaker: no names in SubRip.
    expect(asSrt(turns)).not.toContain("Speaker 1");
  });

  it("puts a word that would be gone too soon with the words after it", () => {
    const srt = asSrt(
      [
        {
          time: 0,
          speaker: "",
          text: "Welcome. Today we talk about how you read for a course, and when.",
        },
      ],
      6,
    );
    expect(srt).toBe(
      "1\n00:00:00,000 --> 00:00:06,000\nWelcome. Today we talk about how\nyou read for a course, and when.\n",
    );
  });

  it("keeps a cue to a few seconds, and the last within the recording", () => {
    const { turns } = readTranscript("[00:00] **A:** Yes.\n\n[01:00] **B:** No.\n");
    expect(asVtt(turns, 61)).toBe(
      "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<v A>Yes.\n\n00:01:00.000 --> 00:01:01.000\n<v B>No.\n",
    );
  });
});
