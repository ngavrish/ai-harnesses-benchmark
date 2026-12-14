import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import { CCPA_REQUEST_SUBMIT as data } from '../testdata/ccpaRequestSubmit.w6.js';
import { AdminCcpaMenuPage } from './AdminCcpaMenuPage.w6.js';
import { CcpaMenuLinkOrderPage } from './CcpaMenuLinkOrderPage.w6.js';

type CcpaRequestSubmitFixtures = Parameters<
  Parameters<typeof import('../testdata/ccpaRequestSubmitFixtures.w6.js').test>[2]
>[0];

/** Строка заявки CCPA в списке администратора (колонки Name и Email). */
interface CcpaRecord {
  name: string;
  email: string;
}

/**
 * Форма CCPA сотрудника поддержки кейса AA-901125-001.
 * Preconditions: вход SUPPORT_EMAIL (наследуется от CcpaMenuLinkOrderPage), меню пользователя → ссылка CCPA.
 * Cleanup: закрыть вкладку формы и контекст администратора; заявку удалить через интерфейс нельзя.
 */
export class CcpaRequestSubmitPage extends CcpaMenuLinkOrderPage {
  readonly caseName = data.createName();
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
    await this.fill(this.getFormInput('name'), this.caseName);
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
   * Ищет заявку с Email кейса в списке администратора (отдельный контекст браузера) и читает её строку
   * с экрана; если строки нет в первой порции, догружает список прокруткой, как пользователь.
   * @returns Name и Email найденной заявки.
   */
  async findAdminRecord(): Promise<CcpaRecord> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен');
    this.adminContext = await browser.newContext();
    const adminPage = await this.adminContext.newPage();
    await new AdminCcpaMenuPage(adminPage).logIn();
    await test.step(`Открыть заявки CCPA администратора [путь=${data.routes.adminRequests}]`, async () => {
      await adminPage.goto(
        new URL(data.routes.adminRequests, ADMIN_CCPA_MENU.credentials.baseUrl).href,
        { timeout: data.loadTimeoutMs },
      );
    });
    const rows = adminPage.locator(data.locators.adminRow);
    // Email в ячейке обрезан многоточием, полный адрес — в подсказке title.
    const emailCell = adminPage.locator(`[title="${this.requestEmail}"]`);
    const row = rows.filter({ has: emailCell }).first();
    await test.step(`Прокрутить список до строки заявки [локатор=${rows}]`, async () => {
      await rows.first().waitFor({ timeout: data.loadTimeoutMs });
      await expect(async () => {
        if ((await row.count()) > 0) return;
        await rows.last().scrollIntoViewIfNeeded();
        await adminPage.mouse.wheel(0, data.scrollStepPx);
        throw new Error('Строка заявки ещё не догружена');
      }).toPass({ timeout: data.loadTimeoutMs });
    });
    return this.performAction(`Прочитать строку заявки [локатор=${row}]`, async () => {
      const cells = await row.locator(data.locators.adminCell).allInnerTexts();
      const [name = ''] = cells.map((cell) => cell.replace(/\s+/gu, ' ').trim());
      const email = (await row.locator(emailCell).first().getAttribute('title')) ?? '';
      return { name, email };
    });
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
    await test.step(`Закрыть вкладки кейса [Name=${this.caseName}]`, async () => {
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
      { status: page.submitStatus, name: record.name },
      { status: 200, name: page.caseName },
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
