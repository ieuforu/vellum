struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct CardInstance {
  rect: vec4<f32>,    // x, y, w, h (world)
  style: vec4<f32>,   // radius, kind (0 card,1 frame,2 media,3 note), accentIdx, flags (bit0 sel, bit1 hov, bit2 edit)
  fill: vec4<f32>,    // r, g, b, a
  stroke: vec4<f32>,  // r, g, b, accentPack
  accent: vec4<f32>,  // accent r, g, b, elevation
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<storage, read> cards: array<CardInstance>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) localPos: vec2<f32>,   // world units centered on card
  @location(1) halfSize: vec2<f32>,   // world half-size
  @location(2) style: vec4<f32>,
  @location(3) fill: vec4<f32>,
  @location(4) stroke: vec4<f32>,
  @location(5) accent: vec4<f32>,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
  );

  let card = cards[iid];
  let halfSize = card.rect.zw * 0.5;
  let center = card.rect.xy + halfSize;
  let zoom = u.cam.z;
  let isFrame = card.style.y > 0.5 && card.style.y < 1.5;

  // Shrink quad padding tightly when zoomed out so 100k overview has near-zero overdraw
  let shadowFade = smoothstep(0.08, 0.24, zoom);
  let shadowWorld = select(38.0 * shadowFade, 6.0, isFrame) + (3.5 / max(zoom, 0.04));
  let paddedHalf = halfSize + vec2<f32>(shadowWorld, shadowWorld);
  let local = corners[vid] * paddedHalf;
  let worldPos = center + local;

  let screenPos = (worldPos - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let clipX = (screenPos.x / u.viewport.x) * 2.0 - 1.0;
  let clipY = 1.0 - (screenPos.y / u.viewport.y) * 2.0;

  var out: VsOut;
  out.pos = vec4<f32>(clipX, clipY, 0.0, 1.0);
  out.localPos = local;
  out.halfSize = halfSize;
  out.style = card.style;
  out.fill = card.fill;
  out.stroke = card.stroke;
  out.accent = card.accent;
  return out;
}

// Exact rounded box signed distance function
fn sdRoundedBox(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
  let q = abs(p) - b + vec2<f32>(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2<f32>(0.0))) - r;
}

// Fast smooth erf() approximation by Evan Wallace (Figma analytic box shadow technique)
fn erfApprox(x: vec2<f32>) -> vec2<f32> {
  let s = sign(x);
  let a = abs(x);
  let t = 1.0 + (0.278393 + (0.230389 + 0.078108 * (a * a)) * a) * a;
  let t2 = t * t;
  return s - s / (t2 * t2);
}

