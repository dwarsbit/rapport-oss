import { t } from "@scholarkit/i18n";
import { fieldName, newDatabase, type DatabaseSettings } from "./database";

/** A database to start from: its properties and views, and the text above them. */
export interface DatabaseTemplate {
  id:
    | "reading-list"
    | "course-schedule"
    | "glossary"
    | "thesis-chapters"
    | "research-log"
    | "data-table";
  name: string;
  description: string;
  /** The database page's own text. */
  intro: string;
  settings: () => DatabaseSettings;
}

/**
 * The databases researchers and teachers keep most: made in the
 * language of the app, since their names and options go in the files.
 */
export const DATABASE_TEMPLATES = (): DatabaseTemplate[] => [
  {
    id: "reading-list",
    name: t("Reading list"),
    description: t("Papers with their citation, status, method and themes."),
    intro: t("Every paper we read for this project, with what we took from it."),
    settings: () => ({
      properties: [
        { key: "citation", name: t("Citation"), kind: "citation" },
        {
          key: "status",
          name: t("Status"),
          kind: "status",
          options: [
            { name: t("To read"), color: "sky" },
            { name: t("Reading"), color: "amber" },
            { name: t("Read"), color: "green" },
          ],
        },
        { key: "year", name: t("Year"), kind: "number" },
        {
          key: "method",
          name: t("Method"),
          kind: "select",
          options: [
            { name: t("Survey"), color: "violet" },
            { name: t("Experiment"), color: "rust" },
            { name: t("Interviews"), color: "green" },
            { name: t("Case study"), color: "amber" },
            { name: t("Review"), color: "gray" },
          ],
        },
        { key: "sample", name: t("Sample"), kind: "text" },
        { key: "findings", name: t("Findings"), kind: "text" },
        { key: "themes", name: t("Themes"), kind: "tags" },
      ],
      views: [
        { name: t("Matrix"), type: "table" },
        {
          name: t("To read"),
          type: "board",
          group: "status",
          columns: ["citation", "year", "themes"],
        },
        {
          name: t("By theme"),
          type: "list",
          group: "themes",
          columns: ["status", "year"],
        },
      ],
    }),
  },
  {
    id: "course-schedule",
    name: t("Course schedule"),
    description: t("Sessions with dates, readings and due dates, as a calendar."),
    intro: t("What we do in each session, and what to read before it."),
    settings: () => ({
      properties: [
        { key: "date", name: t("Date"), kind: "date" },
        { key: "week", name: t("Week"), kind: "number" },
        { key: "readings", name: t("Readings"), kind: "citation" },
        { key: "slides", name: t("Slides"), kind: "page" },
        { key: "due", name: t("Assignment due"), kind: "text" },
      ],
      views: [
        { name: t("Calendar"), type: "calendar", date: "date" },
        {
          name: t("By week"),
          type: "list",
          columns: ["date", "readings", "due"],
          sort: [{ key: "date" }],
        },
      ],
    }),
  },
  {
    id: "glossary",
    name: t("Glossary"),
    description: t("Terms with definitions and related terms, for a published site."),
    intro: t("The terms of this course, from A to Z."),
    settings: () => ({
      properties: [
        { key: "definition", name: t("Definition"), kind: "text" },
        { key: "related", name: t("Related term"), kind: "page" },
        { key: "source", name: t("Source"), kind: "citation" },
      ],
      views: [
        {
          name: t("A to Z"),
          type: "list",
          columns: ["definition"],
          sort: [{ key: "title" }],
        },
      ],
    }),
  },
  {
    id: "thesis-chapters",
    name: t("Thesis chapters"),
    description: t("Chapters by status, with word counts and deadlines."),
    intro: t("Word counts update as we write."),
    settings: () => ({
      properties: [
        {
          key: "status",
          name: t("Status"),
          kind: "status",
          options: [
            { name: t("Planned"), color: "gray" },
            { name: t("Drafting"), color: "amber" },
            { name: t("With supervisor"), color: "sky" },
            { name: t("Revising"), color: "violet" },
            { name: t("Done"), color: "green" },
          ],
        },
        { key: "words", name: t("Word count"), kind: "words", target: "target" },
        { key: "target", name: t("Target words"), kind: "number" },
        { key: "deadline", name: t("Deadline"), kind: "date" },
        {
          key: "feedback",
          name: t("Supervisor feedback"),
          kind: "text",
          private: true,
        },
      ],
      views: [
        {
          name: t("By status"),
          type: "board",
          group: "status",
          columns: ["words", "deadline"],
        },
        { name: t("All chapters"), type: "table", sort: [{ key: "title" }] },
        { name: t("Deadlines"), type: "calendar", date: "deadline" },
      ],
    }),
  },
  {
    id: "research-log",
    name: t("Research log"),
    description: t("Dated entries with what we tried and how it went."),
    intro: t("One entry per day in the lab or the field."),
    settings: () => ({
      properties: [
        { key: "date", name: t("Date"), kind: "date" },
        { key: "experiment", name: t("Experiment"), kind: "text" },
        {
          key: "outcome",
          name: t("Outcome"),
          kind: "select",
          options: [
            { name: t("Worked"), color: "green" },
            { name: t("Partly"), color: "amber" },
            { name: t("Failed"), color: "red" },
          ],
        },
        { key: "next", name: t("Next step"), kind: "text" },
      ],
      views: [
        { name: t("Log"), type: "table", sort: [{ key: "date", descending: true }] },
        { name: t("Calendar"), type: "calendar", date: "date" },
      ],
    }),
  },
  {
    id: "data-table",
    name: t("Data table"),
    description: t("Numbers by group, for a results table."),
    intro: "",
    settings: () => ({
      properties: [
        { key: "group", name: t("Group"), kind: "select", options: [] },
        { key: "n", name: "n", kind: "number" },
        { key: "mean", name: t("Mean"), kind: "number" },
        { key: "sd", name: "SD", kind: "number" },
      ],
      views: [{ name: t("Table"), type: "table", summary: { n: "sum" } }],
    }),
  },
];

/** The empty database: one Status property and one table. */
export const EMPTY_DATABASE = (): DatabaseSettings => {
  const settings = newDatabase(t("Table"));
  const [status] = settings.properties;
  status.name = t("Status");
  status.options = [
    { name: t("Not started"), color: "gray" },
    { name: t("In progress"), color: "amber" },
    { name: t("Done"), color: "green" },
  ];
  return settings;
};

/**
 * The settings a new database starts with, from a template's id or
 * empty. Names that only repeat a key are left out of the file.
 */
export function startSettings(id: string): DatabaseSettings {
  const template = DATABASE_TEMPLATES().find((other) => other.id === id);
  const settings = template ? template.settings() : EMPTY_DATABASE();
  for (const field of settings.properties)
    if (field.name === fieldName({ key: field.key, kind: field.kind }))
      delete field.name;
  return settings;
}
