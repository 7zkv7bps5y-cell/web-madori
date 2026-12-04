import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CUSTOM_CATEGORY_LABEL,
  CUSTOM_PATTERN_LABEL,
  CUSTOM_SHAPE_LABEL,
  defaultDesign,
  notifyLibraryChanged,
  PART_EXAMPLES,
  saveDesignToLibrary,
  shapeFromPoints,
  simplify,
  updateLibraryPart,
  type LibraryPart,
} from '../model/customParts';
import { CUSTOM_CATEGORIES, CUSTOM_PATTERNS, CUSTOM_SHAPES, type CustomCategory, type CustomPart, type CustomPartDesign, type CustomPattern, type CustomShape } from '../model/types';
import { rewardedEnabled, rewardedGate } from '../site/rewarded';
import { currentPlan, useAccount } from '../store/account';
import { useStore } from '../store/store';
import { useView } from '../store/view';
import { addCustomPartNearCenter } from './Canvas';
import { ColorRow } from './CustomPartProps';
import { Modal } from './Dialogs';
import { CustomPartShape } from './plan/CustomPartShape';

const PAD = 100; // 描画パッドの座標（0〜100）
const MIN_CM = 5;
const MAX_CM = 10000;

/** 作成中のパーツの見本（実際の図面と同じ描き方） */
function Preview({ design, w, h }: { design: CustomPartDesign; w: number; h: number }) {
  const part: CustomPart = { ...design, id: 'preview', floorId: '', x: 0, y: 0, w, h, rotation: 0, libraryId: null };
  const m = Math.max(w, h) * 0.12 + design.strokeWidth;
  return (
    <svg className="maker-preview" viewBox={`${-w / 2 - m} ${-h / 2 - m} ${w + m * 2} ${h + m * 2}`} role="img" aria-label="見本">
      <CustomPartShape part={part} prefix="maker-" />
    </svg>
  );
}

/** 多角形・手描きの形を描くパッド。点は 0〜100 の座標 */
function DrawPad({ shape, points, onChange }: { shape: 'polygon' | 'freehand'; points: { x: number; y: number }[]; onChange: (p: { x: number; y: number }[]) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drawing = useRef(false);
  const toPad = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: Math.min(PAD, Math.max(0, ((e.clientX - r.left) / r.width) * PAD)), y: Math.min(PAD, Math.max(0, ((e.clientY - r.top) / r.height) * PAD)) };
  };
  return (
    <div className="draw-pad-wrap">
      <svg
        ref={ref}
        className="draw-pad"
        viewBox={`0 0 ${PAD} ${PAD}`}
        onPointerDown={(e) => {
          e.preventDefault();
          if (shape === 'polygon') return onChange([...points, toPad(e)]);
          drawing.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          onChange([toPad(e)]);
        }}
        onPointerMove={(e) => {
          if (shape !== 'freehand' || !drawing.current) return;
          onChange([...points, toPad(e)]);
        }}
        onPointerUp={() => {
          if (shape !== 'freehand' || !drawing.current) return;
          drawing.current = false;
          onChange(simplify(points, 0.6));
        }}
      >
        <defs>
          <pattern id="pad-grid" width={10} height={10} patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e2ddd2" strokeWidth={0.4} />
          </pattern>
        </defs>
        <rect width={PAD} height={PAD} fill="url(#pad-grid)" />
        {points.length > 0 && (
          <polygon
            points={points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="rgba(31,122,99,0.15)"
            stroke="#1f7a63"
            strokeWidth={0.8}
            strokeLinejoin="round"
          />
        )}
        {shape === 'polygon' && points.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={i === 0 ? 1.8 : 1.3} fill={i === 0 ? '#1f7a63' : '#fff'} stroke="#1f7a63" strokeWidth={0.5} />)}
      </svg>
      <p className="muted small">
        {shape === 'polygon' ? '角の位置を順にタップ（クリック）します。3 点以上で形になります。' : '枠の中を指やマウスでなぞって形を描きます（描き直すと置き換わります）。'}
      </p>
      <div className="btn-group">
        {shape === 'polygon' && (
          <button type="button" disabled={points.length === 0} onClick={() => onChange(points.slice(0, -1))}>
            1つ戻す
          </button>
        )}
        <button type="button" disabled={points.length === 0} onClick={() => onChange([])}>
          消す
        </button>
      </div>
    </div>
  );
}

