import type { Camera2D } from './camera'
import type { SceneStore } from './scene'
import { createBuiltInSampleCanvas, resolveShaderDag, SHADER_KIND_TO_CODE } from './shaderGraph'
import previewWgsl from './shaders/preview.wgsl'
import shaderNodeWgsl from './shaders/shaderNode.wgsl'

export const SHADER_TEX_W = 768
export const SHADER_TEX_H = 512

interface GpuNodeSlot {
  texture: GPUTexture
  view: GPUTextureView
  paramBuffer: GPUBuffer
  previewUniformBuffer: GPUBuffer
  previewBindGroup: GPUBindGroup
  uploadedBitmap: ImageBitmap | null
  uploadedSampleSeed: number | null
}

/**
 * Executes the WebGPU Render-to-Texture Shader DAG entirely in VRAM and composites
 * each live shader node's output directly inside its canvas card viewport.
 */
export class GpuShaderGraphRunner {
  private readonly device: GPUDevice
  private readonly filterPipeline: GPURenderPipeline
  private readonly previewPipeline: GPURenderPipeline
  private readonly sampler: GPUSampler
  private readonly dummyTexture: GPUTexture
  private readonly dummyView: GPUTextureView
  private readonly cameraUniformBuffer: GPUBuffer

  private readonly slots = new Map<number, GpuNodeSlot>()
  private readonly sampleCanvasCache = new Map<number, HTMLCanvasElement>()
  private readonly paramScratch = new Float32Array(8)
  private readonly previewScratch = new Float32Array(8)
  private destroyed = false

