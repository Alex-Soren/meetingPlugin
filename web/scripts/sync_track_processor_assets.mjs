// 虚拟背景静态资源的构建前同步（方案与旧 demo 一致，勿改为走 CDN）：
//   1. wasm 运行时：从已安装的 @mediapipe/tasks-vision 复制到 public/track-processors/<版本>/wasm/
//      —— 版本随依赖锁定，wasm 不入库（.gitignore 排除），换版本时目录名变化，长缓存不会拿到旧文件；
//   2. 人像分割模型：public/track-processors/models/selfie_segmenter.tflite 入库（约 250KB），这里校验完整性；
//   3. 生成 src/generated/trackProcessorAssets.ts，把当前版本目录与默认资源路径交给应用代码。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(here, '..')
const publicDir = path.join(webRoot, 'public', 'track-processors')
const generatedFile = path.join(webRoot, 'src', 'generated', 'trackProcessorAssets.ts')

const WASM_FILES = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
]

const MODEL_FILE = path.join(publicDir, 'models', 'selfie_segmenter.tflite')
const MODEL_SHA256 = '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'

const fail = (msg) => {
  console.error('[track-processors] ' + msg)
  process.exit(1)
}

const require = createRequire(path.join(webRoot, 'package.json'))
let pkgDir
try {
  pkgDir = path.dirname(require.resolve('@mediapipe/tasks-vision'))
} catch {
  pkgDir = path.join(webRoot, 'node_modules', '@mediapipe', 'tasks-vision')
}
const pkgJsonPath = path.join(pkgDir, 'package.json')
if (!fs.existsSync(pkgJsonPath)) {
  fail('未找到 @mediapipe/tasks-vision，请先在 web 目录安装依赖')
}
const version = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')).version
const srcWasm = path.join(pkgDir, 'wasm')
if (!fs.existsSync(srcWasm)) fail('依赖包里没有 wasm/ 目录: ' + srcWasm)

const targetWasm = path.join(publicDir, version, 'wasm')
fs.mkdirSync(targetWasm, { recursive: true })
for (const name of WASM_FILES) {
  const from = path.join(srcWasm, name)
  if (!fs.existsSync(from)) fail('依赖包里缺少 ' + name)
  fs.copyFileSync(from, path.join(targetWasm, name))
}

if (!fs.existsSync(MODEL_FILE)) {
  fail(
    '缺少人像分割模型: ' +
      MODEL_FILE +
      '\n  可重新下载并核对校验和:\n  curl -o "' +
      MODEL_FILE +
      '" ' +
      MODEL_URL,
  )
}
const modelSha = crypto.createHash('sha256').update(fs.readFileSync(MODEL_FILE)).digest('hex')
if (modelSha !== MODEL_SHA256) {
  fail('模型校验和不符，可能是下错了版本或被改动: ' + modelSha)
}

const generated = `// 本文件由 scripts/sync_track_processor_assets.mjs 生成，勿手改。
export const TRACK_PROCESSORS_WASM_VERSION = '${version}'
export const DEFAULT_TRACK_PROCESSORS_WASM_DIR = '/track-processors/${version}/wasm'
export const DEFAULT_TRACK_PROCESSORS_MODEL_PATH = '/track-processors/models/selfie_segmenter.tflite'
`
fs.mkdirSync(path.dirname(generatedFile), { recursive: true })
fs.writeFileSync(generatedFile, generated)

const bytes = WASM_FILES.reduce((n, f) => n + fs.statSync(path.join(targetWasm, f)).size, 0)
console.log(
  `[track-processors] wasm ${version} 已同步（${WASM_FILES.length} 个文件，${(bytes / 1048576).toFixed(1)}MB）→ public/track-processors/${version}/wasm`,
)
console.log('[track-processors] 模型校验通过 → public/track-processors/models/selfie_segmenter.tflite')
