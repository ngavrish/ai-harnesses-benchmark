import { test, type Locator } from '@playwright/test';
import { DEMO_WIZARD_FROM_EDITOR as data } from '../testdata/demoWizardFromEditor.js';
import { EcuProfileOpenMenuPage } from './EcuProfileOpenMenuPage.js';

type DemoWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/demoWizardFromEditorFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Пустой ECU Editor: пункт "View demo" и визард создания demo ECU-профиля. */
export class DemoWizardFromEditorPage extends EcuProfileOpenMenuPage {
  /**
   * Находит пункт "View demo" открытого дропдауна "Open ECU Profile".
   * @returns Локатор подписи пункта.
   */
  get viewDemoOption(): Locator {
    return this.menuOptionTitles.filter({ hasText: formatExactText(data.optionName) });
  }

  /**
   * Находит хост визарда создания demo-профиля (прямой потомок body).
   * @returns Локатор хоста визарда.
   */
  get demoWizardHost(): Locator {
    return this.page.locator('body > app-create-demo-ecu-profile-wizard');
  }

  /**
   * Находит все шаги визарда, включая скрытые классом hidden-step.
   * @returns Локатор шагов визарда.
   */
  get demoWizardSteps(): Locator {
    return this.demoWizardHost.locator('app-modal-wizard-step');
  }

  /**
   * Находит отображаемые шаги визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активных шагов.
   */
  get activeWizardStep(): Locator {
    return this.demoWizardHost.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка (заглавные буквы рисует CSS, textContent в смешанном регистре).
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит видимое поле "Make" активного шага.
   * @returns Локатор пары "Make — дропдаун".
   */
  get makeField(): Locator {
    return this.activeWizardStep.locator('app-pair:visible').filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(data.makeFieldLabel) }),
    });
  }

  /**
   * Находит дропдаун ручного выбора марки в поле "Make".
   * @returns Локатор дропдауна.
   */
  get makeDropdown(): Locator {
    return this.makeField.locator('app-dropdown');
  }

  /**
   * Находит видимый крестик закрытия визарда.
   * @returns Локатор кнопки закрытия.
   */
  get demoWizardCloseButton(): Locator {
    return this.demoWizardHost.locator('app-modal-close-button:visible').first();
  }

  /**
   * Находит видимый глобальный спиннер загрузки (на странице их несколько, скрытые не учитываются).
   * @returns Локатор первого видимого спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Выполняет Preconditions: вход техником A, пустой ECU Editor и открытый дропдаун
   * "Open ECU Profile" с пунктом "View demo"; визарда demo-профиля ещё нет.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openMenu();
    await this.waitFor(this.menuDropdown);
    await this.waitFor(this.viewDemoOption);
    // Визарда до шага 1 нет: иначе проверка 1.1 не доказывала бы, что его открыл клик.
    await this.waitFor(this.demoWizardHost, 'detached');
  }

  /**
   * Выбирает пункт "View demo" открытого дропдауна.
   * Отсутствие визарда не бросает ошибку здесь: его фиксирует проверка 1.1.
   */
  async selectViewDemoFromMenu(): Promise<void> {
    await this.click(this.viewDemoOption);
  }

  /**
   * Выполняет Cleanup: закрывает визард крестиком без создания demo-профиля;
   * если визард не открылся, закрывает дропдаун "Open ECU Profile".
   */
  async closeDemoWizard(): Promise<void> {
    if ((await this.demoWizardSteps.count()) > 0) {
      // Спиннер загрузки списков визарда перехватывает клик по крестику.
      await test.step(`Дождаться скрытия спиннера [локатор=${this.globalSpinner}]`, () =>
        this.globalSpinner.waitFor({ state: 'hidden', timeout: data.loadTimeoutMs }));
      await this.click(this.demoWizardCloseButton);
      // Закрытый визард удаляется из DOM вместе с хостом.
      await test.step(`Дождаться закрытия визарда [локатор=${this.demoWizardHost}]`, () =>
        this.demoWizardHost.waitFor({ state: 'detached', timeout: data.loadTimeoutMs }));
    }
    await this.closeMenu();
    // Профиль не создан: редактор снова пустой.
    await this.waitFor(this.editorPlaceholder);
  }

  /**
   * Сценарий AA-900267-001: пункт "View demo" открывает визард создания demo-профиля
   * на шаге "1. Choose applicable vehicles" с ручным выбором машины (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkViewDemoOpensWizard({
    demoWizardPage: page,
    expectedResult,
  }: DemoWizardFixtures): Promise<void> {
    // Шаг 1: выбрать опцию "View demo".
    await page.selectViewDemoFromMenu();
    // Хост-элемент без собственной рамки: видимость проверяется по активному шагу и заголовку.
    // Число активных шагов проверяется первым: при двух активных шагах проверка видимости
    // упала бы на неоднозначном локаторе, а не на понятном расхождении числа шагов.
    await page.checkElementCount(page.activeWizardStep, data.activeStepCount, expectedResult);
    await page.checkVisibility([page.activeWizardStep, page.activeStepTitle], expectedResult);
    await page.checkText(page.activeStepTitle, formatExactText(data.stepTitle), expectedResult);
    // Ручной выбор машины: видимое поле "Make" с дропдауном.
    await page.checkVisibility([page.makeField, page.makeDropdown], expectedResult);
  }
}
