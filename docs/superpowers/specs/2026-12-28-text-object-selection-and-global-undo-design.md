# Text object selection, manipulation and editing — design

## Goal

Make text layers behave like independent objects until the user explicitly enters text-edit mode, while preserving editable typography and the document-wide undo/redo timeline.

## User-facing interaction

- A single click on an existing visible text layer selects it. The selection frame and handles remain visible while the Text tool is active.
- A single click followed by a drag moves the selected text object. Dragging side handles changes its text frame and reflows text without changing font size. Dragging corner handles scales the frame and font proportionally. The rotation handle continues to rotate the object.
- A click without movement selects the object only. It must not focus or display the text-content editor.
- While in object mode, typography controls remain available in the inspector; the text-content field and Apply/Cancel actions stay hidden.
- A double-click on the selected text object enters text-edit mode, reveals the text-content editor and focuses it. Typography controls remain available during that edit session.
- Selecting another tool commits the pending text-edit session. Returning to the Text tool does not automatically reopen editing; the user must double-click the object.
- Creating a new text layer retains the existing create-and-start-edit flow.
- The text remains a structured TextLayer. No rasterization is introduced by selection, movement, resizing, or editing.

## Undo/redo

- Ctrl+Z / Cmd+Z must reach the global DocumentHistory even when a text inspector input or textarea owns focus.
- The pending text edit is committed as one edit command before undo, so the global history reverses the latest chronological action.
- Ctrl+Y / Cmd+Y and Ctrl+Shift+Z / Cmd+Shift+Z redo.
- Browser-local text undo must not silently bypass the document history while the editor has an active edit session.

## Existing architecture to preserve

- document.js owns structured raster/text layer descriptors.
- text-geometry.js already implements rotated hit-testing, eight resize handles, proportional corner scaling and rotation.
- main.js owns pointer capture, gesture lifecycle, selection overlay and command integration.
- text-panel.js owns live typography editing and creates one before/after command when an edit session commits.
- history.js is the shared chronological history for brush strokes, lines, text creation, text transforms, text edits and layer operations.
- project-io.js stores text descriptors in autosave and rasterizes visible layers only during PNG export.

## Root causes established by code inspection

1. window keydown returns immediately for input and textarea targets before checking Ctrl/Cmd+Z or redo. The text panel focuses its textarea during edit mode, so global history shortcuts are swallowed.
2. setTool('text') automatically calls textPanel.beginEdit() for the selected text layer.
3. finishTextInteraction() also calls textPanel.beginEdit() after a zero-distance click on a text layer.
4. Those two automatic transitions make an ordinary object-selection click enter edit mode, preventing the user from keeping a stable selected-object state for transforms. The underlying geometry and transform routines are already implemented; the interaction state transitions are the conflict.

## Non-goals

- No new text rendering engine, no flattening/rasterizing text layers, and no changes to existing typography properties.
- No changes to raster brush/eraser/line rendering, project schema, storage format, or production root site.
- No merge to main without explicit user authorization.

## Acceptance criteria

- One click selects an existing text object and shows its bounding frame and handles without displaying or focusing the content editor; typography controls remain visible.
- Dragging the object moves it and adds one undoable Transformar texto command.
- Dragging side/corner handles resizes it and adds one undoable transform command; rotation still works.
- Double-click reveals and focuses the content editor; edits to content/font/size/style commit as one Editar texto command, and Apply/Cancel controls are shown only in this mode.
- Selecting another tool commits editing and hides the text selection overlay; selecting Text again selects the object but does not enter edit mode.
- Ctrl/Cmd+Z, Ctrl/Cmd+Y and Ctrl/Cmd+Shift+Z work while text fields have focus and preserve chronological history.
- All existing automated tests continue to pass.
