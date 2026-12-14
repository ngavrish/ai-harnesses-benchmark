import { test, type Locator, type Page } from '@playwright/test';
import { CONFIGURATION_MAIN_INFO as mainInfo } from '../testdata/configurationMainInfo.w6.js';
import {
  CONFIGURATION_REPLACE_WIZARD as data,
  type ReplaceConfigType,
} from '../testdata/configurationReplaceWizard.w6.js';
import { ConfigurationPageMenuPage } from './ConfigurationPageMenuPage.w6-1.js';

type ConfigurationReplaceWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationReplaceWizardFixtures.w6.js').test>[2]
>[0];

/** Ответ GET /api/web-application/operation/info: признак "Don't show this again" компании. */
type OperationInfo = {
  company?: { ecuMapConfigurationEffectOfReplacementAccepted?: boolean } | null;
};

/**
 * Визард замены конфигурации техника A (AA-900650-001): опция "Replace" меню 3dot страницы
 * custom- и extended-конфигурации открывает окно "EFFECT OF REPLACEMENT" или сразу визард замены на
 * шаге "1. SELECT TYPE". Preconditions создают свою Custom ECM-конфигурацию, Cleanup закрывает окна
 * без сохранения и удаляет её.
 */
export class ConfigurationReplaceWizardPage extends ConfigurationPageMenuPage {
  /** Отмечалась ли ранее опция "Don't show this again" (фиксируется перед шагом 1). */
  disclaimerAccepted = false;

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
  get effectModal(): Locator {
    return this.page.locator(data.selectors.modal).filter({
      has: this.page.locator(data.selectors.modalTitle, {
        hasText: mainInfo.buildExactPattern(data.effectTitle),
      }),
    });
  }

  /**
   * Находит шаг "1. SELECT TYPE" визарда замены конфигурации.
   * @returns Локатор шага.
   */
  get selectTypeStep(): Locator {
    return this.page.locator(data.selectors.selectTypeStep);
  }

  /**
   * Находит заголовок "1. SELECT TYPE" визарда замены.
   * @returns Локатор заголовка.
   */
  get selectTypeTitle(): Locator {
    return this.selectTypeStep
      .locator(data.selectors.modalTitle)
      .filter({ hasText: mainInfo.buildExactPattern(data.selectTypeTitle) });
  }

  /**
   * Находит точку радио типа конфигурации на шаге "1. SELECT TYPE".
   * @param type Тип конфигурации.
   * @returns Локатор точки радио.
   */
  findTypeRadioDot(type: ReplaceConfigType): Locator {
    return this.selectTypeStep.locator(data.selectors.buildTypeRadioDot(type));
  }

