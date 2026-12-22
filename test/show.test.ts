import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "./fake-basecamp.js";

// Shapes mirror `basecamp show <id> --json` (CLI 0.32): type is the Rails class name, bucket is the project.
const todo = {
  ok: true,
  data: {
    id: 10619385341,
    type: "Todo",
    title: "Agent sends a pull sheet to its vendor directly",
    status: "active",
    content: "Agent sends a pull sheet to its vendor directly",
    description: "<div>Draft the vendor email first.</div>",
    creator: { name: "Dana Reyes" },
    assignees: [{ name: "Caleb" }],
    created_at: "2026-11-01T10:00:00Z",
    app_url: "https://app.basecamp.com/6068025/buckets/49808042/todos/10619385341",
    bucket: { id: 49808042, name: "Agent-friendly", type: "Project" },
    parent: { id: 10601606371, title: "Agent-led work", type: "Todolist" },
  },
};

test("show resolves a bare id with no project and suggests the todo viewer (SCR-377 basecamp-axi-bare-id)", () => {
  const { stdout, status, calls } = run(["show", "10619385341"], { "show 10619385341": todo });
  assert.equal(status, 0);
  assert.deepEqual(calls, [["show", "10619385341", "--json", "--no-hints", "--no-stats"]]);
  assert.match(stdout, /type: Todo/);
  assert.match(stdout, /project: Agent-friendly \(49808042\)/);
  assert.match(stdout, /parent: "Todolist 10601606371: Agent-led work"/);
  assert.match(stdout, /Draft the vendor email first\./);
  assert.match(stdout, /basecamp-axi todo view 10619385341` for the full view/);
});

test("show tells a card's viewer which project to use", () => {
  const card = { ok: true, data: { ...todo.data, type: "Kanban::Card", id: 555 } };
  const { stdout } = run(["show", "555"], { "show 555": card });
  assert.match(stdout, /basecamp-axi card view 555 --in 49808042/);
});

test("show points a comment at its parent recording", () => {
  const comment = { ok: true, data: { id: 777, type: "Comment", content: "<p>Looks good</p>", bucket: todo.data.bucket, parent: { id: 321, type: "Message", title: "Kickoff" } } };
  const { stdout } = run(["show", "777"], { "show 777": comment });
  assert.match(stdout, /Comment 777 lives on message 321; reply with `basecamp-axi comment create 321 "<text>" --in 49808042`/);
});

test("show reports a missing id as an error", () => {
  const { stdout, status } = run(["show", "1"], { "show 1": { ok: false, error: "Resource not found: recordings/1.json", code: "not_found" } });
  assert.notEqual(status, 0);
  assert.match(stdout, /code: NOT_FOUND/);
});

test("show requires an id", () => {
  const { status } = run(["show"], {});
  assert.equal(status, 2);
});
