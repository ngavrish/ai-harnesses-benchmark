import { test, type Locator } from '@playwright/test';
import { REQUEST_MORE_OWNER_CONTACTS as data } from '../testdata/requestMoreOwnerContacts.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

/** Значения блока "OVERVIEW" страницы "Technician App Information". */
export type OwnerOverview = { name: string; phone: string; supportEmail: string };

/**
 * Формирует регулярное выражение подписи пары, которая начинается с текста (за ней идёт иконка "?").
 * @param label Подпись пары.
 * @returns Регулярное выражение подписи.
 */
function formatLabelPattern(label: string): RegExp {
  return new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
}

/**
 * Техник B ("AAT-ECU Tech B") кейса AA-900357-001 в отдельной сессии браузера: блок "OVERVIEW"
 * страницы "Technician App Information" и временный "Contact phone" (общая учётка, восстанавливается в Cleanup).
 */
export class RequestMorePhoneOwnerPage extends EcuProfileBinaryDownloadPage {
  /** Значения OVERVIEW, записанные перед шагом 1. */
  private overview: OwnerOverview | undefined;

  /** Признак, что Preconditions задали телефон технику B и Cleanup должен его очистить. */
  private phoneChanged = false;

  /** Признак выполненного входа: без него Cleanup ничего не делает. */
  private loggedIn = false;

  /**
   * Находит значение пары блока "OVERVIEW" по подписи.
   * @param label Подпись пары.
   * @returns Локатор значения.
   */
  getOverviewValue(label: string): Locator {
    return this.page
      .locator('app-information app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: /^\s*Overview\s*$/i }) })
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: formatLabelPattern(label) }) })
      .locator('app-pair-content');
  }

  /**
   * Находит поле "Contact phone" формы "Edit information".
   * @returns Локатор поля телефона.
   */
  get phoneInput(): Locator {
    return this.editForm.locator('app-phone-formats[formcontrolname="phone"] input[type="tel"]');
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN.
   */
  async logInPhoneOwner(): Promise<void> {
    const baseUrl = data.readEnv('WEB_BASE_URL');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv('TECH_B_EMAIL'), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), data.readEnv('TECH_B_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.pageLoadTimeoutMs });
    });
    this.loggedIn = true;
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает "Technician App Information" и читает "Name displayed", "Contact phone" и "Send replies to".
   * @returns Значения блока "OVERVIEW".
   */
  async readOverview(): Promise<OwnerOverview> {
    await this.openRoute(data.routes.settings);
    const values: string[] = [];
    for (const label of [data.labels.name, data.labels.phone, data.labels.supportEmail]) {
      const value = this.getOverviewValue(label);
      await test.step(`Дождаться значения блока OVERVIEW [поле=${label}]`, () =>
        value.filter({ hasText: /\S/ }).waitFor({ timeout: data.pageLoadTimeoutMs }));
      values.push(
        await test.step(`Прочитать значение блока OVERVIEW [поле=${label}]`, async () =>
          (await value.innerText()).trim()),
      );
    }
    const [name = '', phone = '', supportEmail = ''] = values;
    return { name, phone, supportEmail };
  }

  /**
   * Дожидается задержки app-button после отрисовки "Save": клик раньше неё кнопка теряет и PUT не уходит.
   */
  async waitForSaveClickDelay(): Promise<void> {
    await this.waitFor(this.saveButton);
    const renderedAt = await this.page.evaluate(() => performance.now());
    await test.step(`Дождаться задержки кнопки Save [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Сохраняет "Contact phone" через "Edit information" блока "OVERVIEW" и дожидается возврата на страницу.
   * @param digits Цифры телефона без кода страны; пустая строка очищает поле.
   */
  async saveContactPhone(digits: string): Promise<void> {
    await this.openRoute(data.routes.settingsEdit);
    // Поля формы появляются только после ответа с данными компании; страница бывает медленной.
    await test.step(`Дождаться формы Edit information [поле=${this.phoneInput}]`, async () => {
      await this.getEditInput('name').waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.phoneInput.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.phoneInput, digits);
    await this.waitForSaveClickDelay();
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings &&
        response.ok(),
    );
    await this.click(this.saveButton);
    await saved;
    await this.checkUrl(this.page, new RegExp(`${data.routes.settings}$`));
  }

  /**
   * Preconditions техника B: вход, телефон в "Contact phone" (если пуст) и запись значений OVERVIEW.
   */
  async preparePhoneOwner(): Promise<void> {
    await this.logInPhoneOwner();
    let overview = await this.readOverview();
    if (overview.phone === data.emptyValue) {
      this.phoneChanged = true;
      await this.saveContactPhone(data.phoneOwnerPhoneDigits);
      overview = await this.readOverview();
    }
    await this.checkPattern(overview.phone, /\d/, 'телефон техника B в блоке OVERVIEW');
    this.overview = overview;
  }

  /**
   * Возвращает значения OVERVIEW, записанные перед шагом 1.
   * @returns "Name displayed", "Contact phone" и "Send replies to" техника B.
   */
  getOverview(): OwnerOverview {
    if (!this.overview) throw new Error('Значения OVERVIEW техника B не записаны');
    return this.overview;
  }

  /**
   * Cleanup: возвращает пустой "Contact phone", если Preconditions его задали.
   */
  async restoreContactPhone(): Promise<void> {
    if (!this.loggedIn || !this.phoneChanged) return;
    await this.saveContactPhone('');
    await this.checkText(this.getOverviewValue(data.labels.phone), data.emptyValue);
    this.phoneChanged = false;
  }
}
