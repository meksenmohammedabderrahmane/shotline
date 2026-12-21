/**
 * The edit, as one GPU shader (Skia runtime effect, SkSL). Runs on every pixel
 * of the image, so the same code drives the live preview and the full-size export.
 *
 * Order: detail (structure, sharpen) on the input, then white balance and
 * exposure in linear light, then tone (highlights, shadows, whites, blacks,
 * contrast), then color (vibrance, saturation), vignette and, for brightening
 * edits, a soft highlight shoulder so bright areas roll off instead of clipping.
 *
 * Coordinates: `size` is the image size in shader units and `texel` one image
 * pixel in shader units (1 when rendering at image resolution).
 */
import { EDIT_KEYS, EditParams } from './params';

export const EDIT_SKSL = `
uniform shader image;
uniform float2 size;
uniform float2 texel;
${EDIT_KEYS.map((k) => `uniform float ${k};`).join('\n')}

const float3 LUMA = float3(0.2126, 0.7152, 0.0722);

float lumaOf(float3 c) { return dot(c, LUMA); }
float sampleY(float2 p) { return lumaOf(image.eval(p).rgb); }
float3 toLinear(float3 c) { return pow(max(c, float3(0.0)), float3(2.2)); }
float3 toGamma(float3 c) { return pow(max(c, float3(0.0)), float3(1.0 / 2.2)); }
float shoulder(float x) { return x < 0.85 ? x : 0.85 + 0.15 * (1.0 - exp(-(x - 0.85) / 0.15)); }

half4 main(float2 xy) {
  float3 c = image.eval(xy).rgb;
  float y0 = lumaOf(c);

  // Detail: local contrast (structure) from a wide ring blur, fine sharpening from neighbors.
  float r = 0.012 * max(size.x, size.y);
  float blur = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988;
    float rr = mod(float(i), 2.0) < 0.5 ? r : r * 0.5;
    blur += sampleY(xy + float2(cos(a), sin(a)) * rr);
  }
  blur /= 12.0;
  float near = 0.25 * (sampleY(xy + float2(texel.x, 0.0)) + sampleY(xy - float2(texel.x, 0.0))
                     + sampleY(xy + float2(0.0, texel.y)) + sampleY(xy - float2(0.0, texel.y)));
  float mid = 1.0 - abs(y0 * 2.0 - 1.0);
  float detail = structure * 0.9 * (y0 - blur) * (0.4 + 0.6 * mid) + sharpen * 1.5 * (y0 - near);
  c += clamp(detail, -0.15, 0.15);

  // White balance and exposure in linear light.
  float3 lin = toLinear(c);
  float3 wb = float3(1.0 + 0.15 * temperature, 1.0 - 0.12 * tint, 1.0 - 0.15 * temperature);
  wb /= lumaOf(wb);
  lin *= wb * exp2(exposure);
  c = toGamma(lin);

  // Tone, on luminance; color follows by ratio (additive in deep shadows).
  float y = lumaOf(c);
  float shadowMask = (1.0 - smoothstep(0.0, 0.5, y)) * smoothstep(0.0, 0.1, y);
  float highlightMask = smoothstep(0.5, 1.0, y);
  float ny = y + 0.18 * shadows * shadowMask + 0.18 * highlights * highlightMask;
  float bp = -0.08 * blacks;
  float wp = 1.0 - 0.10 * whites;
  ny = (ny - bp) / (wp - bp);
  float t = clamp(ny, 0.0, 1.0);
  float curve = t * t * (3.0 - 2.0 * t);
  ny = ny + 2.0 * contrast * (curve - t);
  float3 byRatio = c * (ny / max(y, 0.001));
  float3 byAdd = c + (ny - y);
  c = mix(byAdd, byRatio, smoothstep(0.02, 0.15, y));

  // Color: vibrance favors muted colors, saturation is uniform.
  float g = lumaOf(c);
  float chroma = clamp(max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), 0.0, 1.0);
  c = mix(float3(g), c, 1.0 + saturation + vibrance * (1.0 - chroma));

  // Vignette.
  float aspect = size.x / size.y;
  float2 uv = xy / size - 0.5;
  uv.x *= aspect;
  float d = length(uv) / length(float2(0.5 * aspect, 0.5));
  c *= 1.0 - vignette * 0.55 * smoothstep(0.45, 1.05, d);

  // Brightening edits roll highlights off instead of clipping; neutral stays untouched.
  float3 rolled = float3(shoulder(c.r), shoulder(c.g), shoulder(c.b));
  c = mix(c, rolled, clamp(max(exposure, 0.0) * 2.0 + max(whites, 0.0), 0.0, 1.0));
  return half4(half3(clamp(c, 0.0, 1.0)), 1.0);
}
`;

export type ShaderGeometry = { width: number; height: number; texel: number };

/** Uniforms as a name map (declarative <Shader uniforms>). */
export function editUniforms(p: EditParams, g: ShaderGeometry): Record<string, number | number[]> {
  const u: Record<string, number | number[]> = { size: [g.width, g.height], texel: [g.texel, g.texel] };
  for (const k of EDIT_KEYS) u[k] = p[k];
  return u;
}

/** Uniforms as a flat array in declaration order (RuntimeEffect.makeShaderWithChildren). */
export function editUniformArray(p: EditParams, g: ShaderGeometry): number[] {
  return [g.width, g.height, g.texel, g.texel, ...EDIT_KEYS.map((k) => p[k])];
}
