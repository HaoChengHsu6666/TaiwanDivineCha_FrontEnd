import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { DOCUMENT } from '@angular/common';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ProductService } from '../core/services/product.service';
import { Product, priceText } from '../core/models/product.model';
import { FLAVOR_TAGS, FlavorTag } from '../core/models/tea-profile.model';
import { AssetUrlPipe } from '../shared/asset-url.pipe';
import {
  BodyPreference, BrewPreference, DrinkTime, MAX_AROMAS, QuizAnswers, parseAnswers, rankTeas
} from './tea-match';

interface Choice<T> {
  value: T;
  label: string;
  hint: string;
}

const STEPS = 4;

/**
 * 找茶小測驗 /tea-finder (standalone、惰性載入)：4 題 (飲用時段、口感、香氣、熱泡 / 冷泡)，以 signals 管理狀態，
 * 依後端的茶品屬性計算契合度 (tea-match.ts)。完成後答案寫進網址 (?time=&body=&aroma=&brew=)，連結可直接分享結果；
 * 推薦的茶可帶 ?recommended= 到商品列表，排在最前面並標示。
 */
@Component({
  selector: 'app-tea-finder',
  standalone: true,
  imports: [RouterLink, AssetUrlPipe],
  templateUrl: './tea-finder.component.html',
  styleUrls: ['./tea-finder.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeaFinderComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  readonly steps = STEPS;
  readonly maxAromas = MAX_AROMAS;
  readonly flavorTags = FLAVOR_TAGS;
  readonly priceText = priceText;

  readonly timeChoices: Choice<DrinkTime>[] = [
    { value: 'morning', label: '早上提神', hint: '想要清醒有精神' },
    { value: 'afternoon', label: '午後悠閒', hint: '下午茶時光' },
    { value: 'evening', label: '晚上放鬆', hint: '不想影響睡眠' },
  ];
  readonly bodyChoices: Choice<BodyPreference>[] = [
    { value: 'fresh', label: '清爽鮮綠', hint: '像綠茶一樣清新' },
    { value: 'floral', label: '花果清香', hint: '高山茶的優雅香氣' },
    { value: 'mellow', label: '醇厚焙火', hint: '溫潤、有火香' },
    { value: 'bold', label: '濃郁甘甜', hint: '蜜香、紅茶的厚實' },
  ];
  readonly brewChoices: Choice<BrewPreference>[] = [
    { value: 'hot', label: '熱泡慢慢品', hint: '用茶壺或蓋杯' },
    { value: 'cold', label: '冷泡隨身喝', hint: '前一晚放冰箱' },
    { value: 'either', label: '都可以', hint: '看心情' },
  ];

  /** 0–3 為題目，4 為結果。 */
  readonly step = signal(0);
  readonly time = signal<DrinkTime | null>(null);
  readonly body = signal<BodyPreference | null>(null);
  readonly aromas = signal<FlavorTag[]>([]);
  readonly brew = signal<BrewPreference | null>(null);
  readonly copied = signal(false);

  private readonly products = toSignal(
    inject(ProductService).getProducts().pipe(
      map(products => ({ products, error: false })),
      catchError(() => of({ products: [] as Product[], error: true }))
    )
  );
  readonly loading = computed(() => this.products() === undefined);
  readonly loadError = computed(() => this.products()?.error ?? false);

  readonly answers = computed<QuizAnswers | null>(() => {
    const time = this.time();
    const body = this.body();
    const brew = this.brew();
    return time && body && brew ? { time, body, brew, aromas: this.aromas() } : null;
  });

  readonly matches = computed(() => {
    const answers = this.answers();
    return answers ? rankTeas(this.products()?.products ?? [], answers).slice(0, 3) : [];
  });

  readonly canNext = computed(() => {
    switch (this.step()) {
      case 0: return this.time() !== null;
      case 1: return this.body() !== null;
      case 2: return true; // 香氣可以不選
      default: return this.brew() !== null;
    }
  });

  readonly progress = computed(() => Math.min(this.step(), STEPS) / STEPS * 100);

  constructor() {
    // 分享的連結：答案齊全就直接顯示結果
    const shared = parseAnswers(this.route.snapshot.queryParamMap, FLAVOR_TAGS.map(f => f.tag));
    if (shared) {
      this.time.set(shared.time);
      this.body.set(shared.body);
      this.aromas.set(shared.aromas);
      this.brew.set(shared.brew);
      this.step.set(STEPS);
    }
  }

  toggleAroma(tag: FlavorTag): void {
    const current = this.aromas();
    if (current.includes(tag)) {
      this.aromas.set(current.filter(t => t !== tag));
    } else if (current.length < MAX_AROMAS) {
      this.aromas.set([...current, tag]);
    }
  }

  next(): void {
    if (!this.canNext()) {
      return;
    }
    this.step.update(step => step + 1);
    if (this.step() === STEPS) {
      this.writeAnswersToUrl();
    }
  }

  back(): void {
    this.step.update(step => Math.max(0, step - 1));
  }

  restart(): void {
    this.time.set(null);
    this.body.set(null);
    this.aromas.set([]);
    this.brew.set(null);
    this.copied.set(false);
    this.step.set(0);
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** 推薦結果帶到商品列表 (可分享)。 */
  catalogLink(): { recommended: string } {
    return { recommended: this.matches().map(m => m.product.id).join(',') };
  }

  async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.document.location.href);
      this.copied.set(true);
    } catch {
      this.copied.set(false); // 不支援或被拒：使用者可直接複製網址列
    }
  }

  private writeAnswersToUrl(): void {
    const answers = this.answers();
    if (!answers) {
      return;
    }
    this.router.navigate([], {
      relativeTo: this.route,
      replaceUrl: true,
      queryParams: { time: answers.time, body: answers.body, aroma: answers.aromas.join(',') || null, brew: answers.brew },
    });
  }
}
