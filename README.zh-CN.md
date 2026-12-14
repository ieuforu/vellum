[English](README.md) | **简体中文**

# Vellum

[![CI](https://github.com/ieuforu/vellum/actions/workflows/ci.yml/badge.svg)](https://github.com/ieuforu/vellum/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**在线体验：** [https://vellum.selena.ink](https://vellum.selena.ink)

> **零图形库依赖的 WebGPU 2D 无限画布 & 实时节点 Shader 引擎**——将 Figma 级 120fps 空间画布交互（WGSL Compute 剔除 + `drawIndirect`、单通道解析软阴影、1600% Retina 锐利排版、1% Hybrid DOM 编辑）与全显存 Render-to-Texture 实时 GPU 滤镜节点工坊融为一体，内置 10 万节点 WebGPU / Canvas 2D / DOM 同屏自动跑分。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/shader-lab-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/shader-lab-light.png" />
  <img alt="Vellum Shader Lab WebGPU 实时节点画面" src="./docs/shader-lab-light.png" />
</picture>

## 核心特性

不依赖 Three.js 或 PixiJS，全部图形管线直接基于 **原生 WebGPU + WGSL** 构建，且引擎核心目录 `src/engine/**` 通过 Oxlint 规则硬隔离，100% 零 React / UI 框架依赖。

### 1. 实时 GPU 节点式图像工坊（`Shader Lab`）

- **全显存 Render-to-Texture DAG**：自动拓扑排序串联多级 WGSL 滤镜节点（**宣纸水墨化**、**31° 半调印刷**、**35mm 胶片色散颗粒**、**4×4 有序像素抖动**、**液态玻璃折射**、**成品输出**），零 CPU 纹理回读，120fps 实时调参。
- **拖图 / `⌘V` 粘贴热替换**：直接把本地图片拖到源卡片上或粘贴截图，下游整条水墨/半调/胶片链路毫秒级实时更新；选中任意节点点击 **Export PNG** 即可直接从 `GPUTexture` 导出高清成品图。
- **端口直连重布线**：直接从卡片右侧输出端口拖出贝塞尔曲线连向其他滤镜节点，单输入自动替换，无需切工具。

### 2. GPU-Driven 10 万节点无限画布引擎（`10k Graph` / `100k Stress` / `Bench`）

- **WGSL Compute 剔除 + `drawIndirect`**（[`cull.wgsl`](src/engine/shaders/cull.wgsl)）：100,000 张卡片常驻显存，每帧派发 `@workgroup_size(64)` Compute Pass 并行剔除并原子写入 `IndirectDrawArgs`，可在面板内随时与 CPU STR R-Tree 剔除切换对比。
- **自定义 WGSL 着色器矩阵**：多层级自适应点阵网格、Instanced SDF 圆角卡片 + 单通道 `erf()` 解析高斯软阴影、紧贴丝带三次贝塞尔流动光脉冲、Tapered Capsule SDF 抗锯齿手绘墨水笔、双模式动态文字纹理图集。
- **三后端同屏自动跑分（`Bench`）**：沿同一条确定性相机飞行轨迹依次压测 **WebGPU**、**Canvas 2D** 与 **DOM**，统计 Avg FPS、1% Low、CPU/GPU 耗时与 Draw Calls，并支持一键复制 Markdown 对比报告。

![10 万节点 WebGPU + R-Tree X-Ray 透视](./docs/stress-100k-xray.png)

### 3. 完整空间画布交互（`Studio`）

- **放大到 1600% 依然刀锋锐利**：双模式动态 GPU 图集在近距自动切换至「视口裁切 1:1 物理像素 Shelf 打包」，中英混排、Emoji 与拖入图片放至 `16×` 依然清晰。
- **1% Hybrid DOM 聚焦编辑**：99% 留在 GPU，双击任意卡片精准挂载单个原生 DOM 编辑器（完整支持中文 IME 安全回车提交）。
- **设计工具级细节**：8 方向缩放手柄（`Shift` 等比缩放）、拖拽 Frame 自动联动内部卡片（`Alt` 拆离）、Smart Guides 磁吸对齐、笔速压感手绘墨水（`D`）、撤销/重做、可拖拽小地图、Paper 浅色 / Studio 暗色双主题。

## 本地运行与校验

```bash
pnpm install
pnpm dev

# 全量校验（格式化、Oxlint、TypeScript 7、Rstest 单测）与生产构建
pnpm check
pnpm build
```

## 快捷键

| 快捷键                      | 功能                                           |
| --------------------------- | ---------------------------------------------- |
| `V` / `H` / `N` / `C` / `D` | 选择 / 抓手平移 / 放卡片 / 连线 / GPU 手绘墨水 |
| `Space` + 拖拽              | 临时平移画布                                   |
| 滚轮 / `⌘+滚轮`             | 二维平移 / 光标锚点缩放（`0.02×` – `16×`）     |
| 双击卡片                    | 1% Hybrid DOM 原地编辑（IME 安全回车）         |
| 拖放图片 / `⌘V`             | 导入本地图片或热替换 Shader Lab 源图           |
| `X`                         | 开启/关闭 R-Tree 空间索引 X-Ray 透视           |
| `G` / `M` / `F`             | 开关网格 / 小地图 / 居中适配视图               |
| `⌘Z` / `⌘⇧Z`                | 撤销 / 重做                                    |

## 开源协议

[MIT](LICENSE)
