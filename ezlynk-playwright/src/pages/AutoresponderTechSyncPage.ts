import { test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  AUTORESPONDER_TECH_SYNC as data,
  type SessionAccount,
} from '../testdata/autoresponderTechSync.js';
import { expect } from '../uiFixtures.js';
import { WebPageObject } from './WebPageObject.js';

type AutoresponderTechSyncFixtures = Parameters<
  Parameters<typeof import('../testdata/autoresponderTechSyncFixtures.js').test>[2]
>[0];

/**
 * Окно "AUTORESPONDER" панели "CHATS" в двух браузерных сессиях: техник A и его эмплои.
 */
export class AutoresponderTechSyncPage extends WebPageObject {
  /** Контекст браузера эмплои. */
  private employeeContext: BrowserContext | undefined;
  /** Страница эмплои. */
  private employeePage: Page | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника и браузером теста.
   * @param page Браузерная страница техника A.
   * @param browser Браузер теста для сессии эмплои.
   */
  constructor(
    readonly page: Page,
    protected readonly browser: Browser,
  ) {
    super();
  }

  /**
   * Возвращает страницу эмплои.
   * @returns Страница сессии эмплои техника A.
   */
  get employee(): Page {
    if (!this.employeePage) throw new Error('Сессия эмплои не открыта');
    return this.employeePage;
  }

  /**
   * Находит кнопку панели "CHATS" в шапке.
   * @param page Страница сессии.
   * @returns Локатор значка чатов.
   */
  findChatsButton(page: Page): Locator {
    return page.locator('app-chat-general-indicator');
  }

  /**
   * Находит открытую панель "CHATS".
   * @param page Страница сессии.
   * @returns Локатор раскрытой панели.
   */
  findOpenChats(page: Page): Locator {
    return page.locator('app-chat-list.opened');
  }

  /**
   * Находит значок автоответчика рядом с заголовком "CHATS" (картинка меняется с состоянием).
   * @param page Страница сессии.
   * @returns Локатор значка.
   */
  findAutoresponderButton(page: Page): Locator {
    return this.findOpenChats(page).locator(
      'app-panel-action-bar app-button-icon:has(img[src*="chat-autoresponder"])',
    );
  }

  /**
   * Находит содержимое окна "AUTORESPONDER".
   * @param page Страница сессии.
   * @returns Локатор окна.
   */
  findModal(page: Page): Locator {
    return page
      .locator('app-modal-responsive .modal-adaptive-content-holder')
      .filter({ hasText: data.modalMarker });
  }

  /**
   * Находит заголовок окна.
   * @param page Страница сессии.
   * @returns Локатор заголовка.
   */
  findModalTitle(page: Page): Locator {
    return this.findModal(page).locator('app-modal-title .title');
  }

  /**
   * Находит поле "MESSAGE".
   * @param page Страница сессии.
   * @returns Локатор поля.
   */
  findMessageInput(page: Page): Locator {
    return this.findModal(page).locator('textarea[name="message"]');
  }

  /**
   * Находит флажок переключателя "Enable autoresponder".
   * @param page Страница сессии.
   * @returns Локатор флажка.
   */
  findEnableCheckbox(page: Page): Locator {
    return this.findModal(page).locator('app-round-switch input[type="checkbox"]');
  }

  /**
   * Находит видимую часть переключателя "Enable autoresponder".
   * @param page Страница сессии.
   * @returns Локатор ползунка.
   */
  findEnableSlider(page: Page): Locator {
    return this.findModal(page).locator('app-round-switch .slider');
  }

  /**
   * Находит кнопку окна по надписи.
   * @param page Страница сессии.
   * @param label Надпись кнопки.
   * @returns Локатор кнопки.
   */
  findModalButton(page: Page, label: string | RegExp): Locator {
    return this.findModal(page).locator('app-modal-footer app-button').filter({ hasText: label });
  }

