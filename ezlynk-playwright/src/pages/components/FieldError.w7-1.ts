import { WebPageObject } from '../WebPageObject.w7-1.js';
import type { Locator } from '@playwright/test';

export class FieldError extends WebPageObject {
  /**
   * Связывает компонент ошибки с переданным контейнером поля.
   *
   * @param errorHandler Локатор контейнера app-field-error-handler выбранного поля.
   */
  constructor(readonly errorHandler: Locator) {
    super();
  }

  /**
   * Находит компонент значка подсказки внутри контейнера ошибки.
   *
   * @returns Локатор компонента app-tip-icon.
   */
  get errorTipIcon() {
    return this.errorHandler.locator('app-tip-icon');
  }

  /**
   * Находит изображение внутри значка подсказки об ошибке.
   *
   * @returns Локатор изображения значка ошибки.
   */
  get errorIconImage() {
    return this.errorTipIcon.locator('img');
  }

  /**
   * Находит содержимое подсказки внутри контейнера ошибки.
   *
   * @returns Локатор компонента app-tip-content с текстом ошибки.
   */
  get errorTipContent() {
    return this.errorHandler.locator('app-tip-content');
  }
}
