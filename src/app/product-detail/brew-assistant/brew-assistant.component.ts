import {
  ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal, untracked
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Subscription, timer } from 'rxjs';
import { distinctUntilChanged, map, takeWhile } from 'rxjs/operators';
import {
  BrewGuide, CAFFEINE_LEVEL_LABELS, FLAVOR_TAGS, FlavorTag, OXIDATION_LEVEL_LABELS, ROAST_LEVEL_LABELS, TeaProfile,
  scaleTeaGrams
} from '../../core/models/tea-profile.model';

type BrewMode = 'hot' | 'cold';
type TimerStatus = 'idle' | 'running' | 'paused' | 'done';

/** Screen Wake Lock API 的最小型別 (不是每個瀏覽器都有)。 */
interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}
type NavigatorWithWakeLock = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } };

/**
 * 商品細節頁的沖泡助手 (standalone，細節頁以 @defer 載入)：茶品屬性、熱泡 / 冷泡切換、依水量換算茶葉量，
 * 以及沖泡計時器。
 * - 倒數以 RxJS timer 驅動，但剩餘秒數由「結束時間 - 現在」計算：分頁在背景被節流時也不會越算越慢。
 * - 熱泡計時中以 Screen Wake Lock 讓螢幕保持開啟 (支援時)；分頁切回來時重新取得 (切走時瀏覽器會自動釋放)。
 *   冷泡要好幾個小時，不鎖定螢幕，改顯示預計完成時間。
 * - 時間到：震動 (navigator.vibrate) + Web Audio 提示音 (音訊在按下開始時建立，符合瀏覽器的自動播放限制)。
 */
