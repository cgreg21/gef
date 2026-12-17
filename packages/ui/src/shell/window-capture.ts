import {shellModules} from './mount.js';
import type {BackdropAlphaMask} from './backdrop-shaders.js';
/** The Shell modules, read when used (they are set by `configureShell`). */
declare const global: any;
const sh = () => shellModules() as any;


export type Signal = [any, number];
export type Geometry = {x: number; y: number; width: number; height: number; stageX: number; stageY: number};
export type CaptureTarget = {native: any; framebuffer: any; texture: any};
export type Entry = {
    actor: any;
    backdrop: any;
    effect: any;
    signals: Signal[];
    parentSignals: Signal[];
    parent: any | null;
    targets: Map<any, CaptureTarget>;
    disposed: boolean;
};

// The mask rectangle supports allocation translations, not animated transforms.
function allocationTranslation(actor: any): boolean {
    const matrix = actor.get_transform().to_float();
    const [x, y] = actor.get_position();
    return matrix.length === 16 && matrix.every((value: any, index: number) =>
        Number.isFinite(value) && value === (index === 12 ? x : index === 13 ? y :
            index % 5 === 0 ? 1 : 0)) && actor.get_child_transform().is_identity();
}

/** Shared with the service: a capture in progress, a nested capture seen, and whether blur is running. */
export interface CaptureState {
    capturing: boolean;
    captureReentered: boolean;
    active(): boolean;
}

/** True when the Shell has every capture, texture and damage API the window blur needs. */
export function windowBlurAvailable(): boolean {
    try {
        return typeof global.get_window_actors === 'function' &&
            typeof sh().Clutter.Actor.prototype.paint === 'function' &&
            typeof sh().Clutter.Actor.prototype.inhibit_culling === 'function' &&
            typeof sh().Clutter.Actor.prototype.uninhibit_culling === 'function' &&
            ['get_framebuffer', 'push_framebuffer', 'pop_framebuffer'].every(
                name => typeof (sh().Clutter.Actor?.prototype as any)?.[name] === 'function') &&
            ['allocate', 'clear4f', 'translate', 'get_context',
                'get_modelview_matrix', 'set_modelview_matrix',
                'get_projection_matrix', 'set_projection_matrix',
                'get_viewport_x', 'get_viewport_y', 'get_viewport_width', 'get_viewport_height',
                'set_viewport'].every(name => typeof (sh().Cogl.Framebuffer?.prototype as any)?.[name] === 'function') &&
            typeof sh().Clutter.Actor.prototype.get_transform === 'function' &&
            typeof sh().Clutter.Actor.prototype.get_child_transform === 'function' &&
            typeof sh().Clutter.Actor.prototype.has_mapped_clones === 'function' &&
            typeof sh().Cogl.Texture2D?.new_with_size === 'function' &&
            typeof sh().Cogl.Texture2D?.prototype.set_auto_mipmap === 'function' &&
            typeof sh().Cogl.Offscreen?.new_with_texture === 'function' &&
            sh().GObject.signal_lookup('damaged', sh().Meta.WindowActor.$gtype) !== 0 &&
            sh().GObject.signal_lookup('restacked', sh().Meta.Display.$gtype) !== 0;
    } catch {
        return false;
    }
}

/** Where to put the blur under a window, or null when it cannot be verified (clones, transforms, scales). */
export function windowGeometry(entry: Entry, active: boolean): Geometry | null {
    const {actor, backdrop} = entry;
    if (entry.disposed || !active || sh().Main.overview.visible ||
        actor.is_destroyed() || !actor.mapped || !actor.has_allocation() ||
        actor.is_in_clone_paint() || actor.has_mapped_clones() ||
        backdrop.is_in_clone_paint() || backdrop.has_mapped_clones() ||
        !actor.get_parent() || actor.get_parent() !== backdrop.get_parent() ||
        !allocationTranslation(actor) || (backdrop.has_allocation() && !allocationTranslation(backdrop)))
        return null;
    const views = actor.peek_stage_views();
    if (views.length === 0 || views.some((view: any) =>
        ![1, 1.25].includes(view.get_scale()) || view.get_transform() !== sh().Mtk.MonitorTransform.NORMAL))
        return null;
    let reachedStage = false;
    for (let parent = actor.get_parent(); parent; parent = parent.get_parent()) {
        if (parent === global.stage) {
            reachedStage = true;
            break;
        }
        if (!parent.mapped || parent instanceof sh().Meta.WindowActor || parent.is_in_clone_paint() ||
            parent.has_mapped_clones() || !allocationTranslation(parent) ||
            !parent.get_position().every(Number.isInteger))
            return null;
    }
    if (!reachedStage)
        return null;
    if (!global.stage.get_child_transform().is_identity() || !global.stage.get_position().every((value: any) => value === 0))
        return null;
    const [x, y] = actor.get_position();
    const [width, height] = actor.get_size();
    if (![x, y, width, height].every(Number.isInteger) || width <= 0 || height <= 0)
        return null;
    const [stageX, stageY] = actor.get_transformed_position();
    if (![stageX, stageY].every(Number.isInteger))
        return null;
    return {x, y, width, height, stageX, stageY};
}

