import { describe, expect, it } from 'vitest';
import { addToLibrary, createCustomPart, defaultDesign, loadLibrary, MAX_LIBRARY, outlinePath, removeFromLibrary, renameLibraryPart, shapeFromPoints, simplify } from './customParts';

function memStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('カスタムパーツ', () => {
  it('自由描画の線は間引かれ、端点は残る', () => {
    const line = Array.from({ length: 50 }, (_, i) => ({ x: i * 10, y: (i % 2) * 0.5 }));
    const s = simplify(line, 2);
    expect(s.length).toBeLessThan(5);
    expect(s[0]).toEqual(line[0]);
    expect(s[s.length - 1]).toEqual(line[49]);
  });

  it('点の集まりから外接矩形と -0.5〜0.5 の正規化座標を作る', () => {
    const r = shapeFromPoints([
      { x: 1000, y: 1000 },
      { x: 3000, y: 1000 },
      { x: 2000, y: 2000 },
    ])!;
    expect(r).toMatchObject({ x: 2000, y: 1500, w: 2000, h: 1000 });
    for (const [px, py] of r.points) {
      expect(Math.abs(px)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(py)).toBeLessThanOrEqual(0.5);
    }
  });

  it('点が足りない・小さすぎる図形は作らない', () => {
    expect(shapeFromPoints([{ x: 0, y: 0 }, { x: 100, y: 100 }])).toBeNull();
    expect(shapeFromPoints([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 10 }])).toBeNull();
  });

  it('形ごとに輪郭を描ける', () => {
    for (const shape of ['rect', 'circle', 'ellipse'] as const) {
      expect(outlinePath({ shape, w: 1000, h: 800, points: undefined })).toMatch(/^M/);
    }
    expect(outlinePath({ shape: 'polygon', w: 1000, h: 1000, points: [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]] })).toMatch(/Z$/);
  });

  it('マイパーツ（ライブラリ）: 保存・名前変更・削除。配置済みのパーツは変わらない', () => {
    const store = memStore();
    const part = createCustomPart({ ...defaultDesign('rect'), name: '収納棚' }, { x: 0, y: 0, w: 900, h: 450 }, 'f1');
    const lib = addToLibrary(part, store)!;
    expect(loadLibrary(store)).toHaveLength(1);
    expect(lib.design.name).toBe('収納棚');
    expect(lib).toMatchObject({ w: 900, h: 450, version: 1 });
    renameLibraryPart(lib.id, '本棚', store);
    expect(loadLibrary(store)[0].design.name).toBe('本棚');
    expect(part.name).toBe('収納棚');
    removeFromLibrary(lib.id, store);
    expect(loadLibrary(store)).toHaveLength(0);
  });

  it('ライブラリは上限まで。壊れたデータは無視する', () => {
    const store = memStore();
    const part = createCustomPart(defaultDesign('circle'), { x: 0, y: 0, w: 600, h: 600 }, 'f1');
    for (let i = 0; i < MAX_LIBRARY; i++) addToLibrary(part, store);
    expect(addToLibrary(part, store)).toBeNull();
    store.setItem('web-madori:custom-parts:v1', '{broken');
    expect(loadLibrary(store)).toEqual([]);
    expect(loadLibrary(null)).toEqual([]);
  });
});

describe('オリジナルパーツの作成', () => {
  it('作成例はどれも保存・読み込みできる（分類・×印の模様を含む）', async () => {
    const { PART_EXAMPLES } = await import('./customParts');
    const { createProject, parseProject, serializeProject } = await import('./project');
    const p = createProject();
    for (const e of PART_EXAMPLES) p.customParts.push(createCustomPart(e.design, { x: 0, y: 0, w: e.w, h: e.h }, p.settings.activeFloorId));
    const r = parseProject(serializeProject(p));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ev = r.project.customParts.find((c) => c.name === 'エレベーター')!;
    expect(ev).toMatchObject({ category: 'equipment', pattern: 'xmark', text: 'EV', w: 1500, h: 1500 });
    expect(PART_EXAMPLES.map((e) => e.design.name)).toEqual(expect.arrayContaining(['エレベーター', '喫煙所', '花壇', 'カーポート', 'ウッドデッキ', '柱']));
  });

  it('分類のない古いパーツもそのまま読み込める', async () => {
    const { createProject, parseProject, serializeProject } = await import('./project');
    const p = createProject();
    p.customParts.push(createCustomPart(defaultDesign('rect'), { x: 0, y: 0, w: 900, h: 900 }, p.settings.activeFloorId));
    const r = parseProject(serializeProject(p));
    expect(r.ok && r.project.customParts[0].category).toBeUndefined();
  });

  it('作成画面から保存・編集できる。編集しても置き済みのパーツは変わらない', async () => {
    const { saveDesignToLibrary, updateLibraryPart } = await import('./customParts');
    const store = memStore();
    const design = { ...defaultDesign('rect'), name: '喫煙所', category: 'equipment' as const, text: '🚬' };
    const item = saveDesignToLibrary(design, 2000, 1500, store)!;
    expect(loadLibrary(store)[0]).toMatchObject({ w: 2000, h: 1500, design: { name: '喫煙所', category: 'equipment' } });
    const placed = createCustomPart(item.design, { x: 0, y: 0, w: item.w, h: item.h }, 'f1', item.id);
    updateLibraryPart(item.id, { ...design, name: '喫煙スペース', fill: '#ff0000' }, 2500, 1500, store);
    expect(loadLibrary(store)[0]).toMatchObject({ w: 2500, design: { name: '喫煙スペース', fill: '#ff0000' } });
    expect(placed).toMatchObject({ name: '喫煙所', w: 2000, libraryId: item.id });
    // 作成画面の値を変えても、保存したデータは別物（コピー）
    design.name = '変更';
    expect(loadLibrary(store)[0].design.name).toBe('喫煙スペース');
  });
});

describe('作成例の分け方', () => {
  it('間取り用と家具配置用に分かれ、標準の家具と名前が重ならない', async () => {
    const { PART_EXAMPLES } = await import('./customParts');
    const { FURNITURE_DEFS } = await import('./furnitureCatalog');
    const plan = PART_EXAMPLES.filter((e) => e.mode === 'plan').map((e) => e.design.name);
    const furn = PART_EXAMPLES.filter((e) => e.mode === 'furniture').map((e) => e.design.name);
    expect(plan).toEqual(expect.arrayContaining(['エレベーター', '吹き抜け', '柱', 'カーポート', '花壇']));
    expect(furn).toEqual(expect.arrayContaining(['アップライトピアノ', '観葉植物', 'ペットケージ']));
    expect(plan.filter((n) => furn.includes(n))).toEqual([]);
    const std = FURNITURE_DEFS.map((d) => d.label);
    expect(furn.filter((n) => std.includes(n))).toEqual([]);
    expect(new Set(PART_EXAMPLES.map((e) => e.key)).size).toBe(PART_EXAMPLES.length);
  });
});
