import { test, type Locator, type Page } from '@playwright/test';
import { SHARED_ADD_USES_GROUP as data } from '../testdata/sharedAddUsesGroup.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.js';
import { WebPageObject } from './WebPageObject.js';

/**
 * Техник B ("AAT-ECU Tech B") кейса AA-900872-001 в отдельной сессии браузера: список Cal ID
 * F_SUPERDUTY_1112_67LCA с расшаренными профилями и остатком "Uses left: N" в столбце "Owner".
 */
export class SharedAddUsesGroupRecipient extends WebPageObject {
  /**
   * Связывает техника B с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Выполняет действие техника B; при таймауте добавляет в ошибку название действия.
   * @param name Описание действия в отчёте.
   * @param operation Асинхронная операция.
   * @param delayBefore Нужно ли выдержать задержку перед действием.
   * @returns Результат операции.
   */
  protected override async performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    try {
      return await super.performAction(name, operation, delayBefore);
    } catch (error) {
      if (error instanceof MethodTimeoutError)
        throw new MethodTimeoutError(`${error.message}: ${name}`, { cause: error });
      throw error;
    }
  }

  /**
   * Находит строку профиля в списке Cal ID техника B.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  findProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Находит текст "Uses left: N" в столбце "Owner" строки профиля.
   * @param name Имя профиля.
   * @returns Локатор остатка uses.
   */
  findUsesLeft(name: string): Locator {
    return this.findProfileRow(name).locator('app-ecu-profile-owner .uses-left');
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN, если вход привёл на выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.technicianB;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loadTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает список Cal ID кейса и дожидается успешного ответа его API и строк профилей.
   */
  async openCalIdList(): Promise<void> {
    const url = new URL(data.routes.recipientCalIdList, data.technicianB.baseUrl).href;
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.recipientCalIdList &&
        response.ok(),
      { timeout: data.loadTimeoutMs },
    );
    // Ошибка ожидания обрабатывается ниже; обработчик лишь не даёт ей стать необработанной при сбое перехода.
    listed.catch(() => undefined);
    await test.step(`Открыть список Cal ID техника B [путь=${data.routes.recipientCalIdList}]`, async () => {
      await this.page.goto(url, { timeout: data.loadTimeoutMs });
    });
    await test.step(`Дождаться списка Cal ID техника B [api=${data.api.recipientCalIdList}]`, async () => {
      await listed;
    });
    await this.waitFor(this.page.locator('app-ecu-profile-owner .uses-left').first());
  }

  /**
   * Читает остаток "Uses left: N" профиля в списке Cal ID техника B.
   * @param name Имя профиля.
   * @returns Число N или NaN, если текст не распознан.
   */
  readUsesLeft(name: string): Promise<number> {
    return test.step(`Прочитать остаток uses профиля [профиль=${name}]`, async () => {
      const locator = this.findUsesLeft(name);
      await locator.waitFor({ timeout: data.loadTimeoutMs });
      const match = /Uses left:\s*(-?\d+)/.exec((await locator.textContent()) ?? '');
      return match ? Number(match[1]) : Number.NaN;
    });
  }
}
