import { useEffect, useState } from 'react';
import { CUSTOM_CATEGORY_LABEL, LIBRARY_EVENT, loadLibrary, notifyLibraryChanged, outlinePath, removeFromLibrary, type LibraryPart } from '../model/customParts';
import { CUSTOM_CATEGORIES, type CustomShape } from '../model/types';
import { addCustomPartNearCenter } from './Canvas';
import { PartMakerDialog } from './PartMaker';

export { LIBRARY_EVENT, notifyLibraryChanged };

export function ShapeIcon({ shape, points, fill = '#d9e8d2' }: { shape: CustomShape; points?: [number, number][]; fill?: string }) {
  const d = outlinePath({ shape, w: 18, h: shape === 'rect' ? 12 : shape === 'ellipse' ? 13 : 18, points });
  return (
    <svg viewBox="-12 -12 24 24" width={20} height={20} aria-hidden>
      <path d={d} fill={fill} stroke="currentColor" strokeWidth={1.5} />
    </svg>
  );
}

/**
 * オリジナルパーツ（用意されていないものを自分で作る）。
 * 「パーツを作る」で名前・形・実寸・見た目を決めて作り、マイパーツから何度でも置ける。
 */
export function CustomPartPalette({ onPicked }: { onPicked?: () => void }) {
  const [lib, setLib] = useState<LibraryPart[]>(() => loadLibrary());
  const [maker, setMaker] = useState<{ edit: LibraryPart | null } | null>(null);
  useEffect(() => {
    const on = () => setLib(loadLibrary());
    window.addEventListener(LIBRARY_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(LIBRARY_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, []);

  // 分類ごとに並べる（分類のない古いパーツは「その他」）
  const groups = CUSTOM_CATEGORIES.map((c) => ({ c, items: lib.filter((l) => (l.design.category ?? 'other') === c) })).filter((g) => g.items.length > 0);

  return (
    <section className="palette-section custom-section">
      <h3>オリジナルパーツ</h3>
      <p className="palette-hint">エレベーター・喫煙所・花壇・カーポートなど、一覧にないものは自分で作れます。</p>
      <button type="button" className="make-part-btn" onClick={() => setMaker({ edit: null })}>
        ＋ パーツを作る
      </button>
      {lib.length > 0 && (
        <>
          <h4 className="lib-head">マイパーツ（{lib.length}）</h4>
          {groups.map((g) => (
            <div key={g.c} className="lib-group">
              {groups.length > 1 && <span className="lib-cat">{CUSTOM_CATEGORY_LABEL[g.c]}</span>}
              <ul className="library-list">
                {g.items.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      className="palette-item"
                      onClick={() => {
                        addCustomPartNearCenter(l.design, { w: l.w, h: l.h }, l.id);
                        onPicked?.();
                      }}
                      title={`${l.design.name}を置く（${Math.round(l.w / 10)}×${Math.round(l.h / 10)}cm）`}
                    >
                      <span className="icon">
                        <ShapeIcon shape={l.design.shape} points={l.design.points} fill={l.design.fill} />
                      </span>
                      <span className="palette-label">
                        {l.design.name}
                        <small>
                          {Math.round(l.w / 10)}×{Math.round(l.h / 10)}
                        </small>
                      </span>
                    </button>
                    <button type="button" className="library-edit" aria-label={`${l.design.name}を編集`} title="形・大きさ・色を編集" onClick={() => setMaker({ edit: l })}>
                      ✎
                    </button>
                    <button
                      type="button"
                      className="library-remove"
                      aria-label={`${l.design.name}をマイパーツから削除`}
                      title="マイパーツから削除（置いたパーツは消えません）"
                      onClick={() => {
                        if (!window.confirm(`「${l.design.name}」をマイパーツから削除しますか？（間取りに置いたパーツは消えません）`)) return;
                        removeFromLibrary(l.id);
                        notifyLibraryChanged();
                      }}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="palette-hint">マイパーツはこのブラウザに保存されます。置いたパーツは間取りと一緒に保存・共有されます。</p>
        </>
      )}
      {maker && <PartMakerDialog edit={maker.edit} onClose={() => setMaker(null)} onPlaced={onPicked} />}
    </section>
  );
}
