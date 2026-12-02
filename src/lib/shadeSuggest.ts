import type { ShadeGenJob, ShadeSuggestResult } from '../api/aiApi'

/** 명암 제안(자체 모델) 화면 쪽 계산 — 그림 자르기·응답 검증·명암 레이어 만들기. 서버 규칙과 맞춘 값. */
export const SHADE_MAX_SIDE = 128     // v2 — 서버가 64 이하는 64, 그 이상은 128 캔버스로 계산
export const SHADE_MIN_OPAQUE = 100   // 이보다 작은 그림은 대상 아님
/** AI 명암 후보(명암 S1 생성 모델) — 학습 데이터 상한·학습한 빛 세 방향(135 왼쪽 위 · 90 위 · 45 오른쪽 위) */
export const SHADE_GEN_MAX_SIDE = 124
export const SHADE_GEN_ANGLES = [135, 90, 45]
/** AI 명암 후보 강도 키 — (12-02 사용자) S1은 '약하게'(단계 ±1)만: 그대로·깔끔하게(재질 안 다수결)는 v2 옆에서 너무 과하고 이질적 */
export const S1_SOFT = 0.5

/**
 * AI 명암 후보 결과 → 명암 제안 결과 모양(강도 하나 = 약하게)으로 바꿈 — 미리보기·레이어 만들기를 v2와 같은 코드로 쓰려고.
 * 약하게 = 단계를 ±1로 자름(±2 → ±1, 후처리 시험 ml/scripts/s1_post.py에서 눈에 띄게 차분해진 방식).
 * 형식 검사는 isValidShadeResult가 함(길이·글자·색).
 */
export function shadeGenToResult(j: ShadeGenJob): ShadeSuggestResult | null {
  const w = j.width ?? 0
  const h = j.height ?? 0
  if (typeof j.levels !== 'string' || j.levels.length !== w * h || !Array.isArray(j.materials)) return null
  const soft = j.levels.replace(/0/g, '1').replace(/4/g, '3')
  const levels = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
    const c = soft[y * w + x]
    return c === '.' ? null : Number(c) - 2
  }))
  return {
    width: w, height: h, angle: j.angle ?? 0, outlinePixels: 0, levels, materials: j.materials,
    model: j.model ?? '', version: 's1', strengths: [S1_SOFT], defaultStrength: S1_SOFT, levelsByStrength: { [String(S1_SOFT)]: soft },
  }
}

/** 보낸 그림(불투명 부분만 자른 것)과 캔버스 안 위치 */
export interface ShadeCrop {
  x: number
  y: number
  width: number
  height: number
  rgba: Uint8ClampedArray   // 자른 그림 픽셀(행 우선 RGBA)
  dataUrl: string           // 서버로 보낼 PNG
  opaque: number            // 불투명 칸 수
}

