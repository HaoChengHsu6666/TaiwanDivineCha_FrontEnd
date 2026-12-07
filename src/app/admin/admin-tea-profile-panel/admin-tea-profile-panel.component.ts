import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { NonNullableFormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { finalize } from 'rxjs';
import { AdminProductService } from '../../core/services/admin-product.service';
import { Product } from '../../core/models/product.model';
import {
  CAFFEINE_LEVELS, CAFFEINE_LEVEL_LABELS, FLAVOR_TAGS, FlavorTag, OXIDATION_LEVELS, OXIDATION_LEVEL_LABELS,
  ROAST_LEVELS, ROAST_LEVEL_LABELS
} from '../../core/models/tea-profile.model';
import { BREW_LIMITS, TEA_PROFILE_LIMITS } from '../../core/validators/product-rules';
import { TeaProfileForm, buildTeaProfileForm, patchTeaProfileForm, toTeaProfileRequest } from '../tea-profile-form';

/**
 * 茶品屬性與沖泡建議面板 (前台的風味輪、找茶測驗、沖泡助手都用這些資料)。兩種用法：
 * - [createForm]：新增商品時編輯商品表單裡的表單，隨商品一起送出。
 * - [product]：編輯既有商品，自己儲存 (PUT /api/admin/products/{id}/tea-profile，整組取代)，
 *   不會動到商品表單中尚未儲存的修改。
 */
@Component({
  selector: 'app-admin-tea-profile-panel',
  templateUrl: './admin-tea-profile-panel.component.html',
  styleUrls: ['./admin-tea-profile-panel.component.scss']
})
export class AdminTeaProfilePanelComponent implements OnChanges {
  @Input() createForm?: TeaProfileForm;
  @Input() product?: Product;
  /** 編輯模式儲存成功：回傳最新的商品。 */
  @Output() saved = new EventEmitter<Product>();

  readonly roastLevels = ROAST_LEVELS;
  readonly roastLabels = ROAST_LEVEL_LABELS;
  readonly oxidationLevels = OXIDATION_LEVELS;
  readonly oxidationLabels = OXIDATION_LEVEL_LABELS;
  readonly caffeineLevels = CAFFEINE_LEVELS;
  readonly caffeineLabels = CAFFEINE_LEVEL_LABELS;
  readonly flavorTags = FLAVOR_TAGS;
  readonly limits = BREW_LIMITS;
  readonly maxFlavors = TEA_PROFILE_LIMITS.flavorTagsMax;

  /** 編輯模式自己的表單。 */
  private ownForm?: TeaProfileForm;
  saving = false;

  constructor(
    private fb: NonNullableFormBuilder,
    private adminProductService: AdminProductService,
    private snackBar: MatSnackBar
  ) { }

  get form(): TeaProfileForm {
    return this.createForm ?? (this.ownForm ??= buildTeaProfileForm(this.fb));
  }

  ngOnChanges(): void {
    if (this.product && !this.createForm) {
      patchTeaProfileForm(this.form, this.product);
    }
  }

  hasFlavor(tag: FlavorTag): boolean {
    return this.form.controls.flavorTags.value.includes(tag);
  }

  toggleFlavor(tag: FlavorTag): void {
    const control = this.form.controls.flavorTags;
    const current = control.value;
    if (current.includes(tag)) {
      control.setValue(current.filter(t => t !== tag));
    } else if (current.length < this.maxFlavors) {
      control.setValue([...current, tag]);
    }
    control.markAsDirty();
    control.markAsTouched();
  }

  save(): void {
    if (!this.product || this.saving) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snackBar.open('請檢查茶品資料中標示紅色的欄位。', '關閉', { duration: 4000 });
      return;
    }
    this.saving = true;
    this.adminProductService.updateTeaProfile(this.product.id, toTeaProfileRequest(this.form))
      .pipe(finalize(() => this.saving = false))
      .subscribe({
        next: product => {
          patchTeaProfileForm(this.form, product);
          this.saved.emit(product);
          this.snackBar.open('已儲存茶品資料', '關閉', { duration: 3000 });
        },
        error: (err: HttpErrorResponse) =>
          this.snackBar.open(err.error?.message || '儲存茶品資料失敗，請稍後再試。', '關閉', { duration: 6000 })
      });
  }
}
