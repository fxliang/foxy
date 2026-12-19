# Built-in Foxy key references

Use these exact references for Foxy-specific keyboard behavior. These keys are
provided by the app and do not need entries in a user's layout or shared
definitions. A user-defined name with a similar spelling is a different key.

| Reference | Default label | Behavior |
| --- | --- | --- |
| `foxy.Shift` | `⇧` | Semantic Shift modifier. It toggles/locks the keyboard modifier state; it is not an ordinary key stroke. |
| `foxy.LayoutNumpad` | `123` | Switches to the current profile's `numpad` layout. |
| `foxy.LayoutDefault` | `ABC` | Switches to the current profile's `default` layout. |
| `foxy.SelectAll` | `Sel` | Invokes the host editor's native select-all operation. |
| `foxy.Undo` | `Undo` | Invokes the host editor's native undo operation. |
| `foxy.Redo` | `Redo` | Invokes the host editor's native redo operation. |
| `foxy.Cut` | `Cut` | Invokes the host editor's native cut operation. |
| `foxy.Copy` | `Copy` | Invokes the host editor's native copy operation. |
| `foxy.Paste` | `Paste` | Invokes the host editor's native paste operation. |
| `foxy.KP_Enter` | `Enter` | Sends keypad Enter and displays the built-in Enter icon. |
| `foxy.Spacer` | empty | Reserves layout space without drawing a key or handling input. Set its placement `weight` (and optionally `height`). |

Examples:

```json
{ "ref": "foxy.Shift" }
```

```json
{ "ref": "foxy.Spacer", "weight": 1 }
```

`foxy.LayoutDefault` and `foxy.LayoutNumpad` already include their layout
switch action. Do not add a second tap action. They target named layouts in the
active profile; check `knownLayouts` before creating a switch to another name.

Because `foxy.Shift` is semantic, keep its `modifier` behavior when changing
only its look. If intentionally turning it into an ordinary key, explicitly
clear `modifier` and provide a valid click action.
