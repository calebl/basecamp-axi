import { bc, asList } from "../basecamp.js";
import { parseArgs, pickSub, requirePositional, str, int, bool, type FlagSpec } from "../args.js";
import { projectFlag, type CliContext } from "../context.js";
import { AxiError } from "../errors.js";
import { readBody } from "../body.js";
import { countLine, renderDetail, renderHelp, renderList, renderOutput, type Row } from "../toon.js";
import { htmlToText, preview, relativeTime } from "../text.js";
import { requireProject } from "./todo.js";

export const CHECKIN_HELP = `usage: basecamp-axi checkin <questions|reminders|view|answers|answer|update> [args] [flags]
Automatic check-ins: recurring questions the team answers. Answers are Markdown (@mentions supported).
subcommands:
  questions                         Check-in questions in the project (needs --in)
    --limit <n>                     Default 50
  reminders                         Questions you are due to answer, across all projects (no --in)
    --limit <n>                     Default 25
  view <question id|url>            One question: schedule, who answers, paused or not (needs --in)
  answers [question id|url]         Answers to a question, newest first (a question needs --in);
                                    with no question: your recent answers across all projects
    --by <person>                   Name, email, id, or me
    --limit <n>                     Default 25
    --full                          Complete answer text instead of previews
  answer <question id|url> "<text>" Post your answer for today (needs --in)
    --body-file <path>              Read the text from a file instead
    --date <YYYY-MM-DD>             Day the answer belongs to (default today)
    --again                         Post even though you already answered that day
  update <answer id|url> "<text>"   Replace the text of an answer (needs --in)
    --body-file <path>
examples:
  basecamp-axi checkin reminders
  basecamp-axi checkin questions --in 48189809
  basecamp-axi checkin answers 10170015169 --by me --in 48189809
  basecamp-axi checkin answer 10170015169 "Wired up the export screen." --in 48189809
`;

const LIMIT: FlagSpec = { name: "--limit", alias: "-n", value: true };
const QUESTIONS_FLAGS: FlagSpec[] = [LIMIT];
const ANSWERS_FLAGS: FlagSpec[] = [LIMIT, { name: "--by", value: true }, { name: "--full" }];
const ANSWER_FLAGS: FlagSpec[] = [{ name: "--body-file", value: true }, { name: "--date", value: true }, { name: "--again" }];
const UPDATE_FLAGS: FlagSpec[] = [{ name: "--body-file", value: true }];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function checkinCommand(args: string[], ctx: CliContext | undefined): Promise<string> {
  const { sub, rest } = pickSub(args, ["questions", "reminders", "view", "answers", "answer", "update"], undefined, "checkin");
  if (sub === "questions") return questions(rest, ctx);
  if (sub === "reminders") return reminders(rest, ctx);
  if (sub === "view") return view(rest, ctx);
  if (sub === "answers") return answers(rest, ctx);
  if (sub === "answer") return answer(rest, ctx);
  return update(rest, ctx);
}

/** The reminder feed wraps the question; accept both the wrapped and the flat shape. */
function questionOf(row: Row): Row {
  return row.question && typeof row.question === "object" ? row.question : row;
}

function cadence(q: Row): string | undefined {
  const s = q.schedule;
  if (!s || typeof s !== "object") return undefined;
  const days = Array.isArray(s.days) ? s.days.join("/") : undefined;
  return [s.frequency, days].filter(Boolean).join(" ") || undefined;
}

async function questions(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, QUESTIONS_FLAGS, { command: "checkin questions" });
  const project = requireProject(ctx, "checkin questions");
  const limit = int(parsed, "--limit", 50);
  const result = await bc(["checkins", "questions", "--limit", String(limit)], { project, account: ctx?.account });
  const rows = asList<Row>(result.data);
  if (rows.length === 0) return `questions: 0 check-in questions found in project ${project.value}`;
  return renderOutput([
    countLine({ count: rows.length, total: result.total, limit }),
    renderList("questions", rows, {
      id: (q) => q.id,
      question: (q) => q.title,
      status: (q) => (q.paused ? "paused" : "active"),
      schedule: cadence,
      answers: (q) => q.answers_count,
    }),
    renderHelp([
      `Run \`basecamp-axi checkin answers <question id>${projectFlag(ctx)}\` to read answers`,
      `Run \`basecamp-axi checkin answer <question id> "<text>"${projectFlag(ctx)}\` to answer one`,
    ]),
  ]);
}

async function reminders(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, QUESTIONS_FLAGS, { command: "checkin reminders" });
  const limit = int(parsed, "--limit", 25);
  // A configured project would be rejected or ignored; the feed is account-wide.
  const result = await bc(["checkins", "reminders", "--limit", String(limit)], { account: ctx?.account });
  const rows = asList<Row>(result.data);
  if (rows.length === 0) return "reminders: 0 check-in questions are due";
  return renderOutput([
    countLine({ count: rows.length, total: result.total, limit }),
    renderList("reminders", rows, {
      question_id: (r) => questionOf(r).id,
      question: (r) => questionOf(r).title,
      project_id: (r) => questionOf(r).bucket?.id ?? r.bucket?.id,
      project: (r) => questionOf(r).bucket?.name ?? r.bucket?.name,
      due: (r) => r.group_on ?? r.due_on,
    }),
    renderHelp([`Run \`basecamp-axi checkin answer <question_id> "<text>" --in <project_id>\` to answer one`]),
  ]);
}

