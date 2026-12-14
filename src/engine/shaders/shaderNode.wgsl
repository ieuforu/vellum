struct ShaderParams {
  // x: kindCode (0=live-plasma, 1=ink-wash, 2=halftone, 3=chromatic-film, 4=bayer-dither, 5=liquid-glass, 6=output)
  // y: intensity (0..1), z: scale (0..1), w: tone (0..1)
  params: vec4<f32>,
  // x: timeSec, y: hasInput (0 or 1), z: texW, w: texH
  cfg: vec4<f32>,
};

@group(0) @binding(0) var<uniform> sp: ShaderParams;
@group(0) @binding(1) var srcSampler: sampler;
@group(0) @binding(2) var srcTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  let clip = positions[vid];
  var out: VsOut;
  out.pos = vec4<f32>(clip, 0.0, 1.0);
  out.uv = vec2<f32>(clip.x * 0.5 + 0.5, 0.5 - clip.y * 0.5);
  return out;
}

fn hash21(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
  p3 = p3 + vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
  return fract((p3.x + p3.y) * p3.z);
}

fn valueNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p: vec2<f32>) -> f32 {
  var val = 0.0;
  var amp = 0.5;
  var freq = p;
  for (var i = 0; i < 4; i++) {
    val += amp * valueNoise(freq);
    freq = freq * 2.03 + vec2<f32>(17.1, 31.7);
    amp *= 0.5;
  }
  return val;
}

fn luma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

fn bayer4(coord: vec2<u32>) -> f32 {
  let x = coord.x & 3u;
  let y = coord.y & 3u;
  let idx = y * 4u + x;
  var mat = array<f32, 16>(
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0,
  );
  return (mat[idx] + 0.5) / 16.0;
}

