import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/**
 * 右下角的聯絡按鈕 (電話、LINE、Facebook、Instagram、Threads)。
 * 桌機 (>= 1024px) 直接列出五顆；手機與平板收成一顆按鈕，點開才展開，避免擋住內文。
 * 目前只放在首頁；按鈕尚未連到實際的電話 / 社群網址。
 */
@Component({
  selector: 'app-contact-fab',
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './contact-fab.component.html',
  styleUrl: './contact-fab.component.scss'
})
export class ContactFabComponent {
  /** 手機 / 平板版是否展開 */
  open = false;
}
