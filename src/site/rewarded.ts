/**
 * 動画広告（リワード広告: 最後まで見た人に特典を渡す広告）。
 * オリジナルパーツを新しく作るとき、全員同じルールで 1 回見てもらう。
 *
 * - 広告の設定（VITE_REWARDED_AD_UNIT: Google Ad Manager の広告ユニット）がない間は何もしない（今までどおり作れる）
 * - 有料プラン（広告なし）の人には出さない
 * - 広告を読み込めない・在庫がない・広告ブロッカーなどで出せないときは、見なくても作れる（利用者を止めない）
 * - 最後まで見ずに閉じたときだけ、作成をやめる
 */

export type RewardedResult = 'rewarded' | 'closed' | 'unavailable';

interface RewardedEvent {
  slot: unknown;
  makeRewardedVisible?: () => void;
  isEmpty?: boolean;
}

interface GoogleTag {
  cmd: { push: (f: () => void) => void };
  defineOutOfPageSlot: (path: string, format: unknown) => { addService: (s: unknown) => unknown } | null;
  enums: { OutOfPageFormat: { REWARDED: unknown } };
  pubads: () => {
    addEventListener: (type: string, cb: (e: RewardedEvent) => void) => void;
    removeEventListener?: (type: string, cb: (e: RewardedEvent) => void) => void;
  };
  enableServices: () => void;
  display: (slot: unknown) => void;
  destroySlots: (slots: unknown[]) => void;
}

/** 動画広告の広告ユニット（未設定なら null） */
export function rewardedAdUnit(env: Record<string, unknown> = import.meta.env): string | null {
  const v = typeof env.VITE_REWARDED_AD_UNIT === 'string' ? env.VITE_REWARDED_AD_UNIT.trim() : '';
  // Ad Manager の広告ユニットのパス（例: /1234567/web-madori-rewarded）
  return /^\/\d+(\/[\w.-]+)+$/.test(v) ? v : null;
}

/** この人に動画広告を出す設定か（広告ユニットがあり、広告ありのプラン） */
export function rewardedEnabled(showAds: boolean, unit: string | null = rewardedAdUnit()): boolean {
  return showAds && !!unit;
}

let scriptPromise: Promise<GoogleTag | null> | null = null;

function loadGpt(timeoutMs: number): Promise<GoogleTag | null> {
  scriptPromise ??= new Promise((resolve) => {
    const w = window as unknown as { googletag?: GoogleTag };
    w.googletag = w.googletag || ({ cmd: [] } as unknown as GoogleTag);
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    s.onload = () => {
      clearTimeout(timer);
      resolve(w.googletag ?? null);
    };
    s.onerror = () => {
      clearTimeout(timer);
      scriptPromise = null; // 次回やり直せるように
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * 動画広告を 1 回出す。
 * 戻り値: rewarded = 最後まで見た / closed = 途中で閉じた / unavailable = 出せなかった（見なくてよい）
 */
export async function showRewardedAd(unit: string, opts: { timeoutMs?: number; loader?: (t: number) => Promise<GoogleTag | null> } = {}): Promise<RewardedResult> {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const gt = await (opts.loader ?? loadGpt)(timeoutMs);
  if (!gt) return 'unavailable';
  return new Promise<RewardedResult>((resolve) => {
    let done = false;
    let granted = false;
    let slot: unknown = null;
    const finish = (r: RewardedResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        if (slot) gt.destroySlots([slot]);
      } catch {
        /* 何もしない */
      }
      resolve(r);
    };
    // 広告が用意できるまで待ちすぎない（在庫なし・通信が遅いときは見なくてよい）
    let timer = setTimeout(() => finish('unavailable'), timeoutMs);
    gt.cmd.push(() => {
      try {
        const s = gt.defineOutOfPageSlot(unit, gt.enums.OutOfPageFormat.REWARDED);
        if (!s) return finish('unavailable'); // この環境では出せない（対応していない画面など）
        slot = s;
        s.addService(gt.pubads());
        const pub = gt.pubads();
        pub.addEventListener('rewardedSlotReady', (e) => {
          if (e.slot !== slot) return;
          clearTimeout(timer);
          timer = setTimeout(() => finish(granted ? 'rewarded' : 'closed'), 10 * 60_000);
          e.makeRewardedVisible?.();
        });
        pub.addEventListener('rewardedSlotGranted', (e) => {
          if (e.slot === slot) granted = true;
        });
        pub.addEventListener('rewardedSlotClosed', (e) => {
          if (e.slot === slot) finish(granted ? 'rewarded' : 'closed');
        });
        pub.addEventListener('slotRenderEnded', (e) => {
          if (e.slot === slot && e.isEmpty) finish('unavailable');
        });
        gt.enableServices();
        gt.display(s);
      } catch {
        finish('unavailable');
      }
    });
  });
}

/**
 * パーツ作成の前に通す関門。true なら作成してよい。
 * 有料プラン・未設定・広告を出せないときは、すぐ true。
 */
export async function rewardedGate(showAds: boolean, show: (unit: string) => Promise<RewardedResult> = showRewardedAd, unit: string | null = rewardedAdUnit()): Promise<boolean> {
  if (!rewardedEnabled(showAds, unit)) return true;
  const r = await show(unit!);
  return r !== 'closed';
}