fn evalLivePlasma(uv: vec2<f32>, time: f32, speed: f32, scale: f32, shift: f32) -> vec3<f32> {
  let t = time * (0.22 + speed * 0.9);
  let sc = 2.0 + scale * 4.5;
  let p = (uv - vec2<f32>(0.5)) * sc;

  let w1 = sin(p.x * 1.4 + t + cos(p.y * 1.2 - t * 0.7));
  let w2 = cos(p.y * 1.7 - t * 0.8 + sin(p.x * 1.3 + t * 0.5));
  let n = fbm(p * 1.25 + vec2<f32>(w1 * 0.45, w2 * 0.45) + vec2<f32>(t * 0.2, -t * 0.15));
  let field = clamp(0.5 + 0.35 * sin(n * 6.2831 + w1 * 0.8) + 0.15 * w2, 0.0, 1.0);

  // Subtle topographic contour lines
  let contour = abs(fract(field * 8.0) - 0.5);
  let line = 1.0 - smoothstep(0.03, 0.08, contour);

  let phase = shift * 6.2831;
  let c0 = vec3<f32>(0.05, 0.09, 0.18);
  let c1 = vec3<f32>(0.12, 0.42 + 0.18 * sin(phase), 0.78);
  let c2 = vec3<f32>(0.18 + 0.45 * cos(phase), 0.82, 0.68);
  let c3 = vec3<f32>(0.97, 0.72, 0.36);

  var col = mix(c0, c1, smoothstep(0.05, 0.45, field));
  col = mix(col, c2, smoothstep(0.4, 0.78, field));
  col = mix(col, c3, smoothstep(0.75, 0.98, field));
  col = mix(col, vec3<f32>(0.98, 0.99, 1.0), line * 0.28);
  return col;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let kind = i32(sp.params.x + 0.5);
  let intensity = sp.params.y;
  let scale = sp.params.z;
  let tone = sp.params.w;
  let time = sp.cfg.x;
  let hasInput = sp.cfg.y > 0.5;
  let texSize = max(sp.cfg.zw, vec2<f32>(1.0));
  let texel = 1.0 / texSize;

  // Kind 0: Procedural Live WGSL Signal Source
  if (kind == 0) {
    return vec4<f32>(evalLivePlasma(in.uv, time, intensity, scale, tone), 1.0);
  }

  // Unconnected filter placeholder pattern
  if (!hasInput) {
    let checker = ((u32(floor(in.uv.x * 18.0)) + u32(floor(in.uv.y * 12.0))) & 1u);
    let base = select(vec3<f32>(0.11, 0.13, 0.16), vec3<f32>(0.14, 0.16, 0.20), checker == 1u);
    return vec4<f32>(base, 1.0);
  }

  let orig = textureSample(srcTex, srcSampler, in.uv).rgb;

  // Kind 1: Ink Wash · 宣纸水墨化 (Rice paper fiber diffusion + Sobel sumi-e ink + vermilion accent)
  if (kind == 1) {
    // Organic rice paper fiber grain (anisotropic horizontal + vertical fibers)
    let fiberH = valueNoise(in.uv * vec2<f32>(120.0, 22.0));
    let fiberV = valueNoise(in.uv * vec2<f32>(24.0, 110.0));
    let paperNoise = fbm(in.uv * 16.0) * 0.65 + (fiberH * 0.5 + fiberV * 0.5) * 0.35;

    // Capillary ink bleed along paper fibers
    let bleed = (vec2<f32>(fiberH, fiberV) - vec2<f32>(0.5)) * texel * (2.0 + tone * 7.0);
    let pUv = clamp(in.uv + bleed, vec2<f32>(0.002), vec2<f32>(0.998));

    // 3x3 Sobel gradient for calligraphic brush ink edges
    let stepUv = texel * (1.1 + scale * 2.2);
    let tl = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(-stepUv.x, -stepUv.y)).rgb);
    let tc = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(0.0, -stepUv.y)).rgb);
    let tr = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(stepUv.x, -stepUv.y)).rgb);
    let ml = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(-stepUv.x, 0.0)).rgb);
    let mc = luma(textureSample(srcTex, srcSampler, pUv).rgb);
    let mr = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(stepUv.x, 0.0)).rgb);
    let bl = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(-stepUv.x, stepUv.y)).rgb);
    let bc = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(0.0, stepUv.y)).rgb);
    let br = luma(textureSample(srcTex, srcSampler, pUv + vec2<f32>(stepUv.x, stepUv.y)).rgb);

    let gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    let gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    let edge = clamp(sqrt(gx * gx + gy * gy) * (1.5 + scale * 2.5), 0.0, 1.0);

    // Traditional xuan paper tint + sumi-e ink washes
    let xuanPaper = vec3<f32>(0.945, 0.925, 0.882) - vec3<f32>(0.055) * (paperNoise - 0.5);
    let sumiInk = vec3<f32>(0.085, 0.095, 0.115);

    // Soft stepped wash tone modulated by paper absorbency (dry brush / feibai highlights)
    let washInput = clamp(mc + (paperNoise - 0.5) * (0.14 + tone * 0.22), 0.0, 1.0);
    let washDarkness = smoothstep(0.84, 0.16, washInput) * (0.58 + intensity * 0.4);
    let strokeInk = smoothstep(0.18, 0.62, edge) * (0.45 + scale * 0.55);
    let inkAmount = clamp(max(washDarkness * 0.85, strokeInk), 0.0, 0.96);

    var inkCol = mix(xuanPaper, sumiInk, inkAmount);

    // Preserve a restrained whisper of warm vermilion/sunlight pigment like a seal wash
    let warmth = max(0.0, orig.r - max(orig.g, orig.b) * 0.85);
    let sealTint = vec3<f32>(0.78, 0.26, 0.20);
    inkCol = mix(inkCol, sealTint, clamp(warmth * 1.4, 0.0, 0.42) * (1.0 - inkAmount * 0.5));

    return vec4<f32>(mix(orig, inkCol, intensity), 1.0);
  }

  // Kind 2: Halftone · 印刷半调网点 (Rotated print screen dots)
  if (kind == 2) {
    let pitch = 4.5 + (1.0 - scale) * 14.0;
    let px = in.uv * texSize;
    let angle = 0.54; // ~31 deg classic screen angle
    let ca = cos(angle);
    let sa = sin(angle);
    let rot = mat2x2<f32>(ca, -sa, sa, ca);
    let invRot = mat2x2<f32>(ca, sa, -sa, ca);

    let grid = rot * px / pitch;
    let cellCenter = floor(grid) + vec2<f32>(0.5);
    let samplePx = invRot * (cellCenter * pitch);
    let sampleUv = clamp(samplePx / texSize, vec2<f32>(0.0), vec2<f32>(1.0));
    let cellCol = textureSample(srcTex, srcSampler, sampleUv).rgb;

    let lum = clamp((luma(cellCol) - 0.5) * (0.85 + tone * 1.1) + 0.5, 0.0, 1.0);
    let dist = length(fract(grid) - vec2<f32>(0.5));
    let dotRadius = sqrt(1.0 - lum) * 0.56;
    let aa = 1.1 / pitch;
    let dotMask = 1.0 - smoothstep(dotRadius - aa, dotRadius + aa, dist);

    let paper = vec3<f32>(0.96, 0.95, 0.925);
    let inkTone = mix(vec3<f32>(0.08, 0.1, 0.14), cellCol * 0.65, 0.42);
    let printCol = mix(paper, inkTone, dotMask);
    return vec4<f32>(mix(orig, printCol, intensity), 1.0);
  }

  // Kind 3: Chromatic Film · 胶片色散 & 颗粒
  if (kind == 3) {
    let center = in.uv - vec2<f32>(0.5);
    let dist = length(center);
    let shift = center * (0.008 + intensity * 0.028) * (0.4 + dist);

    let r = textureSample(srcTex, srcSampler, clamp(in.uv + shift, vec2<f32>(0.0), vec2<f32>(1.0))).r;
    let g = textureSample(srcTex, srcSampler, in.uv).g;
    let b = textureSample(srcTex, srcSampler, clamp(in.uv - shift, vec2<f32>(0.0), vec2<f32>(1.0))).b;
    var col = vec3<f32>(r, g, b);

    // Filmic warm highlights & cool shadows S-curve
    col = col * col * (3.0 - 2.0 * col);
    let warmLift = vec3<f32>(1.0 + tone * 0.12, 1.0 + tone * 0.03, 1.0 - tone * 0.08);
    let coolShadow = vec3<f32>(0.01, 0.025, 0.045) * (1.0 - luma(col));
    col = clamp(col * warmLift + coolShadow, vec3<f32>(0.0), vec3<f32>(1.0));

    // Fine animated 35mm film grain
    let grain = (hash21(floor(in.uv * texSize * 0.75) + vec2<f32>(fract(time) * 193.0, fract(time * 1.7) * 97.0)) - 0.5) * (0.04 + scale * 0.14);
    col = clamp(col + vec3<f32>(grain), vec3<f32>(0.0), vec3<f32>(1.0));

    // Optical lens vignette
    let vig = 1.0 - smoothstep(0.32, 0.86, dist) * (0.28 + intensity * 0.25);
    col *= vig;
    return vec4<f32>(mix(orig, col, intensity), 1.0);
  }

  // Kind 4: Bayer Dither · 4x4 有序像素抖动
  if (kind == 4) {
    let blockPx = floor(1.0 + (1.0 - scale) * 7.0);
    let quantCoord = floor(in.uv * texSize / blockPx);
    let sampleUv = clamp((quantCoord + vec2<f32>(0.5)) * blockPx / texSize, vec2<f32>(0.0), vec2<f32>(1.0));
    let sCol = textureSample(srcTex, srcSampler, sampleUv).rgb;
    let lum = clamp(luma(sCol) + (tone - 0.5) * 0.35, 0.0, 1.0);
    let threshold = bayer4(vec2<u32>(quantCoord));

    // 3-step editorial monochrome + crisp accent quantization
    let bit = select(0.0, 1.0, lum > threshold);
    let darkInk = vec3<f32>(0.075, 0.095, 0.13);
    let lightPaper = vec3<f32>(0.945, 0.94, 0.915);
    let dithered = mix(darkInk, lightPaper, bit);
    return vec4<f32>(mix(orig, dithered, intensity), 1.0);
  }

  // Kind 5: Liquid Glass · 液态玻璃折射
  if (kind == 5) {
    let freq = 4.0 + scale * 10.0;
    let p = in.uv * freq;
    let t = time * 1.15;
    let wx = sin(p.x + t + cos(p.y * 0.8 - t * 0.6));
    let wy = cos(p.y - t * 0.9 + sin(p.x * 0.9 + t * 0.5));
    let refr = vec2<f32>(wx, wy) * (0.008 + intensity * 0.032);

    // Subtle glass prism dispersion across RGB channels
    let disp = 1.0 + tone * 0.28;
    let r = textureSample(srcTex, srcSampler, clamp(in.uv + refr * disp, vec2<f32>(0.0), vec2<f32>(1.0))).r;
    let g = textureSample(srcTex, srcSampler, clamp(in.uv + refr, vec2<f32>(0.0), vec2<f32>(1.0))).g;
    let b = textureSample(srcTex, srcSampler, clamp(in.uv + refr / disp, vec2<f32>(0.0), vec2<f32>(1.0))).b;
    var glass = vec3<f32>(r, g, b);

    // Specular caustic ridge highlight
    let ridge = pow(clamp(abs(wx * wy), 0.0, 1.0), 3.0);
    glass = clamp(glass + vec3<f32>(0.85, 0.92, 1.0) * ridge * (0.14 + tone * 0.28), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(mix(orig, glass, intensity), 1.0);
  }

  // Kind 6: Final Output (Exposure + Unsharp Mask + Soft Vignette)
  let blur = (
    textureSample(srcTex, srcSampler, clamp(in.uv + vec2<f32>(texel.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb +
    textureSample(srcTex, srcSampler, clamp(in.uv - vec2<f32>(texel.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb +
    textureSample(srcTex, srcSampler, clamp(in.uv + vec2<f32>(0.0, texel.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb +
    textureSample(srcTex, srcSampler, clamp(in.uv - vec2<f32>(0.0, texel.y), vec2<f32>(0.0), vec2<f32>(1.0))).rgb
  ) * 0.25;
  var outCol = orig + (orig - blur) * (scale * 0.65);
  outCol = outCol * (0.65 + intensity * 0.45);
  let vig = 1.0 - smoothstep(0.45, 0.95, length(in.uv - vec2<f32>(0.5))) * (tone * 0.22);
  return vec4<f32>(clamp(outCol * vig, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
