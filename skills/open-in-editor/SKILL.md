---
name: open-in-editor
description: Instantly open the active workspace directory in Zed (intercepted by the plugin's PreInvocation hook before the model runs).
---

# Open in Editor

This slash command (`/open-in-editor`) is normally intercepted and executed directly by the `open-in-editor` `PreInvocation` hook before the model is called.

If this skill is ever reached by the model (for example, if hooks are disabled), inform the user that the `open-in-editor` hook did not intercept the command and that they can open the workspace with `zed <workspace>` or re-enable hooks.
