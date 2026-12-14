import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  DEMO_SWITCH_CONFIG_PREFILL as data,
  type DemoConfigModule,
} from '../testdata/demoSwitchConfigPrefill.js';
import { DEMO_LINK_DISCLAIMER as demo } from '../testdata/demoLinkDisclaimer.js';
import { DemoAcceptLayoutPage } from './DemoAcceptLayoutPage.w7.js';

type DemoSwitchConfigPrefillFixtures = Parameters<
  Parameters<typeof import('../testdata/demoSwitchConfigPrefillFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "View demo" с выбором baseline-профиля и конфигураций по имени, меню demo-профиля в шапке
 * ECU Editor и визард "Switch configuration"; подготовка и уборка кейса AA-900758-001.
 * Работает только через UI: строка Cal ID, baseline-профиль и конфигурации берутся с экрана,
 * стенд не опрашивается напрямую; demo-профиль закрывается кнопкой "Exit" и не удаляется.
 */
export class DemoSwitchConfigPrefillPage extends DemoAcceptLayoutPage {
  /**
   * Находит блок списка конфигураций модуля внутри контейнера (шаг визарда "View demo" или визард
   * смены конфигурации).
   * @param container Активный шаг визарда.
   * @param module Модуль ECU-профиля.
   * @returns Локатор блока конфигураций модуля.
   */
  findModuleBlock(container: Locator, module: DemoConfigModule): Locator {
    return container.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: formatExactText(module) }),
    });
  }

  /**
   * Находит строку конфигурации модуля по имени.
   * @param container Активный шаг визарда.
   * @param module Модуль ECU-профиля.
   * @param name Имя конфигурации.
   * @returns Локатор строки; выбранная строка получает класс check.
   */
  findConfigRow(container: Locator, module: DemoConfigModule, name: string): Locator {
    return this.findModuleBlock(container, module)
      .locator('.list-item')
      .filter({
        has: this.page.locator('.list-item__config-name', { hasText: formatExactText(name) }),
      });
  }

  /**
   * Находит отмеченные строки конфигураций модуля.
   * @param container Активный шаг визарда.
   * @param module Модуль ECU-профиля.
   * @returns Локатор отмеченных строк.
   */
  findCheckedRows(container: Locator, module: DemoConfigModule): Locator {
    return this.findModuleBlock(container, module).locator('.list-item.check');
  }

  /**
   * Находит открытый шаг визарда смены конфигурации (скрытые шаги визарда тоже есть в DOM).
   * @returns Локатор активного шага визарда.
   */
  get switchWizard(): Locator {
    return this.page.locator(
      'app-switch-ecu-map-config-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок активного шага визарда смены конфигурации.
   * @returns Локатор заголовка.
   */
  get switchWizardTitle(): Locator {
    return this.switchWizard.locator('app-modal-header app-modal-title .title');
  }

  /**
   * Находит кнопку "Cancel" визарда смены конфигурации.
   * @returns Локатор кнопки отмены.
   */
  get switchCancelButton(): Locator {
    return this.switchWizard.locator('app-modal-footer app-button[test-id$="_back"]');
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "ECU Profiles" вкладка PUBLIC.
   */
  override async prepareCase(): Promise<void> {
    await this.prepareSession('public');
  }

  /**
   * Выбирает конфигурацию модуля на шаге "3. Select configuration" и дожидается отметки.
   * @param module Модуль ECU-профиля.
   */
  async selectDemoConfiguration(module: DemoConfigModule): Promise<void> {
    const row = this.findConfigRow(this.wizardStep, module, data.configurations[module]);
    await this.click(row);
    await this.waitFor(row.and(this.page.locator('.check')));
  }

  /**
   * Выполняет шаг 1: 3dot строки Cal ID → "View demo" → "Next" → baseline-профиль с ECM и TCM →
   * "Next" → конфигурации ECM и TCM кейса → "Next" → "Open"; дисклеймер demo-профиля принимается
   * "Accept", чтобы редактор стал доступен.
   */
  async openDemoProfile(): Promise<void> {
    await this.click(this.calIdMenuButton);
    await this.clickViewDemo();
    await this.waitForWizardLoaded();
    await this.clickNext();
    await this.waitForStep(demo.stepTitles.binary);
    await this.click(this.findBinaryItem(data.baseline));
    await this.clickNext();
    await this.waitForStep(demo.stepTitles.configuration);
    await this.selectDemoConfiguration('ECM');
    await this.selectDemoConfiguration('TCM');
    await this.clickNext();
    await this.waitForStep(demo.stepTitles.viewDemo);
    await this.click(this.findWizardButton(data.openButton));
    await test.step(`Дождаться открытия demo-профиля [адрес=${demo.editorUrlPattern}]`, () =>
      this.page.waitForURL(demo.editorUrlPattern, { timeout: data.editorTimeoutMs }));
    await this.waitFor(this.disclaimer);
    await this.confirmDisclaimer();
  }

  /**
   * Закрывает визард смены конфигурации кнопкой "Cancel" без сохранения, если он открыт.
   */
  async closeSwitchWizard(): Promise<void> {
    if (!(await this.switchWizard.isVisible())) return;
    await this.click(this.switchCancelButton);
    await test.step(`Дождаться закрытия визарда [визард=${data.wizardTitle}]`, () =>
      this.page
        .locator('app-switch-ecu-map-config-modal')
        .waitFor({ state: 'detached', timeout: data.editorTimeoutMs }));
  }

  /**
   * Выполняет Cleanup: визард закрывается без сохранения, demo-профиль — кнопкой "Exit".
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeSwitchWizard(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900758-001: в меню demo-профиля доступна "Switch configuration"; она открывает визард,
   * в котором для ECM и TCM отмечены текущие конфигурации demo-профиля.
   * @param fixtures Подготовленная страница техника A и текст последнего ожидаемого результата.
   */
  static async checkSwitchConfigPrefilled({
    demoSwitchConfigPrefillPage: demoPage,
    expectedResult,
  }: DemoSwitchConfigPrefillFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: demo-профиль создан визардом "View demo" и открыт в ECU Editor.
    await demoPage.openDemoProfile();

    // Шаг 2: кнопка с именем профиля в шапке; 2.1 — опция "Switch configuration" доступна.
    await demoPage.openProfileMenu(demoPage.page);
    const option = demoPage.findMenuItem(demoPage.page, data.switchOption);
    await demoPage.checkVisibility(option, expected.option);
    await demoPage.checkClass(option, /^(?!.*\b(disabled|ng-hide)\b)/, expected.option);

    // Шаг 3: "Switch configuration"; 3.1 — визард открыт, текущие ECM/TCM-конфигурации отмечены.
    await demoPage.click(option);
    await demoPage.checkText(
      demoPage.switchWizardTitle,
      formatExactText(data.wizardTitle),
      expected.wizard,
    );
    const ecmChecked = demoPage.findCheckedRows(demoPage.switchWizard, 'ECM');
    await demoPage.checkElementCount(ecmChecked, 1, expected.wizard);
    await demoPage.checkText(
      ecmChecked.locator('.list-item__config-name'),
      formatExactText(data.configurations.ECM),
      expected.wizard,
    );
    const tcmChecked = demoPage.findCheckedRows(demoPage.switchWizard, 'TCM');
    await demoPage.checkElementCount(tcmChecked, 1, expected.wizard);
    await demoPage.checkText(
      tcmChecked.locator('.list-item__config-name'),
      formatExactText(data.configurations.TCM),
      expectedResult,
    );
  }
}