  /**
   * Preconditions: фиксирует, отмечалась ли ранее опция "Don't show this again" в окне
   * "EFFECT OF REPLACEMENT": перезагружает открытую страницу своей конфигурации и читает признак
   * компании из ответа operation/info, который запрашивает само приложение при загрузке.
   * @param name Имя открытой конфигурации (ждём её страницу после перезагрузки).
   */
  async readDisclaimerAccepted(name: string): Promise<void> {
    this.disclaimerAccepted =
      await test.step(`Прочитать признак Don't show this again [ответ=${data.api.info}]`, async () => {
        const target = this.page.url();
        // Ждать ответ только после ухода со старой страницы: тело её запроса теряется при переходе.
        await this.page.goto(target, { waitUntil: 'commit' });
        const response = await this.page.waitForResponse(
          (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === data.api.info,
        );
        if (!response.ok()) throw new Error(`GET ${data.api.info}: HTTP ${response.status()}`);
        const info = (await response.json()) as OperationInfo;
        await this.waitFor(this.findLastCrumb(name));
        await this.waitFor(this.configurationInfoPanel);
        const accepted = info.company?.ecuMapConfigurationEffectOfReplacementAccepted;
        if (typeof accepted !== 'boolean')
          throw new Error(
            `В ${data.api.info} нет признака ecuMapConfigurationEffectOfReplacementAccepted`,
          );
        return accepted;
      });
  }

  /**
   * Выбирает опцию "Replace" раскрытого меню 3dot.
   */
  async selectReplaceOption(): Promise<void> {
    await this.click(this.replaceOption);
  }

  /**
   * Проверяет пункт 2.1/7.1: окно "EFFECT OF REPLACEMENT" либо сразу визард на шаге "1. SELECT TYPE".
   * @param item Номер пункта.
   * @param type Тип заменяемой конфигурации.
   */
  async checkReplaceOpened(item: '2.1' | '7.1', type: ReplaceConfigType): Promise<void> {
    const step = data.buildReplaceOpenStep(item, type, this.disclaimerAccepted);
    if (this.disclaimerAccepted) {
      await this.checkVisibility(this.selectTypeTitle, step);
      return;
    }
    await this.checkVisibility(this.effectModal, step);
  }

  /**
   * Шаги 3 и 8: нажимает "OK" в окне "EFFECT OF REPLACEMENT", если оно открыто (флажок не отмечается).
   */
  async confirmEffectIfShown(): Promise<void> {
    if (this.disclaimerAccepted) return;
    await this.click(
      this.effectModal
        .locator(data.selectors.button)
        .filter({ hasText: mainInfo.buildExactPattern(data.okButton) }),
    );
    await this.waitFor(this.effectModal, 'detached');
  }

  /**
   * Шаг 4: закрывает визард замены кнопкой закрытия окна без сохранения.
   */
  async closeReplaceWizard(): Promise<void> {
    await this.click(this.selectTypeStep.locator(data.selectors.closeButton));
    await this.waitFor(this.selectTypeStep, 'detached');
  }

  /**
   * Cleanup: закрывает открытые окно "EFFECT OF REPLACEMENT" и визард замены без сохранения.
   */
  async closeOpenReplaceWindows(): Promise<void> {
    if ((await this.effectModal.count()) > 0) {
      await this.click(this.effectModal.locator(data.selectors.closeButton));
      await this.waitFor(this.effectModal, 'detached');
    }
    if ((await this.selectTypeStep.count()) === 0) return;
    await this.click(this.selectTypeStep.locator(data.selectors.cancelButton));
    await this.waitFor(this.selectTypeStep, 'detached');
  }

  /**
   * Сценарий AA-900650-001: "Replace" открывает "EFFECT OF REPLACEMENT" или визард замены custom-
   * (1.1–4.1) и extended-конфигурации (5.1–8.1) на шаге "1. SELECT TYPE".
   * @param fixtures Открытая страница своей custom-конфигурации и текст пункта 8.1.
   */
  static async checkReplaceWizardOpens({
    configurationReplaceWizardPage: page,
    expectedResult,
  }: ConfigurationReplaceWizardFixtures): Promise<void> {
    const customName = page.customConfigName;
    // Шаг 1: нажать 3dot на странице custom-конфигурации — 1.1.
    await page.openPageMenu();
    await page.checkVisibility(page.replaceOption, data.steps.customMenu);
    // Шаг 2: выбрать "Replace" — 2.1.
    await page.selectReplaceOption();
    await page.checkReplaceOpened('2.1', 'custom');
    // Шаг 3: "OK" в окне "EFFECT OF REPLACEMENT", если открыто — 3.1.
    await page.confirmEffectIfShown();
    await page.checkVisibility(page.selectTypeTitle, data.steps.customWizardTitle);
    await page.checkClass(
      page.findTypeRadioDot('custom'),
      data.checkedClass,
      data.steps.customWizardType,
    );
    // Шаг 4: закрыть визард без сохранения — 4.1.
    await page.closeReplaceWizard();
    await page.checkElementCount(page.selectTypeStep, 0, data.steps.customClosed);
    await page.checkVisibility(page.findLastCrumb(customName), data.steps.customNotReplaced);
    await page.checkText(
      page.configurationInfoPanel.locator(data.selectors.typeBadge),
      mainInfo.buildExactPattern(data.customTypeBadge),
      data.steps.customNotReplaced,
    );
    // Шаг 5: открыть страницу extended-конфигурации — 5.1.
    await page.openConfigurationPage(data.extendedName);
    await page.checkUrl(page.page, data.configPageUrl, {}, data.steps.extendedPage);
    await page.checkVisibility(page.findLastCrumb(data.extendedName), data.steps.extendedPage);
    // Шаг 6: нажать 3dot на странице extended-конфигурации — 6.1.
    await page.openPageMenu();
    await page.checkVisibility(page.replaceOption, data.steps.extendedMenu);
    // Шаг 7: выбрать "Replace" — 7.1.
    await page.selectReplaceOption();
    await page.checkReplaceOpened('7.1', 'extended');
    // Шаг 8: "OK" в окне "EFFECT OF REPLACEMENT", если открыто — 8.1.
    await page.confirmEffectIfShown();
    await page.checkVisibility(page.selectTypeTitle, data.steps.extendedWizardTitle);
    await page.checkClass(page.findTypeRadioDot('extended'), data.checkedClass, expectedResult);
  }
}
