---
name: user-guide
description: "Write very easy to read end-user documentation for a feature: one short page per task."
disable-model-invocation: true
---

# User guide

Input: a feature, and optionally a language (`/user-guide password reset in Dutch`). The default language is English.

The readers are customers and client staff. They never see the code, and they are new to the product.

## 1. Pick the feature

Without a feature, propose one from the current branch or the conversation, and wait for a yes. If neither gives one, ask.

Read what the user meets: the UI code, the translation files, the spec if there is one, and `GLOSSARY.md` if it exists. Do not start the app.

- No user-facing part at all: say so and stop.
- On-screen names or messages that are not in the code (they come from a CMS, for example): ask the user for them.

## 2. Confirm the tasks

List what a user can do with the feature, each as a goal ("Reset your password"). Wait until the user confirms or changes the list. Write nothing before that.

Read the `## User guides` section of `CLAUDE.local.md` at the repo root. If it names a folder, look there for a page on each task. An existing page is the starting point for the new one.

## 3. Write, one task at a time

Do steps 3 and 4 for one page, then go to the next, in the order of the list. Feedback on a page also applies to the pages after it.

Write the page to a temporary folder outside the repo, named after its task: `reset-your-password.md`.

<template>

# <The user's goal>

<One sentence: what this does, and why you would want it.>

## Before you start

<Only if something is needed. Otherwise leave this section out.>

## Steps

1. <One action.> <What you see now.>

## Something went wrong?

**<The exact error message>**: <how to fix it.>

</template>

Style:

- Simple words, short sentences, one idea per sentence. Say "you".
- No jargon without an explanation. Compare with everyday life only when a concept is truly new.
- Simple, not childish: the reader is a smart adult.
- On-screen names exactly as the app shows them, in bold, whatever the language of the page.

Then check the page:

1. **Against the code.** Check every step, on-screen name and error message. Take out what you cannot confirm, and keep it for the user in step 4. Never guess.
2. **With a fresh reader.** Start a new sub-agent, not a fork. Give it only the text of the page, and tell it to use no tools: "You are new to this product. Follow this page. Where do you get stuck, what is unclear, which word do you not know?" Fix what it finds, and check any new fact against the code.

## 4. Review with the user

1. Show the page with the `mcp__preview__show` tool, with the absolute path. Load it with ToolSearch if needed. If the tool is missing, fails, or says the pane is not visible, give the absolute path instead.
2. List what you could not confirm. For a page that already existed, also say what changed.
3. Ask with AskUserQuestion: is the page good, or what should be refined?
4. To refine: change the draft, check the changed facts against the code, show it and ask again. Repeat until it is good.

## 5. Save

When all pages are good:

1. Settle the folder in this repo. With a `## User guides` section, confirm the folder it names. Without one, ask, and recommend `docs/user`. Offer to save the answer in `CLAUDE.local.md`:

   ```markdown
   ## User guides

   Read by /user-guide. Change it here.

   Folder: docs/user
   ```

   If `git check-ignore -q CLAUDE.local.md` says the file is not ignored, append it to `.git/info/exclude`. Never edit the team's `.gitignore` for this.
2. Never overwrite a page silently. If the folder holds a page on the same task that you did not start from, merge the two, repeat both checks of step 3 on the result, show what changes, and ask again before you save.
3. Copy the pages into the folder. If it already has an index page, add the new pages to it. Do not create an index.
4. Do not commit. Report the absolute paths, and anything still unconfirmed.
