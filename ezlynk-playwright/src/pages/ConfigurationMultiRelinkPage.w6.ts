import type { Browser, Locator, Page } from '@playwright/test';
import { CONFIGURATION_MULTI_RELINK as data } from '../testdata/configurationMultiRelink.js';
import { ConfigurationRelinkCalIdPage } from './ConfigurationRelinkCalIdPage.w6.js';

type ConfigurationMultiRelinkFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationMultiRelinkFixtures.w6.js').test>[2]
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
 * Страница общей конфигурации "AAT-ADM Config A": "Relink" у нескольких Cal ID других конфигураций
 * в окне "Link Cal IDs". Тест ничего не создаёт и не меняет: Cleanup закрывает окно "Cancel".
 * Работает только через UI: всё, что проверяется, читается с экрана, без запросов к API стенда.
 */
export class ConfigurationMultiRelinkPage extends ConfigurationRelinkCalIdPage {
  /** Общая конфигурация кейса "AAT-ADM Config A" (не создаётся и не удаляется тестом). */
  override readonly configurationName = data.configurationName;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовому классу входа администратора).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser);
  }

  /**
   * Находит все поля подтверждения релинка в окне "1. LINK CAL IDS".
   * @returns Локатор полей подтверждения.
   */
  get allRelinkConfirmations(): Locator {
    return this.wizardStep.locator('app-link-cal-ids li .calid-relink-column');
  }

  /**
   * Находит поле подтверждения релинка в строке Cal ID.
   * @param calId Cal ID.
   * @returns Локатор поля подтверждения.
   */
  getRelinkConfirmation(calId: string): Locator {
    return this.getWizardCalId(calId).locator('.calid-relink-column');
  }

  /**
   * Находит вопрос поля подтверждения релинка в строке Cal ID.
   * @param calId Cal ID.
   * @returns Локатор текста вопроса.
   */
  getRelinkQuestion(calId: string): Locator {
    return this.getRelinkConfirmation(calId).locator('.calid-relink-column__message');
  }

  /**
   * Находит варианты ответа поля подтверждения релинка в строке Cal ID.
   * @param calId Cal ID.
   * @returns Локатор подписей радиокнопок.
   */
  getRelinkAnswers(calId: string): Locator {
    return this.getRelinkConfirmation(calId).locator(
      '.calid-relink-column__controls app-radio .text',
    );
  }

  /**
   * Нажимает "Relink" в строке Cal ID (ссылка видна только при наведении на строку).
   * @param calId Cal ID.
   */
  async clickRelink(calId: string): Promise<void> {
    const row = this.getWizardCalId(calId);
    await this.hover(row);
    await this.click(row.locator('.relink'));
  }

  /**
   * Проверяет поле подтверждения релинка в строке Cal ID: одно поле, своя исходная конфигурация, Yes/No.
   * @param calId Cal ID.
   * @param configuration Конфигурация, к которой сейчас привязан Cal ID.
   * @param expectedResult Пункт Expected results.
   */
  async checkRelinkConfirmationFor(
    calId: string,
    configuration: string,
    expectedResult: string,
  ): Promise<void> {
    await this.checkElementCount(this.getRelinkConfirmation(calId), 1, expectedResult);
    await this.checkVisibility(this.getRelinkConfirmation(calId), expectedResult);
    await this.checkTextContains(
      this.getRelinkQuestion(calId),
      data.relinkQuestion,
      expectedResult,
    );
    await this.checkText(
      this.getRelinkQuestion(calId).locator('a'),
      createExactTextPattern(configuration),
      expectedResult,
    );
    await this.checkTextContains(this.getRelinkQuestion(calId), data.relinkTarget, expectedResult);
    await this.checkDeepEqual(
      (await this.getRelinkAnswers(calId).allInnerTexts()).map((answer) => answer.trim()),
      data.relinkAnswers,
      `Варианты ответа поля подтверждения релинка ${calId}`,
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором и открытие страницы "AAT-ADM Config A"
   * (крошки "Configurations › AAT-ADM Config A").
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openConfigurationsTab();
    await this.waitFor(this.ownConfigurationRow);
    await this.click(this.ownConfigurationRow);
    await this.checkUrl(this.page, data.routes.configuration);
    await this.checkText(this.lastCrumb, createExactTextPattern(this.configurationName));
    await this.waitFor(this.getLinkedCalId(data.linkedCalId));
    await this.waitFor(this.linkedCalIdsMenuButton);
  }

  /**
   * Сценарий AA-901187-001: "Relink" у двух Cal ID других конфигураций показывает два отдельных поля.
   * @param fixtures Подготовленная страница конфигурации и текст ожидаемого результата.
   */
  static async checkMultiRelinkConfirmation({
    configurationMultiRelinkPage: page,
    expectedResult,
  }: ConfigurationMultiRelinkFixtures): Promise<void> {
    const [shelby, superDuty] = data.relinkCalIds;
    // Шаг 1: 3dot раздела "LINKED CAL IDS".
    await page.click(page.linkedCalIdsMenuButton);
    await page.checkVisibility(page.linkedCalIdsDropdown, data.expected.dropdown);
    await page.checkText(
      page.linkCalIdsOption,
      createExactTextPattern(data.linkOption),
      data.expected.dropdown,
    );
    // Шаг 2: опция "Link Cal IDs".
    await page.click(page.linkCalIdsOption);
    await page.waitForWizardStep(data.linkStep);
    // Шаг 3: "Relink" в строках F_SHELBY_1114_5LA и F_SUPERDUTY_1112_67LCA.
    await page.checkElementCount(page.allRelinkConfirmations, 0);
    await page.clickRelink(shelby.calId);
    await page.clickRelink(superDuty.calId);
    await page.checkRelinkConfirmationFor(
      shelby.calId,
      shelby.configuration,
      data.expected.confirmations,
    );
    await page.checkRelinkConfirmationFor(
      superDuty.calId,
      superDuty.configuration,
      data.expected.confirmations,
    );
    await page.checkElementCount(
      page.allRelinkConfirmations,
      data.relinkCalIds.length,
      expectedResult,
    );
  }
}
