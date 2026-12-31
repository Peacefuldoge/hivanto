[Hivantoji home](../../README.en.md) / [Feature guides](../../README.en.md#feature-guides)

# Usage limits and verification

[简体中文](verification.md) · **English**

Live development consumes model quota and sends relevant authorized code to the selected providers. Git worktrees separate file changes. Build scripts can still exercise system permissions. Run generated tests only in trusted projects and isolated environments. Keep local panel URLs private because they carry temporary access credentials.

## Run the checks

Install the full development dependencies first. Set the Chrome executable path to match your system.

```powershell
npm.cmd test
python -B -m unittest discover -s tests -p 'test_*.py'
$env:CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:ui
node bridge/scripts/check-ui.js
```

To enable the optional Bridge checks that require real Python and Rust toolchains, set `$env:SWARM_TEST_LANGUAGES = '1'` before running the tests.

## Live verification

- [v2.1.0 Three-provider discussion and physical phone pairing](../v2.1.md#live-en)

## Verification reports in Chinese

- [v1.10.0 Project Workspace](../validation-v1.10.md)

- [v1.8.0 Conversations and batch inheritance](../validation-v1.8.md)
- [v1.7.0 Resource accounting](../validation-v1.7.md)
- [v1.6.1 Automatic assessment and child agents](../validation-v1.6.1.md)
- [v1.6.0 Live handoffs](../validation-v1.6.md)
- [v1.5.0 Delivery acceptance and recovery](../validation-v1.5.md)
- [v1.3 Replanning and worktrees](../validation-v1.3.md)
- [v1.2 Native event tracking and updates](../validation-v1.2.md)
- [v1.1 Desktop integration](../validation-v1.1.md)
- [v1.0 Installation and worktrees](../validation-v1.0.md)

---

[Back to feature guides](../../README.en.md#feature-guides) · [Install Hivantoji](install.en.md)
