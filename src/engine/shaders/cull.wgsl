struct CullUniforms {
  bounds: vec4<f32>, // minX, minY, maxX, maxY (world)
  counts: vec4<u32>, // totalNodes, 0, 0, 0
};

struct CardInstance {
  rect: vec4<f32>,
  style: vec4<f32>,
  fill: vec4<f32>,
  stroke: vec4<f32>,
  accent: vec4<f32>,
};

struct IndirectDrawArgs {
  vertexCount: u32,
  instanceCount: atomic<u32>,
  firstVertex: u32,
  firstInstance: u32,
};

@group(0) @binding(0) var<uniform> cu: CullUniforms;
@group(0) @binding(1) var<storage, read> allCards: array<CardInstance>;
@group(0) @binding(2) var<storage, read_write> visibleCards: array<CardInstance>;
@group(0) @binding(3) var<storage, read_write> indirectArgs: IndirectDrawArgs;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= cu.counts.x) {
    return;
  }

  let card = allCards[idx];
  // Background frames are drawn before edges; compute culling handles foreground cards/media/notes
  let isFrame = card.style.y > 0.5 && card.style.y < 1.5;
  if (isFrame) {
    return;
  }

  let x0 = card.rect.x;
  let y0 = card.rect.y;
  let x1 = x0 + card.rect.z;
  let y1 = y0 + card.rect.w;

  if (x1 < cu.bounds.x || x0 > cu.bounds.z || y1 < cu.bounds.y || y0 > cu.bounds.w) {
    return;
  }

  let slot = atomicAdd(&indirectArgs.instanceCount, 1u);
  if (slot < arrayLength(&visibleCards)) {
    visibleCards[slot] = card;
  }
}
