[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Check for updates

> **Upgrading from v2.3.1 or earlier?** Wait for tasks to finish, close your clients and install Hivantoji from the [new release](https://github.com/Peacefuldoge/hivantoji/releases/tag/v2.4.0). The old updater cannot follow the repository redirect. Keep your old data directory. The new default is `~/.hivantoji`. To reuse existing spaces, set `HIVANTOJI_HOME` to the absolute path of your previous data directory before setup. Restart your clients and verify the new MCP connection before removing the old entry.

[简体中文](updates.md) · **English**

Open **版本与更新** (Version and updates) under Settings in Project Workspace to check GitHub releases and toggle automatic updates. Alternatively, run these commands individually in the installation directory.

```powershell
node bin/hivantoji.mjs check-update      # Check only
node bin/hivantoji.mjs update            # Check and install now
node bin/hivantoji.mjs update --auto on  # Enable automatic updates
node bin/hivantoji.mjs update --auto off # Disable automatic updates
```

All four accept `--json`. After `npm link`, use shorter commands such as `hivantoji check-update`. Automatic updates default to off. The setting in `~/.hivantoji/update.json` applies only to the installation where it was enabled.

## What happens during an update

1. **Check.** When enabled, the registered MCP server checks the latest stable GitHub release in the background at startup. Some clients start MCP on first tool use. Clients sharing an installation reuse results for 60 seconds. Connected sessions check daily. `start`, `chat`, and a real `init` can trigger a due check. A dry run skips upgrades.
2. **Wait for idle.** Idle current MCP servers allow installation. Active tasks, pending Bridge reviews, Project Workspace, and older processes can keep it busy. Work continues during the roughly 30-second wait before retry. Interrupted checks retry automatically. Network and installation failures retry after about ten minutes.
3. **Install.** Hivantoji needs an official Git clone, a clean `main` that can fast-forward, and access to GitHub and npm. It verifies the tag and commit, stages locked dependencies in a temporary folder with installation scripts disabled, then rechecks activity, settings, and repository state. Local edits, history, and worktrees are preserved.
4. **Refresh.** Saved clients and permissions determine MCP registration, the Codex skill, and DeepSeek plugin links. Failed registrations retry separately. You can run `node bin/hivantoji.mjs init` manually. Visible sidebars reload at the same URL. Reopen cached MCP cards or fully restart clients to clear stale tool definitions, plugin code, and processes.

The workbench header shows the installed version, check result, and automatic update setting. Inspect `update.current`, `update.latest`, `update.auto`, and `update.label` through `swarm_status`. Only Hivantoji is updated.

<details>
<summary>Desktop status bar and three-client verification for v1.3.2</summary>

![DeepSeek sidebar with automatic updates enabled](../hivantoji-v132-updates.png)

This redacted replay of DeepSeek batch `cf56e8ff` shows a newer local version because the latest published release was still v1.3.1. [Test report in Chinese](../validation-v1.3.2.md)

</details>

---

[Back to feature guides](../../README.en.md#feature-guides) · [Usage limits and verification](verification.en.md)