  /**
   * Входит в AA web, выбирает портал техника и открывает панель "CHATS".
   * Настройка автоответчика загружается при входе, поэтому её ответ дожидается до открытия окна.
   * @param page Страница сессии.
   * @param account Учётная запись сессии.
   */
  async logIn(page: Page, account: SessionAccount): Promise<void> {
    const configLoaded = this.waitForConfigurationLoad(page);
    await test.step(`Открыть форму входа [учётная_запись=${account.account}]`, async () => {
      await page.goto(data.baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(page.locator('input[name="email"]'), account.email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), account.password, { sensitive: true });
    await this.click(page.locator('form app-button').filter({ hasText: data.logInButton }));
    await test.step(`Дождаться входа в портал [учётная_запись=${account.account}]`, async () => {
      await page.waitForURL(data.routes.portal, { timeout: data.loginTimeoutMs });
    });
    await this.openChatsAfterLoad(page, configLoaded);
  }

  /**
   * Перезагружает страницу сессии (шаги 5 и 8 кейса) и снова открывает панель "CHATS".
   * Настройка автоответчика загружается заново при загрузке страницы, её ответ дожидается до открытия окна.
   * @param page Страница сессии.
   */
  async openChatsAfterReload(page: Page): Promise<void> {
    const configLoaded = this.waitForConfigurationLoad(page);
    await test.step(`Открыть страницу сессии заново перезагрузкой [путь=${new URL(page.url()).pathname}]`, async () => {
      await page.reload({ timeout: data.loginTimeoutMs });
    });
    await this.openChatsAfterLoad(page, configLoaded);
  }

  /**
   * Начинает ожидание загрузки настройки автоответчика (GET при загрузке страницы).
   * @param page Страница сессии.
   * @returns Обещание ответа сервера с настройкой.
   */
  private waitForConfigurationLoad(page: Page): Promise<unknown> {
    return page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.configuration &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
  }

  /**
   * После загрузки портала проходит выбор портала (если показан), дожидается настройки автоответчика
   * и открывает панель "CHATS", если она закрыта.
   * @param page Страница сессии.
   * @param configLoaded Ожидание ответа с настройкой автоответчика, начатое до загрузки страницы.
   */
  private async openChatsAfterLoad(page: Page, configLoaded: Promise<unknown>): Promise<void> {
    if (page.url().includes(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(page.locator('app-mode-selector .mode-info a[href]').first());
      await this.click(
        page
          .locator('app-mode-selector .mode-technician .mode-info app-button-icon')
          .filter({ hasText: data.accessNow }),
      );
    }
    await test.step(`Дождаться настройки автоответчика [путь=${data.api.configuration}]`, async () => {
      await configLoaded;
    });
    // Клик по значку переключает панель, поэтому нажимаем только если она закрыта.
    await expect(async () => {
      if (!(await this.findOpenChats(page).isVisible())) await this.findChatsButton(page).click();
      await expect(this.findOpenChats(page)).toBeVisible({ timeout: data.openAttemptMs });
    }).toPass({ timeout: data.loginTimeoutMs });
  }

  /**
   * Открывает окно "AUTORESPONDER" значком панели "CHATS".
   * Нажатие сразу после закрытия окна стенд иногда теряет, поэтому оно повторяется, пока окно не откроется.
   * @param page Страница сессии.
   */
  async openAutoresponder(page: Page): Promise<void> {
    const button = this.findAutoresponderButton(page);
    const modal = this.findModal(page);
    await test.step(`Открыть окно "AUTORESPONDER" [локатор=${button}]`, async () => {
      await expect(async () => {
        if (!(await modal.isVisible())) await button.click();
        await expect(modal).toBeVisible({ timeout: data.openAttemptMs });
      }).toPass({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Закрывает окно "AUTORESPONDER" кнопкой "Cancel" без сохранения.
   * @param page Страница сессии.
   */
  async closeAutoresponder(page: Page): Promise<void> {
    await this.click(this.findModalButton(page, data.cancelButton));
    await this.waitFor(this.findModal(page), 'detached');
  }

  /**
   * Переводит "Enable autoresponder" в нужное состояние, если оно другое.
   * @param page Страница сессии.
   * @param enabled Нужное состояние переключателя.
   */
  async setAutoresponderEnabled(page: Page, enabled: boolean): Promise<void> {
    const checkbox = this.findEnableCheckbox(page);
    const current = await test.step(`Прочитать состояние переключателя [локатор=${checkbox}]`, () =>
      checkbox.isChecked());
    if (current !== enabled) await this.click(this.findEnableSlider(page));
    await this.checkCheckbox(checkbox, { not: !enabled });
  }

  /**
   * Нажимает "Save", дожидается сохранения настройки на сервере и закрытия окна.
   * @param page Страница сессии.
   */
  async saveAutoresponder(page: Page): Promise<void> {
    const saved = this.waitForResponse(
      page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.configuration &&
        response.ok(),
    );
    await this.click(this.findModalButton(page, data.saveButton));
    await saved;
    await this.waitFor(this.findModal(page), 'detached');
  }

  /**
   * Приводит автоответчик к состоянию Preconditions/Cleanup: пустое "MESSAGE" и выключенный переключатель.
   * @param page Страница сессии техника.
   */
  async resetAutoresponder(page: Page): Promise<void> {
    await this.openAutoresponder(page);
    await this.fill(this.findMessageInput(page), '');
    await this.setAutoresponderEnabled(page, false);
    await this.saveAutoresponder(page);
  }

  /**
   * Выполняет Preconditions: техник A входит и сбрасывает автоответчик (пустое "MESSAGE", выключен),
   * затем эмплои входит в отдельном браузере; в обеих сессиях открыта панель "CHATS".
   */
  async prepareCase(): Promise<void> {
    const { technician, employee } = data.accounts;
    await this.logIn(this.page, technician);
    await this.resetAutoresponder(this.page);
    this.employeeContext = await this.browser.newContext({ viewport: data.viewport });
    this.employeePage = await this.employeeContext.newPage();
    await this.logIn(this.employeePage, employee);
  }

  /**
   * Выполняет Cleanup: в сессии техника закрывает оставшееся окно, очищает "MESSAGE",
   * оставляет переключатель выключенным и сохраняет.
   */
  async cleanUpAutoresponder(): Promise<void> {
    if (await this.findModal(this.page).isVisible()) await this.closeAutoresponder(this.page);
    await this.resetAutoresponder(this.page);
  }

  /**
   * Закрывает браузер эмплои.
   */
  async closeSession(): Promise<void> {
    const context = this.employeeContext;
    this.employeeContext = undefined;
    this.employeePage = undefined;
    if (context) await context.close();
  }

  /**
   * Проверяет без остановки сценария текст "MESSAGE" в открытом окне сессии.
   * @param page Страница сессии.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkMessage(page: Page, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить поле "MESSAGE" [ожидается=${data.message}]`,
      () => expect.soft(this.findMessageInput(page), expectedResult).toHaveValue(data.message),
      expectedResult,
    );
  }

  /**
   * Проверяет без остановки сценария состояние "Enable autoresponder" в открытом окне сессии.
   * @param page Страница сессии.
   * @param enabled Ожидаемое состояние переключателя.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkEnabled(page: Page, enabled: boolean, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить "Enable autoresponder" [ожидается=${enabled ? 'включён' : 'выключен'}]`,
      () =>
        expect
          .soft(this.findEnableCheckbox(page), expectedResult)
          .toBeChecked({ checked: enabled }),
      expectedResult,
    );
  }

  /**
   * Проверяет сохранённый текст и включённое состояние в открытом окне сессии.
   * @param page Страница сессии.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkSavedState(page: Page, expectedResult: string): Promise<void> {
    await this.checkMessage(page, expectedResult);
    await this.checkEnabled(page, true, expectedResult);
  }

  /**
   * Сценарий AA-900984-001: техник сохраняет и выключает автоответчик, эмплои видит те же изменения.
   * @param fixtures Подготовленные сессии кейса и текст ожидаемого результата.
   */
  static async checkAutoresponderTechSync({
    autoresponderPage: page,
    expectedResult,
  }: AutoresponderTechSyncFixtures): Promise<void> {
    const { employee, page: technician } = page;
    // Шаг 1: техник открывает окно "AUTORESPONDER".
    await page.openAutoresponder(technician);
    await page.checkVisibility(page.findModal(technician));
    await page.checkText(
      page.findModalTitle(technician),
      data.modalTitle,
      data.expected.modalOpened,
    );
    // Шаги 2–4: текст, "Enable autoresponder", "Save". Окно закрывается при сохранении,
    // поэтому сохранённое состояние смотрим, открыв окно снова.
    await page.fill(page.findMessageInput(technician), data.message);
    await page.setAutoresponderEnabled(technician, true);
    await page.saveAutoresponder(technician);
    await page.openAutoresponder(technician);
    await page.checkSavedState(technician, data.expected.technicianSaved);
    await page.closeAutoresponder(technician);
    // Шаг 5: эмплои перезагружает страницу и открывает окно "AUTORESPONDER".
    await page.openChatsAfterReload(employee);
    await page.openAutoresponder(employee);
    await page.checkSavedState(employee, data.expected.employeeSaved);
    await page.closeAutoresponder(employee);
    // Шаги 6–7: техник выключает "Enable autoresponder" и нажимает "Save".
    await page.openAutoresponder(technician);
    await page.setAutoresponderEnabled(technician, false);
    await page.saveAutoresponder(technician);
    await page.openAutoresponder(technician);
    await page.checkEnabled(technician, false, data.expected.technicianDisabled);
    await page.closeAutoresponder(technician);
    // Шаг 8: эмплои перезагружает страницу и открывает окно "AUTORESPONDER".
    await page.openChatsAfterReload(employee);
    await page.openAutoresponder(employee);
    await page.checkEnabled(employee, false, expectedResult);
  }
}
