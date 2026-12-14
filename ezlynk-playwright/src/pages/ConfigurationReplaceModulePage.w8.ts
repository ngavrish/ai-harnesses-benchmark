import { type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w8.js';
import { CONFIGURATION_REPLACE_MODULE as data } from '../testdata/configurationReplaceModule.w8.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w8-1.js';

type ConfigurationReplaceModuleFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationReplaceModuleFixtures.w8.js').test>[2]
>[0];

/**
 * Начало замены своей custom ECM-конфигурации техника A (AA-900658-001): 3dot → "Replace" → окно
 * "EFFECT OF REPLACEMENT" → "OK" → визард замены на шаге "1. SELECT TYPE" с модулем заменяемой конфигурации.
 * Preconditions создают свою Custom ECM-конфигурацию визардом "Add configuration" (id — из ответа приложению
 * на "Create") и открывают её строку прокруткой списка с догрузкой порций; Cleanup закрывает визард и удаляет
 * только эту конфигурацию по id через её страницу. Тест работает только через UI: без прямых запросов к API.
 */
export class ConfigurationReplaceModulePage extends ConfigurationPageMenuPage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page, attempt, data.buildCustomConfigName(attempt));
  }

  /**
   * Находит опцию "Replace" в раскрытом меню 3dot страницы конфигурации.
   * @returns Локатор названия опции.
   */
  get replaceOption(): Locator {
    return this.pageMenuDropdown
      .locator(data.selectors.menuItem)
      .locator(data.selectors.menuItemTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.replaceOption) });
  }

  /**
   * Находит окно "EFFECT OF REPLACEMENT".
   * @returns Локатор окна.
   */
  get disclaimerModal(): Locator {
    return this.page.locator(data.selectors.modal).filter({
      has: this.page.locator(data.selectors.modalTitle, { hasText: data.disclaimerTitle }),
    });
  }

  /**
   * Находит кнопку "OK" окна "EFFECT OF REPLACEMENT".
   * @returns Локатор кнопки.
   */
  get disclaimerOkButton(): Locator {
    return this.disclaimerModal.locator(data.selectors.modalButton, { hasText: data.okButton });
  }

  /**
   * Находит видимый шаг визарда замены.
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator(data.selectors.wizardStep);
  }

  /**
   * Находит заголовок видимого шага визарда замены.
   * @returns Локатор заголовка.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator(data.selectors.modalTitle);
  }

  /**
   * Находит бейдж модуля в видимом шаге визарда замены.
   * @returns Локатор бейджа.
   */
  get moduleBadge(): Locator {
    return this.wizardStep.locator(data.selectors.moduleBadge);
  }

  /**
   * Выбирает опцию "Replace" раскрытого меню 3dot и дожидается окна "EFFECT OF REPLACEMENT".
   */
  async openReplaceDisclaimer(): Promise<void> {
    await this.click(this.replaceOption);
    await this.waitFor(this.disclaimerModal);
  }

  /**
   * Нажимает "OK" в окне "EFFECT OF REPLACEMENT" (чекбокс "Don't show this again" не отмечается) и
   * дожидается шага визарда замены.
   */
  async confirmReplaceDisclaimer(): Promise<void> {
    await this.click(this.disclaimerOkButton);
    await this.waitFor(this.wizardStep);
  }

  /**
   * Cleanup: закрывает открытый визард замены кнопкой "Cancel" без сохранения.
   */
  async closeOpenReplaceWizard(): Promise<void> {
    if ((await this.wizardStep.count()) === 0) return;
    await this.click(this.wizardStep.locator(data.selectors.cancelButton));
    await this.waitFor(this.wizardStep, 'detached');
  }

  /**
   * Сценарий AA-900658-001: 3dot (1.1) → "Replace" (2.1) → "OK" (3.1, 3.2).
   * @param fixtures Открытая страница своей custom ECM-конфигурации и текст пункта 3.2.
   */
  static async checkReplaceShowsModule({
    configurationReplaceModulePage: page,
    expectedResult,
  }: ConfigurationReplaceModuleFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.pageMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.replaceOption, data.expected.menu);
    // Шаг 2: опция "Replace" — 2.1.
    await page.openReplaceDisclaimer();
    await page.checkVisibility(page.disclaimerModal, data.expected.disclaimer);
    // Шаг 3: "OK" — 3.1 шаг "1. SELECT TYPE", 3.2 модуль "ECM".
    await page.confirmReplaceDisclaimer();
    await page.checkText(page.wizardStepTitle, data.typeStepTitle, data.expected.wizard);
    await page.checkText(page.moduleBadge, mainInfo.buildExactPattern(data.module), expectedResult);
  }
}
