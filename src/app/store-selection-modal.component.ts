import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatListModule } from '@angular/material/list';

/**
 * 超商門市選擇視窗 (目前為示範門市清單)。
 * standalone 且由結帳頁在點擊「選擇門市」時才動態載入 (import())，
 * MatList 等只有這裡用到的程式碼不會進入初始 bundle。不要再加回 AppModule 的 declarations。
 */

@Component({
  selector: 'app-store-selection-modal',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatListModule, MatButtonModule],
  templateUrl: './store-selection-modal.component.html',
  styleUrls: ['./store-selection-modal.component.scss']
})
export class StoreSelectionModalComponent {
  stores = [
    { id: '711-001', name: '7-ELEVEN 台北門市', address: '台北市信義區市府路1號' },
    { id: '711-002', name: '7-ELEVEN 新北門市', address: '新北市板橋區縣民大道2號' },
    { id: 'fm-001', name: '全家 台北門市', address: '台北市大安區忠孝東路3段' },
    { id: 'fm-002', name: '全家 新北門市', address: '新北市中和區中正路4段' }
  ];

  selectedStore: any;

  constructor(
    public dialogRef: MatDialogRef<StoreSelectionModalComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any
  ) { }

  onSelectStore(store: any): void {
    this.selectedStore = store;
  }

  onConfirm(): void {
    this.dialogRef.close(this.selectedStore);
  }

  onCancel(): void {
    this.dialogRef.close();
  }
}