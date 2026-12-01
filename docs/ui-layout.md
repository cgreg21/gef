# UI layout and responsive behavior

The `gnome-extension-framework/ui` entry point exports a small toolkit-independent layout API. It uses the width of the available native widget or window, not browser media queries.

## Breakpoints

The default mobile-first breakpoints are:

| Name | Minimum width |
| --- | ---: |
| `xs` | 0 |
| `sm` | 576 |
| `md` | 768 |
| `lg` | 992 |
| `xl` | 1200 |
| `xxl` | 1400 |

Use `getBreakpoint(width)` to determine the active breakpoint and `resolveResponsiveValue` to resolve a scalar or responsive map:

```ts
import { getBreakpoint, resolveResponsiveValue } from 'gnome-extension-framework/ui';

const breakpoint = getBreakpoint(820); // md
const columns = resolveResponsiveValue({ base: 1, sm: 2, lg: 4 }, 820); // 2
```

Responsive maps are mobile-first: `base` is the fallback, and the last configured breakpoint at or below the current width wins.

## Grid calculation

`GridLayout` computes row and column positions for a collection of items. Columns and gaps can both change at breakpoints:

```ts
import { GridLayout } from 'gnome-extension-framework/ui';

const grid = new GridLayout({
  columns: { base: 1, sm: 2, lg: 3, xl: 4 },
  gap: { base: 8, md: 16 },
});

// Recalculate when the native container's allocated width changes.
const layout = grid.layout(containerWidth, items.length);
// layout.items[n] contains the item's zero-based row and column.
```

## Observing width changes

Connect the native widget's width/allocation notification to `BreakpointObserver.update(width)`. Subscribers are notified only when the active breakpoint changes:

```ts
import { BreakpointObserver } from 'gnome-extension-framework/ui';

const breakpoints = new BreakpointObserver();
const subscription = breakpoints.subscribe(({ breakpoint, width }) => {
  // Update the view for the new available width.
});

// Call this from the platform's native size/allocation callback.
breakpoints.update(containerWidth);

// On teardown:
subscription.unsubscribe();
```

The layout engine deliberately does not install browser APIs or guess a native widget lifecycle. The GNOME Shell / GTK view owns the size notification and calls the observer; this keeps the calculation identical on both renderers.

## GTPL application containers

Use `HeaderBar` and `Sidebar` directly in templates; no TypeScript layout configuration is needed:

```html
<HeaderBar>
  <Label text="My application" />
  <Button>Menu</Button>
</HeaderBar>

<Sidebar width="220">
  <Button>Overview</Button>
  <Button>Settings</Button>
</Sidebar>
```

`HeaderBar` uses `Adw.HeaderBar` when supplied, otherwise `Gtk.HeaderBar` or a horizontal `Gtk.Box` on GTK; GNOME Shell uses a horizontal `St.BoxLayout`. Native header bars receive children in their start slot. `Sidebar` uses a vertical `Gtk.Box` or `St.BoxLayout`. They remain ordinary GTPL containers, so child ordering, bindings and lifecycle follow the normal GTPL rules. `orientation` can override the box fallback and sidebar orientation.

## GTPL Flex container

Use `justify` to position the children in the space allocated to a row or column. For example, this toolbar keeps a minimum of 12 pixels between actions and moves them to opposite ends as the window grows:

```html
<Flex direction="row" justify="space-between" gap="12">
  <GefButton label="Cancel" />
  <GefButton label="Save" />
</Flex>
```

| Attribute | Behavior on GTK and GNOME Shell |
| --- | --- |
| `direction` | `row` (default) or `column`; also selects the axis used by `justify`. |
| `justify` | `start` (default), `center` and `end` pack the children together. `space-between` distributes free space between visible items; one visible item stays at the start. |
| `gap` | Minimum separation between adjacent visible items, in whole non-negative pixels. No gap is added at either edge. |
| `homogeneous` | `true` gives each visible child an equal slot before justification. The widget's native alignment controls its position within the slot. |
| `expand` (on a child) | `true` requests extra space on both axes. Expanding children take precedence over `justify` on the main axis. For a nested group with changing expansion, bind `expand` on the direct item. |
| `align` | `fill`, `start`, `center` or `end` positions the **Flex container itself** in its parent on both axes. |

