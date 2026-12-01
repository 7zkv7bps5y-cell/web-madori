import { describe, expect, it } from 'vitest';
import { rewardedAdUnit, rewardedEnabled, rewardedGate, showRewardedAd } from './rewarded';

/** GPT（Google の広告タグ）の代わり。広告の動きを順に再現する */
function fakeGpt(script: 'watch' | 'close' | 'empty' | 'noslot' | 'never') {
  const listeners = new Map<string, ((e: { slot: unknown; isEmpty?: boolean; makeRewardedVisible?: () => void }) => void)[]>();
  const slot = { addService: () => slot };
  let destroyed = false;
  const fire = (t: string, e: object) => listeners.get(t)?.forEach((f) => f({ slot, ...e }));
  const gt = {
    cmd: { push: (f: () => void) => f() },
    enums: { OutOfPageFormat: { REWARDED: 'R' } },
    defineOutOfPageSlot: () => (script === 'noslot' ? null : slot),
    pubads: () => ({ addEventListener: (t: string, f: never) => listeners.set(t, [...(listeners.get(t) ?? []), f]) }),
    enableServices: () => undefined,
    destroySlots: () => {
      destroyed = true;
    },
    display: () => {
      if (script === 'never') return;
      if (script === 'empty') return fire('slotRenderEnded', { isEmpty: true });
      fire('rewardedSlotReady', {
        makeRewardedVisible: () => {
          if (script === 'watch') fire('rewardedSlotGranted', {});
          fire('rewardedSlotClosed', {});
        },
      });
    },
  };
  return { loader: async () => gt as never, destroyed: () => destroyed };
}

describe('動画広告（パーツ作成の前）', () => {
  it('広告ユニットが正しく設定されているときだけ有効', () => {
    expect(rewardedAdUnit({})).toBeNull();
    expect(rewardedAdUnit({ VITE_REWARDED_AD_UNIT: 'abc' })).toBeNull();
    expect(rewardedAdUnit({ VITE_REWARDED_AD_UNIT: '/1234567/web-madori-rewarded' })).toBe('/1234567/web-madori-rewarded');
    expect(rewardedEnabled(true, '/1/a')).toBe(true);
    expect(rewardedEnabled(false, '/1/a')).toBe(false); // 有料プラン
    expect(rewardedEnabled(true, null)).toBe(false); // 未設定
  });

  it('最後まで見たら作成できる。途中で閉じたら作成しない', async () => {
    const w = fakeGpt('watch');
    expect(await showRewardedAd('/1/a', { loader: w.loader })).toBe('rewarded');
    expect(w.destroyed()).toBe(true);
    expect(await showRewardedAd('/1/a', { loader: fakeGpt('close').loader })).toBe('closed');
  });

  it('広告を出せないとき（在庫なし・非対応・読み込めない・待ちすぎ）は見なくてよい', async () => {
    expect(await showRewardedAd('/1/a', { loader: fakeGpt('empty').loader })).toBe('unavailable');
    expect(await showRewardedAd('/1/a', { loader: fakeGpt('noslot').loader })).toBe('unavailable');
    expect(await showRewardedAd('/1/a', { loader: async () => null })).toBe('unavailable');
    expect(await showRewardedAd('/1/a', { loader: fakeGpt('never').loader, timeoutMs: 20 })).toBe('unavailable');
  });

  it('関門: 有料プラン・未設定は動画なし。閉じたときだけ止める', async () => {
    let shown = 0;
    const show = (r: 'rewarded' | 'closed' | 'unavailable') => async () => {
      shown++;
      return r;
    };
    expect(await rewardedGate(false, show('closed'), '/1/a')).toBe(true);
    expect(await rewardedGate(true, show('closed'), null)).toBe(true);
    expect(shown).toBe(0);
    expect(await rewardedGate(true, show('rewarded'), '/1/a')).toBe(true);
    expect(await rewardedGate(true, show('unavailable'), '/1/a')).toBe(true);
    expect(await rewardedGate(true, show('closed'), '/1/a')).toBe(false);
  });
});
