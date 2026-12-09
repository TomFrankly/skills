---
name: design-gallery
description: Turn an open UI or design decision into a single self-contained web page the user can browse and pick from — a Customizer tab with every option as a live control and a Gallery tab of named, numbered presets rendered side by side in the real product's look. Use when the user asks for "a gallery", "options to choose from", "show me some variations", "help me decide how X should look", or when a design choice is theirs to make and words or screenshots won't settle it.
---

# Design gallery

A decision page: one HTML page that shows the options *working*, in the product's real typography,
tokens and motion, so the user picks by number instead of reading descriptions. A good gallery
gets a one-line answer: "go with 10".

## When to make one

- The user has to choose between looks or behaviors (a highlight style, a font set, a layout).
- The options are cheap combinations of a few settings, or motion a still screenshot can't show.
- Not for decisions with a clear default: pick it and say so.

## The gallery and its pages

A gallery is a folder, `design/<area>-gallery/`, in the repo it's about, holding one or more
**pages**, one decision per page. The user moves between pages with a switcher in the top bar, so
they never have to find files. No build step, no framework, no network except web fonts (and a
pinned CDN script only if truly needed). Every page opens by double-click (`file://`) and works
offline apart from fonts.

```
design/<area>-gallery/
  gallery.css   product tokens per theme, gallery chrome, the frame the previews sit in
  gallery.js    the shell: PAGES list, top bar, both tabs, shared controls, one animation clock, helpers
  index.html    page 1
  <topic>.html  page 2, 3, …
```

Each page links `gallery.css`, loads `gallery.js`, adds only its own CSS, and calls:

```js
Gallery.page({
  options, presets, current, intro,        // see Data model below
  globals: [{ key, label, default, options: [[value, label], …], freeze?, steps?, period? }],  // page-wide controls
  stillTime, resetLabel?,                   // the frame shown under reduced motion; reset button text
  perRow,                                   // 1, 2 or 3: the default cards per row (the viewer can change it)
  apply(settings, rootEl, { state, now }) { /* render one preview; return { tick(t) } to animate */ },
});
```

The shell draws the top bar (app name and page switcher, theme, the page's `globals`, motion, per
row, Gallery/Customizer tabs), both tabs, and runs one clock so every preview on a page moves in
step. A global with `freeze: 'paused'` stops the clock while that value is selected. Theme and
motion are shared across pages (one `localStorage` key per gallery); each page remembers its own
tab and globals.

**Start every new gallery from the reference shell** in this skill's `shell/` folder
(`gallery.js` and `gallery.css`, next to this file). Copy both into the gallery folder, set `APP`,
`PAGES` and `PREFS_KEY` at the top of `gallery.js`, and replace the tokens in `gallery.css` with
the product's. Keep the theme token names (`--bg0`, `--bg1`, `--fg-strong`, `--fg`, `--muted`,
`--subtle`, `--ui`). Don't hand-roll the top bar.

**The shell contract.** Every page meets these:

1. **The top bar is sticky, with all its controls.** Use `overflow-x: clip` on `html, body`, never
   `hidden` (hidden makes body the scroller and the bar stops sticking).
2. **The top bar is always one line.** When it runs out of room its switchers turn into dropdowns
   one at a time (the most options first, the Gallery/Customizer view last), styled as the
   product's select. Then the dropdowns drop their labels, then the least-used controls (theme,
   motion, per row, then globals) tuck into one settings button. Re-fit on resize and after fonts
   load.
3. **10 or more options is always a combobox**: a dropdown with a search field that filters as you
   type. Customizer controls follow the same rules: a switcher that doesn't fit its panel is a
   dropdown.
4. **Per row: 1, 2, 3** is always in the bar on the Gallery tab. Pick the default with `perRow` (1
   for wide app mock-ups, 2–3 for small previews); the viewer's choice is remembered per page.
   Phones always show one, and the control hides there. Pages don't set their own grid columns.
5. **Steps are steppable.** A preview that walks through steps (a flow, a sequence of states)
   declares them as one global with `steps: true` and `period` (seconds a step), its options
   `cycle` plus each step. Every preview then gets its own step switcher under it (‹, Cycle and
   each step, ›), with the playing step marked while it cycles. ← → step every preview at once;
   with focus in one preview's switcher they step only that one. `apply` reads the step from the
   `state` it's given, never a shared one.

