import { test, type Browser, type Locator, type Page } from '@playwright/test';
import { BASELINE_PROFILE_CREATION as creation } from '../testdata/baselineProfileCreation.js';
import { BASELINE_PROFILE_RENAME as data } from '../testdata/baselineProfileRename.js';
import { BaselineProfileBreadcrumbsPage } from './BaselineProfileBreadcrumbsPage.js';

type BaselineProfileRenameFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileRenameFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: 3dot → "Edit name" и новое имя профиля. */
export class BaselineProfileRenamePage extends BaselineProfileBreadcrumbsPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора и именем профиля прогона.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного контекста техника A.
   * @param profileName Имя профиля кейса с меткой прогона.
   */
  constructor(page: Page, browser: Browser, profileName: string = data.profileName) {
    super(page, browser, profileName);
  }

  /**
   * Находит кнопку 3dot страницы Baseline-профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.profileMenu.locator('.dropdown-icon');
  }

  /**
   * Находит опцию "Edit name" открытого дропдауна профиля.
   * @returns Локатор опции.
   */
  get editNameOption(): Locator {
    return this.profileMenu
      .locator('app-context-menu-item')
      .filter({ hasText: data.editNameOption });
  }

  /**
   * Находит окно "EDIT BASELINE PROFILE NAME".
   * @returns Локатор окна.
   */
  get editNameModal(): Locator {
    return this.page.locator('app-edit-profile-name-modal');
  }

  /**
   * Находит заголовок окна "EDIT BASELINE PROFILE NAME".
   * @returns Локатор заголовка окна.
   */
  get editNameModalTitle(): Locator {
    return this.editNameModal.locator('app-modal-title');
  }

  /**
   * Находит поле имени в окне "EDIT BASELINE PROFILE NAME".
   * @returns Локатор поля имени.
   */
  get editNameInput(): Locator {
    return this.editNameModal.locator('input[name="name"]');
  }

  /**
   * Находит кнопку "Save" окна "EDIT BASELINE PROFILE NAME".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.editNameModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: /^\s*Save\s*$/ });
  }

  /**
   * Находит заголовок страницы Baseline-профиля (панель с 3dot-меню профиля).
   * @returns Локатор заголовка с именем профиля.
   */
  get profileHeaderTitle(): Locator {
    return this.page
      .locator('app-panel')
      .filter({ has: this.page.locator('app-baseline-profile-context-menu') })
      .locator('app-panel-header .title');
  }

  /**
   * Находит строку профиля с новым именем в разделе "BASELINE PROFILES".
   * @returns Локатор названия профиля.
   */
  get renamedProfileTitle(): Locator {
    return this.profileTitles.filter({
      hasText: new RegExp(`^\\s*${data.renamedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`),
    });
  }

  /**
   * Сценарий AA-901180-001: 3dot → "Edit name" → новое имя → "Save" → крошка Cal ID.
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkBaselineProfileRenamed({
    baselineProfileRenamePage: page,
    expectedResult,
  }: BaselineProfileRenameFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.editNameOption, data.expected.dropdown);
    // Шаг 2: "Edit name".
    await page.click(page.editNameOption);
    // Шаг 3: новое имя в окне "EDIT BASELINE PROFILE NAME".
    await page.checkText(page.editNameModalTitle, data.editNameModalTitle);
    await page.fill(page.editNameInput, data.renamedName);
    // Шаг 4: "Save", затем крошка Cal ID.
    await page.clickAndWaitForResponse(page.saveButton, 'PUT', data.api.profile);
    await page.waitFor(page.editNameModal, 'detached');
    await page.checkText(page.profileHeaderTitle, data.renamedName, data.expected.renamed);
    await page.clickAndWaitForResponse(page.getCrumbLink(2), 'GET', creation.api.list);
    await page.checkUrl(page.page, data.routes.calId);
    await page.checkElementCount(page.renamedProfileTitle, 1, expectedResult);
  }

  /**
   * Нажимает элемент и дожидается ответа API стенда; на медленном стенде ответ идёт дольше тайм-аута метода.
   * @param locator Нажимаемый элемент.
   * @param method HTTP-метод ожидаемого запроса.
   * @param pathPrefix Начало пути ожидаемого запроса.
   */
  async clickAndWaitForResponse(
    locator: Locator,
    method: 'GET' | 'PUT',
    pathPrefix: string,
  ): Promise<void> {
    const response = this.page.waitForResponse(
      (item) =>
        item.request().method() === method &&
        new URL(item.url()).pathname.startsWith(pathPrefix) &&
        item.ok(),
      { timeout: creation.loginTimeoutMs },
    );
    response.catch(() => undefined);
    await this.click(locator);
    await test.step(`Дождаться ответа стенда [метод=${method}, путь=${pathPrefix}]`, async () => {
      await response;
    });
  }
}
