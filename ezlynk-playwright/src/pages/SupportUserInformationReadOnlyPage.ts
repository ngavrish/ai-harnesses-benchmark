import type { Locator, Page } from '@playwright/test';
import {
  SUPPORT_USER_INFORMATION_READ_ONLY as data,
  type SupportUserInformationFixedValues,
} from '../testdata/supportUserInformationReadOnly.js';
import { SupportUserInformationPage } from './SupportUserInformationPage.w6.js';

type SupportUserInformationReadOnlyFixtures = Parameters<
  Parameters<typeof import('../testdata/supportUserInformationReadOnlyFixtures.js').test>[2]
>[0];

/**
 * Окно "USER INFORMATION" эмплои администратора: поля "Email" и "Company name" (AA-901369-001).
 * Preconditions: вход SUPPORT_*, главное меню → "Settings" → "User Information", исходные Email и
 * название компании зафиксированы. Cleanup не требуется: тест ничего не сохраняет.
 */
export class SupportUserInformationReadOnlyPage extends SupportUserInformationPage {
  /** Исходные Email и название компании, прочитанные в Preconditions. */
  fixedValues: SupportUserInformationFixedValues = { email: '', companyName: '' };

  /**
   * Связывает страницу кейса с браузерной страницей эмплои администратора.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Находит поле ввода строки окна по подписи строки.
   * @param label Подпись строки ("Email", "Company name").
   * @returns Локатор поля ввода строки.
   */
  getFieldInput(label: string): Locator {
    return this.userInformationModal
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', {
          hasText: new RegExp(`^\\s*${label}\\s*$`, 'u'),
        }),
      })
      .locator('input');
  }

  /**
   * Находит поле "Email" окна.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.getFieldInput(data.emailLabel);
  }

  /**
   * Находит поле "Company name" окна.
   * @returns Локатор поля.
   */
  get companyNameInput(): Locator {
    return this.getFieldInput(data.companyNameLabel);
  }

  /**
   * Preconditions: вход эмплои администратора, открыто окно "USER INFORMATION",
   * исходные Email и название компании зафиксированы.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.fixedValues = {
      email: await this.getInputValue(this.emailInput),
      companyName: await this.getInputValue(this.companyNameInput),
    };
  }

  /**
   * Пытается изменить поле: ставит в него фокус и набирает текст с клавиатуры.
   * @param locator Поле окна.
   */
  async pressTextInField(locator: Locator): Promise<void> {
    await this.click(locator);
    await this.press(locator, 'End');
    for (const key of data.typedText) await this.press(locator, key);
  }

  /**
   * Сценарий AA-901369-001: попытка изменить "Email" (шаг 1 → 1.1) и "Company name" (шаг 2 → 2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkEmailAndCompanyReadOnly({
    supportUserInformationReadOnlyPage: page,
    expectedResult,
  }: SupportUserInformationReadOnlyFixtures): Promise<void> {
    // Шаг 1: попробовать изменить "Email" — 1.1 поле недоступно, значение прежнее.
    await page.pressTextInField(page.emailInput);
    await page.checkValue(page.emailInput, page.fixedValues.email, data.steps.emailReadOnly);
    await page.checkEditable(page.emailInput, { not: true }, data.steps.emailReadOnly);
    // Шаг 2: попробовать изменить "Company name" — 2.1 поле недоступно, значение прежнее.
    await page.pressTextInField(page.companyNameInput);
    await page.checkValue(page.companyNameInput, page.fixedValues.companyName, data.expected);
    await page.checkEditable(page.companyNameInput, { not: true }, expectedResult);
  }
}
