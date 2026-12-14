import { test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { z } from 'zod';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import { CCPA_REQUEST_SUBMIT as data } from '../testdata/ccpaRequestSubmit.js';
import { AdminCcpaMenuPage } from './AdminCcpaMenuPage.js';
import { CcpaMenuLinkOrderPage } from './CcpaMenuLinkOrderPage.js';

type CcpaRequestSubmitFixtures = Parameters<
  Parameters<typeof import('../testdata/ccpaRequestSubmitFixtures.js').test>[2]
>[0];

/** Ответ GET /api/admin/ccpa: заявки CCPA (Name и Email). */
const CCPA_LIST_SCHEMA = z.object({
  countTotal: z.number().int(),
  records: z.array(z.object({ name: z.string(), email: z.string() })),
});

type CcpaRecord = z.infer<typeof CCPA_LIST_SCHEMA>['records'][number];

/**
 * Форма CCPA сотрудника поддержки кейса AA-901125-001.
 * Preconditions: вход SUPPORT_EMAIL (наследуется от CcpaMenuLinkOrderPage), меню пользователя → ссылка CCPA.
 * Cleanup: закрыть вкладку формы и контекст администратора; заявку удалить через интерфейс нельзя.
 */
export class CcpaRequestSubmitPage extends CcpaMenuLinkOrderPage {
  readonly requestName = data.createName();
  private readonly requestEmail: string;
  private formTab: Page | undefined;
  private adminContext: BrowserContext | undefined;
  private submitStatus = 0;

  /**
   * Связывает страницу кейса с браузерной страницей и задаёт уникальный Email заявки.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста для уникального Email.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.requestEmail = data.createEmail(repeatIndex);
  }

  /**
   * Возвращает вкладку формы CCPA.
   * @returns Вкладка, открытая ссылкой меню.
   */
  get form(): Page {
    if (!this.formTab) throw new Error('Форма CCPA не открыта');
    return this.formTab;
  }

  /**
   * Находит поле формы по атрибуту name.
   * @param name Значение атрибута name.
   * @returns Локатор поля.
   */
  getFormInput(name: string): Locator {
    return this.form.locator(`app-ccpa-request input[name="${name}"]`);
  }

  /**
   * Находит компонент страницы подтверждения.
   * @returns Локатор подтверждения.
   */
  get confirmation(): Locator {
    return this.form.locator('app-ccpa-request-completed');
  }

  /**
   * Выполняет Preconditions: вход сотрудником поддержки, меню пользователя → ссылка CCPA (новая вкладка).
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openUserMenu();
    const link = this.getMenuLinkItem(data.texts.ccpaLink).locator(':scope > a');
    const newTab = this.page
      .context()
      .waitForEvent('page', { timeout: data.newTabTimeoutMs })
      .catch(() => undefined);
    await this.click(link);
    this.formTab = (await newTab) ?? this.page;
    await test.step(`Дождаться формы CCPA [путь=${data.routes.ccpaForm}]`, async () => {
      await this.form.waitForURL((url) => url.pathname === data.routes.ccpaForm, {
        timeout: data.loadTimeoutMs,
      });
    });
    await this.waitFor(this.getFormInput('name'));
  }

  /** Шаг 1: вводит Name и Email. */
  async fillForm(): Promise<void> {
    await this.fill(this.getFormInput('name'), this.requestName);
    await this.fill(this.getFormInput('email'), this.requestEmail, { sensitive: true });
  }

  /** Шаг 2: нажимает "Submit" и запоминает статус отправки заявки. */
  async submitForm(): Promise<void> {
    const submitted = this.waitForResponse(
      this.form,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.ccpaSubmit,
    );
    await this.click(
      this.form.locator('app-ccpa-request app-button').filter({ hasText: data.texts.submitButton }),
    );
    this.submitStatus = (await submitted).status();
  }

  /**
   * Ищет заявку с Email кейса в списке администратора (отдельный контекст браузера).
   * @returns Найденная заявка или undefined.
   */
  async findAdminRecord(): Promise<CcpaRecord | undefined> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен');
    this.adminContext = await browser.newContext();
    const adminPage = await this.adminContext.newPage();
    await new AdminCcpaMenuPage(adminPage).logIn();
    const firstPage = adminPage.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.ccpaList,
      { timeout: data.loadTimeoutMs },
    );
    await test.step(`Открыть заявки CCPA администратора [путь=${data.routes.adminRequests}]`, async () => {
      await adminPage.goto(
        new URL(data.routes.adminRequests, ADMIN_CCPA_MENU.credentials.baseUrl).href,
        { timeout: data.loadTimeoutMs },
      );
    });
    const records =
      await test.step(`Прочитать список заявок [путь=${data.api.ccpaList}]`, async () => {
        const response = await firstPage;
        if (!response.ok()) throw new Error(`Список заявок не загрузился: ${response.status()}`);
        return CCPA_LIST_SCHEMA.parse(await response.json()).records;
      });
    const found = records.find((record) => record.email === this.requestEmail);
    if (found) return found;
    const more =
      await test.step(`Прочитать последние заявки [путь=${data.api.ccpaList}, take=${data.fallbackTake}]`, async () => {
        const body = await adminPage.evaluate(
          async ({ path, take }) => {
            const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/u.exec(document.cookie)?.[1];
            const response = await fetch(`${path}?sortBy=date&sortDir=desc&skip=0&take=${take}`, {
              headers: token ? { 'X-XSRF-TOKEN': decodeURIComponent(token) } : {},
            });
            if (!response.ok) throw new Error(`Список заявок не загрузился: ${response.status}`);
            return response.json() as Promise<unknown>;
          },
          { path: data.api.ccpaList, take: data.fallbackTake },
        );
        return CCPA_LIST_SCHEMA.parse(body).records;
      });
    return more.find((record) => record.email === this.requestEmail);
  }

  /**
   * Читает заголовок и сообщение страницы подтверждения (innerText — в сообщении есть перенос <br>).
   * @returns Заголовок и сообщение с нормализованными пробелами.
   */
  async readConfirmation(): Promise<{ title: string; message: string }> {
    await this.waitFor(this.confirmation);
    return this.performAction(
      `Прочитать страницу подтверждения [локатор=${this.confirmation}]`,
      async () => {
        const title = await this.confirmation.locator('.public-content__header-text').innerText();
        const message = await this.confirmation
          .locator('.public-content__message-text')
          .allInnerTexts();
        return {
          title: title.replace(/\s+/gu, ' ').trim(),
          message: message.join(' ').replace(/\s+/gu, ' ').trim(),
        };
      },
    );
  }

  /**
   * Cleanup: закрывает вкладку формы и контекст администратора. Заявку удалить через интерфейс нельзя.
   * Сбой не скрывает ошибку теста и записывается в аннотации.
   */
  async closeCaseTabs(): Promise<void> {
    await test.step(`Закрыть вкладки кейса [Name=${this.requestName}]`, async () => {
      try {
        if (this.formTab && this.formTab !== this.page) await this.formTab.close();
        await this.adminContext?.close();
      } catch (error) {
        test.info().annotations.push({
          type: 'cleanup-warning',
          description: `Вкладки кейса не закрыты: ${String(error)}`,
        });
      }
    });
  }

  /**
   * Сценарий AA-901125-001: отправка валидной формы CCPA.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.2.
   */
  static async checkRequestSubmitted({
    ccpaRequestSubmitPage: page,
    expectedResult,
  }: CcpaRequestSubmitFixtures): Promise<void> {
    // Шаг 1: ввести Name и Email.
    await page.fillForm();
    // Шаг 2: нажать "Submit".
    await page.submitForm();
    // 2.1: создаётся новая заявка — отправка успешна, у администратора есть запись с Email и Name кейса.
    const record = await page.findAdminRecord();
    await page.checkDeepEqual(
      { status: page.submitStatus, name: record?.name },
      { status: 200, name: page.requestName },
      '2.1 Новая заявка создана',
      data.expectedCreated,
    );
    // 2.2: открывается страница подтверждения.
    await page.checkDeepEqual(
      await page.readConfirmation(),
      data.confirmation,
      '2.2 Страница подтверждения',
      expectedResult,
    );
  }
}
