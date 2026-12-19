# Modifier state appearance

`modifierStates` is an optional key field for keys with a `modifier` (including
`foxy.Shift`). It changes only the icon and label, never the key's actions.

```json
{
  "ref": "foxy.Shift",
  "icon": "custom.shift.normal",
  "modifierStates": {
    "oneshot": { "icon": "custom.shift.active" },
    "locked": { "icon": null, "label": "⇪" }
  }
}
```

Custom icon names must exist in the profile or shared `icons` map. Inline SVG/XML
and existing built-in icon names are also supported.

In the layout editor, modifier keys show three horizontal appearance slots:
Default, Modifier active, and Modifier locked. Tap a slot to edit its label and
icon directly. Default edits the ordinary key appearance; the other slots edit
state overrides. Clear removes a state's customization; confirm the parent key
dialog to keep edits.

- `off`: inactive; `oneshot`: active for the next input; `locked`: locked.
- Omitted states use the existing key appearance, including the built-in Shift
  lock icon. Existing layouts require no migration.
- Omitted fields inherit the key appearance. `icon: null` clears the icon so the
  label is visible. `label: null` displays an empty label.
- State appearance is applied after Rime variants and placement overrides.
- A placement's `override.modifierStates` patches individual states and fields.
  A null state removes that state's customization; `modifierStates: null` clears
  all inherited state customizations.
- Existing `colors.states` continues to control state colors independently.
- Older versions ignore this optional field and use the ordinary key appearance.
