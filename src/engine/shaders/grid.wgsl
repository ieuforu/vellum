struct CameraUniforms {
  cam: vec4<f32>,       // x, y, zoom, dpr
  viewport: vec4<f32>,  // width, height, timeSec, themeIsLight
  bg: vec4<f32>,        // r, g, b, a
  gridColor: vec4<f32>, // r, g, b, showGrid
};

@group(0) @binding(0) var<uniform> u: CameraUniforms;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) screenPos: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) vid: u32) -> VsOut {
  // Fullscreen triangle covering clip space [-1, 1]
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0),
  );
  let clip = positions[vid];
  var out: VsOut;
  out.pos = vec4<f32>(clip, 0.0, 1.0);
  // Convert clip to CSS pixel screen space (origin top-left)
  let uv = vec2<f32>(clip.x * 0.5 + 0.5, 0.5 - clip.y * 0.5);
  out.screenPos = uv * u.viewport.xy;
  return out;
}

fn dotLayer(worldPos: vec2<f32>, stepWorld: f32, zoom: f32, dotRadiusPx: f32) -> f32 {
  let cell = round(worldPos / stepWorld) * stepWorld;
  let distScreen = length(worldPos - cell) * zoom;
  return 1.0 - smoothstep(dotRadiusPx - 0.55, dotRadiusPx + 0.55, distScreen);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  var col = u.bg.rgb;

  // Subtle ambient vignette in Studio dark mode
  let norm = (in.screenPos / max(u.viewport.xy, vec2<f32>(1.0))) - vec2<f32>(0.5);
  let vignette = dot(norm, norm);
  if (u.viewport.w < 0.5) {
    col = col * (1.0 - vignette * 0.22);
  } else {
    col = col * (1.0 - vignette * 0.04);
  }

  if (u.gridColor.w < 0.5) {
    return vec4<f32>(col, 1.0);
  }

  let zoom = u.cam.z;
  let worldPos = (in.screenPos - u.viewport.xy * 0.5) / zoom + u.cam.xy;

  // Multi-octave adaptive dot spacing (base 28px in screen space, powers of 4)
  let targetWorld = 28.0 / max(zoom, 0.001);
  let log4 = log2(targetWorld) * 0.5;
  let level = floor(log4);
  let frac = fract(log4);

  let minorStep = pow(4.0, level);
  let majorStep = minorStep * 4.0;

  let minorDot = dotLayer(worldPos, minorStep, zoom, 1.05);
  let majorDot = dotLayer(worldPos, majorStep, zoom, 1.55);

  let minorAlpha = (1.0 - frac) * 0.58;
  let majorAlpha = 0.42 + frac * 0.58;

  let gridAlpha = max(minorDot * minorAlpha, majorDot * majorAlpha) * 0.32;
  col = mix(col, u.gridColor.rgb, gridAlpha);

  // Subtle world origin crosshair axes
  let axisXDist = abs(worldPos.y) * zoom;
  let axisYDist = abs(worldPos.x) * zoom;
  let axisMask = max(
    1.0 - smoothstep(0.0, 1.15, axisXDist),
    1.0 - smoothstep(0.0, 1.15, axisYDist),
  );
  let originFade = clamp(zoom * 1.4, 0.12, 0.45);
  col = mix(col, u.gridColor.rgb, axisMask * 0.14 * originFade);

  return vec4<f32>(col, 1.0);
}
