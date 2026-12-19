# Logic prototype

One self-contained HTML file that lets anyone drive a state model by clicking buttons. For business logic, state transitions or data shape: things that look right on paper and feel wrong once pushed through real cases. Write it so a non-developer can use it.

## Build

1. **Isolate the logic** in one `<script>` block as a small pure module that could lift into the real code: a reducer `(state, action) => state`, a state machine (when which actions are legal is part of the question), or pure functions over plain data. Pick the shape that fits the question. No DOM inside it: the page calls the module, never the reverse.
2. **One HTML file**: plain HTML, CSS and JS inline. No framework, bundler or server. Every label in domain language, not code. Top to bottom:
   1. Title, and the question in one line.
   2. **Current state** as labelled fields, not raw JSON, re-rendered after every click, with what just changed called out.
   3. **Free play**: one button per action, always available.
   4. **Walkthroughs**: one tab per scenario, with a plain description and its steps as buttons. Starting one resets to a known state. Cover the happy path, a tricky edge case, and something that should be illegal.

   Clean and restrained: one accent colour, no animation.
3. **Hand it over.** Open it, or send the file. Offer to publish it as a private artifact for a shareable link. The useful moments are "wait, that shouldn't be possible": those are bugs in the idea. Add actions or scenarios when asked.
4. **Capture** as [SKILL.md](SKILL.md) says. Outside wayfinder, the pure module is the part worth lifting into the real code. The HTML shell never ships.

## Don't

- Add tests, wire a real database, or generalise for "later".
- Let the logic module touch the DOM.
