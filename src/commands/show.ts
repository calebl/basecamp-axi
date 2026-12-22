import { bc } from "../basecamp.js";
import { parseArgs, requirePositional, bool, type FlagSpec } from "../args.js";
import type { CliContext } from "../context.js";
import { renderDetail, renderHelp, renderOutput, names, type Row } from "../toon.js";
import { htmlToText, relativeTime, truncate } from "../text.js";
import { cleanTitle } from "./todo.js";

export const SHOW_HELP = `usage: basecamp-axi show <id|url> [--full]
Open any recording by its bare id, with no project needed: reports its type, project, parent, and body,
then the command that works on it. Use it when you have an id and do not know what kind of item it is.
flags:
  --full                            Complete body
examples:
  basecamp-axi show 10170015169
  basecamp-axi show "https://3.basecamp.com/6068025/buckets/48189809/todos/10170015169"
`;

const FLAGS: FlagSpec[] = [{ name: "--full" }];

/** Basecamp's generic lookup reports the recording's Rails type; map each to the viewer that understands it. */
const VIEWERS: Record<string, { viewer: string; needsProject: boolean }> = {
  todo: { viewer: "todo view", needsProject: false },
  message: { viewer: "message view", needsProject: false },
  "kanban::card": { viewer: "card view", needsProject: true },
};

export async function showCommand(args: string[], ctx: CliContext | undefined): Promise<string> {
  const parsed = parseArgs(args, FLAGS, { command: "show", maxPositionals: 1 });
  const id = requirePositional(parsed, 0, "id|url", "basecamp-axi show <id|url>");
  const result = await bc<Row>(["show", id], { account: ctx?.account });
  const r = result.data ?? {};
  const type = String(r.type ?? "unknown");
  const projectId = r.bucket?.id;
  // A to-do's `content` is its title and its body is `description`; messages and comments keep the body in `content`.
  const title = cleanTitle(r.title ?? r.subject ?? r.content);
  const rawBody = r.description || (cleanTitle(r.content) === title ? "" : r.content) || "";
  const text = htmlToText(rawBody);
  const body = bool(parsed, "--full") ? { text, truncated: false } : truncate(text, 1500);
  const inProject = projectId ? ` --in ${projectId}` : "";
  const entry = VIEWERS[type.toLowerCase()];
  const hints: string[] = [];
  if (entry) hints.push(`Run \`basecamp-axi ${entry.viewer} ${r.id}${entry.needsProject ? inProject : ""}\` for the full view`);
  if (type === "Comment" && r.parent?.id) {
    hints.push(`Comment ${r.id} lives on ${String(r.parent.type ?? "recording").toLowerCase()} ${r.parent.id}; reply with \`basecamp-axi comment create ${r.parent.id} "<text>"${inProject}\``);
  }
  if (body.truncated) hints.push(`Run \`basecamp-axi show ${r.id} --full\` for the complete body`);
  return renderOutput([
    renderDetail("recording", r, {
      id: (x) => x.id,
      type: () => type,
      title: () => title.slice(0, 200),
      project: (x) => (x.bucket ? `${x.bucket.name} (${x.bucket.id})` : undefined),
      parent: (x) => (x.parent ? `${x.parent.type ?? "recording"} ${x.parent.id}: ${x.parent.title ?? ""}`.trim() : undefined),
      status: (x) => x.status,
      author: (x) => x.creator?.name,
      assignees: (x) => (Array.isArray(x.assignees) ? names(x.assignees) : undefined),
      posted: (x) => relativeTime(x.created_at),
      url: (x) => x.app_url,
      body: () => body.text || "none",
    }),
    renderHelp(hints),
  ]);
}
