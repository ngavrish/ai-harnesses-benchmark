import { test, type Locator, type Page } from '@playwright/test';
import { CCPA_CONFIRMATION_NO_BACK as data } from '../testdata/ccpaConfirmationNoBack.js';
import { SupportCcpaLinkOpensPage } from './SupportCcpaLinkOpensPage.js';

type CcpaConfirmationNoBackFixtures = Parameters<
  Parameters<typeof import('../testdata/ccpaConfirmationNoBackFixtures.js').test>[2]
>[0];

/** Тексты страницы подтверждения, видимые пользователю. */
type ConfirmationTexts = { title: string; message: string };

/**
 * Приводит видимый текст к одной строке: переносы (<br>, блоки) и повторные пробелы — один пробел.
 * @param text Видимый текст элемента.
 * @returns Текст без лишних пробелов.
 */
function normalizeText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/** Форма CCPA сотрудника поддержки и страница подтверждения после отправки (кейс AA-901128-001). */
export class CcpaConfirmationNoBackPage extends SupportCcpaLinkOpensPage {
  /**
   * Находит вкладку формы CCPA, открытую в Preconditions.
   * @returns Вкладка формы.
   */
  get formPage(): Page {
    if (!this.ccpaPage) throw new Error('Вкладка формы CCPA не открыта');
    return this.ccpaPage;
  }

  /**
   * Находит компонент страницы подтверждения.
   * @returns Локатор страницы подтверждения.
   */
  get confirmation(): Locator {
    return this.formPage.locator('app-ccpa-request-completed');
  }

  /**
   * Выполняет Preconditions: вход сотрудника поддержки, открытие формы CCPA из меню пользователя,
   * отправка формы с "Name" и "Email" кейса и ожидание страницы подтверждения.
   */
  async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openUserMenu();
    const formPage = await this.openCcpaLink();
    const form = formPage.locator('app-ccpa-request');
    await this.fill(form.locator('input[name="name"]'), data.name);
    await this.fill(form.locator('input[name="email"]'), data.email, { sensitive: true });
    const submitted = this.waitForResponse(
      formPage,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.submitApiPath &&
        response.ok(),
    );
    await this.click(form.locator('app-button').filter({ hasText: data.submitButton }));
    await submitted;
    await this.waitFor(this.confirmation.locator('.public-content__message'));
  }

  /**
   * Шаг 1: читает видимые заголовок и текст страницы подтверждения.
   * @returns Заголовок и текст без лишних пробелов.
   */
  async readConfirmationTexts(): Promise<ConfirmationTexts> {
    const header = this.confirmation.locator('.public-content__header-text');
    const message = this.confirmation.locator('.public-content__message');
    return test.step(`Прочитать тексты подтверждения [заголовок=${header}, текст=${message}]`, async () => ({
      title: normalizeText(await header.innerText()),
      message: normalizeText(await message.innerText()),
    }));
  }

  /**
   * Сценарий AA-901128-001: заголовок и текст подтверждения (1.1), нет "Back" и ссылок в портал (1.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.2.
   */
  static async checkConfirmationPage({
    ccpaConfirmationNoBackPage: page,
    expectedResult,
  }: CcpaConfirmationNoBackFixtures): Promise<void> {
    // Шаг 1: просмотреть страницу подтверждения.
    const texts = await page.readConfirmationTexts();
    // 1.1: заголовок формы и текст о возврате в приложение.
    await page.checkDeepEqual(
      texts,
      data.confirmation,
      'Заголовок и текст страницы подтверждения',
      data.expected.titleAndMessage,
    );
    // 1.2: на странице нет кнопки "Back" и ссылок для возврата в портал.
    await page.checkElementCount(page.formPage.locator(data.navigationSelector), 0, expectedResult);
  }
}
