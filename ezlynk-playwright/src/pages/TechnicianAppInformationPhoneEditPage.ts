import { test, type Locator, type Page } from '@playwright/test';
import { TECHNICIAN_APP_INFORMATION_PHONE_EDIT as data } from '../testdata/technicianAppInformationPhoneEdit.js';
import { WebPageObject } from './WebPageObject.js';

type PhoneEditFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppInformationPhoneEditFixtures.js').test>[2]
>[0];

/**
 * Оставляет в номере телефона только цифры.
 * @param phone Номер в любом формате.
 * @returns Цифры номера по порядку.
 */
function getPhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/**
 * Строит шаблон отображаемого номера: все цифры по порядку, между ними допускается форматирование
 * стенда (пробелы, дефисы, скобки), например "+1 202-555-0182" для "+12025550182".
 * @param phone Номер телефона.
 * @returns Регулярное выражение для текста OVERVIEW.
 */
function createPhonePattern(phone: string): RegExp {
  return new RegExp(`^\\s*\\+?${getPhoneDigits(phone).split('').join('\\D*')}\\s*$`);
}

/** Страница "Technician App Information" техника и её страница редактирования "Edit information". */
export class TechnicianAppInformationPhoneEditPage extends WebPageObject {
  /** Значение "Contact phone", зафиксированное до шага 1 (только цифры с кодом страны). */
  private originalPhoneDigits: string | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит блок "OVERVIEW" страницы Technician App Information.
   * @returns Локатор панели OVERVIEW.
   */
  get overviewPanel(): Locator {
    return this.page
      .locator('app-information app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: data.overviewTitle }) });
  }

  /**
   * Находит кнопку 3dot в блоке OVERVIEW.
   * @returns Локатор контекстного меню блока OVERVIEW.
   */
  get overviewMenuButton(): Locator {
    return this.overviewPanel.locator('app-panel-action-bar app-context-menu');
  }

  /**
   * Находит пункт "Edit information" открытого дропдауна.
   * @returns Локатор пункта меню.
   */
  get editInformationOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.editInformationOption });
  }

  /**
   * Находит значение "Contact phone" в блоке OVERVIEW.
   * @returns Локатор содержимого пары "Contact phone".
   */
  get displayedPhone(): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.phoneLabel }) })
      .locator('app-pair-content');
  }

  /**
   * Находит страницу редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит поле "Contact phone" страницы редактирования (номер с выбором страны).
   * @returns Локатор поля ввода телефона.
   */
  get phoneInput(): Locator {
    return this.editForm.locator('intl-tel-input[name="phone"] input[type="tel"]');
  }

  /**
   * Находит кнопку "Save" страницы редактирования.
   * @returns Локатор кнопки сохранения.
   */
  get saveButton(): Locator {
    return this.editForm.locator('app-button.save-button');
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // После "Access now" страница перезагружается на "/" и только потом уходит в /wp/…;
      // событие load у промежуточной "/" может не наступить, поэтому ждём лишь смену адреса.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает страницу Technician App Information и дожидается значения "Contact phone".
   */
  async openAppInformation(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.settings}]`, async () => {
      await this.page.goto(new URL(data.routes.settings, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.displayedPhone.filter({ hasText: /\d/ }));
  }

  /**
   * Читает цифры текущего значения "Contact phone" блока OVERVIEW.
   * @returns Цифры номера с кодом страны.
   */
  async readDisplayedPhoneDigits(): Promise<string> {
    return test.step(`Прочитать значение поля [поле=${data.phoneLabel}]`, async () =>
      getPhoneDigits(await this.displayedPhone.innerText()));
  }

  /**
   * Через 3dot блока OVERVIEW открывает "Edit information", вводит номер и сохраняет форму.
   * @param phone Значение "Contact phone" с кодом страны.
   */
  async saveContactPhone(phone: string): Promise<void> {
    await this.click(this.overviewMenuButton);
    await this.click(this.editInformationOption);
    await this.fill(this.phoneInput, phone);
    await this.clickSave();
    await this.checkText(this.displayedPhone, createPhonePattern(phone));
  }

  /**
   * Нажимает "Save" и дожидается успешного сохранения и возврата на страницу OVERVIEW.
   */
  async clickSave(): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings,
    );
    await this.click(this.saveButton);
    const response = await saved;
    if (!response.ok()) {
      throw new Error(`Сохранение вернуло HTTP ${response.status()}`);
    }
    await test.step(`Дождаться страницы OVERVIEW [путь=${data.routes.settings}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settings}$`));
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, открытие страницы и фиксация исходного номера.
   * Если прошлый прогон оставил новый номер, сначала возвращает номер по умолчанию.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppInformation();
    if ((await this.readDisplayedPhoneDigits()) === getPhoneDigits(data.newPhone)) {
      await this.saveContactPhone(data.defaultPhone);
    }
    this.originalPhoneDigits = await this.readDisplayedPhoneDigits();
  }

  /**
   * Выполняет Cleanup: возвращает исходное значение "Contact phone", если оно изменилось.
   */
  async restoreOriginalPhone(): Promise<void> {
    const originalDigits = this.originalPhoneDigits;
    if (originalDigits === undefined) return;
    await this.openAppInformation();
    if ((await this.readDisplayedPhoneDigits()) === originalDigits) return;
    await this.saveContactPhone(`+${originalDigits}`);
  }

  /**
   * Сценарий AA-900782-001: "Contact phone" редактируется через "Edit information" и сохраняется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkContactPhoneSaved({
    phoneEditPage: page,
    expectedResult,
  }: PhoneEditFixtures): Promise<void> {
    // Шаг 1: 3dot в блоке OVERVIEW.
    await page.click(page.overviewMenuButton);
    await page.checkVisibility(page.editInformationOption, data.expected.dropdownOpened);
    // Шаг 2: Edit information.
    await page.click(page.editInformationOption);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.settingsEdit}$`),
      {},
      data.expected.editPageOpened,
    );
    await page.checkVisibility(page.phoneInput, data.expected.editPageOpened);
    // Шаг 3: новое значение "Contact phone".
    await page.fill(page.phoneInput, data.newPhone);
    // Шаг 4: Save.
    await page.clickSave();
    await page.checkText(page.displayedPhone, createPhonePattern(data.newPhone), expectedResult);
  }
}
