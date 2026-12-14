import { test, type JSHandle, type Locator } from '@playwright/test';
import { DEMO_VEHICLE_SELECTION as data } from '../testdata/demoVehicleSelection.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type DemoVehicleSelectionFixtures = Parameters<
  Parameters<typeof import('../testdata/demoVehicleSelectionFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заголовки шагов, заглавные рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Пустая страница "ECU EDITOR", меню "Open ECU Profile" и шаг выбора машины визарда "View demo".
 */
export class DemoVehicleSelectionPage extends EcuProfileBinaryDownloadPage {
  /** Обещание в странице: браузер дочитал ответы, без которых визард игнорирует "Next" шага 1. */
  private wizardLoads: JSHandle<{ received: Promise<void> }> | undefined;

  /**
   * Находит текст пустой страницы ECU Editor.
   * @returns Локатор подсказки пустой страницы.
   */
  get emptyEditorHint(): Locator {
    return this.page.getByText(data.emptyEditorText, { exact: true });
  }

  /**
   * Находит кнопку "Open ECU Profile" страницы ECU Editor.
   * @returns Локатор кнопки, открывающей меню.
   */
  get openProfileButton(): Locator {
    return this.page
      .locator('app-ecu-editor-menu app-button-icon')
      .filter({ hasText: buildExactPattern(data.openProfileButton) });
  }

  /**
   * Находит пункт "View demo" меню "Open ECU Profile".
   * @returns Локатор пункта меню.
   */
  get viewDemoOption(): Locator {
    return this.page
      .locator('app-ecu-editor-menu app-context-menu-item')
      .filter({ hasText: buildExactPattern(data.viewDemoOption) });
  }

  /**
   * Находит визард создания demo ECU-профиля.
   * @returns Локатор хоста визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-create-demo-ecu-profile-wizard');
  }

  /**
   * Находит отображаемый шаг визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка (заглавные буквы рисует CSS).
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит отображаемые поля шага выбора машины.
   * @returns Локатор видимых пар "название — значение" формы шага.
   */
  get vehicleFields(): Locator {
    return this.wizardStep.locator('app-ecu-profile-data-editor app-pair:visible');
  }

  /**
   * Находит названия полей шага выбора машины.
   * @returns Локатор названий полей.
   */
  get vehicleFieldLabels(): Locator {
    return this.vehicleFields.locator('app-pair-key');
  }

  /**
   * Находит поле шага выбора машины по названию.
   * @param label Название поля: Make, Year, Model, Engine, Transmission или Cal ID.
   * @returns Локатор пары "название — значение".
   */
  findVehicleField(label: string): Locator {
    return this.vehicleFields.filter({
      has: this.page.locator('app-pair-key', { hasText: buildExactPattern(label) }),
    });
  }

  /**
   * Находит значение поля шага выбора машины.
   * @param label Название поля.
   * @returns Локатор содержимого поля.
   */
  findVehicleFieldContent(label: string): Locator {
    return this.findVehicleField(label).locator('app-pair-content');
  }

  /**
   * Находит элементы ввода внутри поля: выпадающие списки, поля ввода и редактируемые блоки.
   * @param label Название поля.
   * @returns Локатор элементов ввода поля.
   */
  findVehicleFieldControls(label: string): Locator {
    return this.findVehicleField(label).locator(
      'input, textarea, select, app-dropdown, [contenteditable="true"]',
    );
  }

  /**
   * Находит кнопку подвала активного шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  findWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит загруженный в скрытом шаге 2 список demo-бинарных файлов.
   * @returns Локатор пунктов списка шага 2.
   */
  get hiddenDemoBinaryItems(): Locator {
    return this.wizard.locator('app-modal-wizard-step.select-demo-binary .binary-list__item');
  }

  /**
   * Выполняет Preconditions: вход техником A и пустая страница "ECU EDITOR".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.editor);
    await this.waitFor(this.emptyEditorHint);
    await this.waitFor(this.openProfileButton);
  }

  /**
   * Выбирает значение в выпадающем списке поля шага выбора машины.
   * @param label Название поля.
   * @param value Значение пункта списка.
   */
  async selectVehicleValue(label: string, value: string): Promise<void> {
    const dropdown = this.findVehicleField(label).locator('app-dropdown');
    await this.click(dropdown.locator('app-dropdown-match'));
    await this.click(
      dropdown.locator('app-dropdown-item').filter({ hasText: buildExactPattern(value) }),
    );
    await this.checkText(dropdown.locator('app-dropdown-match .content'), buildExactPattern(value));
  }

  /**
   * Подписывается в странице на завершение загрузки ответов визарда.
   * Событие ответа Playwright приходит по заголовкам, а визард записывает данные, только
   * когда страница дочитает тела; колбэк PerformanceObserver вызывается после этого.
   */
  async rememberWizardLoads(): Promise<void> {
    const paths = data.api.wizardLoads;
    this.wizardLoads =
      await test.step(`Запомнить загрузку в странице [запросы=${paths.join(', ')}]`, () =>
        this.page.evaluateHandle(
          ({ expectedPaths, timeoutMs }) => {
            const startedAt = performance.now();
            const received = new Promise<void>((resolve, reject) => {
              const pending = new Set(expectedPaths);
              const observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  if (entry.startTime >= startedAt) pending.delete(new URL(entry.name).pathname);
                }
                if (pending.size === 0) {
                  clearTimeout(timer);
                  observer.disconnect();
                  resolve();
                }
              });
              const timer = setTimeout(() => {
                observer.disconnect();
                reject(new Error(`Не загружены ответы визарда: ${[...pending].join(', ')}`));
              }, timeoutMs);
              observer.observe({ type: 'resource', buffered: true });
            });
            // Отказ до ожидания в тесте не должен считаться необработанным.
            received.catch(() => undefined);
            return { received };
          },
          { expectedPaths: paths, timeoutMs: data.wizardLoadTimeoutMs },
        ));
  }

  /**
   * Дожидается в странице тел ответов визарда и списка demo-файлов скрытого шага 2.
   */
  async waitForWizardLoaded(): Promise<void> {
    const loads = this.wizardLoads;
    if (!loads) throw new Error('Загрузка визарда "View demo" не отслеживается');
    await test.step(`Дождаться загрузки в странице [запросы=${data.api.wizardLoads.join(', ')}]`, () =>
      loads.evaluate((state) => state.received));
    await this.waitFor(this.hiddenDemoBinaryItems.first(), 'attached');
  }

  /**
   * Выполняет Cleanup: закрывает визард demo-профиля крестиком без создания профиля.
   */
  async closeWizard(): Promise<void> {
    const step = this.wizardStep.last();
    if (!(await step.isVisible())) return;
    await this.click(step.locator('app-modal-close-button'));
    await this.waitFor(this.wizard.locator('app-modal-wizard-step').first(), 'detached');
  }

  /**
   * Сценарий AA-900452-001: "Open ECU Profile" > "View demo", последовательный выбор машины,
   * поле "Cal ID" и переход на шаг "2. Select demo binary".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkVehicleSelectionOpensBinaryStep({
    demoVehiclePage: page,
    expectedResult,
  }: DemoVehicleSelectionFixtures): Promise<void> {
    const [make, year, model, engine, transmission] = data.vehicle;

    // Шаг 1: "Open ECU Profile".
    await page.click(page.openProfileButton);
    await page.checkVisibility(page.viewDemoOption, data.expected.viewDemoOption);

    // Шаг 2: "View demo".
    await page.click(page.viewDemoOption);
    await page.checkText(
      page.wizardStepTitle,
      buildExactPattern(data.stepTitles.vehicles, 'i'),
      data.expected.vehiclesStep,
    );
    await page.checkElementCount(page.vehicleFields, 1, data.expected.vehiclesStep);
    await page.checkText(
      page.vehicleFieldLabels,
      buildExactPattern(make.field),
      data.expected.vehiclesStep,
    );

    // Шаги 3–6: "Make", "Year", "Model", "Engine".
    await page.selectVehicleValue(make.field, make.value);
    await page.checkVisibility(page.findVehicleField(year.field), data.expected.yearField);
    await page.checkElementCount(page.vehicleFields, 2, data.expected.yearField);

    await page.selectVehicleValue(year.field, year.value);
    await page.checkVisibility(page.findVehicleField(model.field), data.expected.modelField);
    await page.checkElementCount(page.vehicleFields, 3, data.expected.modelField);

    await page.selectVehicleValue(model.field, model.value);
    await page.checkVisibility(page.findVehicleField(engine.field), data.expected.engineField);
    await page.checkElementCount(page.vehicleFields, 4, data.expected.engineField);

    await page.selectVehicleValue(engine.field, engine.value);
    await page.checkVisibility(
      page.findVehicleField(transmission.field),
      data.expected.transmissionField,
    );
    await page.checkElementCount(page.vehicleFields, 5, data.expected.transmissionField);

    // Шаг 7: "Transmission"; выбор запускает загрузки, без которых "Next" не работает.
    await page.rememberWizardLoads();
    await page.selectVehicleValue(transmission.field, transmission.value);
    await page.checkVisibility(page.findVehicleField(data.calIdField), data.expected.calId);
    await page.checkText(
      page.findVehicleFieldContent(data.calIdField),
      buildExactPattern(data.calId),
      data.expected.calId,
    );
    await page.checkElementCount(
      page.findVehicleFieldControls(data.calIdField),
      0,
      data.expected.calId,
    );

    // Шаг 8: "Next".
    await page.waitForWizardLoaded();
    await page.click(page.findWizardButton('Next'));
    await page.checkText(
      page.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      expectedResult,
    );
  }
}