  constructor(device: GPUDevice, canvasFormat: GPUTextureFormat, cameraUniformBuffer: GPUBuffer) {
    this.device = device
    this.cameraUniformBuffer = cameraUniformBuffer

    this.sampler = device.createSampler({
      label: 'vellum-shader-node-sampler',
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    })

    this.dummyTexture = device.createTexture({
      label: 'vellum-shader-dummy',
      size: [1, 1, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    })
    device.queue.writeTexture(
      { texture: this.dummyTexture },
      new Uint8Array([24, 28, 36, 255]),
      { bytesPerRow: 4 },
      [1, 1, 1],
    )
    this.dummyView = this.dummyTexture.createView()

    const filterModule = device.createShaderModule({
      label: 'vellum-shader-node',
      code: shaderNodeWgsl,
    })
    this.filterPipeline = device.createRenderPipeline({
      label: 'vellum-shader-node-pipeline',
      layout: 'auto',
      vertex: { module: filterModule, entryPoint: 'vs_main' },
      fragment: {
        module: filterModule,
        entryPoint: 'fs_main',
        targets: [{ format: 'rgba8unorm' }],
      },
      primitive: { topology: 'triangle-list' },
    })

    const previewModule = device.createShaderModule({
      label: 'vellum-preview',
      code: previewWgsl,
    })
    this.previewPipeline = device.createRenderPipeline({
      label: 'vellum-preview-pipeline',
      layout: 'auto',
      vertex: { module: previewModule, entryPoint: 'vs_main' },
      fragment: {
        module: previewModule,
        entryPoint: 'fs_main',
        targets: [
          {
            format: canvasFormat,
            blend: {
              color: {
                srcFactor: 'src-alpha',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
              alpha: {
                srcFactor: 'one',
                dstFactor: 'one-minus-src-alpha',
                operation: 'add',
              },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list' },
    })
  }

  private getOrCreateSlot(nodeIdx: number): GpuNodeSlot {
    const existing = this.slots.get(nodeIdx)
    if (existing) return existing

    const texture = this.device.createTexture({
      label: `vellum-shader-tex-${nodeIdx}`,
      size: [SHADER_TEX_W, SHADER_TEX_H, 1],
      format: 'rgba8unorm',
      usage:
        GPUTextureUsage.TEXTURE_BINDING |
        GPUTextureUsage.RENDER_ATTACHMENT |
        GPUTextureUsage.COPY_DST |
        GPUTextureUsage.COPY_SRC,
    })
    const view = texture.createView()
    const paramBuffer = this.device.createBuffer({
      label: `vellum-shader-params-${nodeIdx}`,
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const previewUniformBuffer = this.device.createBuffer({
      label: `vellum-preview-uniform-${nodeIdx}`,
      size: 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const previewBindGroup = this.device.createBindGroup({
      layout: this.previewPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.cameraUniformBuffer } },
        { binding: 1, resource: { buffer: previewUniformBuffer } },
        { binding: 2, resource: this.sampler },
        { binding: 3, resource: view },
      ],
    })

    const slot: GpuNodeSlot = {
      texture,
      view,
      paramBuffer,
      previewUniformBuffer,
      previewBindGroup,
      uploadedBitmap: null,
      uploadedSampleSeed: null,
    }
    this.slots.set(nodeIdx, slot)
    return slot
  }

  private pruneStaleSlots(activeSet: Set<number>): void {
    for (const [idx, slot] of this.slots) {
      if (!activeSet.has(idx)) {
        slot.texture.destroy()
        slot.paramBuffer.destroy()
        slot.previewUniformBuffer.destroy()
        this.slots.delete(idx)
      }
    }
  }

  private ensureImageUploaded(scene: SceneStore, idx: number, slot: GpuNodeSlot): void {
    const userBitmap = scene.images.get(idx)
    if (userBitmap) {
      if (slot.uploadedBitmap !== userBitmap) {
        const tmp = document.createElement('canvas')
        tmp.width = SHADER_TEX_W
        tmp.height = SHADER_TEX_H
        const ctx = tmp.getContext('2d')
        if (ctx) {
          // Fit image cleanly with cover crop into the 768x512 GPU source texture
          const srcRatio = userBitmap.width / Math.max(1, userBitmap.height)
          const dstRatio = SHADER_TEX_W / SHADER_TEX_H
          let sx = 0
          let sy = 0
          let sw = userBitmap.width
          let sh = userBitmap.height
          if (srcRatio > dstRatio) {
            sw = userBitmap.height * dstRatio
            sx = (userBitmap.width - sw) * 0.5
          } else {
            sh = userBitmap.width / dstRatio
            sy = (userBitmap.height - sh) * 0.5
          }
          ctx.drawImage(userBitmap, sx, sy, sw, sh, 0, 0, SHADER_TEX_W, SHADER_TEX_H)
          this.device.queue.copyExternalImageToTexture({ source: tmp }, { texture: slot.texture }, [
            SHADER_TEX_W,
            SHADER_TEX_H,
          ])
        }
        slot.uploadedBitmap = userBitmap
        slot.uploadedSampleSeed = null
      }
      return
    }

    // Built-in high-contrast architectural landscape sample canvas
    const seed = scene.mediaSeed[idx] ?? 1
    if (slot.uploadedSampleSeed !== seed) {
      let sampleCanvas = this.sampleCanvasCache.get(seed)
      if (!sampleCanvas) {
        sampleCanvas = createBuiltInSampleCanvas(seed)
        this.sampleCanvasCache.set(seed, sampleCanvas)
      }
      this.device.queue.copyExternalImageToTexture(
        { source: sampleCanvas },
        { texture: slot.texture },
        [SHADER_TEX_W, SHADER_TEX_H],
      )
      slot.uploadedSampleSeed = seed
      slot.uploadedBitmap = null
    }
  }

  /**
   * Encodes all offscreen Render-to-Texture shader passes into `encoder` in topological DAG order.
   * Returns number of offscreen shader passes executed.
   */
  encodeOffscreenPasses(encoder: GPUCommandEncoder, scene: SceneStore, timeSec: number): number {
    if (this.destroyed || scene.shaders.size === 0) {
      if (this.slots.size > 0) this.pruneStaleSlots(new Set())
      return 0
    }

    const { order, upstreamMap } = resolveShaderDag(scene)
    const activeIds = new Set<number>(order)
    for (const up of upstreamMap.values()) {
      activeIds.add(up)
    }
    this.pruneStaleSlots(activeIds)

    // Ensure any plain uploaded image nodes acting as upstream sources are uploaded to VRAM
    for (const up of upstreamMap.values()) {
      if (!scene.shaders.has(up) && scene.images.has(up)) {
        const upSlot = this.getOrCreateSlot(up)
        this.ensureImageUploaded(scene, up, upSlot)
      }
    }

    let passes = 0

    for (let i = 0; i < order.length; i++) {
      const idx = order[i]!
      const cfg = scene.shaders.get(idx)
      if (!cfg) continue
      const slot = this.getOrCreateSlot(idx)

      if (cfg.kind === 'image-source') {
        this.ensureImageUploaded(scene, idx, slot)
        continue
      }

      const upIdx = upstreamMap.get(idx)
      const upSlot = upIdx !== undefined ? this.slots.get(upIdx) : undefined
      const hasInput = upSlot !== undefined

      const p = this.paramScratch
      p[0] = SHADER_KIND_TO_CODE[cfg.kind]
      p[1] = cfg.intensity
      p[2] = cfg.scale
      p[3] = cfg.tone
      p[4] = timeSec
      p[5] = hasInput ? 1 : 0
      p[6] = SHADER_TEX_W
      p[7] = SHADER_TEX_H
      this.device.queue.writeBuffer(slot.paramBuffer, 0, p)

      const bindGroup = this.device.createBindGroup({
        layout: this.filterPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: slot.paramBuffer } },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: upSlot ? upSlot.view : this.dummyView },
        ],
      })

      const rPass = encoder.beginRenderPass({
        label: `vellum-shader-pass-${idx}`,
        colorAttachments: [
          {
            view: slot.view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: 0.08, g: 0.09, b: 0.11, a: 1 },
          },
        ],
      })
      rPass.setPipeline(this.filterPipeline)
      rPass.setBindGroup(0, bindGroup)
      rPass.draw(3, 1, 0, 0)
      rPass.end()
      passes++
    }

    return passes
  }

  /**
   * Draws live GPU preview viewports inside visible Shader Lab cards during the main render pass.
   */
  encodeCanvasPreviews(
    pass: GPURenderPassEncoder,
    scene: SceneStore,
    camera: Camera2D,
    visibleCount: number,
    visibleIndices: Int32Array,
  ): number {
    if (this.destroyed || scene.shaders.size === 0 || camera.zoom < 0.18) return 0

    let draws = 0
    const opacity = Math.max(0, Math.min(1, (camera.zoom - 0.18) / 0.14))
    pass.setPipeline(this.previewPipeline)

    for (let i = 0; i < visibleCount; i++) {
      const idx = visibleIndices[i]!
      if (!scene.shaders.has(idx)) continue
      const slot = this.slots.get(idx)
      if (!slot) continue

      const x = scene.x[idx]! + 12
      const y = scene.y[idx]! + 54
      const w = Math.max(24, scene.w[idx]! - 24)
      const h = Math.max(24, scene.h[idx]! - 66)

      const u = this.previewScratch
      u[0] = x
      u[1] = y
      u[2] = w
      u[3] = h
      u[4] = 8 // rounded viewport corner radius in world px
      u[5] = opacity
      u[6] = 0
      u[7] = 0
      this.device.queue.writeBuffer(slot.previewUniformBuffer, 0, u)

      pass.setBindGroup(0, slot.previewBindGroup)
      pass.draw(6, 1, 0, 0)
      draws++
    }

    return draws
  }

  /**
   * Reads back a shader node's 768x512 GPUTexture on demand to export a crisp PNG Blob.
   */
  async exportNodeToPngBlob(nodeIdx: number): Promise<Blob | null> {
    if (this.destroyed) return null
    const slot = this.slots.get(nodeIdx)
    if (!slot) return null

    // 768 * 4 = 3072 bytes per row, exact multiple of 256 required by WebGPU copyTextureToBuffer
    const bytesPerRow = SHADER_TEX_W * 4
    const byteSize = bytesPerRow * SHADER_TEX_H

    const readBuffer = this.device.createBuffer({
      label: 'vellum-export-png-readback',
      size: byteSize,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })

    try {
      const encoder = this.device.createCommandEncoder({ label: 'vellum-export-png' })
      encoder.copyTextureToBuffer(
        { texture: slot.texture },
        { buffer: readBuffer, bytesPerRow, rowsPerImage: SHADER_TEX_H },
        [SHADER_TEX_W, SHADER_TEX_H, 1],
      )
      this.device.queue.submit([encoder.finish()])

      await readBuffer.mapAsync(GPUMapMode.READ)
      const pixels = new Uint8ClampedArray(readBuffer.getMappedRange()).slice()
      readBuffer.unmap()

      const canvas = document.createElement('canvas')
      canvas.width = SHADER_TEX_W
      canvas.height = SHADER_TEX_H
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.putImageData(new ImageData(pixels, SHADER_TEX_W, SHADER_TEX_H), 0, 0)

      return await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/png')
      })
    } finally {
      readBuffer.destroy()
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    for (const slot of this.slots.values()) {
      slot.texture.destroy()
      slot.paramBuffer.destroy()
      slot.previewUniformBuffer.destroy()
    }
    this.slots.clear()
    this.dummyTexture.destroy()
  }
}
