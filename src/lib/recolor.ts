import type { RecolorPart, RecolorVariant } from '../api/aiApi'
import type { CanvasState } from '../type/editor'
import { hexToRgb, loadPixelData, makeCanvas, rgbToHex, rgbToOklab } from '../utils/pixelOps'

/**
 * 색 입혀 보기 — 화면 쪽 계산(근거 시험: ml/scripts/g78·g79).
 * AI는 부위 나누기와 부위별 새 '기본색'만 고르고, 그늘·밝은 색은 여기서 원래 그림의 밝기 차·채도 비를 옮겨 만든다 → 명암이 그대로 남음.
 */

/** 이보다 많으면 AI가 부위를 못 나눔(서버 상한과 같음) */
export const RECOLOR_MAX_COLORS = 64
/** 한 번에 보여 줄 버전 수 */
const SHOW = 4
/** 이보다 어두운 색은 부위에 섞여 있어도 외곽선으로 보고 처음에 잠금(OKLab 밝기) */
const INK_L = 0.16
/** 처음에 잠그는 부위 — 피부·눈·외곽선 */
const LOCKED_KINDS = new Set(['skin', 'eye', 'outline'])

export interface UsedColor { hex: string; count: number }

type Lab = [number, number, number]
const lab = (hex: string): Lab => rgbToOklab(...hexToRgb(hex))
const chroma = (c: Lab) => Math.hypot(c[1], c[2])
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function toRgb01([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const g = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)
  return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    g(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)]
}

/** OKLab → #rrggbb. 화면이 못 내는 진한 색은 밝기를 지키며 채도만 줄임(그냥 자르면 그늘과 밝은 색이 같은 색으로 뭉개짐) */
function toHex([L, a, b]: Lab): string {
  let k = 1
  for (let i = 0; i < 24; i++) {
    const c = toRgb01([L, a * k, b * k])
    if (c.every((v) => v >= -0.004 && v <= 1.004)) break
    k *= 0.93
  }
  const [r, g, bl] = toRgb01([L, a * k, b * k]).map((v) => Math.round(clamp(v, 0, 1) * 255))
  return rgbToHex(r, g, bl)
}

/** 모든 프레임의 잠기지 않은 레이어에 쓰인 색 — 많이 쓴 순. 애니메이션 전체를 같은 대응표로 바꾸려고 한 번에 모음 */
export async function collectColors(state: CanvasState): Promise<UsedColor[]> {
  const n = new Map<number, number>()
  for (const f of state.frames) {
    for (const l of f.layers) {
      if (l.isLocked) continue
      const c = await loadPixelData(l.pixelData, state.width, state.height)
      const d = c?.getContext('2d')?.getImageData(0, 0, c.width, c.height).data
      if (!d) continue
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue
        const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
        n.set(k, (n.get(k) ?? 0) + 1)
      }
    }
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([k, count]) => ({ hex: rgbToHex(k >> 16, (k >> 8) & 255, k & 255), count }))
}

/** 그린 부분만 잘라 냄. 빈 그림이면 null */
export function cropToDrawn(src: HTMLCanvasElement): HTMLCanvasElement | null {
  const { width: w, height: h } = src
  const d = src.getContext('2d')!.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] === 0) continue
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  if (x1 < 0) return null
  const out = makeCanvas(x1 - x0 + 1, y1 - y0 + 1)
  out.getContext('2d')!.drawImage(src, -x0, -y0)
  return out
}

