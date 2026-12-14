import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_RENAME_DUPLICATE as data } from '../testdata/configurationRenameDuplicate.w6.js';
import { ConfigurationRenameWizardPage } from './ConfigurationRenameWizardPage.w6-1.js';

type ConfigurationRenameDuplicateFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationRenameDuplicateFixtures.w6.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Окно "RENAME CONFIGURATION" своей custom-конфигурации техника A (AA-900656-001): имя другой
 * существующей конфигурации не сохраняется, у поля появляется значок ошибки с тултипом
 * "Name already exists". Preconditions создают свою Custom ECM-конфигурацию через визард (id из
 * ответа приложения на Create), Cleanup удаляет её по id через UI. Тест работает только через UI:
 * свою строку ищет прокруткой списка, ответы стенда только ждёт на запросы самого приложения.
 */
export class ConfigurationRenameDuplicatePage extends ConfigurationRenameWizardPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит заголовок окна переименования.
   * @returns Локатор заголовка.
   */
  get renameWizardTitle(): Locator {
    return this.page.locator('.modal-adaptive-content-holder app-modal-title .title');
  }

  /**
   * Находит кнопку "Rename" окна переименования.
   * @returns Локатор кнопки.
   */
  get renameSubmitButton(): Locator {
    return this.renameWizard.locator(data.selectors.submitButton);
  }

  /**
   * Находит красный круглый значок ошибки поля имени.
   * @returns Локатор значка.
   */
  get nameErrorIcon(): Locator {
    return this.renameWizard.locator(data.selectors.errorIcon);
  }

  /**
   * Находит тултип ошибки поля имени.
   * @returns Локатор тултипа.
   */
  get nameErrorTip(): Locator {
    return this.renameWizard.locator(data.selectors.errorTip);
  }

  /**
   * Preconditions: открывает страницу своей конфигурации из списка "Configurations", который уже
   * загрузил prepareCase (повторный переход на тот же список стенд иногда не перезапрашивает).
   */
  async openOwnConfigurationFromList(): Promise<void> {
    const name = this.customConfigName;
    const row = await this.scrollToConfiguration(name);
    await this.click(row.first().locator(data.selectors.rowName));
    await test.step(`Дождаться страницы конфигурации [имя=${name}]`, () =>
      this.page.waitForURL(data.configPageUrl, { timeout: data.loadTimeoutMs }));
    await this.waitFor(this.findLastCrumb(name));
    await this.waitFor(this.configurationInfoPanel);
  }

  /**
   * Нажимает "Rename" и дожидается ответа стенда на запрос переименования.
   * @returns Признак успешного ответа (true — имя сохранено).
   */
  async submitRename(): Promise<boolean> {
    const renamed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        data.api.rename.test(new URL(response.url()).pathname),
      { timeout: data.loadTimeoutMs },
    );
    renamed.catch(() => undefined);
    await this.click(this.renameSubmitButton);
    return test.step(`Дождаться ответа на переименование [путь=${data.api.rename}]`, async () =>
      (await renamed).ok());
  }

  /**
   * Сценарий AA-900656-001: 3dot (1.1) → "Rename" (2.1) → имя "AAT-REAL Extended ECM" (3.1) →
   * "Rename" отклоняется ошибкой валидации (4.1) → значок ошибки показывает тултип (5.1).
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 5.1.
   */
  static async checkRenameToExistingName({
    configurationRenameDuplicatePage: page,
    expectedResult,
  }: ConfigurationRenameDuplicateFixtures): Promise<void> {
    const ownName = page.customConfigName;
    // Шаг 1: кнопка 3dot — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.renameOption, data.expected.menu);
    // Шаг 2: опция "Rename" — 2.1.
    await page.openRenameWizard();
    await page.checkText(page.renameWizardTitle, data.wizardTitle, data.expected.wizard);
    await page.checkValue(page.renameInput, formatExactText(ownName), data.expected.wizard);
    // Шаг 3: заменить имя на имя существующей конфигурации — 3.1.
    await page.fill(page.renameInput, data.existingName);
    await page.checkValue(
      page.renameInput,
      formatExactText(data.existingName),
      data.expected.input,
    );
    // Шаг 4: "Rename" — 4.1, ошибка валидации, имя не изменилось.
    const saved = await page.submitRename();
    await page.checkEqual(saved, false, 'стенд отклонил переименование', data.expected.rejected);
    await page.checkVisibility(page.nameErrorIcon, data.expected.rejected);
    await page.checkText(page.renameWizardTitle, data.wizardTitle, data.expected.rejected);
    await page.checkVisibility(page.findLastCrumb(ownName), data.expected.rejected);
    await page.checkElementCount(page.findLastCrumb(data.existingName), 0, data.expected.rejected);
    // Шаг 5: значок ошибки (по ответу F.41 тултип открывается кликом) — 5.1.
    await page.click(page.nameErrorIcon);
    await page.checkClass(page.nameErrorTip, data.tipShownClass, expectedResult);
    await page.checkVisibility(page.nameErrorTip, expectedResult);
    await page.checkText(page.nameErrorTip, data.tooltipText, expectedResult);
  }
}