/** Paints the window into an offscreen texture in the current paint context: the alpha mask of its blur. */
export function captureWindow(entry: Entry, context: any, view: any, state: CaptureState): BackdropAlphaMask | null {
    if (state.capturing) {
        state.captureReentered = true;
        return null;
    }
    const before = windowGeometry(entry, state.active());
    if (!before || entry.actor.get_previous_sibling() !== entry.backdrop ||
        !entry.backdrop.has_allocation() || !allocationTranslation(entry.backdrop))
        return null;
    const matches = (actor: any) => {
        const [x, y] = actor.get_position();
        const [width, height] = actor.get_size();
        return x === before.x && y === before.y && width === before.width && height === before.height;
    };
    if (!matches(entry.backdrop))
        return null;
    state.capturing = true;
    state.captureReentered = false;
    try {
        if (!context || !view || !entry.actor.peek_stage_views().includes(view))
            throw new Error('window capture requires the current paint context and stage view');
        const native = context.get_framebuffer();
        const viewFramebuffer = view.get_framebuffer();
        const layout = sh().Mtk.Rectangle.new_empty();
        view.get_layout(layout);
        const viewScale = view.get_scale();
        let scale = viewScale;
        const [stageWidth, stageHeight] = global.stage.get_size();
        const fullStage = native !== viewFramebuffer &&
            [1, 1.25].includes(native.get_width() / stageWidth) &&
            native.get_height() === Math.round(stageHeight * native.get_width() / stageWidth);
        if (fullStage)
            scale = native.get_width() / stageWidth;
        if (![layout.x, layout.y, layout.width, layout.height].every(Number.isInteger) ||
            layout.width <= 0 || layout.height <= 0 ||
            (!fullStage && (native.get_width() !== layout.width * scale ||
                native.get_height() !== layout.height * scale)))
            throw new Error(`window capture view does not have a guaranteed native pixel grid: ` +
                `framebuffer ${native.get_width()}x${native.get_height()}, ` +
                `view ${layout.x},${layout.y} ${layout.width}x${layout.height} @ ${scale}, ` +
                `stage ${stageWidth}x${stageHeight}`);
        if (native !== viewFramebuffer) {
            const projection = native.get_projection_matrix().to_float();
            const viewProjection = viewFramebuffer.get_projection_matrix().to_float();
            if (!fullStage || native.get_viewport_x() !== 0 ||
                native.get_viewport_y() !== 0 ||
                native.get_viewport_width() !== native.get_width() ||
                native.get_viewport_height() !== native.get_height() ||
                projection.length !== viewProjection.length ||
                !projection.every((value: any, index: number) => value === viewProjection[index]))
                throw new Error('window capture is not aligned with the native stage view');
        }
        const originX = fullStage ? 0 : layout.x;
        const originY = fullStage ? 0 : layout.y;
        const left = Math.max(0, Math.floor((before.stageX - originX) * scale));
        const top = Math.max(0, Math.floor((before.stageY - originY) * scale));
        const right = Math.min(native.get_width(), Math.ceil((before.stageX + before.width - originX) * scale));
        const bottom = Math.min(native.get_height(), Math.ceil((before.stageY + before.height - originY) * scale));
        const width = right - left;
        const height = bottom - top;
        if (width <= 0 || height <= 0)
            return null;
        let target = entry.targets.get(view);
        if (!target || target.native !== native ||
            target.texture.get_width() !== width || target.texture.get_height() !== height) {
            const texture = sh().Cogl.Texture2D.new_with_size(native.get_context(), width, height);
            texture.set_auto_mipmap(false);
            const framebuffer = sh().Cogl.Offscreen.new_with_texture(texture);
            if (!framebuffer.allocate())
                throw new Error('window capture framebuffer allocation failed');
            target = {native, texture, framebuffer};
            entry.targets.set(view, target);
        }
        const framebuffer = target.framebuffer;
        framebuffer.clear4f(sh().Cogl.BufferBit.COLOR, 0, 0, 0, 0);
        framebuffer.set_projection_matrix(native.get_projection_matrix());
        framebuffer.set_modelview_matrix(native.get_modelview_matrix());
        // The borrowed matrix already includes the backdrop's allocation.
        framebuffer.translate(-before.x, -before.y, 0);
        framebuffer.set_viewport(native.get_viewport_x() - left, native.get_viewport_y() - top,
            native.get_viewport_width(), native.get_viewport_height());
        context.push_framebuffer(framebuffer);
        let restored = false;
        try {
            entry.actor.inhibit_culling();
            try {
                entry.actor.paint(context);
            } finally {
                entry.actor.uninhibit_culling();
            }
        } finally {
            context.pop_framebuffer();
            restored = context.get_framebuffer() === native;
        }
        if (!restored)
            throw new Error('window capture did not restore the borrowed framebuffer');
        if (state.captureReentered)
            throw new Error('recursive window capture suppressed');
        const after = windowGeometry(entry, state.active());
        if (!after || Object.keys(before).some(key => before[key as keyof Geometry] !== after[key as keyof Geometry]) ||
            !matches(entry.backdrop) ||
            entry.actor.get_previous_sibling() !== entry.backdrop)
            throw new Error('window geometry changed during capture');
        const afterLayout = sh().Mtk.Rectangle.new_empty();
        view.get_layout(afterLayout);
        if (context.get_framebuffer() !== native || view.get_framebuffer() !== viewFramebuffer ||
            !entry.actor.peek_stage_views().includes(view) || view.get_scale() !== viewScale ||
            ['x', 'y', 'width', 'height'].some(key =>
                (layout as any)[key] !== (afterLayout as any)[key]))
            throw new Error('window capture view changed during paint');
        return {geometryVerified: true, texture: target.texture,
            x: originX + left / scale - before.stageX, y: originY + top / scale - before.stageY,
            width: width / scale, height: height / scale};
    } catch (error) {
        entry.targets.clear();
        throw error;
    } finally {
        state.capturing = false;
    }
}