async function view(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, [], { command: "checkin view", maxPositionals: 1 });
  const id = requirePositional(parsed, 0, "question id|url", "basecamp-axi checkin view <question id|url> --in <project>");
  const project = requireProject(ctx, "checkin view");
  const result = await bc<Row>(["checkins", "question", "show", id, "--no-comments"], { project, account: ctx?.account });
  const q = result.data ?? {};
  return renderOutput([
    renderDetail("question", q, {
      id: (x) => x.id,
      question: (x) => x.title,
      status: (x) => (x.paused ? "paused" : "active"),
      schedule: cadence,
      answers: (x) => x.answers_count,
      url: (x) => x.app_url,
    }),
    renderHelp([
      `Run \`basecamp-axi checkin answers ${id}${projectFlag(ctx)}\` to read answers`,
      ...(q.paused ? [] : [`Run \`basecamp-axi checkin answer ${id} "<text>"${projectFlag(ctx)}\` to answer`]),
    ]),
  ]);
}

function answerSchema(full: boolean) {
  return {
    id: (a: Row) => a.id,
    author: (a: Row) => a.creator?.name,
    day: (a: Row) => a.group_on ?? (typeof a.created_at === "string" ? a.created_at.slice(0, 10) : undefined),
    posted: (a: Row) => relativeTime(a.created_at),
    question: (a: Row) => a.parent?.title,
    text: (a: Row) => (full ? htmlToText(a.content) : preview(htmlToText(a.content), 300)),
  };
}

async function answers(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, ANSWERS_FLAGS, { command: "checkin answers", maxPositionals: 1 });
  const question = parsed.positionals[0];
  const limit = int(parsed, "--limit", 25);
  const full = bool(parsed, "--full");
  const by = str(parsed, "--by");
  const argv = ["checkins", "answers"];
  if (question) argv.push(question);
  else argv.push("--all-projects");
  argv.push("--limit", String(limit));
  if (by) argv.push("--by", by);
  const project = question ? requireProject(ctx, "checkin answers") : undefined;
  const result = await bc(argv, { project, account: ctx?.account });
  const rows = asList<Row>(result.data);
  const where = question ? `on question ${question}` : "across all projects";
  if (rows.length === 0) return `answers: 0 check-in answers ${where}`;
  const clipped = rows.some((a) => htmlToText(a.content).length > 300);
  return renderOutput([
    countLine({ count: rows.length, total: result.total, limit }),
    renderList("answers", rows, answerSchema(full)),
    renderHelp([
      ...(!full && clipped ? [`Run again with --full for complete answer text`] : []),
      ...(question ? [`Run \`basecamp-axi checkin answer ${question} "<text>"${projectFlag(ctx)}\` to add one`] : []),
    ]),
  ]);
}

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function answer(args: string[], ctx: CliContext | undefined): Promise<string> {
  const usage = 'basecamp-axi checkin answer <question id|url> "<text>" --in <project>';
  const parsed = parseArgs(args, ANSWER_FLAGS, { command: "checkin answer", maxPositionals: 2 });
  const question = requirePositional(parsed, 0, "question id|url", usage);
  const project = requireProject(ctx, "checkin answer");
  const text = await readBody(parsed.positionals[1], str(parsed, "--body-file"), "--body");
  if (!text || text.trim() === "") requirePositional(parsed, 1, "text", usage);
  const date = str(parsed, "--date");
  if (date !== undefined && !DATE.test(date)) {
    throw new AxiError(`--date must look like 2026-11-02, got ${JSON.stringify(date)}`, "VALIDATION_ERROR");
  }
  const day = date ?? today();

  // Repeating an answer silently posts a second one, so look for your own answer for that day first.
  if (!bool(parsed, "--again")) {
    const mine = await bc(["checkins", "answers", question, "--by", "me", "--limit", "50"], { project, account: ctx?.account });
    const existing = asList<Row>(mine.data).find((a) => (a.group_on ?? String(a.created_at ?? "").slice(0, 10)) === day);
    if (existing) {
      throw new AxiError(`You already answered question ${question} for ${day} (answer ${existing.id})`, "ALREADY_EXISTS", [
        `Run \`basecamp-axi checkin update ${existing.id} "<text>"${projectFlag(ctx)}\` to replace it`,
        "Add --again only if the user wants a second answer for that day",
      ]);
    }
  }

  const argv = ["checkins", "answer", "create", question, text as string];
  if (date) argv.push("--date", date);
  const result = await bc<Row>(argv, { project, account: ctx?.account });
  const a = result.data ?? {};
  return renderOutput([
    renderDetail("answered", a, {
      id: (x) => x.id,
      question: (x) => x.parent?.title ?? question,
      day: () => day,
      author: (x) => x.creator?.name,
      text: (x) => preview(htmlToText(x.content ?? text), 200),
      url: (x) => x.app_url,
    }),
    renderHelp([`Run \`basecamp-axi checkin update ${a.id ?? "<answer id>"} "<text>"${projectFlag(ctx)}\` to correct it`]),
  ]);
}

async function update(args: string[], ctx: CliContext | undefined): Promise<string> {
  const usage = 'basecamp-axi checkin update <answer id|url> "<text>" --in <project>';
  const parsed = parseArgs(args, UPDATE_FLAGS, { command: "checkin update", maxPositionals: 2 });
  const id = requirePositional(parsed, 0, "answer id|url", usage);
  const project = requireProject(ctx, "checkin update");
  const text = await readBody(parsed.positionals[1], str(parsed, "--body-file"), "--body");
  if (!text || text.trim() === "") requirePositional(parsed, 1, "text", usage);
  const result = await bc<Row>(["checkins", "answer", "update", id, text as string], { project, account: ctx?.account });
  const a = result.data ?? {};
  return renderDetail("updated", a, {
    id: (x) => x.id ?? id,
    text: (x) => preview(htmlToText(x.content ?? text), 200),
    url: (x) => x.app_url,
  });
}
