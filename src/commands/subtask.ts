import { bc } from "../basecamp.js";
import { parseArgs, pickSub, requirePositional, type FlagSpec } from "../args.js";
import type { CliContext } from "../context.js";
import { AxiError, trashedError } from "../errors.js";
import { renderHelp, renderList, renderOutput, type Row } from "../toon.js";

export const SUBTASK_HELP = `usage: basecamp-axi subtask <list|create|done|reopen> [args] [flags]
subcommands:
  list <todo|card id|url>                  Show the checklist items under a to-do or card, with their ids
  create <todo|card id|url> "<title>"...   Add checklist items, in the order given; pass every title in one call
  done <subtask id|url>...                 Complete subtasks (idempotent)
  reopen <subtask id|url>...               Reopen completed subtasks (idempotent)
examples:
  basecamp-axi subtask create 10170015169 "Book venue" "Send invites" "Order cake"
  basecamp-axi subtask list 10170015169
  basecamp-axi subtask done 10170099001
`;

const CREATE_FLAGS: FlagSpec[] = [];
const NO_FLAGS: FlagSpec[] = [];

export async function subtaskCommand(args: string[], ctx: CliContext | undefined): Promise<string> {
  const { sub, rest } = pickSub(args, ["list", "create", "done", "reopen"], undefined, "subtask");
  switch (sub) {
    case "list":
      return list(rest, ctx);
    case "done":
      return toggle(rest, ctx, "done");
    case "reopen":
      return toggle(rest, ctx, "reopen");
    default:
      return create(rest, ctx);
  }
}

async function list(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, NO_FLAGS, { command: "subtask list", maxPositionals: 1 });
  const parent = requirePositional(parsed, 0, "todo|card id|url", "basecamp-axi subtask list <todo|card id|url>");
  const result = await bc<Row[]>(["subtasks", "list", parent], { project: ctx?.project, account: ctx?.account });
  const items = result.data ?? [];
  return renderOutput([
    items.length === 0
      ? `subtasks: none under ${parent}`
      : renderList("subtasks", items, {
          id: (r) => r.id,
          title: (r) => r.title ?? r.content,
          status: (r) => (r.status === "trashed" || r.status === "archived" ? r.status : r.completed ? "done" : "open"),
        }),
    renderHelp(["Run `basecamp-axi subtask done <subtask id>` to complete one"]),
  ]);
}

async function toggle(args: string[], ctx: CliContext | undefined, action: "done" | "reopen"): Promise<string> {
  const usage = `basecamp-axi subtask ${action} <subtask id|url>...`;
  const parsed = parseArgs(args, NO_FLAGS, { command: `subtask ${action}`, maxPositionals: Infinity });
  requirePositional(parsed, 0, "subtask id|url", usage);
  const ids = parsed.positionals.flatMap((p) => p.split(",")).filter(Boolean);
  const opts = { project: ctx?.project, account: ctx?.account };
  const wantCompleted = action === "done";

  // Read every subtask before changing any, so a trashed one stops the command before a partial write.
  const befores: { id: string; before: Row }[] = [];
  for (const id of ids) {
    const shown = await bc<Row>(["subtasks", "show", id], opts);
    if (shown.data?.status === "trashed") throw trashedError(shown.data.id ?? id, "Subtask", shown.data.bucket?.id);
    befores.push({ id, before: shown.data ?? {} });
  }

  const rows: Row[] = [];
  for (const { id, before } of befores) {
    const title = before.title ?? before.content;
    if (Boolean(before.completed) === wantCompleted) {
      rows.push({ id: before.id ?? id, title, result: `already ${wantCompleted ? "done" : "open"} (no-op)` });
      continue;
    }
    await bc(["subtasks", wantCompleted ? "complete" : "uncomplete", id], opts);
    rows.push({ id: before.id ?? id, title: title ?? "?", result: wantCompleted ? "completed" : "reopened" });
  }
  return renderOutput([
    renderList("subtasks", rows, { id: (r) => r.id, title: (r) => r.title, result: (r) => r.result }),
    renderHelp([wantCompleted ? "Run `basecamp-axi subtask reopen <id>` to undo" : "Run `basecamp-axi subtask done <id>` to complete again"]),
  ]);
}

const quote = (s: string): string => `"${s.replace(/(["\\$`])/g, "\\$1")}"`;

async function create(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, CREATE_FLAGS, { command: "subtask create", maxPositionals: Infinity });
  const usage = 'basecamp-axi subtask create <todo|card id|url> "<title>" ["<title>"...]';
  const parent = requirePositional(parsed, 0, "todo|card id|url", usage);
  requirePositional(parsed, 1, "title", usage);
  const titles = parsed.positionals.slice(1);
  const opts = { project: ctx?.project, account: ctx?.account };

  // Basecamp adds a subtask to a trashed to-do or card without complaint, so check the parent first.
  const shown = await bc<Row>(["show", parent], opts);
  if (shown.data?.status === "trashed") {
    throw trashedError(shown.data.id ?? parent, shown.data.type === "Kanban::Card" ? "Card" : "To-do", shown.data.bucket?.id);
  }

  const created: Row[] = [];
  for (const [i, title] of titles.entries()) {
    try {
      const result = await bc<Row>(["subtasks", "create", parent, title], opts);
      created.push({ id: result.data?.id, title: result.data?.title ?? title });
    } catch (err) {
      if (created.length === 0 || !(err instanceof AxiError)) throw err;
      // Say exactly what landed so a retry sends only the remaining titles.
      const remaining = titles.slice(i);
      throw new AxiError(`Created ${created.length} of ${titles.length} subtasks, then "${title}" failed: ${err.message}`, err.code, [
        `Already created: ${created.map((c) => `${c.id} "${c.title}"`).join(", ")}`,
        `Run \`basecamp-axi subtask create ${parent} ${remaining.map(quote).join(" ")}\` to add the rest`,
        ...err.suggestions,
      ]);
    }
  }
  return renderOutput([renderList("created", created, { id: (r) => r.id, title: (r) => r.title })]);
}