/** AI에게 보일 그림 — 칸을 크게 키우고 회색 바탕에(작은 도트는 그대로 보내면 부위를 못 알아봄) */
export function imageForAi(src: HTMLCanvasElement): string {
  const { width: cw, height: ch } = src
  const side = Math.max(cw, ch)
  const s = side > 1024 ? 1024 / side : Math.max(1, Math.floor(512 / side))
  const out = makeCanvas(Math.round(cw * s), Math.round(ch * s))
  const g = out.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.fillStyle = '#808080'
  g.fillRect(0, 0, out.width, out.height)
  g.drawImage(src, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

/** 처음에 잠글 색(번호) — 피부·눈·외곽선, 거의 검은 색, AI가 어느 부위에도 안 넣은 색 */
export function initialLocks(colors: UsedColor[], parts: RecolorPart[]): Set<number> {
  const free = new Set(parts.filter((p) => !LOCKED_KINDS.has(p.kind)).flatMap((p) => p.colors))
  return new Set(colors.map((_, i) => i).filter((i) => !free.has(i) || lab(colors[i].hex)[0] < INK_L))
}

/**
 * 버전 하나를 색 대응으로 — 결과[i]는 colors[i]의 새 색(잠긴 색은 그대로).
 * 부위에서 가장 많이 쓴 색이 새 기본색이 되고, 나머지는 원래와 같은 밝기 차만큼 떨어뜨림.
 */
export function applyVariant(colors: UsedColor[], parts: RecolorPart[], v: RecolorVariant, order: number, locked: ReadonlySet<number>): string[] {
  const out = colors.map((c) => c.hex)
  const src = colors.map((c) => lab(c.hex))
  const share = (p: RecolorPart) => p.colors.reduce((s, i) => s + (locked.has(i) ? 0 : colors[i].count), 0)
  // 이 버전에서 가장 넓은 부위의 새 색 — AI가 고정하라던 부위(피부 등)를 사용자가 풀었을 때 색조를 빌려 옴
  const main = parts.map((p, i) => ({ p, b: v.bases[i] })).filter((x) => x.b && !LOCKED_KINDS.has(x.p.kind)).sort((a, b) => share(b.p) - share(a.p))[0]
  parts.forEach((p, pi) => {
    const ix = p.colors.filter((i) => !locked.has(i))
    if (!ix.length) return
    const base = ix.reduce((a, b) => (colors[b].count > colors[a].count ? b : a))
    const [L0] = src[base]
    const c0 = chroma(src[base])
    let t: Lab
    if (LOCKED_KINDS.has(p.kind) || !v.bases[pi]) {
      if (!LOCKED_KINDS.has(p.kind)) return                       // AI가 이 부위 색을 못 줌 → 그대로
      const from = main && share(main.p) > 0 ? lab(main.b!) : null
      const ang = from && chroma(from) > 0.03 ? Math.atan2(from[2], from[1]) : Math.atan2(src[base][2], src[base][1]) + ((order + 1) * Math.PI) / 3
      const c = Math.max(c0, 0.08)
      t = [L0, c * Math.cos(ang), c * Math.sin(ang)]
    } else t = lab(v.bases[pi]!)
    const dl = ix.map((i) => src[i][0] - L0)
    const up = Math.max(...dl), down = Math.min(...dl)
    // 새 기본색이 너무 밝거나 어두워 그늘·밝은 색이 들어갈 자리가 없으면 기본색을 조금 옮김(명암이 뭉개지지 않게)
    const L = clamp(t[0], Math.min(0.1 - down * 0.8, 0.6), Math.max(0.97 - up * 0.8, 0.4))
    const ku = up > 0 ? Math.min(1, (0.985 - L) / up) : 1
    const kd = down < 0 ? Math.min(1, (L - 0.06) / -down) : 1
    const ct = chroma(t), ang = Math.atan2(t[2], t[1])
    ix.forEach((i, k) => {
      const r = c0 > 0.03 ? clamp(chroma(src[i]) / c0, 0.35, 1.4) : 1
      out[i] = toHex([L + dl[k] * (dl[k] > 0 ? ku : kd), ct * r * Math.cos(ang), ct * r * Math.sin(ang)])
    })
  })
  return out
}

/** 받은 버전에서 원래와 비슷하거나 온통 한 색인 것을 뒤로 미루고, 서로 가장 다른 것부터 SHOW개(번호) */
export function pickVariants(colors: UsedColor[], parts: RecolorPart[], variants: RecolorVariant[], locked: ReadonlySet<number>): number[] {
  const src = colors.map((c) => lab(c.hex))
  const total = colors.reduce((s, c, i) => s + (locked.has(i) ? 0 : c.count), 0) || 1
  const w = colors.map((c, i) => (locked.has(i) ? 0 : c.count / total))
  const dist = (a: Lab[], b: Lab[]) => a.reduce((s, x, i) => s + w[i] * Math.hypot(x[0] - b[i][0], x[1] - b[i][1], x[2] - b[i][2]), 0)
  const all = variants.map((v, order) => {
    const to = applyVariant(colors, parts, v, order, locked).map(lab)
    const hue = new Array<number>(12).fill(0)
    to.forEach((c, i) => { if (chroma(c) > 0.04) hue[Math.floor((((Math.atan2(c[2], c[1]) * 180) / Math.PI + 360) % 360) / 30) % 12] += w[i] })
    const top = hue.indexOf(Math.max(...hue))
    const mono = hue[top] + Math.max(hue[(top + 1) % 12], hue[(top + 11) % 12])
    return { order, to, move: dist(to, src), mono }
  })
  const good = all.filter((x) => x.move >= 0.07 && x.mono < 0.93)
  const rest = all.filter((x) => !good.includes(x) && x.move >= 0.05).sort((a, b) => a.mono - b.mono)
  const out: typeof all = []
  while (out.length < SHOW && good.length) {
    const score = (x: (typeof all)[number]) => (out.length ? Math.min(...out.map((o) => dist(o.to, x.to))) : x.move)
    good.sort((a, b) => score(b) - score(a))
    out.push(good.shift()!)
  }
  const more = [...rest, ...all.filter((x) => x.move < 0.05)]
  while (out.length < Math.min(SHOW, all.length) && more.length) out.push(more.shift()!)
  return out.map((x) => x.order)
}
