# Continuous repository explorers

Use one spatial map to explain a directory or repository. Large outlines contain folders, smaller outlines contain actual files, and the smallest boxes are declared methods, constructors or functions. Zoom changes the amount of detail while the ownership geometry stays fixed. This local extension has its own source-index and browser checks; it is not a native Architecture `finalize` artifact.

## Establish complete coverage

1. Freeze repository identity and revision using [Repository authoring](repository-authoring.md). Preserve dirty files and state whether the graph describes committed or working-tree bytes. Source links must match the indexed snapshot.
2. Inventory every tracked path in the requested scope. Classify production code, local library patches, SDK samples, tests/stubs, tools, configuration, documentation and resources. Keep each file reachable in search and the ownership tree. Report excluded untracked/generated paths explicitly.
3. Parse declarations with the language's syntax tree. Index all declared methods, constructors, nested functions and classes; retain defining file, owner, signature, source range and documentation. File details should also expose declared fields and inheritance. Record unsupported languages as file-only coverage; never describe them as method-complete.
4. Extract call sites separately from declarations. Resolve a link only to a defensible local declaration. Preserve unresolved/external calls in the inspector rather than removing them. Distinguish static call candidates, method references, imports, callbacks and narrated runtime sequences. Runtime code must never resolve to same-named test stubs. Ambiguous overloads and dynamic dispatch remain qualified.
5. Preserve exact folder and file names, including case and extensions, as titles everywhere: canvas, breadcrumbs, search, lists and source details. Descriptive area labels such as "Intake and feed" are subtitles, never replacement names. Add source-backed summaries for the major areas and guided flows for entry, normal operation, important branches, asynchronous work and shutdown. A parser supplies structure; inspected control flow explains behavior. Record the source file, symbol and evidence line for each narrated step. Mark offline handoffs and callbacks explicitly.

Coverage is measured against the inventory, not a target node count. A few representative methods are a scoped example; a comprehensive project map includes every supported declaration and makes its remaining gaps visible.

## Build the Java/Python explorer

The included builder uses the installed JDK compiler parser for Java and Python's standard AST. It reads a pinned Git snapshot, does not execute project code, and writes a standalone HTML, editable `.index.json`, and `.index-check.json`. Requires Python 3.12+; JDK 17+ is needed only when the snapshot contains Java files. Other languages remain file-only until an appropriate parser is added; do not infer their call graphs with name matching alone.

Author optional notes in this shape, using the actual revision and source evidence:

```json
{
  "revision": "<40-character revision>",
  "areas": [{"path": "src/orders", "label": "Order handling", "summary": "Source-backed responsibility."}],
  "flows": [{"name": "Submit an order", "steps": [{"path": "src/orders/Handler.java", "symbol": "submit", "line": 24, "note": "Observed operation and its condition."}]}],
  "limitations": ["Any source-specific limitations."]
}
```

```bash
python3 <installed-path>/scripts/build-repository-explorer.py <repo> <explorer.html> --revision <revision> --notes <notes.json>
python3 <installed-path>/scripts/test-repository-index.py
node <installed-path>/scripts/test-method-layout.mjs <explorer.index.json>
node <installed-path>/scripts/test-explorer-layout.mjs
node <installed-path>/scripts/test-edge-direction.mjs
node <installed-path>/scripts/test-explorer-visibility.mjs
node <installed-path>/scripts/test-explorer-labels.mjs
node <installed-path>/scripts/check-repository-explorer.mjs <explorer.html> <evidence-directory>
```

Each area's `path` identifies the real folder or file; its `label` supplies a descriptive subtitle. The builder keeps the original basename as the title.

The source index records candidate calls and explicit imports between tracked modules. Java call candidates use declared receiver types, names and arity. Python call candidates use same-file lexical names. Imports represent dependencies. Cite the caller or importing file and expose unresolved sites in Coverage at every viewport size.

For a deliberately small set of curated native diagrams, the older [curated explorer](curated-code-explorers.md) remains available. Use it only when discrete diagram switching is appropriate. A request for natural scrolling or continuous scale transitions uses the single canvas above.

## Interaction contract

