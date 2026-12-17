/** A Cogl texture of the Shell, typed loosely here (GEF reads it structurally). */
type CoglTexture2D = any;


// GLSL snippets and types of RoundedBackdrop: rounded corners, saturation and brightness of the blurred backdrop.

export const maskDeclarations = `
uniform float surface_width;
uniform float surface_height;
uniform float clip_x;
uniform float clip_y;
uniform float texture_width;
uniform float texture_height;
uniform float corner_top_left;
uniform float corner_top_right;
uniform float corner_bottom_left;
uniform float corner_bottom_right;
uniform float pixel_scale;
uniform float surface_opacity;
uniform float saturation;
uniform float brightness;
`;

export const maskCode = `
vec2 p = vec2(clip_x, clip_y) + cogl_tex_coord_in[0].st * vec2(texture_width, texture_height);
vec4 r = vec4(corner_top_left, corner_top_right, corner_bottom_left, corner_bottom_right);
float factor = min(1.0, min(min(surface_width / max(r.x + r.y, 0.0001),
                                  surface_width / max(r.z + r.w, 0.0001)),
                              min(surface_height / max(r.x + r.z, 0.0001),
                                  surface_height / max(r.y + r.w, 0.0001))));
r = floor(r * factor);
float distance = max(max(-p.x, p.x - surface_width), max(-p.y, p.y - surface_height));
if (p.x < r.x && p.y < r.x)
    distance = max(distance, length(p - vec2(r.x, r.x)) - r.x);
if (p.x > surface_width - r.y && p.y < r.y)
    distance = max(distance, length(p - vec2(surface_width - r.y, r.y)) - r.y);
if (p.x < r.z && p.y > surface_height - r.z)
    distance = max(distance, length(p - vec2(r.z, surface_height - r.z)) - r.z);
if (p.x > surface_width - r.w && p.y > surface_height - r.w)
    distance = max(distance, length(p - vec2(surface_width - r.w, surface_height - r.w)) - r.w);
float edge = 0.5 / pixel_scale;
float luminance = dot(cogl_color_out.rgb, vec3(0.2126, 0.7152, 0.0722));
cogl_color_out.rgb = clamp(mix(vec3(luminance), cogl_color_out.rgb, saturation) * brightness,
                           vec3(0.0), vec3(cogl_color_out.a));
cogl_color_out *= surface_opacity * (1.0 - smoothstep(-edge, edge, distance));
`;

export interface BackdropAlphaMask {
    /** Caller verified that the flattened pixels map exactly to this rectangle. */
    geometryVerified: true;
    texture: CoglTexture2D;
    x: number;
    y: number;
    width: number;
    height: number;
}

export type BackdropAlphaMaskProvider = (
    context: any, view: any,
) => BackdropAlphaMask | null;

export const alphaMaskDeclarations = `
uniform float alpha_mask_u;
uniform float alpha_mask_v;
uniform float alpha_mask_u_scale;
uniform float alpha_mask_v_scale;
`;

export const alphaMaskLookup = `
vec2 uv = vec2(alpha_mask_u, alpha_mask_v) +
    cogl_tex_coord_in[0].st * vec2(alpha_mask_u_scale, alpha_mask_v_scale);
float coverage = 0.0;
if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
    float alpha = texture2D(cogl_sampler, uv).a;
    coverage = alpha < 1.0 ? alpha : 0.0;
}
cogl_texel = vec4(coverage);
`;

export type Capture = {
    framebuffer: any;
    output: any;
    width: number;
    height: number;
    x: number;
    y: number;
    usedWidth: number;
    usedHeight: number;
    valid: boolean;
};

