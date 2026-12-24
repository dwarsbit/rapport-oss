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
| `version` | `1`                                           |
| `items`   | Shapes and arrows, the ones at the back first |

A reader refuses a `version` higher than the ones it knows. It leaves out items and fields that aren't as described here, and gives a missing field its usual value. A writer leaves out fields that have their usual value.

Places and sizes are in pixels of 1/96 inch, `y` going down, rounded to two decimals. The parts of a side or a line (`at`, `labelAt`) have four.

### Every item

| Field       | What it holds                                                                                                                         | Usual value                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `id`        | 1 to 64 letters, digits, `-` or `_`, its own in the drawing                                                                           | needed                        |
| `kind`      | A kind of shape, or `arrow`                                                                                                           | needed                        |
| `color`     | `white`, `gray`, `petrol`, `ochre`, `rust`, `plum`, `moss`, `slate`, `raspberry`, or `{"fill": "#rrggbb" or null, "line": "#rrggbb"}` | `white`                       |
| `lineWidth` | 0 to 20                                                                                                                               | `1.5`                         |
| `lineStyle` | `solid`, `dashed` or `dotted`                                                                                                         | `solid`, for a frame `dashed` |
| `text`      | A string, or a list of strings and `{"text": …, "bold": true, "italic": true}`. `\n` starts a new line                                | none                          |
| `font`      | `sans`, `serif` or `mono`                                                                                                             | `sans`                        |
| `size`      | 6 to 200                                                                                                                              | `14`, for an arrow `13`       |
| `groups`    | The ids of the groups it is in, the innermost first                                                                                   | none                          |

A named color has a light and a dark version. An own color looks the same in both.

### Shapes

| Field                       | What it holds                                                                                                                                    | Usual value                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `kind`                      | `rectangle`, `rounded`, `pill`, `ellipse`, `diamond`, `triangle`, `parallelogram`, `hexagon`, `cylinder`, `document`, `brace`, `frame` or `text` | needed                                 |
| `x`, `y`, `width`, `height` | Its box                                                                                                                                          | needed                                 |
| `align`                     | `left`, `center` or `right`                                                                                                                      | `center`, for a frame or a text `left` |
| `wraps`                     | `true` for a text that keeps its width                                                                                                           | `false`                                |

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