/** 캔버스(현재 프레임 합성)에서 불투명 부분만 잘라 낸다. 비어 있으면 null */
export function cropOpaque(source: HTMLCanvasElement): ShadeCrop | null {
  const w = source.width
  const h = source.height
  const ctx = source.getContext('2d')
  if (!ctx || w === 0 || h === 0) return null
  const all = ctx.getImageData(0, 0, w, h).data

  let minX = w, minY = h, maxX = -1, maxY = -1, opaque = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (all[(y * w + x) * 4 + 3] !== 0) {
        opaque++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null

  const cw = maxX - minX + 1
  const ch = maxY - minY + 1
  const rgba = new Uint8ClampedArray(cw * ch * 4)
  for (let y = 0; y < ch; y++) {
    const from = ((minY + y) * w + minX) * 4
    rgba.set(all.subarray(from, from + cw * 4), y * cw * 4)
  }
  // 최대 크기를 넘으면 보내지 않으므로 PNG도 만들지 않는다
  let dataUrl = ''
  if (cw <= SHADE_MAX_SIDE && ch <= SHADE_MAX_SIDE) {
    dataUrl = rgbaToCanvas(rgba, cw, ch).toDataURL('image/png')
  }
  return { x: minX, y: minY, width: cw, height: ch, rgba, dataUrl, opaque }
}

/** 서버 응답 형식 확인(TS 타입은 실제 값을 보장하지 않음) */
export function isValidShadeResult(r: unknown, width: number, height: number): r is ShadeSuggestResult {
  const hex = /^#[0-9a-fA-F]{6}$/
  const res = r as ShadeSuggestResult
  if (!res || res.width !== width || res.height !== height) return false
  if (!Array.isArray(res.levels) || res.levels.length !== height) return false
  const rowsOk = res.levels.every((row) => Array.isArray(row) && row.length === width
    && row.every((v) => v === null || (Number.isInteger(v) && v >= -2 && v <= 2)))
  if (!rowsOk || !Array.isArray(res.materials)) return false
  const materialsOk = res.materials.every((m) => m && typeof m.base === 'string' && hex.test(m.base) && m.ramp
    && ['-2', '-1', '0', '1', '2'].every((k) => typeof m.ramp[k] === 'string' && hex.test(m.ramp[k])))
  if (!materialsOk) return false
  // 강도별 결과: 길이 width×height, '.'(대상 아님) 자리는 levels의 null 자리와 같아야
  if (!Array.isArray(res.strengths) || res.strengths.length === 0 || !res.levelsByStrength
    || !res.strengths.includes(res.defaultStrength)) return false
  return res.strengths.every((k) => {
    const s = res.levelsByStrength[String(k)]
    if (typeof s !== 'string' || s.length !== width * height) return false
    for (let i = 0; i < s.length; i++) {
      const none = res.levels[Math.floor(i / width)][i % width] === null
      const c = s.charCodeAt(i)
      if (none ? s[i] !== '.' : c < 48 || c > 52) return false   // '0'(48)~'4'(52)
    }
    return true
  })
}

/**
 * 명암이 바뀌는 칸만 칠한 그림(자른 크기). 재질은 칸의 원래 색으로 찾는다(서버 재질 기준색 = 원래 색).
 * 외곽선·투명·단계 0·반투명 칸은 비운다. strength는 서버가 보낸 강도 중 하나(levelsByStrength의 그 결과를 씀).
 */
export function buildShadeOverlay(crop: ShadeCrop, result: ShadeSuggestResult, strength: number) {
  const levels = result.levelsByStrength[String(strength)] ?? result.levelsByStrength[String(result.defaultStrength)]
  const ramps = new Map<number, Record<string, string>>()
  for (const m of result.materials) ramps.set(parseInt(m.base.slice(1), 16), m.ramp)

  const { width: w, height: h, rgba } = crop
  const out = new Uint8ClampedArray(w * h * 4)
  let changed = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = levels[y * w + x]
      if (ch === '.' || ch === '2') continue                          // 대상 아님 · 단계 0
      const lv = Number(ch) - 2
      const i = (y * w + x) * 4
      if (rgba[i + 3] !== 255) continue
      const ramp = ramps.get((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2])
      if (!ramp) continue
      const c = parseInt(ramp[String(lv)].slice(1), 16)
      out[i] = (c >> 16) & 255
      out[i + 1] = (c >> 8) & 255
      out[i + 2] = c & 255
      out[i + 3] = 255
      changed++
    }
  }
  return { canvas: rgbaToCanvas(out, w, h), changed }
}

/** 자른 크기 명암 그림을 캔버스 크기 레이어 그림(PNG data URL)으로 */
export function toLayerPixelData(overlay: HTMLCanvasElement, crop: ShadeCrop, canvasW: number, canvasH: number): string {
  const full = document.createElement('canvas')
  full.width = canvasW
  full.height = canvasH
  const ctx = full.getContext('2d')
  if (!ctx) return ''
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(overlay, crop.x, crop.y)
  return full.toDataURL('image/png')
}

export function rgbaToCanvas(rgba: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0)
  return c
}

/**
 * (12-03) AI 명암 = S1(±1) 중 빠른 명암(v2 기본 강도)과 같은 쪽(둘 다 그늘 · 둘 다 밝음)인 칸만 남김.
 * 근거: 사용자 블라인드 판정 — g71·g72(23장) 지금 S1 '너무 과함' 12번·이 방식 '가장 나음' 7번, g73(23장) 이 방식 14 : 빠른 명암 그대로 4.
 * 형태가 다르면(크기 안 맞음) S1을 그대로 돌려줌.
 */
export function agreeWithQuick(s1: ShadeSuggestResult, quick: ShadeSuggestResult): ShadeSuggestResult {
  const a = s1.levelsByStrength[String(s1.defaultStrength)]
  const b = quick.levelsByStrength[String(quick.defaultStrength)]
  if (!a || !b || a.length !== b.length || s1.width !== quick.width || s1.height !== quick.height) return s1
  let out = ''
  for (let i = 0; i < a.length; i++) {
    const ca = a[i]
    if (ca === '.') { out += '.'; continue }
    const sa = Number(ca) - 2
    const sb = b[i] === '.' ? 0 : Number(b[i]) - 2
    out += sa !== 0 && Math.sign(sa) === Math.sign(sb) ? ca : '2'
  }
  const w = s1.width
  const levels = Array.from({ length: s1.height }, (_, y) => Array.from({ length: w }, (_, x) => {
    const c = out[y * w + x]
    return c === '.' ? null : Number(c) - 2
  }))
  return { ...s1, levels, levelsByStrength: { [String(s1.defaultStrength)]: out } }
}
