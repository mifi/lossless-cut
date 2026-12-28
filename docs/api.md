# HTTP API 🧪

LosslessCut can be controlled via a HTTP API, if it is being run with the command line option `--http-api`. **Note that the HTTP API is experimental and may change at any time.**

See also [CLI](cli.md).

## Enabling the API

To enable the API, run LosslessCut from the command line with this flag:

```bash
LosslessCut --http-api
```

## Security

The server listens on `127.0.0.1` only, so it cannot be reached from other computers. It has no authentication, so any program running on your computer can control LosslessCut while the API is enabled.

Requests coming from a web browser are rejected with `403`, because a web page you visit must not be able to control LosslessCut. This means requests must have a `Host` header of `localhost`/`127.0.0.1` (this prevents [DNS rebinding](https://en.wikipedia.org/wiki/DNS_rebinding)) and must not have an `Origin` header (which browsers always send, but command line tools don't).

## Action endpoint: `POST /api/action/:action`

Execute a keyboard shortcut `action`, similar to the `--keyboard-action` CLI option. This is different from the CLI in that most of the actions (but not all) will wait for the action to finish before responding to the HTTP request.

See [Available keyboard actions](cli.md#available-keyboard-actions).

### Example actions

Export the currently opened file:
```bash
curl -X POST http://localhost:8080/api/action/export
```

Seek to time:
```bash
curl -X POST http://localhost:8080/api/action/goToTimecodeDirect --json '{"time": "09:11"}'
```

Open one or more files:
```bash
curl -X POST http://localhost:8080/api/action/openFiles --json '["/path/to/file.mp4"]'
```

### Open, inspect and export a project

Use the same editor for a script and a person. Start with an empty editor and an
absolute path to a [project file](cli.md#actions-that-open-a-dialog-cannot-be-scripted).
These actions use the running app and require no keyboard shortcuts.

```bash
api=http://127.0.0.1:8080/api/action
project='{"projectPath":"/path/to/video-proj.llc"}'
curl --fail-with-body "$api/openProject" --json "$project"
curl --fail-with-body -X POST "$api/getProject"
curl --fail-with-body "$api/exportProject" --json "$project"
```

- `openProject` waits until the timeline is loaded and returns the same fields as
  `getProject`. Close any open media first to avoid replacing someone's work.
- `getProject` returns the media `filePath`, the explicit `projectPath` (when opened
  from a project), and the current `cutSegments` with times in seconds. An empty
  editor returns `{"cutSegments":[]}`. A person can adjust cuts before export.
- `exportProject` exports the **current timeline** using the editor's export settings
  without the options dialog. It requires the same project path, waits for export
  and returns `{"paths":[...]}` with the output paths. Check the overwrite setting
  first. Existing outputs can be replaced or skipped. Disable cleanup after export.

A busy editor, invalid project, different open project or failed export returns a
non-success HTTP status and an error. Inspect the editor before retrying.

### Batch example

Start LosslessCut with `--http-api` and an empty editor. With close confirmation
disabled, use `jq` to quote paths and stop on the first error.

```bash
set -e
api=http://127.0.0.1:8080/api/action
for file in /path/to/folder/with/projects/*.llc; do
    project=$(jq -nc --arg projectPath "$file" '{projectPath:$projectPath}')
    curl --fail-with-body "$api/openProject" --json "$project"
    curl --fail-with-body "$api/exportProject" --json "$project"
    curl --fail-with-body -X POST "$api/closeCurrentFile"
done
```

## Await event endpoint

This special endpoint allows you to wait for a certain event to occur in the app. The endpoint will hang and respond/return only when the event fires. Below are supported events.

### Event: `export-start`

Emitted when the export operation starts. The endpoint will return JSON `{ path: string }`.

### Event: `export-complete`

Emitted when the export operation completes (either success or failure). If successful, the endpoint will return JSON `{ paths: string[] }`.

#### Examples

Run a command after each file that has completed exporting:
```bash
while true; do
  echo 'Do something with exported file path:' $(curl -s -X POST http://localhost:8080/api/await-event/export-complete | jq -r '.paths[0]')
done
```
