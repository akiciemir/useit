// opencode 2 plugin: translates opencode events to Claude Code hook input and lets useit decide.
import { spawn } from "node:child_process"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"

const MAIN = fileURLToPath(new URL("../dist/main.js", import.meta.url))
// opencode is a Bun binary, and its execPath is opencode itself.
const NODE = !process.versions.bun && /^node(\.exe)?$/i.test(basename(process.execPath)) ? process.execPath : "node"
// Tools that read or change local things. Every other tool brings text from outside: webfetch, websearch, MCP servers.
const LOCAL = new Set(["read", "edit", "write", "patch", "shell", "skill", "subagent", "glob", "grep", "question", "todowrite"])
const TOOLS = { edit: "Edit", write: "Write", patch: "Edit", shell: "Bash", skill: "Skill", subagent: "Agent" }

function hook(event) {
  return new Promise((resolve) => {
    const child = spawn(NODE, [MAIN, "hook"], { stdio: ["pipe", "pipe", "ignore"], timeout: 10_000, windowsHide: true })
    const chunks = []
    child.stdout.on("data", (chunk) => chunks.push(chunk))
    child.stdin.on("error", () => {})
    child.on("error", () => resolve({}))
    child.on("close", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")).hookSpecificOutput ?? {})
      } catch {
        resolve({})
      }
    })
    child.stdin.end(JSON.stringify(event))
  })
}

export default {
  id: "useit",
  async setup(ctx) {
    await ctx.mcp.transform((editor) => {
      editor.set("useit", { type: "local", command: [NODE, MAIN, "mcp"], codemode: false })
    })

    await ctx.session.hook("prompt", async (event) => {
      const session = await ctx.session.get({ sessionID: event.sessionID }).catch(() => undefined)
      if (session?.parentID) return
      const { additionalContext } = await hook({
        hook_event_name: "UserPromptSubmit",
        session_id: event.sessionID,
        prompt: event.prompt.text,
      })
      if (additionalContext) event.prompt.text += `\n\n<useit>\n${additionalContext}\n</useit>`
    })

    await ctx.tool.hook("execute.before", async (event) => {
      const tool = TOOLS[event.tool] ?? (event.tool.includes("useit_") ? event.tool : undefined)
      if (!tool) return
      const { permissionDecision, permissionDecisionReason } = await hook({
        hook_event_name: "PreToolUse",
        session_id: event.sessionID,
        tool_name: tool,
        tool_input: tool === "Bash" ? { command: event.input?.command } : {},
      })
      if (permissionDecision === "deny") throw new Error(permissionDecisionReason)
    })

    await ctx.tool.hook("execute.after", async (event) => {
      // A Code Mode call returns to a program, which a note would break. The result of that program is checked.
      if (event.status !== "completed" || event.codemode || LOCAL.has(event.tool) || event.tool.startsWith("useit_useit_")) return
      const { content, output } = event.result
      const { additionalContext } = await hook({
        hook_event_name: "PostToolUse",
        session_id: event.sessionID,
        // The hook knows tools by their Claude Code names.
        tool_name: `mcp__opencode__${event.tool}`,
        tool_response: content ?? output,
      })
      if (!additionalContext) return
      const parts = Array.isArray(content)
        ? content
        : [{ type: "text", text: content ?? (typeof output === "string" ? output : JSON.stringify(output)) }]
      event.result = { ...event.result, content: [...parts, { type: "text", text: `<useit>\n${additionalContext}\n</useit>` }] }
    })
  },
}
