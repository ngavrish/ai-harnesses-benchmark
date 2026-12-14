import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { BASELINE_PROFILE_CREATION as creation } from '../testdata/baselineProfileCreation.js';
import { BASELINE_PROFILE_DELETE as data } from '../testdata/baselineProfileDelete.js';
import { BaselineProfileBreadcrumbsPage } from './BaselineProfileBreadcrumbsPage.js';

type BaselineProfileDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileDeleteFixtures.js').test>[2]
>[0];

/** Страница Baseline ECU-профиля администратора: 3dot → "Delete baseline" и окно подтверждения. */
export class BaselineProfileDeletePage extends BaselineProfileBreadcrumbsPage {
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
   * Находит опцию "Delete baseline" открытого дропдауна профиля.
   * @returns Локатор опции.
   */
  get deleteBaselineOption(): Locator {
    return this.profileMenu.locator('app-context-menu-item').filter({ hasText: data.deleteOption });
  }

  /**
   * Находит окно "DELETE THIS ECU PROFILE?".
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок окна удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title');
  }

  /**
   * Находит имя удаляемого профиля в окне удаления.
   * @returns Локатор имени профиля.
   */
  get deletingName(): Locator {
    return this.deleteModal.locator('.g-value-container span.value:not(.value-from)');
  }

  /**
   * Находит текст предупреждения окна удаления.
   * @returns Локатор текста.
   */
  get deleteWarning(): Locator {
    return this.deleteModal.locator('.messageBottom');
  }

  /**
   * Находит кнопку подвала окна удаления по тексту.
   * @param text Текст кнопки: Cancel или Delete.
   * @returns Локатор кнопки.
   */
  getDeleteModalButton(text: RegExp): Locator {
    return this.deleteModal.locator('app-modal-footer app-button').filter({ hasText: text });
  }

  /**
   * Сценарий AA-901182-001: 3dot → "Delete baseline" → окно "DELETE THIS ECU PROFILE?" → "Delete".
   * @param fixtures Подготовленная страница профиля и текст ожидаемого результата.
   */
  static async checkBaselineProfileDeleted({
    baselineProfileDeletePage: page,
    expectedResult,
  }: BaselineProfileDeleteFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.deleteBaselineOption, data.expected.dropdown);
    // Шаг 2: "Delete baseline".
    await page.click(page.deleteBaselineOption);
    await page.checkText(page.deleteModalTitle, data.modalTitle, data.expected.modal);
    await page.checkText(page.deletingName, page.profileName, data.expected.modal);
    await page.checkText(page.deleteWarning, data.warning, data.expected.modal);
    await page.checkVisibility(
      [page.getDeleteModalButton(data.cancelButton), page.getDeleteModalButton(data.deleteButton)],
      data.expected.modal,
    );
    // Шаг 3: "Delete"; после удаления приложение возвращается на страницу Cal ID.
    const deleted = page.waitForStandResponse('DELETE', data.api.delete);
    const listed = page.waitForStandResponse('GET', data.api.list);
    await page.click(page.getDeleteModalButton(data.deleteButton));
    await test.step(`Дождаться удаления профиля [метод=${'DELETE'}, путь=${data.api.delete}]`, () =>
      deleted);
    await test.step(`Дождаться списка профилей [CalId=${data.calId}]`, () => listed);
    await page.checkUrl(page.page, data.routes.calId);
    await page.waitFor(page.profileTitles.first());
    await page.checkElementCount(page.caseProfileTitle, 0, expectedResult);
  }

  /**
   * Начинает ждать успешный ответ API стенда; медленный стенд отвечает дольше тайм-аута метода.
   * @param method HTTP-метод ожидаемого запроса.
   * @param pathPrefix Начало пути ожидаемого запроса.
   * @returns Ожидание ответа.
   */
  waitForStandResponse(method: 'GET' | 'DELETE', pathPrefix: string): Promise<Response> {
    const response = this.page.waitForResponse(
      (item) =>
        item.request().method() === method &&
        new URL(item.url()).pathname.startsWith(pathPrefix) &&
        item.ok(),
      { timeout: creation.deleteTimeoutMs },
    );
    response.catch(() => undefined);
    return response;
  }
}
