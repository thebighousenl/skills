# User guide skill and preview mod

Reviewed: 2026-12-22

## Problem

A finished feature often has no documentation that its users can follow. Customers and client staff do not know the code, and text written by someone who does know it skips steps, uses internal terms and describes the feature instead of the task. Draft pages are also hard to judge in the terminal, because they appear as raw Markdown or have to be opened elsewhere.

## Solution

Two parts that work together but do not need each other:

- A user-invoked skill, `/user-guide <feature>`. It works out what a user can do with the feature, writes one short, very easy to read page per task, checks each page against the code and with a fresh reader, and refines it with the user. It then saves the pages where that project keeps its user guides.
- A mod, `preview`, that shows a Markdown file rendered in a pane beside the chat, so the user can read a draft as a reader would see it.

## User stories

1. As the user, I want to type `/user-guide <feature>`, so that I get end-user documentation for that feature.
2. As the user, I want to confirm the list of tasks before anything is written, so that no pages are written for the wrong things.
3. As a customer or client staff member, I want one page per task, titled with my goal, so that I find what I need quickly.
4. As a customer or client staff member, I want simple words, short sentences and one action per step, so that I can follow the page without knowing the product.
5. As a customer or client staff member, I want button and field names exactly as they are on screen, so that I can find them.
6. As a customer or client staff member, I want to see what should happen after a step, and what to do when an error appears, so that I do not get stuck.
7. As the user, I want steps that cannot be confirmed in the code reported to me, so that the guide never contains a guess.
8. As the user, I want a reader without prior knowledge to test each page, so that missing steps are found before a customer finds them.
9. As the user, I want the draft rendered in a pane beside the chat, so that I can judge it as a reader.
10. As the user, I want to say that a page is good or what to refine, as often as needed, so that the page ends up right.
11. As the user, I want the skill to remember per project where user guides go, so that I do not have to explain it each time.
12. As the user, I want an existing page updated and its changes shown to me, so that earlier work is not lost.
13. As the user, I want to ask for another language, so that I can write guides for users who do not read English.
14. As the user, I want the skill to work without the mod, so that a missing pane never blocks me.

## Decisions

### Skill

- Name `user-guide`. It starts in the in-progress bucket and is user-invoked. The in-progress README lists it, and the flows document gets it as an optional step after `/implement`. It also works on its own.
- The readers are customers and client staff. Developers and API users are not.
- English by default. Another language only when the user asks for it, for example `/user-guide <feature> in Dutch`. On-screen names stay exactly as the app shows them.
- Sources: the UI code, the translation files, the spec if there is one, and `GLOSSARY.md` if there is one.
- Without a feature, the skill proposes one from the current branch or the conversation and asks the user to confirm it. If neither gives one, it asks which feature.
- When on-screen names or messages are not in the code, for example because they come from a CMS, the skill asks the user for them. When the feature has no user-facing part at all, it says so and stops. It does not start the app.
- The skill lists the tasks it found and waits for the user to confirm or change the list before it writes.
- One Markdown page per task, in this order:
  - a title that names the user's goal, not the feature
  - one sentence on what this does and why the reader would want it
  - "Before you start", only if something is needed
  - numbered steps, one action each, with what the reader should see
  - "Something went wrong?", with the real error messages and the fix for each
- Writing style: simple words, short sentences, "you", one idea per sentence. No unexplained jargon. A comparison with everyday life only for a concept that is truly new. Simple, not childish: the reader is a smart adult who is new to the product.
- Every step, on-screen name and error message is checked against the code. What cannot be confirmed is listed for the user and is not presented as fact in the page.
- Fresh-reader test: a sub-agent gets only the page, not the code or the conversation, and reports where it would get stuck. The skill fixes those points before the user sees the page.
- Drafts are written to a temporary folder. Nothing enters the repo before the user approves it.
- The skill shows the draft with the preview tool. If that tool is not available, it gives the absolute path of the file.
- The skill then asks in the normal question dialog whether the page is good or needs refinement. A refinement changes the draft, shows it again and asks again.
- With several tasks, the user reviews the pages one at a time, in the order of the task list. Feedback on one page also applies to the pages after it.
- When a page for the task already exists at the destination, the skill uses it as the starting point, updates it, and shows the user what changed before it saves. It never overwrites a page silently.

### Destination

- The destination differs per project. It is stored in the `## User guides` section of that repo's `CLAUDE.local.md`.
- Without that section, the skill asks where the pages should go once they are approved, and offers to save the answer. It keeps `CLAUDE.local.md` out of git the way `/setup-tracker` does.
- With that section, the stored place is the default, and the skill only asks to confirm it.
- The first version supports a folder in the repo. The suggested folder is `docs/user`.
- Each file is named after its task, for example `reset-your-password.md`, directly in the destination folder. The skill creates no index page, but adds the new page to one that already exists.
- The skill saves the files and does not commit them.

### Mod

- Name `preview`. It lives with the other mods and loads the same way.
- It registers one read-only tool that takes the absolute path of a Markdown file, opens a pane and shows the file rendered. Calling the tool again replaces the content of the pane.
- The tool answers whether the pane is visible. An unrequested pane waits when the terminal is narrower than 144 columns. In that case the skill also gives the path.
- A file that is missing or cannot be read gives a clear error to the caller and leaves the pane as it was.
- The mod knows nothing about user guides, so other skills can use it.
- The pane has no buttons. The question dialog already collects the answer, and buttons would make the skill depend on the mod.

### Order

- The skill is built first and used on a real feature with the file path as preview. The mod follows. The quality of the writing is the main risk, and the pane does not change it.

## Testing

- Skill: the repo's skill checks and setup pass, and setup links the skill. Manual run on one real feature: confirm the tasks, refine one page at least once, and save it. Repeat in the same project to see that the destination is remembered and that an existing page is updated, not overwritten.
- Mod: automated tests through the mod test runner, at the level of the tool call and the drawn pane: a file is shown, a second call replaces it, and a missing file gives an error. The mod also passes validation, and the existing mods test script covers it.
- Manual check of the mod: the pane stays readable while the question dialog is open, and a long page can be read to the end.

## Out of scope

- Screenshots, and markers for where one would help.
- Publishing to Confluence or any other place outside the repo.
- Detecting that a guide is out of date after a code change.
- Developer or API documentation.
- Starting the app to read its screens.
- Creating an index page.
- Editing the page inside the pane.
- Use of the preview mod by other skills.
