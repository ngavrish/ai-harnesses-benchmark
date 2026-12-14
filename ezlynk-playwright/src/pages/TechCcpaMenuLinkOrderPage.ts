import { test } from '@playwright/test';
import { TECH_CCPA_MENU_LINK_ORDER as data } from '../testdata/techCcpaMenuLinkOrder.js';
import { CcpaMenuLinkOrderPage } from './CcpaMenuLinkOrderPage.js';
import { ProfileAvatarUploadPage } from './ProfileAvatarUploadPage.js';

/**
 * Меню пользователя техника A кейса AA-901120-001.
 * Локаторы меню, шаг 1, Cleanup и сценарий 1.1 наследуются от CcpaMenuLinkOrderPage;
 * Preconditions — вход техником A и стартовая страница портала техника.
 */
export class TechCcpaMenuLinkOrderPage extends CcpaMenuLinkOrderPage {
  /**
   * Выполняет Preconditions: вход техником A (портал техника) и загруженная стартовая страница.
   */
  override async prepareCase(): Promise<void> {
    await new ProfileAvatarUploadPage(this.page).logIn();
    await test.step(`Дождаться загрузки стартовой страницы [кейс=${data.caseId}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.userMenuHeader.waitFor({ timeout: data.loadTimeoutMs });
    });
  }
}
