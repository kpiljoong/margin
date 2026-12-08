# Margin

A lightweight, local-first Markdown notes app where **the text is yours and the margin is the agent's**: an AI agent marks up your notes like an editor, and the text changes only when you accept a mark.

![The red pen: an agent is asked to proofread a note; its marks come back on the note with the reasons in the margin; two are accepted, one rejected, and only those two change the note](docs/images/redpen.gif)

- **Plain files.** Your notes are ordinary `.md` files in any folder — no database, no account, no sync.
- **Delegate, then review.** Ask an agent (Claude Code, Codex, or any CLI) to do something with your notes. It works on a copy; you see its changes marked on the note with a red pen (or as a diff) and apply only the marks you accept.
- **Private by default.** Nothing leaves your machine unless you run an agent (or turn on update checks), and notes marked `private: true` are never shared.
- **Fast editor.** Split preview, Mermaid diagrams (in notes or as `.mmd` files, copyable as images), themes, wiki links, backlinks, search, local git, line numbers if you want them.
- **Diagrams you type, or draw.** A plain ```flow notation drawn as you write, on a canvas beside the editor that follows your cursor, links boxes of the same name, walks a flow with the keys and presents the note full screen, a heading a slide ([notation](docs/FLOW.md)). Draw on it too — add boxes, drag arrows, colour, delete — and each change is written into the text. Paste a screenshot and mark it up (pen, arrow, box, words): the marks are lines of text under it.
- **Boards, for a meeting.** Quick drawings: type or double-click to put a box down, drag its dot to join it to another, Tab for the next one. Write a list (`-` for the steps under, `A -> B` for arrows) and it is drawn as a diagram, or hand Claude a photo of a whiteboard. Present a board a box at a time along its arrows, embed it in a note with `![[plan.board.canvas]]`, copy it as an image. While you talk it through, the meeting pen draws over it (a laser that fades, a pen, a highlighter); none of it is saved, and X clears it all. A board is a JSON Canvas file, so Obsidian opens it too ([guide](docs/GUIDE.md#boards-quick-drawings)).
- **Drawings.** Open and edit `.excalidraw` files, and embed them in notes with `![[sketch.excalidraw]]`. The Excalidraw editor ships inside the app, runs fully offline and is sandboxed away from your notes. Present a drawing full screen, a frame a page; a drawing in a presented note steps through its frames too.
- **Meetings.** Tag lines as you write (`#decision`, `#question`, `#risk`, a `- [ ]` to-do) and a rail beside the note fills its lanes, with a clock for each agenda item. Wrap up asks the agent for a wrap-up and the next meeting's note; the decision wall puts the meeting on one screen, cards you drag between owners. All of it stays plain Markdown ([guide](docs/GUIDE.md#meetings-the-rail-the-wrap-up-the-decision-wall-and-in-space-experimental)).
- **Keyboard first.** A command palette, a leader key (⌥X) with menus for everything, your own tasks as commands (`RECIPES.md`), and macros. Emacs keys if you like them: M-x runs a command by name and C-c is the leader, as in Emacs and VS Code.
- **Labs.** Experiments you turn on in Settings › Labs, such as Knowledge: an agent keeps a wiki of your notes by an ontology you write (`ONTOLOGY.md`), and never changes the notes themselves.
- **Room to write.** In a narrow pane (Split with the preview) the agent's margin folds into marks at the line ends, so the text keeps its width. Notes from outside the workspace open in a tab of their own, and any file opens from Finder, the Dock or a drop: a board, a drawing, a picture or a note in its workspace.

| Type a flow, see it drawn beside the text | Present it one step at a time |
| --- | --- |
| ![A flow block in a note and its picture on the canvas](docs/images/canvas.png) | ![Presenting a flow: the step, where it came from and the branches](docs/images/present.png) |

![A board: boxes and arrows in a group, a sticky note, and the meeting pen's marks over it: a circle, a highlight, a fading laser](docs/images/board.png)

## Download

Get the latest build from [Releases](../../releases): macOS (`.dmg`, Apple silicon or Intel), Windows (`.zip`), Linux (`.AppImage`). After that, **Check for Updates…** keeps the app current: updates are signed, and the app checks the signature before it runs them.

The builds are not signed with an Apple or Microsoft certificate, so the first launch needs one extra step:

- **macOS**: drag Margin to Applications and open it. If macOS says it can't be opened, go to **System Settings › Privacy & Security** and click **Open Anyway**. If it says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Margin.app` once.
- **Windows**: unzip and run `Margin.exe`. If SmartScreen appears, click **More info › Run anyway**. A workspace on a network drive works too: agent runs are staged on this computer's own disk (`%LOCALAPPDATA%\Margin\runs`).
- **Linux**: `chmod +x Margin-*.AppImage`, then run it.

## Run from source

```bash
npm install
npm start        # desktop app
npm run demo     # browser mode with sample notes and an offline demo agent
```

Requires Node.js 18+. To use a real agent, install and sign in to the [Claude Code](https://docs.anthropic.com/en/docs/claude-code) or [Codex](https://github.com/openai/codex) CLI, then add it under **Agent › Manage Agents…**.

More: [user guide](docs/GUIDE.md) · [flow notation](docs/FLOW.md) · [product notes](docs/PRODUCT.md) · [contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE)
