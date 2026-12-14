import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { expect } from '../ui/failureEvidence.js';
import { BASELINE_PROFILE_CREATION as creation } from '../testdata/baselineProfileCreation.js';
import { BASELINE_PROFILE_REPLACE as data } from '../testdata/baselineProfileReplace.js';
import { BaselineProfileBreadcrumbsPage } from './BaselineProfileBreadcrumbsPage.js';

type BaselineProfileReplaceFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileReplaceFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: 3dot → "Replace binary" и раздел "BINARY FILES". */
export class BaselineProfileReplacePage extends BaselineProfileBreadcrumbsPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора и именем профиля прогона.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного контекста техника A.
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.profileName);
  }

  /**
   * Находит кнопку 3dot страницы Baseline-профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.profileMenu.locator('.dropdown-icon');
  }

  /**
   * Находит опцию "Replace binary" открытого дропдауна профиля.
   * @returns Локатор опции.
   */
  get replaceBinaryOption(): Locator {
    return this.profileMenu
      .locator('app-context-menu-item')
      .filter({ hasText: data.replaceOption });
  }

  /**
   * Находит имя ECM-файла в разделе "BINARY FILES" страницы профиля.
   * @returns Локатор имени файла.
   */
  get ecmFileName(): Locator {
    return this.page
      .locator('app-panel')
      .filter({
        has: this.page.locator('app-panel-header', { hasText: data.binaryFilesTitle }),
      })
      .locator('app-pair')
      .filter({ has: this.page.locator('app-badge', { hasText: data.ecmBadge }) })
      .locator('app-pair-content');
  }

  /**
   * Сценарий AA-901181-001: 3dot → "Replace binary" → файл замены → "Next" → "Submit".
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkBaselineBinaryReplaced({
    baselineProfileReplacePage: page,
    expectedResult,
  }: BaselineProfileReplaceFixtures): Promise<void> {
    await page.checkText(page.ecmFileName, data.originalFileName);
    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replaceBinaryOption, data.expected.dropdown);
    // Шаг 2: "Replace binary".
    await page.click(page.replaceBinaryOption);
    await page.checkText(page.wizardStepTitle, data.stepTitles.replace);
    // Шаг 3: файл замены в окне "1. REPLACE BINARY", "Next".
    await page.selectBinary('ecm', data.replaceFileName);
    await page.clickWizardButton('Next', data.stepTitles.info);
    // Шаг 4: "Submit" без изменения полей "Baseline name" и "Public description".
    await page.submitReplacement();
    await page.checkUrl(page.page, data.routes.profile);
    await page.checkText(page.ecmFileName, data.replaceFileName, expectedResult);
  }

  /**
   * Нажимает "Submit" мастера замены и дожидается исхода запроса замены. Под нагрузкой шлюз стенда рвёт
   * долгий PUT без ответа, а замена на стенде доходит до конца: тогда страница профиля открывается заново,
   * пока в "BINARY FILES" не появится файл замены.
   */
  async submitReplacement(): Promise<void> {
    const profileUrl = this.page.url();
    const replaced = this.startRequestOutcomeWait(
      this.page,
      'PUT',
      data.api.replace,
      creation.downloadTimeoutMs * 2,
    );
    await this.click(this.getWizardButton('Submit'));
    const response = await replaced();
    if (response) {
      await this.checkEqual(
        response.ok(),
        true,
        `стенд принял замену бинаря профиля ${this.profileName}`,
      );
      await this.checkElementCount(this.wizardStep, 0);
      return;
    }
    await test.step(`Дождаться замены бинаря после обрыва запроса [профиль=${this.profileName}]`, () =>
      expect(async () => {
        await this.page.goto(profileUrl, { timeout: creation.loginTimeoutMs });
        await expect(this.ecmFileName).toHaveText(data.replaceFileName, { timeout: 10000 });
      }).toPass({ timeout: creation.downloadTimeoutMs * 2 }));
  }
}
