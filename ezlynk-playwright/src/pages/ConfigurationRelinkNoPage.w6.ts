import type { Browser, Locator, Page } from '@playwright/test';
import { CONFIGURATION_MULTI_RELINK as multiRelinkData } from '../testdata/configurationMultiRelink.js';
import { CONFIGURATION_RELINK_NO as data } from '../testdata/configurationRelinkNo.js';
import { ConfigurationMultiRelinkPage } from './ConfigurationMultiRelinkPage.w6.js';

type ConfigurationRelinkNoFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRelinkNoFixtures.w6.js').test>[2]
>[0];

/**
 * Готовит регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение для текста.
 */
function createExactTextPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Окно "1. LINK CAL IDS" общей конфигурации "AAT-ADM Config A": ответ "No" в поле подтверждения релинка.
 * Тест ничего не создаёт и не меняет: Cleanup закрывает окно "Cancel".
 * Работает только через UI: данные берутся с экрана, ответы стенда ждутся лишь на запросы самого приложения.
 */
export class ConfigurationRelinkNoPage extends ConfigurationMultiRelinkPage {
  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит точку радиокнопки ответа в поле подтверждения релинка строки Cal ID.
   * @param calId Cal ID.
   * @param answer Подпись ответа ("Yes" или "No").
   * @returns Локатор точки радиокнопки (клик по хосту app-radio не срабатывает).
   */
  getRelinkAnswerDot(calId: string, answer: string): Locator {
    return this.getRelinkConfirmation(calId)
      .locator('.calid-relink-column__controls app-radio')
      .filter({ has: this.page.locator('.text', { hasText: createExactTextPattern(answer) }) })
      .locator('.dot');
  }

  /**
   * Выбирает ответ в поле подтверждения релинка строки Cal ID.
   * @param calId Cal ID.
   * @param answer Подпись ответа.
   */
  async selectRelinkAnswer(calId: string, answer: string): Promise<void> {
    await this.click(this.getRelinkAnswerDot(calId, answer));
  }

  /**
   * Выполняет Preconditions: вход, страница "AAT-ADM Config A", 3dot "LINKED CAL IDS" → "Link Cal IDs",
   * "Relink" в строке F_SHELBY_1114_5LA — отображается поле подтверждения релинка.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.click(this.linkedCalIdsMenuButton);
    await this.click(this.linkCalIdsOption);
    await this.waitForWizardStep(multiRelinkData.linkStep);
    await this.clickRelink(data.calId);
    await this.checkVisibility(this.getRelinkConfirmation(data.calId));
    await this.checkText(
      this.getRelinkQuestion(data.calId).locator('a'),
      createExactTextPattern(data.sourceConfiguration),
    );
    await this.waitFor(this.getRelinkAnswerDot(data.calId, data.answer));
  }

  /**
   * Сценарий AA-901188-001: выбор "No" убирает поле подтверждения релинка для F_SHELBY_1114_5LA.
   * @param fixtures Подготовленное окно "Link Cal IDs" и текст ожидаемого результата.
   */
  static async checkRelinkNoHidesConfirmation({
    configurationRelinkNoPage: page,
    expectedResult,
  }: ConfigurationRelinkNoFixtures): Promise<void> {
    // Шаг 1: "No" в поле подтверждения релинка F_SHELBY_1114_5LA.
    await page.selectRelinkAnswer(data.calId, data.answer);
    await page.checkElementCount(page.getRelinkConfirmation(data.calId), 0, expectedResult);
  }
}
