import { Component, Inject, OnDestroy, OnInit, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Observable, Subject, Subscription, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, finalize, switchMap, tap } from 'rxjs/operators';
import { StoreService } from './core/services/store.service';
import {
  CityDistricts, ConvenienceStore, STORE_CHAINS, STORE_CHAIN_LABELS, StoreChain
} from './core/models/store.model';

/** 開啟視窗時可帶入目前已選的門市 (再次選擇時預設停在同一縣市 / 行政區)。 */
export interface StoreSelectionData {
  selected?: ConvenienceStore | null;
}

const RESULT_LIMIT = 100;

/** 門市徽章用的簡稱。 */
const CHAIN_BADGES: Record<StoreChain, string> = {
  SEVEN_ELEVEN: '7-11',
  FAMILY_MART: '全家',
  HI_LIFE: '萊爾富',
};

/**
 * 超商取貨門市選擇視窗：連鎖頁籤 → 縣市 / 行政區 (資料來自後端 /api/stores/cities) → 關鍵字 (門市名稱 / 路名 / 店號)。
 * 關閉時回傳選定的 ConvenienceStore (含連鎖、6 碼店號、名稱、地址)，取消則回傳 undefined。
 * standalone 且由結帳頁在點擊「選擇門市」時才動態載入 (import())，不進初始 bundle。不要加回 AppModule。
 */
@Component({
  selector: 'app-store-selection-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatProgressSpinnerModule],
  templateUrl: './store-selection-modal.component.html',
  styleUrls: ['./store-selection-modal.component.scss']
})
export class StoreSelectionModalComponent implements OnInit, OnDestroy {
  readonly chainTabs: { value: StoreChain | ''; label: string }[] = [
    { value: '', label: '全部' },
    ...STORE_CHAINS.map(chain => ({ value: chain, label: STORE_CHAIN_LABELS[chain] })),
  ];
  readonly badges = CHAIN_BADGES;
  readonly limit = RESULT_LIMIT;

  chain: StoreChain | '' = '';
  cities: CityDistricts[] = [];
  city = '';
  district = '';
  keyword = '';

  stores: ConvenienceStore[] = [];
  selected: ConvenienceStore | null = null;
  loading = false;
  errorMessage = '';

  private readonly search$ = new Subject<void>();
  private readonly keyword$ = new Subject<string>();
  private readonly subscriptions = new Subscription();

  constructor(
    private dialogRef: MatDialogRef<StoreSelectionModalComponent, ConvenienceStore>,
    private storeService: StoreService,
    @Optional() @Inject(MAT_DIALOG_DATA) private data: StoreSelectionData | null
  ) { }

  ngOnInit(): void {
    const previous = this.data?.selected;
    if (previous) {
      this.selected = previous;
      this.city = previous.city;
      this.district = previous.district;
    }

    // 只保留最後一次查詢的結果 (switchMap 取消先前的請求)
    this.subscriptions.add(this.search$.pipe(switchMap(() => this.fetchStores())).subscribe());
    this.subscriptions.add(this.keyword$.pipe(debounceTime(300), distinctUntilChanged()).subscribe(keyword => {
      this.keyword = keyword;
      this.search$.next();
    }));

    this.loadCities();
    this.search$.next();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  get districts(): string[] {
    return this.cities.find(c => c.city === this.city)?.districts ?? [];
  }

  /** 至少選了縣市或輸入關鍵字才查詢 (正式門市資料有上萬筆)。 */
  get canSearch(): boolean {
    return !!this.city || this.keyword.length > 0;
  }

  selectChain(chain: StoreChain | ''): void {
    if (this.chain === chain) {
      return;
    }
    this.chain = chain;
    this.loadCities();
    this.search$.next();
  }

  onCityChange(): void {
    this.district = '';
    this.search$.next();
  }

  onDistrictChange(): void {
    this.search$.next();
  }

  onKeywordInput(value: string): void {
    this.keyword$.next((value ?? '').trim());
  }

  select(store: ConvenienceStore): void {
    this.selected = store;
  }

  isSelected(store: ConvenienceStore): boolean {
    return !!this.selected && this.selected.chain === store.chain && this.selected.storeId === store.storeId;
  }

  trackStore(_: number, store: ConvenienceStore): string {
    return store.chain + store.storeId;
  }

  confirm(): void {
    if (this.selected) {
      this.dialogRef.close(this.selected);
    }
  }

  cancel(): void {
    this.dialogRef.close();
  }

  /** 依連鎖重新載入縣市 / 行政區；目前選的縣市或行政區不在新清單時清除。 */
  private loadCities(): void {
    this.storeService.getCities(this.chain).subscribe({
      next: (cities) => {
        this.cities = cities;
        const current = cities.find(c => c.city === this.city);
        if (this.city && !current) {
          this.city = '';
          this.district = '';
          this.search$.next();
        } else if (current && this.district && !current.districts.includes(this.district)) {
          this.district = '';
          this.search$.next();
        }
      },
      error: () => this.errorMessage = '無法載入縣市資料，請稍後再試。'
    });
  }

  private fetchStores(): Observable<ConvenienceStore[]> {
    if (!this.canSearch) {
      this.stores = [];
      this.loading = false;
      return of([]);
    }
    this.loading = true;
    this.errorMessage = '';
    return this.storeService.search({
      chain: this.chain,
      city: this.city,
      district: this.district,
      q: this.keyword,
      limit: RESULT_LIMIT,
    }).pipe(
      tap(stores => this.stores = stores),
      catchError(() => {
        this.stores = [];
        this.errorMessage = '無法載入門市，請稍後再試。';
        return of([] as ConvenienceStore[]);
      }),
      finalize(() => this.loading = false)
    );
  }
}
