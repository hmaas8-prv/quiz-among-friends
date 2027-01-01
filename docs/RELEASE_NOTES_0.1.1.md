# v0.1.1 Security Patch

Refer to [GitHub Releases](https://github.com/hmaas8-prv/quiz-among-friends/releases) to confirm whether v0.1.1 is available for download.

- Host login now uses Node.js scrypt with a fresh salt for password verification. Each server instance runs at most one password verification at a time; a simultaneous login can be rejected and retried once the current verification completes.
- The quiz remains local-only. There are no new runtime dependencies or changes to quiz data storage, player sessions, or gameplay.

For a new event, use the [local operation guide](LOCAL_OPERATION.md) and a fresh game database. Run the application only on a trusted local network: this patch does not change the local HTTP transport.