- The canvas occupies the available viewport and owns wheel/pinch input. Its page stays stationary. Inspector text may scroll independently.
- Wheel deltas change scale continuously around the pointer; pinch also preserves its center. Dragging pans. A gesture's speed must not accidentally jump entire abstraction levels.
- Files occupy consistent slots inside a folder regardless of the size of their method inventories. Reveal detail when there is room to read it and fade out coarse labels before the next scale’s labels appear. At file scale, restore enough height for method cards and section headings. Keep the file title and full width in view, with room to pan down longer files.
- Treat spacing and hierarchy as renderer defaults, not per-project patches: give the canvas an outer margin, reserve a header band in each owner, use generous proportional folder gutters, and inset method groups from file borders. Keep canvas labels readable before revealing secondary metadata. On narrow screens, dock source details below the map; preserve full map width, independent scrolling, and room for map controls. Keep breadcrumbs readable and scroll the current location into view. Quiet unrelated cross-file connections when inspecting a file; retain every relationship and emphasize selected-method neighbors.
- Carry the original Archify visual hierarchy into the continuous map. Use a subtle dot canvas, light folder outlines, tinted file regions, and stronger method cards. Reserve the brightest outline for selection and its directed connections. Keep toolbar controls grouped and source signatures expandable. Allow two lines for long method labels at readable scales. Full names remain available through search and source details.
- At overview scale, show a bounded set of folder cards sized for reading. Give source folders priority and make every tracked path reachable through Browse and search. Distinguish code, tests, tools, and docs with the same roles in light and dark themes. Use text and borders to reinforce color. Reveal the detailed ownership map while zooming in.
- Click a folder, file, or method to center its direct connections. Click any neighbor to center it in turn. Folder views group links that cross their boundary by neighboring folders and files. File views group cross-file links by file. Method views show links to individual symbols, including recursive calls. Each neighbor appears once and can have arrows in both directions.
- Keep the selected block centered. Arrange its direct neighbors by the dependencies between them. Read chains left to right on wide screens and top to bottom on narrow screens. Peers can share a row, and cycles stay on one level. Use the original labels and include a block’s purpose when the index provides one.
- In Connections, bundle indexed links that have the same endpoints and direction into one arrow. Hover shows each link type and its count. Dependency paths skips arrows with an alternate path through the displayed blocks. Use All links to see those direct arrows too, or Selected only for arrows touching the current block. Details lists its direct neighbors and their direction. Back to map restores the previous position, and Show in map locates the current block in the ownership hierarchy.
- Zoom in on the selected block to reveal its immediate subfolders and files, or its methods if the block is a file. Keep the contents inside the selected outline and leave the surrounding arrows attached to that outline. Zoom out to collapse the contents. Clicking a revealed block centers its own connections.
- Leave deliberate empty space between neighboring folders/files and between unrelated call groups. Keep related methods closer together, increase ownership-region gaps with their size, and preserve generous inner padding. Do not compress everything to fill the canvas; users can zoom and pan. Change the saved-layout version when geometry changes so older links refit their selected source node.
- Give folder and file routes room between rows and columns. Favor paths around unrelated cards, and soften background arrows in dense views. Keep arrow paths attached to their boxes during pan and zoom. When the visible connections change, transition to the new routes after the gesture settles and preserve the colors of connections still on screen.
- Paint box fills and borders first, connections second, and all folder/file/method labels and group headings last. Lines may cross colored cells and outlines, but must never paint over their text. Use a thin glyph outline matching the cell background to protect letters from bright highlighted lines; preserve the same fade and selection opacity in the label pass.
- At each zoom level, project indexed relationships onto the visible boxes that contain their source and target. Combine repeated links of the same type and direction. Use rounded right-angle paths through the available gutters, with one arrowhead at the destination. Give parallel routes separate lanes and space apart their attachment points. Routes can cross at right angles. Use contrasting hues to distinguish individual connections, especially where they meet the same box. Draw every arrow with a solid stroke in both themes. Identify calls, imports, and references in the inspector. Place route labels beside their arrows, with clearance around other routes, arrowheads, titles, and labels. Leave room between cards for labels and show the full connection details in the inspector. Hover over any drawn arrow to show its source, destination, and connection type, even when its label has no room. Leave unlinked boxes free of arrows.
- Within each file, group methods by their declared class or lexical owner. Arrange connected methods in directed call chains that read left to right on wide canvases and top to bottom on narrow canvases. Shared callees appear once and recursive cycles stay together. Separate disconnected chains with space and headings. Put unlinked constructors and other methods in labeled source-order groups. Never impose an alphabetical tile grid or invent calls to obtain a tidy hierarchy. Class/group headings explain layout, not new source folders. Keep inspector reading order aligned with these groups, and preserve all declarations and click highlighting.
- Overview restores the whole map, and Up shows the parent. Search reaches every indexed folder, file, and method. In the connections view, search centers the result. Source details expose incoming and outgoing links, unresolved sites, and source text. Escape returns from connections to the map.
- Opening or closing the inspector changes the available canvas size before calculating a target fit. A fitted selection reveals its ancestor path even when the viewport is short; labels and child detail share the same fade thresholds so collapsed titles never compete with fully visible children. Folder connection filters include descendants; a method filter identifies that method alone.
- Embedded previews may reject browser history changes. Saving a reading address is optional and must never stop rendering. Preserve JavaScript-free recovery text and show errors instead of silently claiming a blank view is ready.

## Verify and deliver

Check inventory counts, unique symbol IDs, source ranges, owner containment, edge endpoints, overloaded/duplicate names and test-stub isolation. Browser checks must exercise small wheel increments, pointer anchoring, zoom reversal, drag cancellation, pinch input, keyboard controls, search, source evidence, narrow layouts, independent inspector scrolling and embedded previews. Assert the document stays at scroll position zero throughout canvas gestures. Check that source-backed arrows appear in the overview and as folders reveal files and methods. Inspect each scale in both themes.

Open the finished explorer in the user's available browser surface and verify a real file-to-method journey there. Keep the source index, notes and verification receipt with the deliverable. Preserve the installed customization patch. Report inventory coverage separately from call-resolution coverage, and retain important limitations in the interface and final reply.
