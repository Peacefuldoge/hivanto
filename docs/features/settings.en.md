[Hivanto home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Configuration and migration

[简体中文](settings.md) · **English**

Settings live in `~/.hivanto/config.json`. Set `HIVANTO_HOME` to change the directory. If client discovery needs help before registration, create the file with just the relevant `env` entries. Replace these example paths with trusted absolute paths.

```json
{
  "env": {
    "SWARM_AGY": "D:/Tools/agy.exe",
    "SWARM_CODEX": "D:/Tools/codex.exe",
    "SWARM_LOCAL_URL": "http://127.0.0.1:11434/v1"
  }
}
```

| Variable | Target |
| --- | --- |
| `SWARM_DSH_BIN` | DeepSeek CLI's `lib/bin.js` |
| `SWARM_BRIDGE_CONFIG` | [Additional ACP configuration](../../bridge/examples/config.json) |
| `SWARM_PYTHON`, `SWARM_CARGO` | Test executables |

Process environment variables take priority. Keep credentials out of public repositories.

## Change registration

Run `init` again after editing `clients`, `allowDirs`, `scope`, `maxMembers`, or `autoOpen`. Omitted settings are retained. A supplied list replaces its previous value. Omitting a previously registered client leaves its registration installed. Use `--no-open` to disable automatic opening and `--open` to restore it.

## Migrate or upgrade

Legacy services can coexist. Specify “use Hivanto” to avoid duplicate dispatch. The unified CLI uses bundled Bridge and ignores the old `SWARM_BRIDGE_HOME`. Existing SQLite records and worktrees stay in their original locations. New tasks live under `.swarm-local/` in the installation. **This directory contains plaintext data. Keep it private.**

For v1.0 or v1.1, wait for tasks to finish and quit the clients. From a clean installation on `main`, run `git pull --ff-only`, `npm.cmd ci --ignore-scripts`, then `node bin/hivanto.mjs init`. Restart clients and open a new chat. From v1.2 onward, use the [update commands](updates.en.md).

v1.8.0 registers 15 tools with `--schema 1.8`. Refresh registration and restart if `swarm_context`, `swarm_handoff`, repair, or acceptance options are missing. If a coordinator still requests manual native events, check for old processes and stale registration paths. Register again after moving Node or Hivanto. [Uninstall instructions in Chinese](../../host/README.md#原生对话)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Check for updates](updates.en.md)
