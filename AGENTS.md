# Git identity

The owner requires every new commit and publication to use the GitHub account
`yehosuah`. Verify the authenticated account before publishing and verify both
Git author and committer before committing. Do not commit under another account.

Use the account's GitHub noreply address:
`99378735+yehosuah@users.noreply.github.com`. Keep this configuration local to
this repository. Do not rewrite existing commit history to change attribution.

# SateliPort

- El [workflow de Codex y el piloto](docs/workflow-codex.md) define el orden de trabajo y qué evidencia acepta cada fase.
- Conservar por separado la hora de observación y las horas declaradas o efectivas. La desaparición de una fila, la falta de señal y la falta de imagen dejan un estado desconocido.
- Conservar la procedencia de fuentes y recortes. Mantener datos vivos, exportaciones de terceros y credenciales en el volumen local. Los ejemplos versionados para pruebas son sintéticos.
- Verificar cambios con `uv run --no-sync pytest -q`, `uv run --no-sync ruff check src tests scripts` y los comandos afectados. Revisar contra la base y tramitar cambios por PR en SateliPort.
