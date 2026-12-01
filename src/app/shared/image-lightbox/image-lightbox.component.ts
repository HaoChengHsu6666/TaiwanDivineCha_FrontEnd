import {
  AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnDestroy, OnInit, Output, ViewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * 全螢幕圖片燈箱 (商品詳情頁的圖庫使用)。standalone，由 ProductDetailComponent 在第一次點擊時才 import() 並動態建立，
 * 不進初始 bundle，也不使用 Material。
 *
 * 切換圖片時先以 new Image() 在背景下載並 decode()，完成後才替換畫面上的圖片 (期間顯示載入指示、保留上一張)，
 * 所以不會出現載入一半的畫面；載入失敗顯示錯誤並可重試。也會預先載入前後一張。
 * 鍵盤：← / → 切換、Esc 關閉；點背景或關閉按鈕也會關閉。關閉時回傳最後檢視的索引。
 */
@Component({
  selector: 'app-image-lightbox',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './image-lightbox.component.html',
  styleUrls: ['./image-lightbox.component.scss']
})
export class ImageLightboxComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() images: string[] = [];
  @Input() startIndex = 0;
  /** 圖片替代文字的前綴 (例如商品名稱)。 */
  @Input() alt = '';
  /** 關閉時發出最後檢視的圖片索引。 */
  @Output() closed = new EventEmitter<number>();

  @ViewChild('closeButton') private closeButton?: ElementRef<HTMLButtonElement>;

  index = 0;
  /** 已完整載入、目前顯示的圖片。 */
  shownSrc: string | null = null;
  loading = false;
  error = false;

  private loadToken = 0;
  private previousOverflow = '';

  constructor(private zone: NgZone) { }

  ngOnInit(): void {
    this.previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // 開啟時鎖住背景捲動
    this.show(Math.min(Math.max(this.startIndex, 0), Math.max(this.images.length - 1, 0)));
  }

  ngAfterViewInit(): void {
    this.closeButton?.nativeElement.focus();
  }

  ngOnDestroy(): void {
    document.body.style.overflow = this.previousOverflow;
    this.loadToken++; // 忽略之後才完成的載入
  }

  get hasMany(): boolean {
    return this.images.length > 1;
  }

  prev(): void {
    if (this.hasMany) {
      this.show((this.index - 1 + this.images.length) % this.images.length);
    }
  }

  next(): void {
    if (this.hasMany) {
      this.show((this.index + 1) % this.images.length);
    }
  }

  retry(): void {
    this.show(this.index);
  }

  close(): void {
    this.closed.emit(this.index);
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        this.prev();
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.next();
        break;
    }
  }

  /** 背景下載並解碼目標圖片；只有最後一次要求的結果會顯示 (快速連按也不會閃爍)。 */
  private show(index: number): void {
    const src = this.images[index];
    this.index = index;
    if (!src) {
      return;
    }
    const token = ++this.loadToken;
    this.loading = true;
    this.error = false;

    this.preload(src).then(
      () => this.zone.run(() => {
        if (token !== this.loadToken) {
          return;
        }
        this.shownSrc = src;
        this.loading = false;
        this.preloadNeighbours(index);
      }),
      () => this.zone.run(() => {
        if (token !== this.loadToken) {
          return;
        }
        this.loading = false;
        this.error = true;
      })
    );
  }

  private preload(src: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        // decode() 讓瀏覽器在顯示前完成解碼，避免大圖逐段繪出；不支援時以 onload 為準
        if (typeof img.decode === 'function') {
          img.decode().then(resolve, () => resolve());
        } else {
          resolve();
        }
      };
      img.onerror = () => reject(new Error('image load failed'));
      img.src = src;
    });
  }

  /** 預先載入前後一張，切換時通常可立即顯示。 */
  private preloadNeighbours(index: number): void {
    if (!this.hasMany) {
      return;
    }
    const neighbours = [index + 1, index - 1].map(i => (i + this.images.length) % this.images.length);
    neighbours.forEach(i => {
      const img = new Image();
      img.src = this.images[i];
    });
  }
}
