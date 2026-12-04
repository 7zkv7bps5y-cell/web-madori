/**
 * カスタムパーツ（利用者が作る図形）の作成・図形の計算・パーツライブラリ。
 * 部屋・家具とは別のデータ（Project.customParts）として持つ。
 */
import { uid } from './project';
import type { CustomCategory, CustomPart, CustomPartDesign, CustomShape } from './types';

export const CUSTOM_SHAPE_LABEL: Record<CustomShape, string> = {
  rect: '四角形',
  circle: '円',
  ellipse: '楕円',
  polygon: '多角形',
  freehand: '自由描画',
};

export const CUSTOM_PATTERN_LABEL = {
  none: 'なし',
  hatch: '斜線',
  cross: '格子（斜め）',
  dots: '水玉',
  grid: '方眼',
  wood: '板張り',
  xmark: '×印（エレベーター・吹き抜けなど）',
} as const;

export const CUSTOM_CATEGORY_LABEL: Record<CustomCategory, string> = {
  equipment: '設備',
  exterior: '外構・庭',
  structure: '構造',
  furniture: '家具・収納',
  shop: '店舗・業務用',
  other: 'その他',
};

export const CUSTOM_COLORS = ['#e8d6bb', '#d9e8d2', '#cfe3ee', '#f3d9d9', '#e6e1f2', '#f4ecc9', '#d8d4cc', '#ffffff', '#9b958a'];

export function defaultDesign(shape: CustomShape): CustomPartDesign {
  return {
    name: CUSTOM_SHAPE_LABEL[shape],
    shape,
    fill: '#d9e8d2',
    stroke: '#5b544a',
    strokeWidth: 20,
    opacity: 0.85,
    pattern: 'none',
    showName: true,
  };
}

/** 標準の大きさ (mm) */
export function defaultSize(shape: CustomShape): { w: number; h: number } {
  return shape === 'rect' ? { w: 1820, h: 910 } : shape === 'ellipse' ? { w: 1820, h: 1200 } : { w: 1200, h: 1200 };
}

export function createCustomPart(
  design: CustomPartDesign,
  at: { x: number; y: number; w: number; h: number },
  floorId: string,
  libraryId: string | null = null,
): CustomPart {
  return {
    ...structuredClone(design),
    id: uid('cp'),
    floorId,
    x: at.x,
    y: at.y,
    w: at.w,
    h: at.h,
    rotation: 0,
    libraryId,
  };
}

/** 形と見た目だけを取り出す（ライブラリへの保存用） */
export function designOf(p: CustomPart): CustomPartDesign {
  const d: CustomPartDesign = {
    name: p.name,
    shape: p.shape,
    fill: p.fill,
    stroke: p.stroke,
    strokeWidth: p.strokeWidth,
    opacity: p.opacity,
    pattern: p.pattern,
    showName: p.showName,
  };
  if (p.points) d.points = p.points.map(([x, y]) => [x, y]);
  if (p.text) d.text = p.text;
  if (p.category) d.category = p.category;
  return d;
}

// ---------------------------------------------------------------------------
// パーツ作成画面の「例」。用意されていないものを作るときの出発点で、名前・形・大きさ・色は自由に変えられる
// ---------------------------------------------------------------------------
export interface PartExample {
  key: string;
  /** どの画面向けの例か（間取り作成: 構造・設備・外構 / 家具配置: 一覧にない家具・物） */
  mode: 'plan' | 'furniture';
  design: CustomPartDesign;
  w: number;
  h: number;
}

const ex = (
  key: string,
  name: string,
  category: CustomCategory,
  shape: CustomShape,
  w: number,
  h: number,
  look: Partial<CustomPartDesign> = {},
  mode: PartExample['mode'] = 'plan',
): PartExample => ({ key, mode, w, h, design: { ...defaultDesign(shape), name, category, ...look } });

const fx = (key: string, name: string, category: CustomCategory, shape: CustomShape, w: number, h: number, look: Partial<CustomPartDesign> = {}) =>
  ex(key, name, category, shape, w, h, look, 'furniture');

