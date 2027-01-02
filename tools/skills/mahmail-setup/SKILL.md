---
name: mahmail-setup
description: Connects an agent to mahMail - adds its MCP server and every mahMail skill, and brings them up to date. Use for "set up mahmail", "install the mahmail skills", "update the mahmail skills", and when the email_ tools are missing or do not answer.
---
# Set up mahMail

Do all of it yourself. mahMail is an app on this computer: its tools measure how an email looks in each inbox, and its Review page is where you and the user decide together. If your page reader can't open `localhost`, use `curl` (on Windows `curl.exe`).

1. Is it running? `GET {{local}}/api/xray` answers with JSON. If not, ask the user to start mahMail (how to install it: https://mahmail.pugg.in/install), then go on.

2. Add an MCP server named `mahmail` to your own configuration, for all projects. Streamable HTTP, `{{local}}/mcp`, no login or key. Keep the servers that are there.
   - Claude Code: `claude mcp add --transport http --scope user mahmail {{local}}/mcp`
   - Antigravity, in `~/.gemini/config/mcp_config.json`: `{"mcpServers":{"mahmail":{"serverUrl":"{{local}}/mcp"}}}`
   - Codex: `codex mcp add mahmail --url {{local}}/mcp`
   - VS Code, in `mcp.json`: `{"servers":{"mahmail":{"type":"http","url":"{{local}}/mcp"}}}`
   - Cursor, in `~/.cursor/mcp.json`: `{"mcpServers":{"mahmail":{"url":"{{local}}/mcp"}}}`
   - Others: as their documentation says for an HTTP server.

3. Add the skills. `{{local}}/skills` lists them, each with its address. Save every one, word for word, as `<name>/SKILL.md` in your skills folder for all projects:
   - Claude Code `~/.claude/skills`, Antigravity `~/.gemini/config/skills`, Codex and most others `~/.agents/skills`.
   - Replace older copies of these, and touch nothing else there.
   - No skills in your agent? Then read a skill at its address when you need it.

4. Reload your MCP servers and skills, or tell the user to restart you.

5. Try it: `email_map` on an email of the user (ask for one). Then say in two lines what is set up and what they can say: "x-ray this email", "open a review", "make it ready to send".

Updating: step 3 again.

No MCP at all? The same tools answer plain requests: `POST {{local}}/api/xray/map` (or `xray`, `gap`…) with `{"path":"/absolute/path/email.html"}`.
