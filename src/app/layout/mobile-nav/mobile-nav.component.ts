import { Component, EventEmitter, Input, Output } from '@angular/core';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';

/**
 * 手機 (< 768px) 的抽屜選單：與桌機導覽列相同的連結。
 * 開關狀態由 LayoutComponent 管理 (漢堡按鈕、Esc、換頁都會收合)；點連結或背景時發出 closed。
 * 平板以上整個隱藏。
 */
@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [NgIf, RouterLink],
  templateUrl: './mobile-nav.component.html',
  styleUrl: './mobile-nav.component.scss'
})
export class MobileNavComponent {
  @Input() open = false;
  @Input() welcomeMessage = '';
  @Output() closed = new EventEmitter<void>();

  /** 點抽屜裡的任何連結就收合 (包含點目前所在頁面，那時不會觸發路由事件) */
  onClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).closest('a')) {
      this.closed.emit();
    }
  }
}
