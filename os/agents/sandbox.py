"""Local execution for an agent session.

The GitHub runner is the sandbox: a throwaway VM with no repository secrets.
Agents get a shell, git and a build step inside a per-session workspace, and the
output is streamed back as events so the run is inspectable.

Guard rails are about blast radius, not trust: the workspace is a temp dir, the
environment is rebuilt from scratch, and the patterns below are refused.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile

MAX_OUT = 12_000
TIMEOUT = 180
MAX_TIMEOUT = 600

DENY = [
    r"\bsudo\b", r"\brm\s+-rf\s+/(?!\s*$)", r"curl[^|]*\|\s*(ba)?sh", r"wget[^|]*\|\s*(ba)?sh",
    r"/etc/passwd", r"/root\b", r"~/\.ssh", r"\bprintenv\b", r"\benv\b\s*$",
    r"GITHUB_TOKEN", r"OS_KEY", r"\bmkfs\b", r"dd\s+if=", r":\(\)\s*\{", r"chmod\s+777\s+/",
]

def _root(session_id: str) -> str:
    path = os.path.join(tempfile.gettempdir(), "os-ws", session_id)
    os.makedirs(path, exist_ok=True)
    return path


def _home() -> str:
    path = os.path.join(tempfile.gettempdir(), "os-home")
    os.makedirs(path, exist_ok=True)
    return path


def _env() -> dict:
    keep = {"PATH", "LANG", "LC_ALL", "TZ", "NODE_OPTIONS", "GH_TOKEN", "GITHUB_TOKEN",
            "GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "PIP_CACHE_DIR", "npm_config_cache"}
    env = {k: v for k, v in os.environ.items() if k in keep}
    home = _home()
    bins = [os.path.join(home, ".local", "bin"), os.path.join(home, ".npm-global", "bin")]
    env.update({
        "HOME": home,
        "PATH": ":".join(bins + [env.get("PATH", "/usr/local/bin:/usr/bin:/bin")]),
        "npm_config_prefix": os.path.join(home, ".npm-global"),
        "npm_config_fund": "false",
        "npm_config_audit": "false",
        "npm_config_update_notifier": "false",
        "PIP_NO_INPUT": "1",
        "PIP_DISABLE_PIP_VERSION_CHECK": "1",
        "PIP_ROOT_USER_ACTION": "ignore",
        "GIT_TERMINAL_PROMPT": "0",
        "GH_NO_UPDATE_NOTIFIER": "1",
        "CI": "1",
        "TMPDIR": tempfile.gettempdir(),
    })
    return env


def _clean(text: str) -> str:
    text = re.sub(r"\x1b\[[0-9;]*m", "", text or "")
    return text[-MAX_OUT:]


def _inside(root: str, path: str) -> bool:
    target = os.path.realpath(os.path.join(root, path or "."))
    return target == root or target.startswith(root + os.sep)


def run_shell(session, args: dict) -> dict:
    cmd = str(args.get("cmd") or "").strip()
    if not cmd:
        return {"ok": False, "error": "cmd required"}
    for pattern in DENY:
        if re.search(pattern, cmd):
            return {"ok": False, "error": f"refused by sandbox policy: {pattern}"}
    root = _root(session.id)
    cwd = os.path.join(root, str(args.get("cwd") or "."))
    if not _inside(root, args.get("cwd") or "."):
        return {"ok": False, "error": "cwd escapes the workspace"}
    os.makedirs(cwd, exist_ok=True)
    session.emit("shell", {"cmd": cmd[:400], "cwd": os.path.relpath(cwd, root)})
    try:
        proc = subprocess.run(
            cmd, shell=True, cwd=cwd, env=_env(), capture_output=True, text=True,
            timeout=min(int(args.get("timeout") or TIMEOUT), MAX_TIMEOUT),
        )
        out = _clean((proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else ""))
        ok = proc.returncode == 0
        session.emit("shell_out", {"code": proc.returncode, "ok": ok, "out": out[:2000]})
        return {"ok": ok, "code": proc.returncode, "output": out}
    except subprocess.TimeoutExpired:
        session.emit("shell_out", {"code": -1, "ok": False, "out": "timeout"})
        return {"ok": False, "error": "timeout"}


def git_clone(session, args: dict) -> dict:
    repo = str(args.get("repo") or "").strip()
    m = re.fullmatch(r"([\w.-]+)/([\w.-]+)", repo)
    if not m:
        return {"ok": False, "error": "repo must be owner/name"}
    dest = str(args.get("dest") or m.group(2))
    root = _root(session.id)
    if not _inside(root, dest):
        return {"ok": False, "error": "dest escapes the workspace"}
    target = os.path.join(root, dest)
    if os.path.isdir(target):
        shutil.rmtree(target, ignore_errors=True)
    url = f"https://github.com/{m.group(1)}/{m.group(2)}.git"
    session.emit("clone", {"repo": repo, "dest": dest})
    proc = subprocess.run(
        ["git", "clone", "--depth", "1", url, target],
        env=_env(), capture_output=True, text=True, timeout=TIMEOUT,
    )
    ok = proc.returncode == 0
    session.emit("shell_out", {"code": proc.returncode, "ok": ok, "out": _clean(proc.stderr or proc.stdout)[:800]})
    if not ok:
        return {"ok": False, "error": _clean(proc.stderr)[:400]}
    files = []
    for name in sorted(os.listdir(target))[:40]:
        files.append(name + ("/" if os.path.isdir(os.path.join(target, name)) else ""))
    stack = "unknown"
    for marker, label in (("package.json", "node"), ("requirements.txt", "python"), ("composer.json", "php"), ("Gemfile", "ruby")):
        if os.path.exists(os.path.join(target, marker)):
            stack = label
            break
    return {"ok": True, "path": dest, "entries": files, "stack": stack}


# ── static verification of a generated site ─────────────────────────────────
REQUIRED_META = ("description",)

def _local_refs(html: str) -> list[str]:
    refs = re.findall(r'(?:href|src)\s*=\s*"([^"]+)"', html) + re.findall(r"(?:href|src)\s*=\s*'([^']+)'", html)
    return [r for r in refs if not r.startswith(("http", "//", "data:", "#", "mailto:", "tel:", "javascript:"))]


def verify(files: dict) -> list[dict]:
    """Returns [{path, issue}] for everything a reviewer would reject."""
    issues: list[dict] = []
    add = lambda p, i: issues.append({"path": p, "issue": i})

    for path, body in files.items():
        if path.endswith(".css"):
            if body.count("{") != body.count("}"):
                add(path, "أقواس CSS غير متوازنة")
            if len(body.strip()) < 200:
                add(path, "ملف CSS قصير جداً (نسخة مبدئية؟)")
        if path.endswith(".js"):
            if body.count("(") != body.count(")"):
                add(path, "أقواس JS غير متوازنة")
            if "console.log" in body:
                add(path, "console.log متروك في كود الإنتاج")

    htmls = [p for p in files if p.endswith(".html")]
    if not htmls:
        add("index.html", "لا توجد صفحة HTML")
    for path in htmls:
        body = files[path]
        low = body.lower()
        if "<!doctype html" not in low:
            add(path, "ينقص <!doctype html>")
        if 'dir="rtl"' not in low and "dir=\"rtl\"" not in low:
            add(path, "ينقص dir=rtl")
        if 'lang="ar"' not in low:
            add(path, 'ينقص lang="ar"')
        if 'name="viewport"' not in low:
            add(path, "ينقص meta viewport")
        for tag in REQUIRED_META:
            if f'name="{tag}"' not in low:
                add(path, f'ينقص meta name="{tag}"')
        if "og:title" not in low:
            add(path, "ينقص og:title (Open Graph)")
        if "application/ld+json" not in low:
            add(path, "ينقص JSON-LD (schema.org)")
        if re.search(r'<img[^>]+src="https?://', low):
            add(path, "صورة خارجية — يجب SVG inline أو data:")
        for ref in _local_refs(body):
            clean = ref.split("?")[0].lstrip("./")
            if clean and not clean.endswith((".html", "/")) and clean not in files:
                add(path, f"مرجع لملف غير موجود: {ref}")
        if "#ff6a00" not in low and "ff6a00" not in low and "var(--" not in low:
            add(path, "هوية Egytronic غير مطبقة (لا #FF6A00)")
        if "<button" in low and "aria-label" not in low:
            add(path, "أزرار بلا aria-label")
    return issues


# ── mechanical HTML normalisation ───────────────────────────────────────────
def normalize_html(body: str, title: str = "Egytronic", desc: str = "") -> str:
    """Doctype/lang/dir/meta are mechanical — fix them without asking a model."""
    html = body.strip()
    if not html.lower().startswith("<!doctype"):
        html = "<!doctype html>\n" + html
    m = re.search(r"<html([^>]*)>", html, re.I)
    if m:
        attrs = m.group(1)
        new = attrs
        if 'lang=' not in new.lower():
            new += ' lang="ar"'
        if 'dir=' not in new.lower():
            new += ' dir="rtl"'
        html = html[: m.start()] + f"<html{new}>" + html[m.end():]
    else:
        html = html.replace("<!doctype html>", '<!doctype html>\n<html lang="ar" dir="rtl">', 1)

    head_close = html.lower().find("</head>")
    inject = []
    low = html.lower()
    if 'name="viewport"' not in low:
        inject.append('<meta name="viewport" content="width=device-width, initial-scale=1">')
    if 'name="description"' not in low:
        inject.append(f'<meta name="description" content="{desc or title}">')
    if "og:title" not in low:
        inject.append(f'<meta property="og:title" content="{title}">')
        inject.append(f'<meta property="og:description" content="{desc or title}">')
        inject.append('<meta property="og:type" content="website">')
    if inject:
        block = "\n".join(inject)
        if head_close > 0:
            html = html[:head_close] + block + "\n" + html[head_close:]
        elif re.search(r"<html[^>]*>", html, re.I):
            # no head at all: give the document one, otherwise meta never lands
            m_html = re.search(r"<html[^>]*>", html, re.I)
            head = f"<head><meta charset=\"utf-8\">\n{block}\n</head>"
            html = html[: m_html.end()] + "\n" + head + html[m_html.end():]
        else:
            html = block + "\n" + html
    return html


# ── toolchain ───────────────────────────────────────────────────────────────
def _run(session, label: str, cmd: str, timeout: int = 420) -> dict:
    session.emit("shell", {"cmd": cmd[:400], "cwd": "."})
    proc = subprocess.run(
        cmd, shell=True, cwd=_root(session.id), env=_env(), capture_output=True, text=True, timeout=timeout
    )
    out = _clean((proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else ""))
    ok = proc.returncode == 0
    session.emit("shell_out", {"code": proc.returncode, "ok": ok, "out": out[-1500:]})
    return {"ok": ok, "code": proc.returncode, "output": out}


def pip_install(session, args: dict) -> dict:
    pkgs = args.get("packages") or args.get("package") or ""
    if isinstance(pkgs, list):
        pkgs = " ".join(str(p) for p in pkgs)
    items = [p for p in re.split(r"[\s,]+", str(pkgs).strip()) if p]
    if not items:
        return {"ok": False, "error": "packages required"}
    return _run(session, "pip", f"python3 -m pip install --user --quiet {' '.join(items)}")


def npm_install(session, args: dict) -> dict:
    pkgs = args.get("packages") or args.get("package") or ""
    if isinstance(pkgs, list):
        pkgs = " ".join(str(p) for p in pkgs)
    flags = "--save-dev" if args.get("dev") else ""
    if str(pkgs).strip():
        return _run(session, "npm", f"npm install --no-fund --no-audit {flags} {pkgs}")
    return _run(session, "npm", "npm install --no-fund --no-audit")


def npm_run(session, args: dict) -> dict:
    script = str(args.get("script") or "build").strip()
    if not re.fullmatch(r"[\w:.-]+", script):
        return {"ok": False, "error": "invalid script name"}
    return _run(session, "npm", f"npm run {script}")


def gh(session, args: dict) -> dict:
    """GitHub CLI, scoped to what an executing agent should be allowed to do."""
    if not os.environ.get("GH_TOKEN") and not os.environ.get("GITHUB_TOKEN"):
        return {"ok": False, "error": "no GitHub token on this runner"}
    argv = args.get("args")
    if isinstance(argv, list):
        cmd = " ".join(f"'{a}'" if " " in str(a) else str(a) for a in argv)
    else:
        cmd = str(argv or "").strip()
    if not cmd:
        return {"ok": False, "error": "args required"}
    first = cmd.split()[0]
    allowed = {"pr", "issue", "run", "workflow", "repo", "api", "release", "search", "label", "auth"}
    if first not in allowed:
        return {"ok": False, "error": f"gh {first} is not allowed; allowed: {sorted(allowed)}"}
    if re.search(r"\b(auth token|--show-token)\b", cmd):
        return {"ok": False, "error": "refusing to print credentials"}
    return _run(session, "gh", f"gh {cmd}", timeout=180)


def which(session, args: dict) -> dict:
    name = str(args.get("name") or "").strip()
    if not re.fullmatch(r"[\w.+-]+", name):
        return {"ok": False, "error": "invalid name"}
    res = _run(session, "which", f"command -v {name} && {name} --version 2>&1 | head -1", timeout=60)
    return res
