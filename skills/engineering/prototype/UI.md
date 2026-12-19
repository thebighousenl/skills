# UI prototype

Three to five structurally different variants on one route, switched from a floating bar. I flip between them, pick one or combine parts, and the rest goes.

## Where

- **On an existing page** (default): render the variants on the real route, gated by `?variant=`. Keep the page's data fetching, params and auth; only the rendered subtree changes. Something new that would live inside a page (a section, a card, a step) still goes here. Variants judged inside the real app, with real data and density, show problems an empty page hides.
- **A new route** (last resort): only when there is truly no page to host it. Follow the project's routing convention, with `prototype` in the path.

## Build

1. **Plan in one line** at the top of the file, e.g. "Three variants of the settings page, via `?variant=`, on `/settings`." Default to 3, never more than 5.
2. **Variants must differ in structure**: layout, information hierarchy, primary action. Not colour or copy. Use the project's component library and styling. Export each as `VariantA`, `VariantB`, ... with an optional name. If two come out alike, redo one with an explicit "not a card grid" constraint. A shared header is fine; a shared layout defeats the point.
3. **Switcher**: one component, where the project keeps shared UI. Read the variant from the search param (default `A`), render it, and mount a bar fixed at the bottom centre:
   - Previous and next arrows that wrap, and a label such as `B (Sidebar layout)`.
   - Arrows update the URL through the framework's router, so a variant survives reload and can be shared.
   - The `←` and `→` keys cycle too, except while an `input`, `textarea` or `[contenteditable]` has focus.
   - It looks clearly not part of the design, such as a high-contrast pill.
   - Hidden in production builds (`process.env.NODE_ENV !== 'production'` or the project's equivalent).
4. **No real mutations.** Point any mutation at a stub.
5. **Hand it over**: give the URL and the variant keys. Feedback like "the header from B with the sidebar from C" is the real design.
6. **Capture** as [SKILL.md](SKILL.md) says. All variants and the switcher go to the prototype branch. Outside wayfinder, rebuild the winner properly in the real page or route: prototype code was written without tests or error handling.
