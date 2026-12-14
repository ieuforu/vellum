struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct AtlasQuad {
  rect: vec4<f32>,  // x, y, w, h (world — may be viewport-clipped slice at high zoom)
  uv: vec4<f32>,    // u0, v0, u1, v1
  props: vec4<f32>, // opacity, 0, 0, 0
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<storage, read> quads: array<AtlasQuad>;
@group(0) @binding(2) var atlasSampler: sampler;
@group(0) @binding(3) var atlasTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) opacity: f32,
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

  let q = quads[iid];
  let t = unit[vid];
  let worldPos = q.rect.xy + t * q.rect.zw;
  let zoom = u.cam.z;
  let screenPos = (worldPos - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let clipX = (screenPos.x / u.viewport.x) * 2.0 - 1.0;
  let clipY = 1.0 - (screenPos.y / u.viewport.y) * 2.0;

  var out: VsOut;
  out.pos = vec4<f32>(clipX, clipY, 0.0, 1.0);
  out.uv = vec2<f32>(mix(q.uv.x, q.uv.z, t.x), mix(q.uv.y, q.uv.w, t.y));
  out.opacity = q.props.x;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let sampleCol = textureSample(atlasTex, atlasSampler, in.uv);
  let a = sampleCol.a * in.opacity;
  if (a < 0.01) {
    discard;
  }
  return vec4<f32>(sampleCol.rgb, a);
}