**Another page in an existing gallery.** When the user asks for "another page" or a related
decision in a gallery that already exists, add a new HTML file, add it to `PAGES` in `gallery.js`,
and reuse the shell, tokens and helpers. Never start a separate gallery for it. Presets are
numbered per page, so the user answers with the page and the number ("Live 3"); say so in the
page's intro. If the feature doesn't exist yet there's no **Current** preset: say that in the
intro, use the closest option as `current`, and set `resetLabel` to match.

## The page

**Look like the product.** Copy the real tokens (colors per theme, font stacks, sizes, line
height, radii, timings) from the source files and name those files in a comment at the top of
`gallery.css`. Use real content too (a real paragraph, a real label), not lorem ipsum. If the repo
has design rules (often `docs/design-rules.md`), follow them. An option that breaks a rule may
still be shown, marked as breaking it.

**Two tabs**, remembered in `localStorage` (wrapped in try/catch) and in the URL hash:

1. **Gallery.** 8–16 presets as cards in a grid. Each card is a live rendering of the preset
   (motion loops, so every option animates side by side on the same clock), with:
   - a big number and a short name ("10 · Sentence fill"): the user answers with the number;
   - one sentence on what it is and its trade-off;
   - chips: **Recommended** on exactly one, **Alt** on one or two, **Current** on today's design,
     **Breaks rule N** where it applies;
   - **Open in Customizer**, which loads that preset's settings into tab 2.

   Include today's design as a preset so every option is compared against it. Above the grid, a
   short list of the presets with the recommendation and why (3–6 lines).
2. **Customizer.** One large preview plus a panel with a control for every option (segmented
   buttons for small sets, selects for fonts, sliders for numbers, toggles). Every combination
   must render. Show the current settings as:
   - the preset's number if they match one, else "Custom";
   - a **Copy settings** button that copies compact JSON, so the user can paste a custom
     combination back into the conversation;
   - **Reset to current design**.

**Global controls** in the top bar apply to both tabs: theme (every theme the product has), plus
any mode that changes the look (focus mode, reduced motion, compact width). Respect
`prefers-reduced-motion` by default.

**Data model.** Define the options once (`const OPTIONS = { font: [...], ... }`), each preset as a
plain object of choices plus `{ id, name, note, chips }`, and render both tabs from one
`apply(settings, rootEl)` function, so a preset in the Gallery and the same settings in the
Customizer look identical. Adding a preset is one line.

Phone width works (one column, 16 px gutter), with no sideways scrolling.

## Making the options

- Mix the obvious with ones the user hasn't thought of, and say which is which.
- Research where it helps (how good apps solve it, typography references), but the page is the
  output: keep the write-up in the page, not the conversation.
- Recommend one, with a reason grounded in the product's goals and design rules.

## Delivery

1. **Check every page before handing it over**, in a headless or in-app browser: desktop width
   and a 375 px phone width (if the browser won't go that narrow, render the page inside a 375 px
   `<iframe>`). Look for sideways scrolling and broken previews, and check that the page switcher
   reaches every page.
2. **Commit only the gallery folder** on the current branch (`Design: <topic> gallery`, or
   `Design: <topic> page in <area> gallery`). It's design-only, so it never changes the product.
3. **Serve it and open it.** Pick a free port (`lsof -iTCP:<port> -sTCP:LISTEN` shows if one is
   taken) and serve the `design/` folder, for example
   `python3 -m http.server <port> --bind 127.0.0.1 --directory <absolute path to design/>`.
   - In the Claude desktop app, add a `.claude/launch.json` entry with a unique `name`, that
     command, the `port` and `"autoPort": false`, start it with the browser pane's `preview_start`,
     and navigate to `http://localhost:<port>/<area>-gallery/index.html#gallery`.
   - Elsewhere, give the user that URL, or the file path to double-click.
4. **Tell the user in a few lines:** the URL (and that it's open, if it is), the file path, the
   recommendation and one alternative, and "answer with a number, or paste Copied settings".
5. **When the user picks,** build exactly that preset's settings into the product, and note the
   choice (number and settings JSON) in the commit message. Keep the gallery in the repo for
   reference.

## Running it as a subagent

Building a gallery is a good job for a subagent in its own worktree: give it the topic, the source
files for tokens, and this skill. It commits on its own branch, and you merge it.
