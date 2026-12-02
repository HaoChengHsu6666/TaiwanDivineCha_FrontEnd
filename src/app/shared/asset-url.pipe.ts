import { Pipe, PipeTransform } from '@angular/core';
import { resolveAssetUrl } from '../core/utils/asset-url';

/**
 * `<img [src]="product.imageUrl | assetUrl">`：/uploads/... 在前後端不同網域時指向後端 (見 core/utils/asset-url.ts)。
 * 顯示商品圖片的地方都要經過它；表單值本身仍保留相對路徑 (後端存的就是相對路徑)。
 */
@Pipe({ name: 'assetUrl', standalone: true })
export class AssetUrlPipe implements PipeTransform {
  transform(url: string | null | undefined): string {
    return resolveAssetUrl(url);
  }
}
