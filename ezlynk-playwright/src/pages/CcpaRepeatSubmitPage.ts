import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CCPA_REPEAT_SUBMIT as data } from '../testdata/ccpaRepeatSubmit.js';
import { WebPageObject } from './WebPageObject.w5.js';

type CcpaRepeatSubmitFixtures = Parameters<
  Parameters<typeof import('../testdata/ccpaRepeatSubmitFixtures.js').test>[2]
>[0];

/** Итог отправки формы: статус запроса заявки и первая строка страницы подтверждения. */
type SubmitResult = { status: number; message: string };

/**
 * Страница "Do not Sell or Share My Personal Information and Limit the Use of Sensitive Information"
 * сотрудника поддержки: форма заявки CCPA, открываемая из меню пользователя в новой вкладке.
 */
export class CcpaRepeatSubmitPage extends WebPageObject {
  /** Вкладки формы CCPA, открытые в этом тесте (закрываются в Cleanup). */
  private readonly formTabs: Page[] = [];

  /** Текущая вкладка формы CCPA. */
  private formTab: Page | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей портала поддержки.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Возвращает текущую вкладку формы CCPA.
   * @returns Вкладка формы.
   */
  get form(): Page {
    if (!this.formTab) throw new Error('Вкладка формы CCPA не открыта');
    return this.formTab;
  }

  /**
   * Находит поле "Name" формы.
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.form.locator('app-ccpa-request input[name="name"]');
  }

  /**
   * Находит поле "Email" формы.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.form.locator('app-ccpa-request input[name="email"]');
  }

  /**
   * Находит кнопку "Submit" формы.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.form.locator('app-ccpa-request app-button').filter({ hasText: 'Submit' });
  }

  /**
   * Находит первую строку сообщения страницы подтверждения.
   * @returns Локатор строки сообщения.
   */
  get submittedMessage(): Locator {
    return this.form
      .locator('app-ccpa-request-completed .public-content__message-text')
      .filter({ hasText: data.submittedMessage });
  }

  /**
   * Сопоставляет ответ стенда с отправкой заявки CCPA.
   * @param response Ответ стенда.
   * @returns Признак POST заявки CCPA.
   */
  isSubmitResponse(response: Response): boolean {
    return (
      response.request().method() === 'POST' && new URL(response.url()).pathname === data.api.ccpa
    );
  }

  /**
   * Выполняет вход сотрудником поддержки (стартовая страница — Firmware).
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'SUPPORT_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться стартовой страницы поддержки [путь=${data.routes.supportStart}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.supportStart), {
        timeout: data.loginTimeoutMs,
      });
      await this.page.waitForLoadState('networkidle', { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает форму CCPA пунктом меню пользователя (ссылка открывает новую вкладку).
   */
  async openCcpaForm(): Promise<void> {
    await this.click(this.page.locator('app-user-profile-dropdown .header'));
    const link = this.page.locator('app-user-profile-dropdown-menu a.sell-and-share-link');
    await this.waitFor(link);
    const opened = this.page.context().waitForEvent('page', { timeout: data.requestTimeoutMs });
    opened.catch(() => undefined);
    await this.click(link);
    const tab =
      await test.step(`Дождаться вкладки формы CCPA [путь=${data.routes.ccpaForm}]`, async () => {
        const newTab = await opened;
        await newTab.waitForURL((url) => url.pathname === data.routes.ccpaForm, {
          timeout: data.requestTimeoutMs,
        });
        return newTab;
      });
    this.formTabs.push(tab);
    this.formTab = tab;
    await this.waitFor(this.nameInput);
  }

  /**
   * Шаг 1: вводит "Name" и "Email" заявки.
   */
  async fillRequest(): Promise<void> {
    await this.fill(this.nameInput, data.request.name);
    await this.fill(this.emailInput, data.request.email, { sensitive: true });
  }

  /**
   * Шаг 2: нажимает "Submit", дожидается ответа на заявку и страницы подтверждения.
   * @returns Статус запроса заявки и первая строка сообщения подтверждения.
   */
  async submitRequest(): Promise<SubmitResult> {
    const submitted = this.form.waitForResponse((response) => this.isSubmitResponse(response), {
      timeout: data.requestTimeoutMs,
    });
    submitted.catch(() => undefined);
    await this.click(this.submitButton);
    const response = await test.step(`Дождаться ответа на заявку [api=${data.api.ccpa}]`, () =>
      submitted);
    if (!response.ok()) return { status: response.status(), message: '' };
    await this.waitFor(this.submittedMessage);
    const message = await this.performAction(
      `Прочитать сообщение подтверждения [локатор=${this.submittedMessage}]`,
      async () => (await this.submittedMessage.innerText()).trim(),
    );
    return { status: response.status(), message };
  }

  /**
   * Выполняет Preconditions: вход сотрудником поддержки, первая отправка заявки с теми же
   * "Name" и "Email" и снова открытая форма CCPA (после подтверждения кнопки "Back" нет).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openCcpaForm();
    await this.fillRequest();
    const first = await this.submitRequest();
    if (first.status !== 200 || first.message !== data.submittedMessage)
      throw new Error(`Первая заявка CCPA не отправлена: статус ${first.status}`);
    await this.openCcpaForm();
  }

  /**
   * Выполняет Cleanup: закрывает вкладки формы, открытые в этом тесте.
   * Заявки удалить через интерфейс нельзя — они остаются в списке администратора.
   */
  async closeFormTabs(): Promise<void> {
    for (const tab of this.formTabs.splice(0)) {
      await test.step(`Закрыть вкладку формы CCPA [путь=${data.routes.ccpaForm}]`, () =>
        tab.close());
    }
  }

  /**
   * Проверяет, что повторная заявка принята и подтверждена.
   * @param result Итог повторной отправки формы.
   * @param expectedResult Текст пункта ожидаемого результата 2.1.
   */
  async checkRepeatAccepted(result: SubmitResult, expectedResult: string): Promise<void> {
    await this.checkDeepEqual(
      result,
      { status: 200, message: data.submittedMessage },
      'Повторная заявка CCPA принята',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901127-001: повторная отправка формы CCPA с теми же "Name" и "Email".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkRepeatSubmit({
    ccpaRepeatSubmitPage: page,
    expectedResult,
  }: CcpaRepeatSubmitFixtures): Promise<void> {
    await page.fillRequest();
    const result = await page.submitRequest();
    await page.checkRepeatAccepted(result, expectedResult);
  }
}
