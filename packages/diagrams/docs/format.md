# The format of a diagram

A diagram is an SVG file whose name ends in `.figure.svg`. Any program that shows SVG shows the picture. The drawing itself, which the editor opens again, is inside it.

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="260" height="70" viewBox="-5 -5 260 70"
  data-figure='{"version":1,"items":[…]}'>
  <style>@font-face{…}</style>
  <path …/>
  <text …>Signed up</text>
</svg>
```

- `data-figure` on the root holds the drawing as JSON, with `&`, `<`, `>` and `'` escaped as XML asks.
- The picture is the light version, with a see-through background. It holds the letters it uses from its fonts, so it looks the same everywhere, and its text stays text.
- What the picture shows always follows from the JSON. A program that changes only the picture loses its change the next time the diagram is saved.

## The drawing

| Field     | What it holds                                 |
| --------- | --------------------------------------------- |
| `version` | `1`, `2` or `3`                               |
| `items`   | Shapes and arrows, the ones at the back first |

A writer gives the lowest version that has everything in the drawing, so older apps keep opening what they can show. Version 2 added small letters and formulas in a text, and version 3 added pictures. A reader refuses a `version` higher than the ones it knows. It leaves out items and fields that aren't as described here, and gives a missing field its usual value. A writer leaves out fields that have their usual value.

Places and sizes are in pixels of 1/96 inch, `y` going down, rounded to two decimals. The parts of a side or a line (`at`, `labelAt`) have four.

### Every item

| Field       | What it holds                                                                                                                         | Usual value                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `id`        | 1 to 64 letters, digits, `-` or `_`, its own in the drawing                                                                           | needed                        |
| `kind`      | A kind of shape, or `arrow`                                                                                                           | needed                        |
| `color`     | `white`, `gray`, `petrol`, `ochre`, `rust`, `plum`, `moss`, `slate`, `raspberry`, or `{"fill": "#rrggbb" or null, "line": "#rrggbb"}` | `white`                       |
| `lineWidth` | 0 to 20                                                                                                                               | `1.5`                         |
| `lineStyle` | `solid`, `dashed` or `dotted`                                                                                                         | `solid`, for a frame `dashed` |
| `text`      | A string, or a list of strings and [pieces with a style](#text). `\n` starts a new line                                               | none                          |
| `font`      | `sans`, `serif` or `mono`                                                                                                             | `sans`                        |
| `size`      | 6 to 200                                                                                                                              | `14`, for an arrow `13`       |
| `groups`    | The ids of the groups it is in, the innermost first                                                                                   | none                          |

A named color has a light and a dark version. An own color looks the same in both.

### Text

A piece is text with a style of its own, or a formula.

| Field    | What it holds                                                                                                     | Usual value |
| -------- | ----------------------------------------------------------------------------------------------------------------- | ----------- |
| `text`   | Its words                                                                                                         | needed      |
| `bold`   | `true` for bold letters                                                                                           | `false`     |
| `italic` | `true` for italic letters                                                                                         | `false`     |
| `small`  | `up` for small letters above the others, as the 2 of R², or `down` for below, as the index of β₁. Needs version 2 | none        |

A formula is `{"formula": "\\bar{x}_1"}`: up to 1000 characters of LaTeX for math, on one line and without dollar signs. It needs version 2. It has no style, and takes the size and color of its text. The picture holds it as an outline. A formula that can't be set, such as one with an unknown command, shows as its LaTeX.

### Shapes

| Field                       | What it holds                                                                                                                                               | Usual value                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `kind`                      | `rectangle`, `rounded`, `pill`, `ellipse`, `diamond`, `triangle`, `parallelogram`, `hexagon`, `cylinder`, `document`, `brace`, `frame`, `text` or `picture` | needed                                 |
| `x`, `y`, `width`, `height` | Its box                                                                                                                                                     | needed                                 |
| `align`                     | `left`, `center` or `right`                                                                                                                                 | `center`, for a frame or a text `left` |
| `wraps`                     | `true` for a text that keeps its width                                                                                                                      | `false`                                |

### Pictures

A shape of the kind `picture` has a field `picture`, and needs version 3. Its box is where the part that shows is on the sheet, and its `text` is the caption below it. Its usual `lineWidth` is `0`: no border.

| Field             | What it holds                                                                                                                                      | Usual value |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `src`             | The pixels: `data:image/png;base64,…` or `data:image/jpeg;base64,…`. `@id` for those of an earlier item, `#id` for those of an element in the file | needed      |
| `width`, `height` | How many pixels it has, up to 20,000 a side                                                                                                        | needed      |
| `crop`            | The part that shows, as `x`, `y`, `width` and `height` in pixels                                                                                   | all of it   |
| `mask`            | The shape it is cut to: `rectangle`, `rounded` or `circle`                                                                                         | `rectangle` |
| `description`     | What is on it, for people who can't see it. Up to 2000 characters                                                                                  | none        |
| `letter`          | The letter in its corner, up to 8 characters                                                                                                       | none        |
| `labels`          | Up to 200 labels, see below                                                                                                                        | none        |
| `show`            | How labels show: `lines` for words beside the picture, `numbers` for a list below it, or `words` for words on it                                   | `lines`     |

- A picture that shows all of its pixels is in the file once: as the `<image id="picture-…">` of the SVG, and `"src": "#picture-…"` in the drawing points to it.
- A cropped one is there twice. The SVG has only the part that shows, and the drawing has all of it, so the crop can be changed.
- A reader takes pixels from the file alone. It leaves out a picture with an address of the web in it.

A label is `{"x": …, "y": …, "text": …}`: a place in the picture's pixels and what is there, in the form of any other [text](#text). In `lines`, the editor chooses where the words go, unless the label has `"to": {"side": …, "at": …, "off": …}`: the side of the picture they are on, how far along it they are (0 to 1, and a little past it) and how far from it, in pixels of the sheet.

### Arrows

| Field                  | What it holds                                                                                                                                      | Usual value                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `from`, `to`           | On a shape: `{"shape": id, "side": …, "at": …}`. On the sheet: `{"x": …, "y": …, "side": …}`                                                       | needed                      |
| `route`                | `straight`, `corners` or `curved`                                                                                                                  | `corners`                   |
| `startHead`, `endHead` | `none`, `open`, `filled` or `dot`                                                                                                                  | `none`, `filled`            |
| `through`              | Places `{"x": …, "y": …}` a straight or curved line passes                                                                                         | none                        |
| `tracks`               | For a line with corners: where its inner parts are, by turns a `y` and an `x`, starting with the one that crosses the way it leaves its first side | none, so the editor chooses |
| `labelAt`              | Where along the line its text is, from 0 to 1                                                                                                      | `0.5`                       |

An end's `side` is `top`, `right`, `bottom` or `left`, and `at` is how far along that side it is, from 0 to 1. Without a side, the end goes to the side that faces the other end. An arrow to a shape that isn't in the drawing is left out.

## Changing the format

Change this page first, in the same pull request. A change that older apps can't read, such as a new kind of shape, raises `version`. The editor must keep opening every older version.
