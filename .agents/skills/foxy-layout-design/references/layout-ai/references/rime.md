# Built-in Rime key references

Use these names exactly as written. They are references to Foxy's built-in key
events, not user-defined `qwerty.*` keys. A layout or the active shared
definitions may define additional names; inspect those with the read-only
definition index and lookup when needed.

## Letters and digits

```text
rime.a ... rime.z
rime.A ... rime.Z
rime.0 ... rime.9
```

Lowercase names send the regular letter key event; uppercase names send the
shifted letter event. Digits send their unshifted digit events.

## Punctuation

Unshifted punctuation:

```text
rime.space rime.semicolon rime.comma rime.period rime.minus rime.equal
rime.grave rime.quoteleft rime.slash rime.apostrophe rime.quoteright
rime.backslash rime.bracketleft rime.bracketright
```

Shifted symbols:

```text
rime.exclam rime.at rime.numbersign rime.dollar rime.percent
rime.asciicircum rime.ampersand rime.asterisk
rime.parenleft rime.parenright rime.quotedbl rime.underscore
rime.plus rime.less rime.greater rime.braceleft rime.braceright
rime.bar rime.asciitilde rime.colon rime.question
```

`rime.apostrophe` is the built-in name for `'`; `qwerty.apostrophe` is not a
built-in name. Use the latter only if it appears in the active layout/shared
definition index. `rime.quotedbl` and `rime.ApostropheShift` send the shifted
apostrophe key event. `rime.Question` is an alias for the shifted question-mark
event.

## Editing, navigation, and system keys

```text
rime.BackSpace rime.Return rime.Tab rime.Escape rime.Linefeed
rime.Clear rime.Pause rime.Scroll_Lock rime.Sys_Req
rime.Home rime.End rime.Page_Up rime.Prior rime.Page_Down rime.Next
rime.Begin rime.Insert rime.Delete rime.Up rime.Down rime.Left rime.Right
rime.Select rime.Print rime.Execute rime.Undo rime.Redo rime.Menu
rime.Find rime.Cancel rime.Help rime.Break rime.Num_Lock
rime.F1 ... rime.F12
```

Modifier keys:

```text
rime.Shift_L rime.Shift_R rime.Control_L rime.Control_R
rime.Alt_L rime.Alt_R rime.Meta_L rime.Meta_R rime.Caps_Lock
```

Keypad:

```text
rime.KP_Enter rime.KP_Space rime.KP_Tab rime.KP_F1 ... rime.KP_F4
rime.KP_Home rime.KP_Left rime.KP_Up rime.KP_Right rime.KP_Down
rime.KP_Page_Up rime.KP_Prior rime.KP_Page_Down rime.KP_Next
rime.KP_End rime.KP_Begin rime.KP_Insert rime.KP_Delete
rime.KP_Divide rime.KP_Multiply rime.KP_Subtract rime.KP_Add
rime.KP_Separator rime.KP_Decimal rime.KP_Equal rime.KP_0 ... rime.KP_9
```

Use a built-in reference rather than literal committed text for normal typing.
This lets the active Rime schema process the key event. For example:

```json
{ "ref": "rime.apostrophe" }
```

The reference supplies the standard click behavior and label. A placement may
override appearance or gestures while keeping the same underlying key event.
