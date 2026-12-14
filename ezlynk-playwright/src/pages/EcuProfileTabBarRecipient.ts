import { test } from '@playwright/test';
import { ECU_PROFILE_TAB_BAR as data } from '../testdata/ecuProfileTabBar.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileTabBarPage } from './EcuProfileTabBarPage.js';

/**
 * Техник B кейса AA-900329-001 в отдельной сессии браузера: получатель шары профиля кейса,
 * открывающий полученный профиль для проверки счётчика X = 0.
 */
export class EcuProfileTabBarRecipient extends EcuProfileTabBarPage {
  private receivedProfileId: number | undefined;

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN.
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.readRecipientCredentials();
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.slowResponseTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.slowResponseTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Дожидается полученного профиля кейса в корневой PUBLIC-папке Cal ID техника B и запоминает его id.
   */
  async prepareReceivedProfile(): Promise<void> {
    let found: number | undefined;
    await test.step(`Дождаться полученного профиля [имя=${data.profileName}]`, async () => {
      await expect(async () => {
        const profile = (await this.readFolderProfiles('public')).find(
          (item) => item.name === data.profileName,
        );
        expect(profile, `полученный профиль ${data.profileName}`).toBeDefined();
        found = profile?.id;
      }).toPass({ timeout: data.slowResponseTimeoutMs });
    });
    this.receivedProfileId = found;
  }

  /**
   * Открывает вкладку INFO полученного профиля и дожидается панели вкладок.
   */
  async openReceivedProfileInfo(): Promise<void> {
    if (this.receivedProfileId === undefined) throw new Error('Полученный профиль не найден');
    await this.openCaseInfo('public', this.receivedProfileId, data.profileName);
    await this.waitForSlowElement(this.profileTabs.first());
  }
}