@Component({
  selector: 'app-brew-assistant',
  standalone: true,
  templateUrl: './brew-assistant.component.html',
  styleUrls: ['./brew-assistant.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrewAssistantComponent implements OnDestroy {
  readonly guide = input.required<BrewGuide>();
  readonly profile = input<TeaProfile | null | undefined>(null);
  readonly productName = input('');

  private readonly document = inject(DOCUMENT);

  readonly roastLabels = ROAST_LEVEL_LABELS;
  readonly oxidationLabels = OXIDATION_LEVEL_LABELS;
  readonly caffeineLabels = CAFFEINE_LEVEL_LABELS;
  private readonly flavorInfo = new Map(FLAVOR_TAGS.map(f => [f.tag, f]));

  readonly mode = signal<BrewMode>('hot');
  /** 使用者要泡的水量 (毫升)，預設為建議的水量。 */
  readonly waterMl = signal(150);
  /** 熱泡第幾泡 (0–2)。 */
  readonly step = signal(0);
  readonly status = signal<TimerStatus>('idle');
  readonly remaining = signal(0);
  readonly readyAt = signal<Date | null>(null);
  /** 給螢幕閱讀器的狀態訊息 (aria-live)。 */
  readonly announcement = signal('');
  readonly wakeLockActive = signal(false);
  readonly wakeLockSupported = 'wakeLock' in navigator;

  readonly hot = computed(() => this.guide().hot);
  readonly cold = computed(() => this.guide().cold);

  readonly flavors = computed(() => (this.profile()?.flavorTags ?? [])
    .map(tag => this.flavorInfo.get(tag))
    .filter((f): f is { tag: FlavorTag; label: string; color: string } => !!f));

  readonly teaGrams = computed(() => {
    const ratio = this.mode() === 'hot' ? this.hot() : this.cold();
    return ratio ? scaleTeaGrams(ratio.teaGrams, ratio.waterMl, this.waterMl()) : 0;
  });

  /** 目前這一段的總秒數 (熱泡：該泡的秒數；冷泡：浸泡時數)。 */
  readonly duration = computed(() => {
    if (this.mode() === 'hot') {
      return this.hot()?.infusionSeconds[this.step()] ?? 0;
    }
    return (this.cold()?.steepHours ?? 0) * 3600;
  });

  /** 進度環：已經過的比例 (0–1)。 */
  readonly progress = computed(() => {
    const total = this.duration();
    return total > 0 ? 1 - this.remaining() / total : 0;
  });
  readonly ringCircumference = 2 * Math.PI * 54;
  readonly ringOffset = computed(() => this.ringCircumference * (1 - this.progress()));

  readonly display = computed(() => formatDuration(this.remaining()));

  private run?: Subscription;
  private wakeLock: WakeLockSentinelLike | null = null;
  private audio?: AudioContext;
  private readonly onVisibility = () => {
    if (this.document.visibilityState === 'visible' && this.status() === 'running' && this.mode() === 'hot') {
      void this.acquireWakeLock();
    }
  };

  constructor() {
    // 換一款茶 (同一個元件實例) 或只有冷泡時：回到可用的模式並重設
    effect(() => {
      const guide = this.guide();
      untracked(() => this.setMode(guide.hot ? 'hot' : 'cold'));
    }, { allowSignalWrites: true });
    this.document.addEventListener('visibilitychange', this.onVisibility);
  }

  ngOnDestroy(): void {
    this.run?.unsubscribe();
    this.document.removeEventListener('visibilitychange', this.onVisibility);
    void this.releaseWakeLock();
    void this.audio?.close();
  }

  setMode(mode: BrewMode): void {
    this.stop();
    this.mode.set(mode);
    const ratio = mode === 'hot' ? this.hot() : this.cold();
    this.waterMl.set(ratio?.waterMl ?? 150);
    this.step.set(0);
    this.resetTimer();
  }

  selectStep(index: number): void {
    this.stop();
    this.step.set(index);
    this.resetTimer();
  }

  onWaterInput(value: string): void {
    const ml = Math.round(Number(value));
    if (Number.isFinite(ml) && ml > 0) {
      this.waterMl.set(Math.min(ml, 5000));
    }
  }

  start(): void {
    if (this.status() === 'running') {
      return;
    }
    if (this.status() === 'done' || this.remaining() <= 0) {
      this.resetTimer();
    }
    this.unlockAudio(); // 在使用者的點擊中建立音訊，時間到時才能發出聲音
    const endAt = Date.now() + this.remaining() * 1000;
    this.readyAt.set(new Date(endAt));
    this.status.set('running');
    this.announcement.set(this.mode() === 'hot' ? `第 ${this.step() + 1} 泡開始計時` : '冷泡開始計時');
    if (this.mode() === 'hot') {
      void this.acquireWakeLock();
    }
    this.run = timer(0, 250).pipe(
      map(() => Math.max(0, Math.ceil((endAt - Date.now()) / 1000))),
      distinctUntilChanged(),
      takeWhile(seconds => seconds > 0, true),
    ).subscribe({
      next: seconds => this.remaining.set(seconds),
      complete: () => {
        if (this.status() === 'running' && this.remaining() === 0) {
          this.finish();
        }
      },
    });
  }

  pause(): void {
    if (this.status() !== 'running') {
      return;
    }
    this.stop();
    this.status.set('paused');
    this.readyAt.set(null);
    this.announcement.set('已暫停');
  }

  reset(): void {
    this.stop();
    this.resetTimer();
  }

  /** 熱泡完成後進入下一泡。 */
  nextStep(): void {
    const infusions = this.hot()?.infusionSeconds.length ?? 0;
    if (this.step() + 1 < infusions) {
      this.selectStep(this.step() + 1);
    }
  }

  hasNextStep(): boolean {
    return this.mode() === 'hot' && this.step() + 1 < (this.hot()?.infusionSeconds.length ?? 0);
  }

  formatSeconds(seconds: number): string {
    return seconds >= 60 ? formatDuration(seconds) : `${seconds} 秒`;
  }

  formatClock(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  /** 冷泡從現在開始的預計完成時間 (尚未開始時顯示)。 */
  readyFromNow(): Date {
    return new Date(Date.now() + this.duration() * 1000);
  }

  private resetTimer(): void {
    this.remaining.set(this.duration());
    this.status.set('idle');
    this.readyAt.set(null);
  }

  private stop(): void {
    this.run?.unsubscribe();
    this.run = undefined;
    void this.releaseWakeLock();
  }

  private finish(): void {
    this.stop();
    this.status.set('done');
    const message = this.mode() === 'hot'
      ? `第 ${this.step() + 1} 泡完成，請出湯！`
      : '冷泡完成，可以取出茶葉享用了！';
    this.announcement.set(message);
    navigator.vibrate?.([200, 100, 200, 100, 400]);
    this.chime();
  }

  private async acquireWakeLock(): Promise<void> {
    const wakeLock = (navigator as NavigatorWithWakeLock).wakeLock;
    if (!wakeLock || (this.wakeLock && !this.wakeLock.released)) {
      return;
    }
    try {
      const sentinel = await wakeLock.request('screen');
      if (this.status() !== 'running') { // 取得之前已經暫停 / 完成
        await sentinel.release();
        return;
      }
      this.wakeLock = sentinel;
      this.wakeLockActive.set(true);
      sentinel.addEventListener('release', () => this.wakeLockActive.set(false));
    } catch {
      this.wakeLockActive.set(false); // 省電模式或使用者拒絕：照常計時
    }
  }

  private async releaseWakeLock(): Promise<void> {
    const sentinel = this.wakeLock;
    this.wakeLock = null;
    this.wakeLockActive.set(false);
    try {
      await sentinel?.release();
    } catch {
      // 已經被瀏覽器釋放
    }
  }

  private unlockAudio(): void {
    const AudioCtor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      return;
    }
    this.audio ??= new AudioCtor();
    if (this.audio.state === 'suspended') {
      void this.audio.resume();
    }
  }

  /** 三個音的提示音 (不需要音檔)。 */
  private chime(): void {
    const ctx = this.audio;
    if (!ctx) {
      return;
    }
    [880, 660, 990].forEach((frequency, i) => {
      const startAt = ctx.currentTime + i * 0.28;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.3, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.25);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.26);
    });
  }
}

/** 秒數 → m:ss 或 h:mm:ss。 */
function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mmss = `${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}
