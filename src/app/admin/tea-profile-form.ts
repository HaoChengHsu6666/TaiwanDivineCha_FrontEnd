import { AbstractControl, FormControl, FormGroup, NonNullableFormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { Product, TeaProfileRequest } from '../core/models/product.model';
import { CaffeineLevel, FlavorTag, OxidationLevel, RoastLevel } from '../core/models/tea-profile.model';
import { BREW_LIMITS as L, TEA_PROFILE_LIMITS } from '../core/validators/product-rules';

/** 茶品屬性 + 熱泡 / 冷泡建議的表單 (新增商品時屬於商品表單，編輯時由茶品面板自己儲存)。 */
export type TeaProfileForm = FormGroup<{
  /** 有茶品資料 (禮盒等商品可不填)。 */
  enabled: FormControl<boolean>;
  roastLevel: FormControl<RoastLevel | ''>;
  oxidationLevel: FormControl<OxidationLevel | ''>;
  caffeineLevel: FormControl<CaffeineLevel | ''>;
  flavorTags: FormControl<FlavorTag[]>;
  hotEnabled: FormControl<boolean>;
  hot: FormGroup<{
    waterTempC: FormControl<number | null>;
    teaGrams: FormControl<number | null>;
    waterMl: FormControl<number | null>;
    steep1: FormControl<number | null>;
    steep2: FormControl<number | null>;
    steep3: FormControl<number | null>;
  }>;
  coldEnabled: FormControl<boolean>;
  cold: FormGroup<{
    teaGrams: FormControl<number | null>;
    waterMl: FormControl<number | null>;
    steepHours: FormControl<number | null>;
  }>;
}>;

function flavorCount(control: AbstractControl<FlavorTag[]>): ValidationErrors | null {
  const count = control.value?.length ?? 0;
  return count < TEA_PROFILE_LIMITS.flavorTagsMin || count > TEA_PROFILE_LIMITS.flavorTagsMax ? { flavorCount: true } : null;
}

const range = (min: number, max: number) => [Validators.required, Validators.min(min), Validators.max(max)];

export function buildTeaProfileForm(fb: NonNullableFormBuilder): TeaProfileForm {
  const form: TeaProfileForm = fb.group({
    enabled: fb.control(false),
    roastLevel: fb.control<RoastLevel | ''>('', Validators.required),
    oxidationLevel: fb.control<OxidationLevel | ''>('', Validators.required),
    caffeineLevel: fb.control<CaffeineLevel | ''>('', Validators.required),
    flavorTags: fb.control<FlavorTag[]>([], flavorCount),
    hotEnabled: fb.control(true),
    hot: fb.group({
      waterTempC: fb.control<number | null>(95, range(L.hotTempMin, L.hotTempMax)),
      teaGrams: fb.control<number | null>(5, range(L.hotGramsMin, L.hotGramsMax)),
      waterMl: fb.control<number | null>(150, range(L.hotWaterMin, L.hotWaterMax)),
      steep1: fb.control<number | null>(50, range(L.infusionMin, L.infusionMax)),
      steep2: fb.control<number | null>(30, range(L.infusionMin, L.infusionMax)),
      steep3: fb.control<number | null>(45, range(L.infusionMin, L.infusionMax)),
    }),
    coldEnabled: fb.control(true),
    cold: fb.group({
      teaGrams: fb.control<number | null>(12, range(L.coldGramsMin, L.coldGramsMax)),
      waterMl: fb.control<number | null>(1000, range(L.coldWaterMin, L.coldWaterMax)),
      steepHours: fb.control<number | null>(8, range(L.coldHoursMin, L.coldHoursMax)),
    }),
  });
  // 沒勾選的區塊停用：不參與驗證，也不送出
  const sync = () => {
    const { enabled, hotEnabled, coldEnabled } = form.getRawValue();
    for (const name of ['roastLevel', 'oxidationLevel', 'caffeineLevel', 'flavorTags', 'hotEnabled', 'coldEnabled'] as const) {
      toggle(form.controls[name], enabled);
    }
    toggle(form.controls.hot, enabled && hotEnabled);
    toggle(form.controls.cold, enabled && coldEnabled);
  };
  form.controls.enabled.valueChanges.subscribe(sync);
  form.controls.hotEnabled.valueChanges.subscribe(sync);
  form.controls.coldEnabled.valueChanges.subscribe(sync);
  sync();
  return form;
}

function toggle(control: AbstractControl, enabled: boolean): void {
  if (enabled && control.disabled) {
    control.enable({ emitEvent: false });
  } else if (!enabled && control.enabled) {
    control.disable({ emitEvent: false });
  }
}

/** 商品現有資料 → 表單 (沒有茶品資料時保留預設值、取消勾選)。 */
export function patchTeaProfileForm(form: TeaProfileForm, product: Product): void {
  const p = product.teaProfile;
  const hot = product.brewGuide?.hot;
  const cold = product.brewGuide?.cold;
  form.patchValue({
    roastLevel: p?.roastLevel ?? '',
    oxidationLevel: p?.oxidationLevel ?? '',
    caffeineLevel: p?.caffeineLevel ?? '',
    flavorTags: p?.flavorTags ?? [],
    hotEnabled: !p || !!hot,
    coldEnabled: !p || !!cold,
    ...(hot ? { hot: { waterTempC: hot.waterTempC, teaGrams: hot.teaGrams, waterMl: hot.waterMl,
        steep1: hot.infusionSeconds[0], steep2: hot.infusionSeconds[1], steep3: hot.infusionSeconds[2] } } : {}),
    ...(cold ? { cold: { ...cold } } : {}),
  }, { emitEvent: false });
  form.controls.enabled.setValue(!!p); // 觸發啟用 / 停用
  form.markAsPristine();
}

/** 表單 → API (未勾選的部分為 null)。呼叫前應先確認 form.valid。 */
export function toTeaProfileRequest(form: TeaProfileForm): TeaProfileRequest {
  const v = form.getRawValue();
  if (!v.enabled) {
    return { teaProfile: null, brewGuide: null };
  }
  const hot = v.hotEnabled ? {
    waterTempC: v.hot.waterTempC!, teaGrams: v.hot.teaGrams!, waterMl: v.hot.waterMl!,
    infusionSeconds: [v.hot.steep1!, v.hot.steep2!, v.hot.steep3!],
  } : null;
  const cold = v.coldEnabled ? { teaGrams: v.cold.teaGrams!, waterMl: v.cold.waterMl!, steepHours: v.cold.steepHours! } : null;
  return {
    teaProfile: {
      roastLevel: v.roastLevel as RoastLevel,
      oxidationLevel: v.oxidationLevel as OxidationLevel,
      caffeineLevel: v.caffeineLevel as CaffeineLevel,
      flavorTags: v.flavorTags,
    },
    brewGuide: hot || cold ? { hot, cold } : null,
  };
}
