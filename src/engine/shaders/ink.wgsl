struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct InkSegment {
  pts: vec4<f32>,   // x0, y0, x1, y1 (world)
  radii: vec4<f32>, // r0, r1, opacity, 0 (world radii)
  color: vec4<f32>, // r, g, b, a
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<storage, read> segments: array<InkSegment>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) worldPos: vec2<f32>,
  @location(1) p0: vec2<f32>,
  @location(2) p1: vec2<f32>,
  @location(3) radii: vec4<f32>,
  @location(4) color: vec4<f32>,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VsOut {
  var unit = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(1.0, 1.0),
  );

  let seg = segments[iid];
  let p0 = seg.pts.xy;
  let p1 = seg.pts.zw;
  let zoom = u.cam.z;
  let maxR = max(seg.radii.x, seg.radii.y) + (2.5 / max(zoom, 0.02));

  let minP = min(p0, p1) - vec2<f32>(maxR);
  let maxP = max(p0, p1) + vec2<f32>(maxR);
  let worldPos = mix(minP, maxP, unit[vid]);

  let screenPos = (worldPos - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let clipX = (screenPos.x / u.viewport.x) * 2.0 - 1.0;
  let clipY = 1.0 - (screenPos.y / u.viewport.y) * 2.0;

  var out: VsOut;
  out.pos = vec4<f32>(clipX, clipY, 0.0, 1.0);
  out.worldPos = worldPos;
  out.p0 = p0;
  out.p1 = p1;
  out.radii = seg.radii;
  out.color = seg.color;
  return out;
}

// Smooth tapered segment signed distance (approximated capsule with linear radius interpolation)
fn sdTaperedCapsule(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>, r1: f32, r2: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let lenSq = dot(ba, ba);
  let h = select(0.0, clamp(dot(pa, ba) / lenSq, 0.0, 1.0), lenSq > 0.00001);
  let r = mix(r1, r2, h);
  return length(pa - ba * h) - r;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let pxWorld = 1.0 / max(u.cam.z, 0.001);
  let d = sdTaperedCapsule(in.worldPos, in.p0, in.p1, in.radii.x, in.radii.y);
  let aa = pxWorld * 0.9;
  let alpha = (1.0 - smoothstep(-aa, aa, d)) * in.color.a * in.radii.z;
  if (alpha < 0.01) {
    discard;
  }
  return vec4<f32>(in.color.rgb, alpha);
}
