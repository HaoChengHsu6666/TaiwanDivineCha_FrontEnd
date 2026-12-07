import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FLAVOR_TAGS, FLAVOR_TAG_LABELS, FlavorTag } from '../../core/models/tea-profile.model';

interface Segment {
  tag: FlavorTag;
  label: string;
  color: string;
  path: string;
  labelX: number;
  labelY: number;
  countX: number;
  countY: number;
  count: number;
  selected: boolean;
}

const OUTER = 100;
const INNER = 40;

function point(radius: number, angle: number): [number, number] {
  const rad = (angle - 90) * Math.PI / 180; // 0° 在正上方，順時針
  return [+(radius * Math.cos(rad)).toFixed(2), +(radius * Math.sin(rad)).toFixed(2)];
}

/** 環形扇區 (外弧順時針、內弧逆時針)。 */
function sector(start: number, end: number): string {
  const [x1, y1] = point(OUTER, start);
  const [x2, y2] = point(OUTER, end);
  const [x3, y3] = point(INNER, end);
  const [x4, y4] = point(INNER, start);
  const large = end - start > 180 ? 1 : 0;
  return `M${x1} ${y1}A${OUTER} ${OUTER} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${INNER} ${INNER} 0 ${large} 0 ${x4} ${y4}Z`;
}

/**
 * 互動式風味輪 (SVG)：點選扇區切換風味篩選，可多選；中央按鈕清除。
 * 商品列表以 @defer 載入 (不進初始 bundle)；選取狀態由父元件 (網址參數) 掌管，這裡只發出事件。
 * 每個扇區是可聚焦的 toggle button (Enter / 空白鍵)，顯示目前符合的茶品數。
 */
@Component({
  selector: 'app-flavor-wheel',
  standalone: true,
  templateUrl: './flavor-wheel.component.html',
  styleUrls: ['./flavor-wheel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlavorWheelComponent {
  /** 目前選取的風味。 */
  readonly selected = input<readonly FlavorTag[]>([]);
  /** 各風味符合的茶品數 (目前分類 / 搜尋範圍內)。 */
  readonly counts = input<Partial<Record<FlavorTag, number>>>({});
  /** 符合篩選的茶品數 (顯示在說明文字)。 */
  readonly matching = input(0);

  readonly toggle = output<FlavorTag>();
  readonly cleared = output<void>();

  readonly labels = FLAVOR_TAG_LABELS;

  readonly segments = computed<Segment[]>(() => {
    const selected = new Set(this.selected());
    const counts = this.counts();
    const step = 360 / FLAVOR_TAGS.length;
    return FLAVOR_TAGS.map((f, i) => {
      const start = i * step;
      const mid = start + step / 2;
      const [labelX, labelY] = point(78, mid);
      const [countX, countY] = point(57, mid);
      return {
        ...f,
        path: sector(start + 0.6, start + step - 0.6),
        labelX, labelY, countX, countY,
        count: counts[f.tag] ?? 0,
        selected: selected.has(f.tag),
      };
    });
  });

  onToggle(segment: Segment, event?: Event): void {
    event?.preventDefault(); // 空白鍵不捲動頁面
    if (segment.count === 0 && !segment.selected) {
      return; // 沒有符合的茶品：不能選 (已選的仍可取消)
    }
    this.toggle.emit(segment.tag);
  }
}