export const PART_EXAMPLES: PartExample[] = [
  // ---- 間取り作成向け（構造・設備・外構）----
  ex('elevator', 'エレベーター', 'equipment', 'rect', 1500, 1500, { fill: '#e6e1f2', pattern: 'xmark', text: 'EV' }),
  ex('smoking', '喫煙所', 'equipment', 'rect', 2000, 1500, { fill: '#f3d9d9', pattern: 'dots', text: '🚬' }),
  ex('flowerbed', '花壇', 'exterior', 'rect', 1800, 600, { fill: '#cfe8c4', pattern: 'dots', stroke: '#6b8f5a' }),
  ex('tree', '植栽', 'exterior', 'circle', 1200, 1200, { fill: '#cfe8c4', stroke: '#6b8f5a', text: '🌳' }),
  ex('deck', 'ウッドデッキ', 'exterior', 'rect', 3640, 1820, { fill: '#e8d6bb', pattern: 'wood' }),
  ex('carport', 'カーポート', 'exterior', 'rect', 2700, 5000, { fill: '#eceae4', pattern: 'hatch', opacity: 0.6, text: '🚗' }),
  ex('shed', '物置', 'exterior', 'rect', 1800, 900, { fill: '#d8d4cc', pattern: 'grid' }),
  ex('bicycle', '自転車置き場', 'exterior', 'rect', 2000, 1800, { fill: '#eceae4', text: '🚲' }),
  ex('terrace', 'テラス', 'exterior', 'rect', 3640, 1820, { fill: '#d8d4cc', pattern: 'grid' }),
  ex('pillar', '柱', 'structure', 'rect', 300, 300, { fill: '#9b958a', opacity: 1, showName: false }),
  ex('void', '吹き抜け', 'structure', 'rect', 2730, 2730, { fill: '#ffffff', pattern: 'xmark', opacity: 0.7 }),
  ex('pond', '池', 'exterior', 'ellipse', 2400, 1500, { fill: '#cfe3ee', stroke: '#5b8aa6' }),
  ex('counter', 'カウンター', 'shop', 'rect', 2400, 600, { fill: '#e8d6bb' }),
  // ---- 家具配置向け（標準の一覧にない家具・物）----
  fx('piano', 'アップライトピアノ', 'furniture', 'rect', 1550, 650, { fill: '#3d3a36', stroke: '#2d2a26', opacity: 0.9, text: '🎹' }),
  fx('grand-piano', 'グランドピアノ', 'furniture', 'rect', 1500, 1900, { fill: '#3d3a36', stroke: '#2d2a26', opacity: 0.9, text: '🎹' }),
  fx('plant', '観葉植物', 'furniture', 'circle', 500, 500, { fill: '#cfe8c4', stroke: '#6b8f5a', text: '🪴', showName: false }),
  fx('pet-cage', 'ペットケージ', 'furniture', 'rect', 900, 600, { fill: '#f4ecc9', pattern: 'grid', text: '🐾' }),
  fx('cat-tower', 'キャットタワー', 'furniture', 'rect', 600, 600, { fill: '#e8d6bb', text: '🐈' }),
  fx('aquarium', '水槽', 'furniture', 'rect', 900, 450, { fill: '#cfe3ee', stroke: '#5b8aa6', text: '🐟' }),
  fx('hanger', 'ハンガーラック', 'furniture', 'rect', 1000, 450, { fill: '#e6e1f2' }),
  fx('dresser', 'ドレッサー', 'furniture', 'rect', 900, 450, { fill: '#f3d9d9' }),
  fx('baby-bed', 'ベビーベッド', 'furniture', 'rect', 1200, 700, { fill: '#f4ecc9', pattern: 'grid' }),
  fx('kotatsu', 'こたつ', 'furniture', 'rect', 800, 800, { fill: '#f3d9d9', pattern: 'cross' }),
  fx('bicycle-in', '自転車（室内置き）', 'furniture', 'rect', 1800, 600, { fill: '#eceae4', text: '🚲' }),
  fx('trash', 'ゴミ箱', 'furniture', 'rect', 400, 300, { fill: '#d8d4cc', showName: false, text: '🗑' }),
  fx('showcase', 'ショーケース', 'shop', 'rect', 1800, 700, { fill: '#cfe3ee' }),
  fx('register', 'レジカウンター', 'shop', 'rect', 1500, 600, { fill: '#e8d6bb', text: '¥' }),
];

type Pt = { x: number; y: number };

/** 線を間引く（Ramer–Douglas–Peucker 法）。自由描画の点を減らしてデータを小さくする */
export function simplify(points: Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return points.slice();
  const [a, b] = [points[0], points[points.length - 1]];
  let maxD = -1;
  let idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const d = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= tolerance) return [a, b];
  return [...simplify(points.slice(0, idx + 1), tolerance).slice(0, -1), ...simplify(points.slice(idx), tolerance)];
}

/**
 * ワールド座標の点の列から、外接矩形（中心・幅・高さ）と正規化した頂点（-0.5〜0.5）を作る。
 * 点が少なすぎる・面積がない場合は null。
 */
export function shapeFromPoints(points: Pt[], minSize = 100): { x: number; y: number; w: number; h: number; points: [number, number][] } | null {
  if (points.length < 3) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x1 = Math.min(...xs);
  const y1 = Math.min(...ys);
  const w = Math.max(...xs) - x1;
  const h = Math.max(...ys) - y1;
  if (w < minSize || h < minSize) return null;
  const cx = x1 + w / 2;
  const cy = y1 + h / 2;
  const r = (v: number) => Math.round(v * 10000) / 10000;
  return { x: cx, y: cy, w, h, points: points.map((p) => [r((p.x - cx) / w), r((p.y - cy) / h)]) };
}

