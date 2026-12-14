struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct EdgeInstance {
  p0p1: vec4<f32>,    // x0, y0, cx1, cy1
  p2p3: vec4<f32>,    // cx2, cy2, x3, y3
  color: vec4<f32>,   // r, g, b, a
  params: vec4<f32>,  // widthPx, animated, phase, highlight
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<storage, read> edges: array<EdgeInstance>;

const SEGMENTS: u32 = 20u;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>, // x = t in [0,1], y = signed cross offset in [-1,1]
  @location(1) color: vec4<f32>,
  @location(2) params: vec4<f32>,
  @location(3) halfWidthPx: f32,
};

fn cubicBezier(p0: vec2<f32>, p1: vec2<f32>, p2: vec2<f32>, p3: vec2<f32>, t: f32) -> vec2<f32> {
  let mt = 1.0 - t;
  let mt2 = mt * mt;
  let t2 = t * t;
  return mt2 * mt * p0 + 3.0 * mt2 * t * p1 + 3.0 * mt * t2 * p2 + t2 * t * p3;
}

fn cubicTangent(p0: vec2<f32>, p1: vec2<f32>, p2: vec2<f32>, p3: vec2<f32>, t: f32) -> vec2<f32> {
  let mt = 1.0 - t;
  return 3.0 * mt * mt * (p1 - p0) + 6.0 * mt * t * (p2 - p1) + 3.0 * t * t * (p3 - p2);
}

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  let segIdx = vid / 6u;
  let localVert = vid % 6u;

  // Triangle pair for segment [segIdx, segIdx + 1]
  var tOff = array<f32, 6>(0.0, 1.0, 0.0, 0.0, 1.0, 1.0);
  var sideArr = array<f32, 6>(-1.0, -1.0, 1.0, 1.0, -1.0, 1.0);

  let t = (f32(segIdx) + tOff[localVert]) / f32(SEGMENTS);
  let side = sideArr[localVert];

  let edge = edges[iid];
  let p0 = edge.p0p1.xy;
  let p1 = edge.p0p1.zw;
  let p2 = edge.p2p3.xy;
  let p3 = edge.p2p3.zw;

  let pt = cubicBezier(p0, p1, p2, p3, t);
  let tanVec = cubicTangent(p0, p1, p2, p3, t);
  let tanLen = max(length(tanVec), 0.0001);
  let normal = vec2<f32>(-tanVec.y / tanLen, tanVec.x / tanLen);

  let zoom = u.cam.z;
  let halfWidthPx = max(0.85, edge.params.x * 0.5) + 1.5;
  let offsetWorld = (halfWidthPx / max(zoom, 0.01)) * side;
  let worldPos = pt + normal * offsetWorld;

  let screenPos = (worldPos - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let clipX = (screenPos.x / u.viewport.x) * 2.0 - 1.0;
  let clipY = 1.0 - (screenPos.y / u.viewport.y) * 2.0;

  var out: VsOut;
  out.pos = vec4<f32>(clipX, clipY, 0.0, 1.0);
  out.uv = vec2<f32>(t, side);
  out.color = edge.color;
  out.params = edge.params;
  out.halfWidthPx = halfWidthPx;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let distPx = abs(in.uv.y) * in.halfWidthPx;
  let coreHalf = max(0.65, in.params.x * 0.5);
  let alphaEdge = 1.0 - smoothstep(coreHalf - 0.55, coreHalf + 0.85, distPx);

  if (alphaEdge < 0.01) {
    discard;
  }

  var rgb = in.color.rgb;
  var alpha = in.color.a * alphaEdge;

  // Flowing energy signal pulse along active cubic Bezier curves
  if (in.params.y > 0.5) {
    let head = fract(u.viewport.z * 0.38 + in.params.z);
    let diff = fract(in.uv.x - head + 1.0);
    let tail = smoothstep(0.24, 0.0, diff) * smoothstep(0.0, 0.02, diff);
    let glow = tail * 0.85;
    rgb = mix(rgb, vec3<f32>(1.0), glow * 0.55);
    alpha = clamp(alpha + glow * 0.55 * alphaEdge, 0.0, 1.0);
  }

  if (in.params.w > 0.5) {
    rgb = mix(rgb, vec3<f32>(1.0), 0.25);
    alpha = clamp(alpha * 1.35, 0.0, 1.0);
  }

  return vec4<f32>(rgb, alpha);
}
