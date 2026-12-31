"""Runs prompts through the local Claude Code CLI (`claude -p`).

Enabled with LLM_PROVIDER=claude_cli. Each call is a fresh, tool-free session,
so no API key is needed as long as Claude Code is logged in on this machine.
"""
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile

logger = logging.getLogger("SmartEVP.Claude")

SYSTEM = "You are the reasoning engine inside an emergency dispatch backend. Output only raw JSON."


def ask_claude_json(prompt: str, timeout: int = 60):
    """Return the parsed JSON reply, or None when Claude is off or fails."""
    if os.environ.get("LLM_PROVIDER") != "claude_cli":
        return None

    exe = shutil.which("claude") or shutil.which("claude.cmd")
    if not exe:
        logger.warning("claude CLI not found")
        return None

    try:
        proc = subprocess.run(
            [exe, "-p", "--model", os.environ.get("CLAUDE_MODEL", "haiku"), "--tools", "",
             "--no-session-persistence", "--strict-mcp-config", "--disable-slash-commands",
             "--output-format", "text", "--system-prompt", SYSTEM],
            input=prompt, capture_output=True, text=True, encoding="utf-8",
            timeout=timeout, cwd=tempfile.gettempdir(),
        )
        if proc.returncode != 0:
            logger.warning("claude CLI failed (%s)", proc.returncode)
            return None
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", proc.stdout.strip())
        return json.loads(text)
    except (subprocess.TimeoutExpired, json.JSONDecodeError) as error:
        logger.warning("claude CLI gave no usable answer: %s", type(error).__name__)
        return None
