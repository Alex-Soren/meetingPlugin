/**
 * MCS REST client。
 *
 * 阶段 2 起本目录由 contracts/openapi.yaml 生成（openapi-typescript），
 * 禁止手写与 Pydantic 模型平行的类型。当前仅保留骨架期的最小健康检查。
 */

export interface HealthInfo {
  status: string
  service: string
  version: string
}

export async function getHealth(): Promise<HealthInfo> {
  const resp = await fetch('/health')
  if (!resp.ok) {
    throw new Error(`health failed: ${resp.status}`)
  }
  return (await resp.json()) as HealthInfo
}
