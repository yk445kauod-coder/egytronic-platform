"""A minimal MCP client over stdio.

The runner only needs three calls — initialize, tools/list, tools/call — so this
speaks the protocol directly instead of pulling an SDK into a CI job. Any server
that follows the spec works: filesystem, fetch, sqlite, git, memory, playwright.

Servers are pinned in REGISTRY so an agent cannot pick an arbitrary package.
"""
from __future__ import annotations

import json
import os
import subprocess
import time

PROTOCOL = "2025-06-18"
TIMEOUT = 60

REGISTRY: dict[str, dict] = {
    "filesystem": {
        "pkg": "@modelcontextprotocol/server-filesystem",
        "args": ["{root}"],
        "note": "read/write/search files in the session workspace",
    },
    "fetch": {
        "pkg": "mcp-server-fetch",
        "args": [],
        "note": "fetch a URL and return markdown",
    },
    "memory": {
        "pkg": "@modelcontextprotocol/server-memory",
        "args": [],
        "note": "knowledge graph memory",
    },
    "sequential-thinking": {
        "pkg": "@modelcontextprotocol/server-sequential-thinking",
        "args": [],
        "note": "structured planning",
    },
}


class Client:
    def __init__(self, name: str, root: str, log=print):
        spec = REGISTRY[name]
        self.name = name
        self.log = log
        self.next_id = 0
        argv = spec["cmd"](root) if spec.get("cmd") else [
            "npx", "-y", spec["pkg"], *[a.replace("{root}", root) for a in spec.get("args", [])]
        ]
        self.proc = subprocess.Popen(
            argv, cwd=root,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, bufsize=1,
            env={**os.environ, "npm_config_yes": "true", "npm_config_fund": "false"},
        )
        self.tools: list[dict] = []
        self._rpc("initialize", {"protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": {"name": "egytronic-os", "version": "1"}})
        self._notify("notifications/initialized", {})
        try:
            res = self._rpc("tools/list", {})
            self.tools = res.get("tools", []) or []
        except Exception as exc:  # noqa: BLE001
            self.log(f"mcp {name} tools/list failed: {exc}")

    # transport ------------------------------------------------------------
    def _send(self, payload: dict) -> None:
        self.proc.stdin.write(json.dumps(payload) + "\n")
        self.proc.stdin.flush()

    def _read(self) -> dict:
        deadline = time.time() + TIMEOUT
        while time.time() < deadline:
            line = self.proc.stdout.readline()
            if not line:
                raise RuntimeError("server closed the stream")
            line = line.strip()
            if not line:
                continue
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
        raise TimeoutError("mcp timeout")

    def _rpc(self, method: str, params: dict) -> dict:
        self.next_id += 1
        self._send({"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params})
        msg = self._read()
        if "error" in msg:
            raise RuntimeError(str(msg["error"])[:300])
        return msg.get("result", {})

    def _notify(self, method: str, params: dict) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": params})

    # api ------------------------------------------------------------------
    def call(self, tool: str, args: dict) -> dict:
        res = self._rpc("tools/call", {"name": tool, "arguments": args})
        parts = [c.get("text", "") for c in res.get("content", []) if isinstance(c, dict)]
        return {"ok": not res.get("isError"), "output": ("\n".join(parts))[:8000]}

    def close(self) -> None:
        try:
            self.proc.terminate()
        except Exception:  # noqa: BLE001
            pass


class Pool:
    """Starts the servers an agent asked for and namespaces their tools."""

    def __init__(self, names: list[str], root: str, log=print):
        self.clients: dict[str, Client] = {}
        self.tools: list[dict] = []
        for name in names:
            if name not in REGISTRY:
                log(f"mcp {name}: not in registry")
                continue
            try:
                client = Client(name, root, log)
                self.clients[name] = client
                for tool in client.tools:
                    self.tools.append({**tool, "server": name, "qualified": f"mcp__{name}__{tool.get('name')}"})
                log(f"mcp {name}: {len(client.tools)} tools")
            except Exception as exc:  # noqa: BLE001
                log(f"mcp {name} failed: {str(exc)[:200]}")

    def spec(self, limit: int = 40) -> str:
        if not self.tools:
            return ""
        rows = []
        for tool in self.tools[:limit]:
            props = json.dumps(tool.get("inputSchema", {}).get("properties", {}), ensure_ascii=False)
            rows.append(f"- {tool['qualified']} {props[:180]}")
        more = "" if len(self.tools) <= limit else f"\n(و{len(self.tools) - limit} أداة أخرى — mcp__powerup__powerup بـ action=list)"
        return "أدوات MCP متاحة (استدعها باسمها المؤهل):\n" + "\n".join(rows) + more

    def call(self, qualified: str, args: dict) -> dict:
        _, server, tool = qualified.split("__", 2)
        client = self.clients.get(server)
        if not client:
            return {"ok": False, "error": f"server {server} is not running"}
        try:
            return client.call(tool, args)
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)[:300]}

    def close(self) -> None:
        for client in self.clients.values():
            client.close()