All six attributes above accept reactive bindings, for example `[justify]="placement.get()"`. Siblings written in the template become separate Flex items; a structural block such as `@for` remains one managed container. Changes to direction, gap or justification preserve the widgets and their bindings.

### Wrapping Flex

Set `wrap="true"` to let the available width determine how many items fit on a row. In `direction="column"`, give the container a bounded height and items will flow into additional columns. The [Layouts demo](../packages/examples/kitchen-sink/demos/layouts.gtpl) shows both a justified row and a wrapping group.

```html
<Flex wrap="true" gap="8">
  <GefLabel text="Appearance" />
  <GefLabel text="Keyboard shortcuts" />
  <GefLabel text="Notifications" />
</Flex>
```

GTK uses `Gtk.FlowBox`; Shell uses a `St.Widget` with `Clutter.FlowLayout`. Generated Shell projects already pass `{ clutter: Clutter }` to `createStRenderHost`; pass it explicitly in custom hosts. Both lay out visible children in template order and keep the same native children as the allocation changes. The gap applies between rows and columns. Cell sizes and the precise width at which a line breaks depend on the toolkit, theme and children's preferred sizes.

`wrap` selects the native container at creation, so it must be a static `true` or `false` (the default). With wrapping enabled, omit `justify` or use the literal `start`. Bind `direction`, `gap` or `homogeneous` to change them after mounting.

### Weighted Flex

Set `grow` on a direct child to give it a share of the **remaining** space on a single row or column. For example, if 120 pixels remain after measuring the children and their gaps, these weights give the first button 40 extra pixels and the second 80. The buttons retain their own natural widths as a starting point.

```html
<Flex gap="8">
  <GefButton grow="1" label="Files" />
  <GefButton grow="2" label="Details" />
</Flex>
```

Weights accept integers from 0 to 64 and can be bound (`[grow]="weight.get()"`). Zero keeps the child's natural main-axis size when there is surplus. An item without a weight uses its native expansion request: `expand="true"` contributes one share. Hidden items take no space or gap. Resizing, changing direction or updating a weight keeps the same widgets. For a registered component, `grow` applies to its root unless the component declares its own input of that name.

Weighted Flex supports `gap`, `direction` and container `align`. Leave `wrap`, `homogeneous` and `justify` at their defaults (`false`, `false`, `start`). GTK and Clutter distribute space across native grid tracks. Each visible item uses at least one track; a weighted container accepts up to 4096 children and 4096 visible tracks in total. Custom Shell hosts must pass `{ clutter: Clutter }`. Fractional weights, weighted shrinking and multi-line growth remain available in the TypeScript calculator below.

## GTPL Grid container

Declare a grid entirely in GTPL:

```html
<Grid columns="3" gap="12">
  <Card>One</Card>
  <Card>Two</Card>
  <Card>Three</Card>
  <Card>Four</Card>
</Grid>
```

`columns` is a positive integer and `gap` is a non-negative pixel value applied to both axes. GTK uses `Gtk.Grid`; GNOME Shell 51 uses nested `St.BoxLayout` rows because St 51 has no native grid widget. The initial GTPL implementation uses fixed columns. The toolkit-independent `GridLayout` and responsive breakpoint APIs remain available for applications that need to calculate layouts from available width; native responsive reflow will be connected in a later step.

## Flex layout

`FlexLayout` calculates row or column layouts, distributes free space with `grow`, shrinks overflowing items with `shrink`, and optionally wraps items. Direction, wrapping, gap, justification and alignment accept responsive values:

```ts
import { FlexLayout } from 'gnome-extension-framework/ui';

const flex = new FlexLayout({
  direction: { base: 'column', md: 'row' },
  wrap: true,
  gap: { base: 8, md: 16 },
  justify: 'space-between',
  align: 'center',
});

const layout = flex.layout(containerWidth, containerHeight, [
  { basis: 180, grow: 1, shrink: 1, crossSize: 40 },
  { basis: 240, grow: 2, shrink: 1, crossSize: 40 },
]);
// Each item has x, y, width, height and line.
```

Supported alignment values are `start`, `center`, `end`, and `stretch`; justification supports `start`, `center`, `end`, and `space-between`. The calculation is toolkit-independent: connect its input dimensions to the native container's allocation and apply the returned item bounds in the platform renderer.