/**
 * オリジナルパーツの作成・編集画面。
 * 名前・分類・形・実寸・色・模様・文字を決め、マイパーツに保存して何度でも置ける（保存せずにこの間取りだけに置くこともできる）。
 */
export function PartMakerDialog({
  edit,
  onClose,
  onPlaced,
  placeAt,
}: {
  edit: LibraryPart | null;
  onClose: () => void;
  onPlaced?: () => void;
  /** 置く位置（中心）を大きさから決める。省略すると画面の中央 */
  placeAt?: (w: number, h: number) => { x: number; y: number } | undefined;
}) {
  const notify = useStore((s) => s.notify);
  // 例は今の画面（間取り作成 / 家具配置）に合ったものを先に出す
  const editorMode = useStore((s) => s.mode);
  const [exampleMode, setExampleMode] = useState<'plan' | 'furniture'>(editorMode === 'furniture' ? 'furniture' : 'plan');
  const examples = PART_EXAMPLES.filter((e) => e.mode === exampleMode);
  const [design, setDesign] = useState<CustomPartDesign>(() =>
    edit ? structuredClone(edit.design) : { ...defaultDesign('rect'), name: '', category: editorMode === 'furniture' ? 'furniture' : undefined },
  );
  const [wCm, setWCm] = useState(() => String(Math.round((edit?.w ?? 1820) / 10)));
  const [hCm, setHCm] = useState(() => String(Math.round((edit?.h ?? 910) / 10)));
  const [pad, setPad] = useState<{ x: number; y: number }[]>(() =>
    edit?.design.points ? edit.design.points.map(([x, y]) => ({ x: (x + 0.5) * PAD, y: (y + 0.5) * PAD })) : [],
  );
  const [save, setSave] = useState(true);
  // 新しく作るときは動画広告を 1 回（有料プラン・広告未設定・広告を出せないときはなし）
  const showAds = currentPlan(useAccount((s) => s.status)).showAds;
  const needsAd = !edit && rewardedEnabled(showAds);
  const [adBusy, setAdBusy] = useState(false);
  const passAd = async (): Promise<boolean> => {
    if (!needsAd) return true;
    setAdBusy(true);
    try {
      const ok = await rewardedGate(showAds);
      if (!ok) setError('動画広告を最後まで見ると作成できます（有料プランなら動画なしで作れます）。');
      return ok;
    } finally {
      setAdBusy(false);
    }
  };
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<CustomPartDesign>) => {
    setError(null);
    setDesign((d) => ({ ...d, ...patch }));
  };
  const drawn = design.shape === 'polygon' || design.shape === 'freehand';
  const circle = design.shape === 'circle';

  // 描いた形（パッドの点）→ 正規化した頂点と縦横比
  const padShape = useMemo(() => (drawn ? shapeFromPoints(pad, 5) : null), [drawn, pad]);
  const w = Math.round(Number(wCm) * 10);
  const h = circle ? w : Math.round(Number(hCm) * 10);
  const sizeOk = [w / 10, h / 10].every((v) => Number.isFinite(v) && v >= MIN_CM && v <= MAX_CM);
  const finalDesign: CustomPartDesign = {
    ...design,
    name: design.name.trim(),
    points: drawn ? padShape?.points : undefined,
  };
  if (!drawn) delete finalDesign.points;

  const applyExample = (key: string) => {
    const e = PART_EXAMPLES.find((x) => x.key === key)!;
    setDesign(structuredClone(e.design));
    setWCm(String(e.w / 10));
    setHCm(String(e.h / 10));
    setPad([]);
    setError(null);
  };
  const setShape = (shape: CustomShape) => {
    set({ shape });
    if (shape === 'circle') setHCm(wCm);
  };
  // 描いた形の縦横比に合わせて奥行きを決める（幅はそのまま）
  const onPad = (pts: { x: number; y: number }[]) => {
    setPad(pts);
    const s = drawn ? shapeFromPoints(pts, 5) : null;
    if (s && Number(wCm) > 0) setHCm(String(Math.max(MIN_CM, Math.round((Number(wCm) * s.h) / s.w))));
  };

  const validate = (): string | null => {
    if (!finalDesign.name) return 'パーツの名前を入れてください（例: エレベーター、花壇）。';
    if (!sizeOk) return `大きさは ${MIN_CM}cm〜${MAX_CM / 100}m の範囲で入れてください。`;
    if (drawn && !padShape) return design.shape === 'polygon' ? '形を描いてください（角を 3 点以上タップ）。' : '形を描いてください。';
    return null;
  };

  const placeNow = (libraryId: string | null) => {
    addCustomPartNearCenter(finalDesign, { w, h }, libraryId, placeAt?.(w, h));
    onPlaced?.();
  };

  const submit = async (place: boolean) => {
    const err = validate();
    if (err) return setError(err);
    if (edit) {
      updateLibraryPart(edit.id, finalDesign, w, h);
      notifyLibraryChanged();
      if (place) placeNow(edit.id);
      notify(`マイパーツ「${finalDesign.name}」を更新しました。${place ? '' : '（置き済みのパーツは変わりません）'}`);
      return onClose();
    }
    if (!(await passAd())) return;
    let libId: string | null = null;
    if (save) {
      const item = saveDesignToLibrary(finalDesign, w, h);
      if (!item) return setError('マイパーツがいっぱいです（100 件まで）。不要なものを削除するか、「マイパーツに保存」を外してください。');
      libId = item.id;
      notifyLibraryChanged();
    }
    placeNow(libId);
    notify(save ? `「${finalDesign.name}」を作って置きました。マイパーツから何度でも置けます。` : `「${finalDesign.name}」を置きました（この間取りだけ）。`);
    onClose();
  };

  // 図面の上で実寸で描く（多角形・手描き）
  const drawOnPlan = async () => {
    if (!finalDesign.name) return setError('先にパーツの名前を入れてください。');
    if (!(await passAd())) return;
    useView.getState().set({ draft: [] });
    useStore.getState().setTool({ kind: 'drawShape', shape: design.shape as 'polygon' | 'freehand', design: { ...finalDesign, points: undefined }, saveToLibrary: save });
    onPlaced?.();
    onClose();
  };

  const body = (
    <Modal title={edit ? `マイパーツを編集：${edit.design.name}` : 'オリジナルパーツを作る'} onClose={onClose} wide>
      {!edit && (
        <section className="maker-examples">
          <div className="maker-examples-head">
            <h3>例から始める（名前・形・大きさは自由に変えられます）</h3>
            <div className="segmented" role="tablist" aria-label="例の種類">
              <button type="button" role="tab" aria-selected={exampleMode === 'plan'} className={exampleMode === 'plan' ? 'active' : ''} onClick={() => setExampleMode('plan')}>
                間取り用
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={exampleMode === 'furniture'}
                className={exampleMode === 'furniture' ? 'active' : ''}
                onClick={() => setExampleMode('furniture')}
              >
                家具配置用
              </button>
            </div>
          </div>
          <div className="chips">
            {examples.map((e) => (
              <button key={e.key} type="button" className="chip" onClick={() => applyExample(e.key)}>
                {e.design.name}
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="maker">
        <div className="maker-form">
          <label className="field">
            <span className="field-label">パーツの名前（必須）</span>
            <input type="text" value={design.name} maxLength={60} placeholder="例: エレベーター、喫煙所、花壇" onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">分類</span>
            <select value={design.category ?? 'other'} onChange={(e) => set({ category: e.target.value as CustomCategory })}>
              {CUSTOM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CUSTOM_CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">形</span>
            <div className="segmented" role="radiogroup" aria-label="形">
              {CUSTOM_SHAPES.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={design.shape === s} className={design.shape === s ? 'active' : ''} onClick={() => setShape(s)}>
                  {s === 'freehand' ? '手描き' : CUSTOM_SHAPE_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          {drawn && <DrawPad shape={design.shape as 'polygon' | 'freehand'} points={pad} onChange={onPad} />}
          <div className="props-row">
            <label className="field">
              <span className="field-label">{circle ? '直径' : '幅'}（cm）</span>
              <input type="number" inputMode="decimal" min={MIN_CM} value={wCm} onChange={(e) => (setWCm(e.target.value), circle && setHCm(e.target.value))} />
            </label>
            {!circle && (
              <label className="field">
                <span className="field-label">奥行き（cm）</span>
                <input type="number" inputMode="decimal" min={MIN_CM} value={hCm} onChange={(e) => setHCm(e.target.value)} />
              </label>
            )}
          </div>
          <p className="muted small">実際の大きさで入れてください。置いた後もドラッグや設定欄で変えられます。</p>
          <ColorRow label="塗りの色" value={design.fill} onChange={(c) => set({ fill: c })} />
          <ColorRow label="枠線の色" value={design.stroke} onChange={(c) => set({ stroke: c })} />
          <div className="props-row">
            <label className="field">
              <span className="field-label">枠線の太さ（{Math.round(design.strokeWidth / 10)}cm）</span>
              <input type="range" min={0} max={200} step={5} value={design.strokeWidth} onChange={(e) => set({ strokeWidth: Number(e.target.value) })} />
            </label>
            <label className="field">
              <span className="field-label">不透明度（{Math.round(design.opacity * 100)}%）</span>
              <input type="range" min={0.1} max={1} step={0.05} value={design.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} />
            </label>
          </div>
          <label className="field">
            <span className="field-label">模様</span>
            <select value={design.pattern} onChange={(e) => set({ pattern: e.target.value as CustomPattern })}>
              {CUSTOM_PATTERNS.map((p) => (
                <option key={p} value={p}>
                  {CUSTOM_PATTERN_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">図形に書く文字・記号（任意）</span>
            <input type="text" value={design.text ?? ''} maxLength={60} placeholder="例: EV、🚬、P" onChange={(e) => set({ text: e.target.value || undefined })} />
          </label>
          <label className="check">
            <input type="checkbox" checked={design.showName} onChange={(e) => set({ showName: e.target.checked })} />
            パーツ名を図形に表示する
          </label>
        </div>
        <div className="maker-side">
          <span className="field-label">見本</span>
          {drawn && !padShape ? <div className="maker-preview empty">形を描くと<br />ここに表示されます</div> : <Preview design={finalDesign} w={sizeOk ? w : 1000} h={sizeOk ? h : 1000} />}
          {sizeOk && (
            <p className="muted small center">
              {w / 10} × {h / 10} cm
            </p>
          )}
        </div>
      </div>
      {!edit && (
        <label className="check">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          マイパーツに保存して、ほかの間取りでも使う（外すと、この間取りにだけ置きます）
        </label>
      )}
      {needsAd && <p className="muted small maker-ad-note">新しく作るときは、短い動画広告のあとに作成されます（有料プランは動画なし）。作ったパーツはマイパーツから何度でも置けます。</p>}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions wrap">
        <button type="button" onClick={onClose}>
          キャンセル
        </button>
        {drawn && !edit && (
          <button type="button" disabled={adBusy} onClick={() => void drawOnPlan()} title="図面の上で、実際の大きさで形を描きます">
            図面の上に実寸で描く
          </button>
        )}
        {edit && (
          <button type="button" onClick={() => void submit(false)}>
            保存
          </button>
        )}
        <button type="button" className="primary" disabled={adBusy} onClick={() => void submit(true)}>
          {adBusy ? '動画広告を読み込み中…' : edit ? '保存して置く' : '作って置く'}
        </button>
      </div>
    </Modal>
  );
  return createPortal(body, document.body);
}
