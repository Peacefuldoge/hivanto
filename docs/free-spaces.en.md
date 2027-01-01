# Free workspaces and project handoff

[简体中文](free-spaces.md) · [Home](../README.en.md)

## Storage and file access

Windows Home and the Hub project creation panel let you choose an existing parent folder for future free workspaces. Existing folders stay in place. Run `node bin/hivantoji.mjs space location` to see the current location. The default is `~/.hivantoji/spaces` unless HIVANTOJI_HOME is set.

Select a shared input and edit its read permissions to move the workspace copy into managed storage. Its old shared path stops working. In Hub file management, select a file and change its projects. Each newly selected project includes current and future conversations. Existing restrictions on retained projects stay in place. Within a project you can only change its chat permissions. Clearing them keeps the project reference. Removing the project requires reassignment from the Hub to restore access.

The upload limit is 100 MiB per file. Hub follow-ups support up to eight file requests per turn, with up to four 6,000-character ranges per request. The model must follow the request protocol. Scanned PDFs need OCR first. Windows can extract image text locally. Local vision models can also receive the original image.

## Start a discussion

Choose **New workspace** on Windows home to create a managed directory. Choose **Open folder** to authorize an existing directory or **Import Git repo** for a repository with a commit. All three support conversations, files and Watch. A repository with a commit also supports coding, worktrees and delivery review.

From the Hivantoji installation directory, run the following commands to create a workspace and list your spaces.

```powershell
node bin/hivantoji.mjs space create "Study design"
node bin/hivantoji.mjs space list
```

In a connected client, ask “$hivantoji, use a free workspace for this discussion.” Each verified native chat has its own active free workspace. If the client cannot verify the chat, Hivantoji starts with an empty temporary space. Access still depends on client permissions and the host sandbox.

## Keep related runs together

Use **New collaboration** to start a workspace conversation. Pick an existing workspace conversation for a follow-up. Grouping runs keeps their history together without sending old messages to the model. Native client chats remain separate.

![Two conversations and five runs in a managed workspace](space-overview-24-en.png)

## Move selected work into a project

Open **Files and workspace**. Add inputs, preview text, publish a member’s draft and check the outputs you want to keep. Adding input files does not automatically send them to a model.

![Selecting plan.md for import into ResearchHub](free-space-24-en.png)

- **Existing project** — Choose an authorized destination and confirm **Import outputs**. Hivantoji copies the selection to a new `Hivantoji-<id>` subfolder. It preserves the originals and leaves staging and commits to you.
- **New project** — Select the free workspace on Windows home, choose the option to create a project from it and select files and a new directory. Git initialization and the first commit each require confirmation.
- **Future runs** — Follow the client, pin the free workspace or link an authorized project. Codex can follow verified workspace changes. Antigravity and DeepSeek support manual links. Changing the link leaves current runs in their original directories. Files move only when you select them for import or export.

Hivantoji stores managed workspaces under `~/.hivantoji/spaces` and collaboration files for linked folders and repositories under `~/.hivantoji/artifacts`. Archiving preserves files and project access. Use **Remove access** to revoke a project grant. See the [installation guide](features/install.en.md) for setup.
