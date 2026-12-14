struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,
  gridColor: vec4<f32>,
};

struct PreviewQuadUniform {
  rect: vec4<f32>,  // x, y, w, h (world)
  props: vec4<f32>, // cornerRadiusWorld, opacity, 0, 0
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;
@group(0) @binding(1) var<uniform> pq: PreviewQuadUniform;
@group(0) @binding(2) var previewSampler: sampler;
@group(0) @binding(3) var previewTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) localPos: vec2<f32>,
  @location(2) halfSize: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  var unit = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 0.0),
    vec2<f32>(1.0, 1.0),
  );

  let t = unit[vid];
  let worldPos = pq.rect.xy + t * pq.rect.zw;
  let zoom = u.cam.z;
  let screenPos = (worldPos - u.cam.xy) * zoom + u.viewport.xy * 0.5;
  let clipX = (screenPos.x / u.viewport.x) * 2.0 - 1.0;
  let clipY = 1.0 - (screenPos.y / u.viewport.y) * 2.0;

  var out: VsOut;
  out.pos = vec4<f32>(clipX, clipY, 0.0, 1.0);
  out.uv = t;
  out.halfSize = pq.rect.zw * 0.5;
  out.localPos = (t - vec2<f32>(0.5)) * pq.rect.zw;
  return out;
}

fn sdRoundedBox(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
  let q = abs(p) - b + vec2<f32>(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2<f32>(0.0))) - r;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let texCol = textureSample(previewTex, previewSampler, in.uv);
  let r = min(pq.props.x, min(in.halfSize.x, in.halfSize.y));
  let pxWorld = 1.0 / max(u.cam.z, 0.001);
  let d = sdRoundedBox(in.localPos, in.halfSize, r);
  let mask = 1.0 - smoothstep(-pxWorld, pxWorld, d);
  let a = texCol.a * pq.props.y * mask;
  if (a < 0.01) {
    discard;
  }
  return vec4<f32>(texCol.rgb, a);
}
