import { createStRenderHost, type StClutterNamespace, type StNamespace, type StPopupMenuNamespace } from '../../../runtime/src/renderers/gnome-shell/st-render-host.js';
import type { ShellModules } from './shell-modules.js';

type Props = Record<string, any>;

/** The Shell elements built once per set of modules: their GObject classes must be registered only once. */
interface ShellElements {
  readonly namespace: StNamespace;
  readonly components: Record<string, (props: Props) => unknown>;
}

const elements = new WeakMap<ShellModules, ShellElements>();

/**
 * GEF puts the children of an `@if`, an `@for` or several children in a St.BoxLayout. That box stands in for
 * its children: it takes the orientation, homogeneity and CSS spacing of its parent, and expands when one of its
 * children does (Clutter does not pass expansion up by itself here). It hides itself when it shows nothing.
 */
function buildElements(modules: ShellModules): ShellElements {
  const { St, Clutter, GObject } = modules;

  const FragmentBox = GObject.registerClass({ GTypeName: 'GefFragmentBox' }, class FragmentBox extends St.BoxLayout {
    constructor(props: Props = {}) {
      super(props);
      this.followParent();
      this.followChildren();
    }

    /**
     * Past St.BoxLayout, which only sets the spacing of the box's own style: it has none, so each change of style would
     * put the spacing to zero and back, and lay the box out again, even in the middle of a layout.
     */
    vfunc_style_changed(): void {
      (St.Widget.prototype as any).vfunc_style_changed.call(this);
      this.followSpacing();
    }

    /**
     * Set on the layout and not as a CSS style: a style of its own would make the Shell match the box, and all that is
     * in it, with the whole theme once more. A box that was given a style has the spacing of that style.
     */
    private followSpacing(): void {
      let owner: any = this;
      while (owner instanceof FragmentBox && !owner.get_style())
        owner = owner.get_parent();
      if (!(owner instanceof St.Widget) || !owner.get_stage())
        return;
      const layout = this.layout_manager as any;
      const spacing = Math.round((owner as any).get_theme_node().get_length('spacing'));
      if (layout.spacing !== spacing)
        layout.spacing = spacing;
    }

    private followParent(): void {
      let watched: [any, number[]] | null = null;
      let destroyed = false;
      const release = () => {
        watched?.[1].forEach(id => watched![0].disconnect(id));
        watched = null;
      };
      // The parent can outlive the box: it would then call a box that is gone.
      this.connect('destroy', () => {
        destroyed = true;
        release();
      });
      this.connect('parent-set', () => {
        release();
        const parent = this.get_parent();
        if (destroyed || !(parent instanceof St.Widget))
          return;
        const sync = () => {
          this.followSpacing();
          if (parent instanceof St.BoxLayout) {
            this.orientation = parent.orientation;
            (this.layout_manager as any).homogeneous = (parent.layout_manager as any).homogeneous;
          }
        };
        watched = [parent, ['notify::orientation', 'style-changed'].map((name: string) => (parent as any).connect(name, sync))];
        sync();
      });
    }

    private followChildren(): void {
      const signals = new Map<any, number[]>();
      const sync = () => {
        const shown = this.get_children().filter((child: any) => child.visible);
        this.x_expand = shown.some((child: any) => child.x_expand);
        this.y_expand = shown.some((child: any) => child.y_expand);
        // An empty fragment (an `@if` without its branch) takes no room, and no spacing either.
        this.visible = shown.length > 0;
      };
      this.connect('child-added', (_self: unknown, child: any) => {
        signals.set(child, ['notify::x-expand', 'notify::y-expand', 'notify::visible'].map(name => (child as any).connect(name, sync)));
        sync();
      });
      this.connect('child-removed', (_self: unknown, child: any) => {
        signals.get(child)?.forEach(id => child.disconnect(id));
        signals.delete(child);
        sync();
      });
      this.connect('destroy', () => {
        for (const [child, ids] of signals)
          ids.forEach(id => child.disconnect(id));
        signals.clear();
      });
      sync();
    }
  });

  /**
   * GEF puts the content of an `@if` or a `@switch` in a St.Bin, which does not pass on the expansion of its
   * content. This fragment box takes its place (GEF only calls `set_child`), so a label that expands in an `@if`
   * still pushes what follows to the end of the row.
   */
  const ConditionalBox = GObject.registerClass({ GTypeName: 'GefConditionalBox' }, class ConditionalBox extends FragmentBox {
    set_child(child: any): void {
      for (const current of this.get_children())
        this.remove_child(current);
      if (child)
        this.add_child(child);
    }

    get_child(): any {
      return this.get_first_child();
    }
  });

  /**
   * `[ref]="refs.name"` calls `refs.name(actor)` once the actor exists: the template creates the actor, the
   * component attaches what GNOME needs (tooltips, Dock items, drag sources, menus).
   */
  function withRef<T>(actor: T): T {
    const target = actor as any;
    const setProperty = target.set_property.bind(target);
    target.set_property = (name: string, value: unknown) => {
      if (name === 'ref')
        (value as ((actor: T) => void) | null)?.(actor);
      else if (value === null || value === undefined)
        // set_property cannot pass a null object (a GIcon, a child); the GJS property accessor can.
        target[name.replace(/-/g, '_')] = null;
      else
        setProperty(name, value);
    };
    return actor;
  }

  const create = (Type: any) => function ({ ref: _ref, ...props }: Props) {
    return withRef(new Type(props));
  };

  /**
   * `<GefActor [actor]="item" />` places an actor made elsewhere (a native Shell menu item, an app texture) in a
   * template. The holder takes the expansion of the actor, so the actor is laid out as if it were there itself.
   */
  function actorHolder(props: Props) {
    const holder = create(St.Bin)(props) as any;
    const setProperty = holder.set_property.bind(holder);
    let watched: [any, number] | null = null;
    holder.set_property = (name: string, value: unknown) => {
      if (name !== 'actor') {
        setProperty(name, value);
        return;
      }
      const actor = value as any | null;
      if (holder.get_child() === actor)
        return;
      if (watched)
        watched[0].disconnect(watched[1]);
      watched = null;
      const previous = holder.get_child();
      if (previous)
        holder.remove_child(previous);
      const sync = () => {
        holder.x_expand = actor?.x_expand ?? false;
        holder.y_expand = actor?.y_expand ?? false;
        holder.visible = actor?.visible ?? false;
      };
      if (actor) {
        actor.get_parent()?.remove_child(actor);
        holder.set_child(actor);
        watched = [actor, actor.connect('notify::visible', sync)];
      }
      sync();
    };
    holder.connect('destroy', () => {
      if (watched)
        watched[0].disconnect(watched[1]);
      watched = null;
    });
    return holder;
  }

  /** A row whose cells all get the same width (the calendar grid): a homogeneous St.BoxLayout. */
  function gridRow(props: Props) {
    const row = create(St.BoxLayout)(props);
    (row.layout_manager as any).homogeneous = true;
    return row;
  }

  /**
   * Children stacked on top of each other, each placed by its own alignment (a St.Widget with a BinLayout). GEF
   * hands several children over in a fragment box: the overlay takes them out of it, so its children must be
   * static (no `@if` or `@for` directly inside).
   */
  function overlay(props: Props) {
    const widget = create(St.Widget)({ ...props, layout_manager: new Clutter.BinLayout() });
    widget.connect('child-added', (_self: unknown, child: any) => {
      if (!(child instanceof FragmentBox))
        return;
      let above: any = child;
      for (const inner of child.get_children()) {
        child.remove_child(inner);
        widget.insert_child_above(inner, above);
        above = inner;
      }
    });
    return widget;
  }

  /** A viewport that centres its one child (the Dock inside its scroll view, for the hover magnification). */
  function viewport(props: Props) {
    return create(St.Viewport)({ ...props, layout_manager: new Clutter.BinLayout() });
  }

  /** `<ClutterClone [source]="actor" />`: a live copy of another actor (a window's surface, for example). */
  // A function declaration, not an arrow: the renderer builds every element with `new`, and arrows are not constructible.
  function clone(props: Props) { return withRef(new Clutter.Clone(props)); }

  const namespace = new Proxy(St, {
    get: (target, key) => key === 'BoxLayout' ? FragmentBox : key === 'Bin' ? ConditionalBox : (target as any)[key],
  }) as unknown as StNamespace;

  const components: Record<string, (props: Props) => unknown> = {
    StBoxLayout: create(St.BoxLayout), StBox: create(St.BoxLayout), Flex: create(St.BoxLayout),
    StLabel: create(St.Label), StIcon: create(St.Icon), StButton: create(St.Button), StBin: create(St.Bin),
    StWidget: create(St.Widget), StScrollView: create(St.ScrollView), StEntry: create(St.Entry),
    StDrawingArea: create(St.DrawingArea), StViewport: create(St.Viewport),
    // Element names kept from the first Shell extension (`GosOverlay`…), so existing templates keep working.
    GosGridRow: gridRow, GosActor: actorHolder, GosOverlay: overlay, GosViewport: viewport,
    ClutterClone: clone,
  };

  return { namespace, components };
}

function shellElements(modules: ShellModules): ShellElements {
  let built = elements.get(modules);
  if (!built) {
    built = buildElements(modules);
    elements.set(modules, built);
  }
  return built;
}

/** The GTPL host of the Shell side: St widgets (with `[ref]`), Flex, and GNOME's popup menus. */
export function createShellHost(modules: ShellModules, components: Record<string, (props: Props) => unknown> = {}) {
  const built = shellElements(modules);
  return createStRenderHost(built.namespace, {
    clutter: modules.Clutter as unknown as StClutterNamespace,
    popupMenu: modules.PopupMenu as unknown as StPopupMenuNamespace,
    components: { ...built.components, ...components } as any,
  });
}