/** 図形の外形（ローカル座標、中心 0,0、幅 w・高さ h） */
export function outlinePath(p: Pick<CustomPart, 'shape' | 'w' | 'h' | 'points'>): string {
  const { w, h } = p;
  if ((p.shape === 'polygon' || p.shape === 'freehand') && p.points && p.points.length >= 3) {
    return p.points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x * w} ${y * h}`).join(' ') + ' Z';
  }
  if (p.shape === 'circle' || p.shape === 'ellipse') {
    const rx = w / 2;
    const ry = h / 2;
    return `M ${-rx} 0 A ${rx} ${ry} 0 1 0 ${rx} 0 A ${rx} ${ry} 0 1 0 ${-rx} 0 Z`;
  }
  return `M ${-w / 2} ${-h / 2} H ${w / 2} V ${h / 2} H ${-w / 2} Z`;
}

// ---------------------------------------------------------------------------
// パーツライブラリ（保存したオリジナルパーツ）
// 現在はこのブラウザに保存する。配置したパーツは間取りデータに形ごと入るので、
// ライブラリがない端末・共有先でもそのまま表示・編集できる。
// 将来ユーザー間で共有できるよう、1 件ずつ独立した ID・形式バージョンを持たせる
// ---------------------------------------------------------------------------

export interface LibraryPart {
  id: string;
  version: 1;
  design: CustomPartDesign;
  /** 標準の大きさ (mm) */
  w: number;
  h: number;
  createdAt: string;
  updatedAt: string;
}

const LIB_KEY = 'web-madori:custom-parts:v1';
export const MAX_LIBRARY = 100;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const defaultStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadLibrary(store: Store | null = defaultStore()): LibraryPart[] {
  try {
    const raw = store?.getItem(LIB_KEY);
    const list = raw ? (JSON.parse(raw) as LibraryPart[]) : [];
    return Array.isArray(list) ? list.filter((l) => l && l.version === 1 && l.design && l.w > 0 && l.h > 0) : [];
  } catch {
    return [];
  }
}

function writeLibrary(list: LibraryPart[], store: Store | null) {
  store?.setItem(LIB_KEY, JSON.stringify(list));
}

/** 配置済みのパーツをライブラリに保存（同じ名前でも別の項目として追加） */
export function addToLibrary(part: CustomPart, store: Store | null = defaultStore()): LibraryPart | null {
  const list = loadLibrary(store);
  if (list.length >= MAX_LIBRARY) return null;
  const now = new Date().toISOString();
  const item: LibraryPart = { id: uid('lib'), version: 1, design: designOf(part), w: part.w, h: part.h, createdAt: now, updatedAt: now };
  writeLibrary([item, ...list], store);
  return item;
}

/** 形・見た目・大きさを指定してライブラリに保存（パーツ作成画面から） */
export function saveDesignToLibrary(design: CustomPartDesign, w: number, h: number, store: Store | null = defaultStore()): LibraryPart | null {
  const list = loadLibrary(store);
  if (list.length >= MAX_LIBRARY) return null;
  const now = new Date().toISOString();
  const item: LibraryPart = { id: uid('lib'), version: 1, design: structuredClone(design), w, h, createdAt: now, updatedAt: now };
  writeLibrary([item, ...list], store);
  return item;
}

/** 保存したパーツを編集（置き済みのパーツは変わらない） */
export function updateLibraryPart(id: string, design: CustomPartDesign, w: number, h: number, store: Store | null = defaultStore()): LibraryPart | null {
  let updated: LibraryPart | null = null;
  writeLibrary(
    loadLibrary(store).map((l) => {
      if (l.id !== id) return l;
      updated = { ...l, design: structuredClone(design), w, h, updatedAt: new Date().toISOString() };
      return updated;
    }),
    store,
  );
  return updated;
}

export function removeFromLibrary(id: string, store: Store | null = defaultStore()) {
  writeLibrary(
    loadLibrary(store).filter((l) => l.id !== id),
    store,
  );
}

export function renameLibraryPart(id: string, name: string, store: Store | null = defaultStore()) {
  writeLibrary(
    loadLibrary(store).map((l) => (l.id === id ? { ...l, design: { ...l.design, name }, updatedAt: new Date().toISOString() } : l)),
    store,
  );
}

/** ライブラリの変更を画面に反映するための通知 */
export const LIBRARY_EVENT = 'web-madori:library-changed';
export function notifyLibraryChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LIBRARY_EVENT));
}
