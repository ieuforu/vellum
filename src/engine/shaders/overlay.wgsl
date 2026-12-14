struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct OverlayItem {
  rect: vec4<f32>,   // mode 0: x, y, w, h; mode 1: x0, y0, x1, y1 (world)
  color: vec4<f32>,  // r, g, b, strokeAlpha
  params: vec4<f32>, // strokePx, fillAlpha, radiusPx, mode (0=box, 1=line)
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<storage, read> items: array<OverlayItem>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) localPx: vec2<f32>,
  @location(1) halfSizePx: vec2<f32>,
  @location(2) color: vec4<f32>,
  @location(3) params: vec4<f32>,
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

  let item = items[iid];
  let zoom = u.cam.z;
  let corner = corners[vid];
  var out: VsOut;
  out.color = item.color;
  out.params = item.params;

  if (item.params.w > 0.5) {
    // Line segment mode: rect = (x0, y0, x1, y1)
    let p0 = (item.rect.xy - u.cam.xy) * zoom + u.viewport.xy * 0.5;
    let p1 = (item.rect.zw - u.cam.xy) * zoom + u.viewport.xy * 0.5;
    let delta = p1 - p0;
    let len = max(length(delta), 0.001);
    let dir = delta / len;
    let norm = vec2<f32>(-dir.y, dir.x);
    let halfW = max(1.0, item.params.x * 0.5 + 1.0);
    let mid = (p0 + p1) * 0.5;
    let screenPos = mid + dir * (corner.x * len * 0.5) + norm * (corner.y * halfW);

    out.pos = vec4<f32>(
      (screenPos.x / u.viewport.x) * 2.0 - 1.0,
      1.0 - (screenPos.y / u.viewport.y) * 2.0,
      0.0,
      1.0,
    );
    out.localPx = vec2<f32>(corner.x * len * 0.5, corner.y * halfW);
    out.halfSizePx = vec2<f32>(len * 0.5, halfW);
    return out;
  }

  // Axis-aligned box mode in screen pixels
  let p0 = (item.rect.xy - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let sizePx = item.rect.zw * zoom;
  let halfPx = max(sizePx * 0.5, vec2<f32>(0.5));
  let centerPx = p0 + sizePx * 0.5;
  let pad = item.params.x + 2.0;
  let localPx = corner * (halfPx + vec2<f32>(pad));
  let screenPos = centerPx + localPx;

  out.pos = vec4<f32>(
    (screenPos.x / u.viewport.x) * 2.0 - 1.0,
    1.0 - (screenPos.y / u.viewport.y) * 2.0,
    0.0,
    1.0,
  );
  out.localPx = localPx;
  out.halfSizePx = halfPx;
  return out;
}

fn sdBox(p: vec2<f32>, b: vec2<f32>) -> f32 {
  let d = abs(p) - b;
  return length(max(d, vec2<f32>(0.0))) + min(max(d.x, d.y), 0.0);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  if (in.params.w > 0.5) {
    let dist = abs(in.localPx.y);
    let halfStroke = max(0.5, in.params.x * 0.5);
    let a = (1.0 - smoothstep(halfStroke - 0.5, halfStroke + 0.6, dist)) * in.color.a;
    if (a < 0.01) {
      discard;
    }
    return vec4<f32>(in.color.rgb, a);
  }

  let d = sdBox(in.localPx, in.halfSizePx);
  let inside = 1.0 - smoothstep(-0.75, 0.75, d);
  let borderWidth = max(1.0, in.params.x);
  let inner = 1.0 - smoothstep(-borderWidth - 0.75, -borderWidth + 0.75, d);
  let border = clamp(inside - inner, 0.0, 1.0);

  let a = max(inside * in.params.y, border * in.color.a);
  if (a < 0.005) {
    discard;
  }
  return vec4<f32>(in.color.rgb, a);
}
