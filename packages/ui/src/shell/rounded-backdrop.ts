import {maskDeclarations, maskCode, alphaMaskDeclarations, alphaMaskLookup, type Capture, type BackdropAlphaMaskProvider, type BackdropAlphaMask} from './backdrop-shaders.js';
import {shellModules} from './mount.js';
import type {ShellModules} from './shell-modules.js';

declare const global: any;

export type {BackdropAlphaMask, BackdropAlphaMaskProvider} from './backdrop-shaders.js';

let cachedBackdrop: {modules: ShellModules; cls: any} | null = null;

/** The RoundedBackdrop GObject class of the configured Shell, created once per `configureShell`. */
export function roundedBackdropClass(): any {
    const modules = shellModules();
    if (cachedBackdrop?.modules !== modules)
        cachedBackdrop = {modules, cls: defineRoundedBackdrop(modules)};
    return cachedBackdrop.cls;
}





function defineRoundedBackdrop(modules: ShellModules) {
 const {Clutter, Cogl, Mtk, GObject} = modules as any;
return GObject.registerClass(
class RoundedBackdrop extends Clutter.Effect {
    private input: any | null = null;
    private output: any | null = null;
    private inputPipeline: any | null = null;
    private outputPipeline: any | null = null;
    private maskedPipeline: any | null = null;
    private alphaMaskProvider: BackdropAlphaMaskProvider | null = null;
    private resolvingAlphaMask = false;
    private alphaMaskReentered = false;
    private reportedAlphaMaskFailure = false;
    private alphaMaskFailure: string | null = null;
    private textureWidth = 0;
    private textureHeight = 0;
    private uniforms = new Map<string, {location: number; value: number}>();
    private maskedUniforms = new Map<string, {location: number; value: number}>();
    private reportedView = false;
    private captures = new WeakMap<any, Capture>();
    private reportedCaptureFailure = false;
    blurRadius = 12;
    saturation = 1;
    brightness = 1;
    cornerRadius = 0;
    cornerRadii: [number, number, number, number] | null = null;
    skipOpaque = false;

    /**
     * Opt in to a synchronous capture on every visible paint. The full texture must
     * already flatten client surfaces, masks and buffer transforms, top-left first,
     * in this Cogl context. Its rectangle is in this actor's local logical units.
     * A raw Meta.ShapedTexture plane is not sufficient. The caller owns freshness,
     * damage tracking and texture lifetime through the paint; no capture is cached.
     * The borrowed context and selected view are valid only during the callback.
     * Restore every borrowed state before returning or throwing; never retain it.
     * The caller must return null whenever capture cropping/transforms cannot be
     * mapped exactly by this rectangle, including unsupported window animations.
     * geometryVerified is a required caller assertion, not an alignment detector.
     * Nearest alpha sampling avoids borrowing coverage from neighbouring texels.
     * Backdrop coverage is client alpha for 0 < alpha < 1, zero otherwise.
     * Null/invalid captures suppress blur, never fall back to a rectangular blur.
     * Passing null here deliberately restores legacy unmasked behaviour.
     * Keep skipOpaque=false for window actors: actor opacity is not client alpha.
     */
    setAlphaMaskProvider(provider: BackdropAlphaMaskProvider | null) {
        if (provider !== null && typeof provider !== 'function')
            throw new TypeError('Backdrop alpha mask provider must be a function or null');
        if (provider !== this.alphaMaskProvider) {
            this.alphaMaskProvider = provider;
            this.alphaMaskFailure = null;
            this.reportedAlphaMaskFailure = false;
            this.maskedPipeline = null;
            this.maskedUniforms.clear();
        }
        this.queue_repaint();
    }

    /** Last attempted masked paint's failure; cleared on recovery or provider change. */
    get alphaMaskError(): string | null {
        return this.alphaMaskFailure;
    }

    private failAlphaMask(error: unknown) {
        this.alphaMaskFailure = String(error);
        this.maskedPipeline = null;
        this.maskedUniforms.clear();
        if (!this.reportedAlphaMaskFailure) {
            this.reportedAlphaMaskFailure = true;
            console.warn(`G-OS blur: alpha mask failed; blur suppressed (${this.alphaMaskFailure})`);
        }
    }

    private captureAlphaMask(context: any, view: any): BackdropAlphaMask | null {
        if (this.resolvingAlphaMask) {
            this.alphaMaskReentered = true;
            this.failAlphaMask('reentrant alpha mask capture');
            return null;
        }
        this.resolvingAlphaMask = true;
        this.alphaMaskReentered = false;
        try {
            const provider = this.alphaMaskProvider!;
            const mask = provider(context, view);
            if (this.alphaMaskReentered)
                throw new Error('reentrant alpha mask capture');
            if (provider !== this.alphaMaskProvider)
                throw new Error('alpha mask provider changed during capture');
            if (!mask)
                throw new Error('alpha mask capture unavailable');
            if (mask.geometryVerified !== true)
                throw new Error('alpha mask geometry has not been verified by the provider');
            if (!(mask.texture instanceof Cogl.Texture2D) ||
                mask.texture.get_width() <= 0 || mask.texture.get_height() <= 0)
                throw new TypeError('alpha mask requires a valid simple Cogl.Texture2D');
            if (![mask.x, mask.y, mask.width, mask.height].every(Number.isFinite) ||
                mask.width <= 0 || mask.height <= 0)
                throw new RangeError('alpha mask requires finite geometry with positive dimensions');
            this.alphaMaskFailure = null;
            return {geometryVerified: true, texture: mask.texture,
                x: mask.x, y: mask.y, width: mask.width, height: mask.height};
        } catch (error) {
            this.failAlphaMask(error);
            return null;
        } finally {
            this.resolvingAlphaMask = false;
        }
    }

    private prepare(width: number, height: number, source: any, x: number, y: number) {
        const usedWidth = width;
        const usedHeight = height;
        width = Math.ceil(width / 32) * 32;
        height = Math.ceil(height / 32) * 32;
        const cogl = global.stage.get_context().get_backend().get_cogl_context();
        let capture = this.captures.get(source);
        if (!capture || capture.width !== width || capture.height !== height) {
            const texture = Cogl.Texture2D.new_with_size(cogl, width, height);
            texture.set_auto_mipmap(false);
            const framebuffer = Cogl.Offscreen.new_with_texture(texture);
            if (!framebuffer.allocate())
                throw new Error('backdrop capture framebuffer allocation failed');
            framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
            const outputTexture = Cogl.Texture2D.new_with_size(cogl, width, height);
            const output = Cogl.Offscreen.new_with_texture(outputTexture);
            if (!output.allocate())
                throw new Error('backdrop output framebuffer allocation failed');
            output.orthographic(0, 0, width, height, -1, 1);
            capture = {framebuffer, output, width, height, x, y, usedWidth, usedHeight, valid: false};
            this.captures.set(source, capture);
        }
        if (capture.x !== x || capture.y !== y ||
            capture.usedWidth !== usedWidth || capture.usedHeight !== usedHeight) {
            Object.assign(capture, {x, y, usedWidth, usedHeight, valid: false});
            capture.framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
        }
        this.input = capture.framebuffer;
        this.output = capture.output;
        this.inputPipeline ??= Cogl.Pipeline.new(cogl);
        this.inputPipeline.set_layer_texture(0, this.input.get_texture());
        if (!this.outputPipeline) {
            this.outputPipeline = Cogl.Pipeline.new(cogl);
            this.outputPipeline.add_snippet(Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, maskDeclarations, maskCode));
        }
        this.outputPipeline.set_layer_texture(0, this.output.get_texture());
        this.maskedPipeline?.set_layer_texture(0, this.output.get_texture());
        this.textureWidth = width;
        this.textureHeight = height;
        return capture;
    }

    private captureBackground(capture: Capture, context: any,
        originX: number, originY: number, scale: number) {
        const source = context.get_framebuffer();
        const damage = context.get_redraw_clip();
        const bounds = new Mtk.Rectangle({
            x: capture.x, y: capture.y, width: capture.usedWidth, height: capture.usedHeight,
        });
        const remaining = Mtk.Region.create_rectangle(bounds);
        let affected = false;
        const copy = (x: number, y: number, right: number, bottom: number) => {
            if (right <= x || bottom <= y)
                return;
            if (!source.blit(capture.framebuffer, x, y, x - capture.x, y - capture.y, right - x, bottom - y))
                throw new Error('backdrop framebuffer copy failed');
            remaining.subtract_rectangle(new Mtk.Rectangle({x, y, width: right - x, height: bottom - y}));
        };
        if (!damage) {
            affected = true;
            copy(bounds.x, bounds.y, bounds.x + bounds.width, bounds.y + bounds.height);
        } else {
            // Fractional redraw clips are rounded outwards to logical pixels by Mutter.
            // Only reuse pixels safely inside an internal clip edge; refresh the rest next frame.
            const inset = Number.isInteger(scale) ? 0 : 1;
            const iterator = new Mtk.RegionIterator();
            for (iterator.init(damage); !iterator.at_end(); iterator.next()) {
                const rect = iterator.rectangle;
                const left = (rect.x - originX) * scale;
                const top = (rect.y - originY) * scale;
                const right = (rect.x + rect.width - originX) * scale;
                const bottom = (rect.y + rect.height - originY) * scale;
                affected ||= Math.floor(left) < bounds.x + bounds.width &&
                    Math.floor(top) < bounds.y + bounds.height &&
                    Math.ceil(right) > bounds.x && Math.ceil(bottom) > bounds.y;
                copy(
                    Math.floor(left) <= bounds.x ? bounds.x : Math.ceil(left + inset * scale),
                    Math.floor(top) <= bounds.y ? bounds.y : Math.ceil(top + inset * scale),
                    Math.ceil(right) >= bounds.x + bounds.width ? bounds.x + bounds.width : Math.floor(right - inset * scale),
                    Math.ceil(bottom) >= bounds.y + bounds.height ? bounds.y + bounds.height : Math.floor(bottom - inset * scale));
            }
        }
        if (remaining.is_empty()) {
            capture.valid = true;
        } else if (affected || !capture.valid) {
            // Blur samples beyond the damaged pixels. Repaint this actor once to
            // propagate those changes, without disabling partial redraws globally.
            this.queue_repaint();
        }
        return capture.valid;
    }

    private setUniform(name: string, value: number, pipeline: any) {
        const uniforms = pipeline === this.outputPipeline ? this.uniforms : this.maskedUniforms;
        let uniform = uniforms.get(name);
        if (uniform && uniform.value === value)
            return;
        if (!uniform) {
            uniform = {location: pipeline.get_uniform_location(name), value};
            uniforms.set(name, uniform);
        }
        pipeline.set_uniform_1f(uniform.location, value);
        uniform.value = value;
    }

    vfunc_paint_node(root: any, context: any) {
        const actor = this.get_actor();
        if (!actor)
            return;
        const continuePainting = () => root.add_child(Clutter.ActorNode.new(actor, -1));
        if (this.skipOpaque && actor.get_paint_opacity() === 255) {
            continuePainting();
            return;
        }
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        const [localWidth, localHeight] = actor.get_size();
        if (width <= 0 || height <= 0 || localWidth <= 0 || localHeight <= 0) {
            continuePainting();
            return;
        }
        const framebuffer = context.get_framebuffer();
        const views = actor.peek_stage_views();
        const [stageWidth, stageHeight] = global.stage.get_size();
        const screenshotScale = framebuffer.get_width() / stageWidth;
        const scaledFullStage = views.length > 0 &&
            !views.some((candidate: any) => candidate.get_framebuffer() === framebuffer) &&
            [1, 1.25].includes(screenshotScale) &&
            Math.round(stageHeight * screenshotScale) === framebuffer.get_height();
        const fullStage = scaledFullStage || views.length > 0 && views.every((candidate: any) =>
            Math.round(stageWidth * candidate.get_scale()) === framebuffer.get_width() &&
            Math.round(stageHeight * candidate.get_scale()) === framebuffer.get_height());
        const compatible = views.filter((candidate: any) =>
            candidate.get_framebuffer().get_width() === framebuffer.get_width() &&
            candidate.get_framebuffer().get_height() === framebuffer.get_height());
        const view = views.find((candidate: any) => candidate.get_framebuffer() === framebuffer) ??
            (compatible.length === 1 ? compatible[0] : fullStage ? views[0] : undefined);
        if (!view) {
            if (!this.reportedView) {
                this.reportedView = true;
                console.warn(`G-OS blur: no matching view, framebuffer=${framebuffer.get_width()}x${framebuffer.get_height()}, views=${views.map((candidate: any) => `${candidate.get_framebuffer().get_width()}x${candidate.get_framebuffer().get_height()}`)}`);
            }
            continuePainting();
            return;
        }
        const layout = Mtk.Rectangle.new_empty();
        view.get_layout(layout);
        const scale = scaledFullStage ? screenshotScale : view.get_scale();
        const originX = fullStage ? 0 : layout.x;
        const originY = fullStage ? 0 : layout.y;
        const x1 = Math.max(0, Math.floor((x - originX) * scale));
        const y1 = Math.max(0, Math.floor((y - originY) * scale));
        const x2 = Math.min(framebuffer.get_width(), Math.ceil((x + width - originX) * scale));
        const y2 = Math.min(framebuffer.get_height(), Math.ceil((y + height - originY) * scale));
        const textureWidth = x2 - x1;
        const textureHeight = y2 - y1;
        if (textureWidth <= 0 || textureHeight <= 0) {
            continuePainting();
            return;
        }
        const clipX = ((originX + x1 / scale) - x) * localWidth / width;
        const clipY = ((originY + y1 / scale) - y) * localHeight / height;
        const clipWidth = textureWidth / scale * localWidth / width;
        const clipHeight = textureHeight / scale * localHeight / height;
        const masked = this.alphaMaskProvider !== null;
        const alphaMask = masked ? this.captureAlphaMask(context, view) : null;
        if (masked && !alphaMask) {
            continuePainting();
            return;
        }
        let pipeline: any;
        try {
            const capture = this.prepare(textureWidth, textureHeight, framebuffer, x1, y1);
            if (!this.captureBackground(capture, context, originX, originY, scale)) {
                continuePainting();
                return;
            }
            pipeline = this.outputPipeline!;
            if (alphaMask) {
                if (!this.maskedPipeline) {
                    this.maskedPipeline = pipeline.copy();
                    const lookup = Cogl.Snippet.new(Cogl.SnippetHook.TEXTURE_LOOKUP, alphaMaskDeclarations, null);
                    lookup.set_replace(alphaMaskLookup);
                    // The default layer combine modulates all premultiplied components.
                    // Explicit layer 0 UVs avoid depending on a second PaintNode UV set.
                    this.maskedPipeline.add_layer_snippet(1, lookup);
                    this.maskedPipeline.set_layer_filters(1, Cogl.PipelineFilter.NEAREST, Cogl.PipelineFilter.NEAREST);
                    this.maskedPipeline.set_layer_wrap_mode(1, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
                }
                pipeline = this.maskedPipeline;
                pipeline.set_layer_texture(1, alphaMask.texture);
                this.setUniform('alpha_mask_u', (clipX - alphaMask.x) / alphaMask.width, pipeline);
                this.setUniform('alpha_mask_v', (clipY - alphaMask.y) / alphaMask.height, pipeline);
                this.setUniform('alpha_mask_u_scale', this.textureWidth / scale * localWidth / width / alphaMask.width, pipeline);
                this.setUniform('alpha_mask_v_scale', this.textureHeight / scale * localHeight / height / alphaMask.height, pipeline);
            }
        } catch (error) {
            this.captures.delete(framebuffer);
            if (masked) {
                this.failAlphaMask(error);
            } else if (!this.reportedCaptureFailure) {
                this.reportedCaptureFailure = true;
                console.warn(`G-OS blur: background capture failed; blur suppressed (${String(error)})`);
            }
            continuePainting();
            return;
        }
        this.setUniform('surface_width', localWidth, pipeline);
        this.setUniform('surface_height', localHeight, pipeline);
        this.setUniform('clip_x', clipX, pipeline);
        this.setUniform('clip_y', clipY, pipeline);
        // The shader receives cropped UVs, so its coordinate extent includes allocation padding.
        this.setUniform('texture_width', this.textureWidth / scale * localWidth / width, pipeline);
        this.setUniform('texture_height', this.textureHeight / scale * localHeight / height, pipeline);
        this.setUniform('corner_top_left', this.cornerRadii?.[0] ?? this.cornerRadius, pipeline);
        this.setUniform('corner_top_right', this.cornerRadii?.[1] ?? this.cornerRadius, pipeline);
        this.setUniform('corner_bottom_left', this.cornerRadii?.[2] ?? this.cornerRadius, pipeline);
        this.setUniform('corner_bottom_right', this.cornerRadii?.[3] ?? this.cornerRadius, pipeline);
        this.setUniform('pixel_scale', scale * width / localWidth, pipeline);
        this.setUniform('surface_opacity', actor.get_paint_opacity() / 255, pipeline);
        this.setUniform('saturation', this.saturation, pipeline);
        this.setUniform('brightness', this.brightness, pipeline);

        const outputBox = new Clutter.ActorBox({
            x1: clipX, y1: clipY, x2: clipX + clipWidth, y2: clipY + clipHeight,
        });
        const textureBox = new Clutter.ActorBox({x1: 0, y1: 0, x2: textureWidth, y2: textureHeight});
        const output = Clutter.LayerNode.new_to_framebuffer(this.output!, pipeline);
        root.add_child(output);
        const u2 = textureWidth / this.textureWidth;
        const v2 = textureHeight / this.textureHeight;
        output.add_texture_rectangle(outputBox, 0, 0, u2, v2);
        const blur = Clutter.BlurNode.new(textureWidth, textureHeight, this.blurRadius * scale);
        output.add_child(blur);
        blur.add_rectangle(textureBox);
        const input = Clutter.PipelineNode.new(this.inputPipeline!);
        blur.add_child(input);
        input.add_texture_rectangle(textureBox, 0, 0, u2, v2);
        continuePainting();
    }
});

}