fn analyticBoxShadow(p: vec2<f32>, halfSize: vec2<f32>, sigma: f32) -> f32 {
  let query = p;
  let low = query + halfSize;
  let high = query - halfSize;
  let inv = 1.0 / (max(sigma, 0.5) * 1.41421356);
  let integral = 0.5 * (erfApprox(low * inv) - erfApprox(high * inv));
  return clamp(integral.x * integral.y, 0.0, 1.0);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let zoom = u.cam.z;
  let pxWorld = 1.0 / max(zoom, 0.001);
  let r = min(in.style.x, min(in.halfSize.x, in.halfSize.y));
  let flags = u32(in.style.w + 0.5);
  let isSelected = (flags & 1u) != 0u;
  let isHovered = (flags & 2u) != 0u;
  let isFrame = in.style.y > 0.5 && in.style.y < 1.5;
  let isLight = u.viewport.w > 0.5;

  let d = sdRoundedBox(in.localPos, in.halfSize, r);
  let aa = pxWorld * 0.9;

  // 1. Analytic Gaussian drop shadow (no separate blur pass!)
  var outRgb = vec3<f32>(0.0);
  var outA = 0.0;

  if (!isFrame && zoom > 0.08) {
    let elev = in.accent.w + select(0.0, 0.55, isSelected);
    let shadowOffset = vec2<f32>(0.0, 6.0 + elev * 5.0);
    let sigma = 9.0 + elev * 7.0;
    let shadowMask = analyticBoxShadow(in.localPos - shadowOffset, in.halfSize - vec2<f32>(2.0), sigma);
    let shadowStrength = select(0.42, 0.14, isLight) * smoothstep(0.08, 0.28, zoom);
    let sAlpha = shadowMask * shadowStrength * smoothstep(-aa, aa * 2.0, d);
    let shadowCol = select(vec3<f32>(0.0, 0.0, 0.0), vec3<f32>(0.07, 0.10, 0.14), isLight);
    outRgb = shadowCol * sAlpha;
    outA = sAlpha;
  }

  // 2. Interior fill
  let fillMask = 1.0 - smoothstep(-aa, aa, d);
  if (fillMask > 0.001) {
    var baseRgb = in.fill.rgb;
    var baseA = in.fill.a;

    if (!isFrame) {
      // Subtle vertical sheen in dark Studio mode (no loud colored top stripe)
      let vGrad = clamp((in.localPos.y / max(in.halfSize.y, 1.0)) * 0.5 + 0.5, 0.0, 1.0);
      if (!isLight) {
        baseRgb = baseRgb + vec3<f32>(0.015) * (1.0 - vGrad);
      }

      // Automatic LOD skeleton bars when zoomed far out (replaces text cleanly like Figma)
      let lodFade = smoothstep(0.42, 0.24, zoom) * smoothstep(0.04, 0.11, zoom);
      if (lodFade > 0.01) {
        let uLocal = (in.localPos.x + in.halfSize.x) / max(in.halfSize.x * 2.0, 1.0);
        let vLocal = (in.localPos.y + in.halfSize.y) / max(in.halfSize.y * 2.0, 1.0);
        let bar1 = step(0.08, uLocal) * step(uLocal, 0.68) * step(0.24, vLocal) * step(vLocal, 0.37);
        let bar2 = step(0.08, uLocal) * step(uLocal, 0.86) * step(0.48, vLocal) * step(vLocal, 0.57);
        let bar3 = step(0.08, uLocal) * step(uLocal, 0.58) * step(0.65, vLocal) * step(vLocal, 0.74);
        let skel = max(bar1 * 0.85, max(bar2, bar3) * 0.5);
        let skelCol = select(vec3<f32>(0.76, 0.84, 0.92), vec3<f32>(0.22, 0.29, 0.36), isLight);
        baseRgb = mix(baseRgb, skelCol, skel * lodFade * 0.32);
      }
    }

    // Ultra-subtle hairline edge; clean cobalt focus ring only when selected
    let strokePx = select(1.0, 1.65, isSelected);
    let strokeWorld = strokePx * pxWorld;
    let innerMask = 1.0 - smoothstep(-strokeWorld - aa, -strokeWorld + aa, d);
    let borderMask = clamp(fillMask - innerMask, 0.0, 1.0);

    var borderCol = in.stroke.rgb;
    var borderMix = in.stroke.a;
    if (isSelected) {
      borderCol = select(vec3<f32>(0.38, 0.65, 0.98), vec3<f32>(0.15, 0.39, 0.92), isLight);
      borderMix = 0.95;
    } else if (isHovered) {
      borderCol = select(vec3<f32>(0.82, 0.86, 0.92), vec3<f32>(0.15, 0.20, 0.28), isLight);
      borderMix = select(0.26, 0.18, isLight);
    }

    // Premultiplied alpha compositing over shadow
    let cardRgb = mix(baseRgb, borderCol, borderMask * borderMix);
    let cardA = max(baseA, borderMask * borderMix) * fillMask;
    outRgb = cardRgb * cardA + outRgb * (1.0 - cardA);
    outA = cardA + outA * (1.0 - cardA);
  }

  // 3. Soft, restrained selection halo
  if (isSelected) {
    let haloWidth = 3.5 * pxWorld;
    let halo = (1.0 - smoothstep(0.0, haloWidth, d)) * smoothstep(-aa, aa, d);
    let haloCol = select(vec3<f32>(0.38, 0.65, 0.98), vec3<f32>(0.15, 0.39, 0.92), isLight);
    let haloA = halo * 0.16;
    outRgb = haloCol * haloA + outRgb * (1.0 - haloA);
    outA = haloA + outA * (1.0 - haloA);
  }

  if (outA < 0.002) {
    discard;
  }

  // Output straight RGBA for standard src-alpha blending
  return vec4<f32>(outRgb / max(outA, 0.0001), outA);
}
