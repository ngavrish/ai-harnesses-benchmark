import { test, type JSHandle, type Locator } from '@playwright/test';
import { DEMO_BINARY_REQUIRED as data } from '../testdata/demoBinaryRequired.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.js';

type DemoBinaryRequiredFixtures = Parameters<
  Parameters<typeof import('../testdata/demoBinaryRequiredFixtures.js').test>[2]
>[0];

type TableKind = keyof typeof data.routes;

type FieldKey = keyof typeof data.fieldLabels;

/** Значения столбцов строки Cal ID, записанные на вкладке PUBLIC перед шагом 1. */
export type CalIdRow = { calId: string; applicableVehicles: string };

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
 * Формирует шаблон даты прогона: любая из дат, прочитанных до и после создания baseline-профилей.
 * @param dates Даты в формате MM/DD/YYYY.
 * @returns Регулярное выражение точного совпадения с одной из дат.
 */
export function buildRunDatePattern(dates: string[]): RegExp {
  const variants = [...new Set(dates)].map((date) => date.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^\\s*(?:${variants.join('|')})\\s*$`);
}

/**
 * Схлопывает пробельные символы текста в одиночные пробелы.
 * @param text Исходный текст.
 * @returns Текст без повторных и крайних пробелов.
 */
function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Таблица Cal ID раздела "ECU Profiles" техника, меню 3dot строки Cal ID и визард "View demo"
 * (шаги "1. Review applicable vehicles", "2. Select demo binary", "3. Select configuration").
 */
export class DemoBinaryRequiredPage extends EcuProfileBinaryDownloadPage {
  /** Обещание в странице: браузер дочитал ответы, без которых визард игнорирует "Next" шага 1. */
  private wizardLoads: JSHandle<{ received: Promise<void> }> | undefined;

  /** Время браузера (performance.now) последнего нажатия "Next": app-button теряет ранний повторный клик. */
  private lastNextClickAt: number | undefined;

  /**
   * Находит строку Cal ID кейса в таблице.
   * @returns Локатор строки F_SUPERDUTY_1112_67LCA.
   */
  get calIdRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.calid-name', { hasText: buildExactPattern(data.calId) }),
    });
  }

  /**
   * Находит кнопку 3dot строки Cal ID кейса.
   * @returns Локатор иконки контекстного меню строки.
   */
  get calIdMenuButton(): Locator {
    return this.page.locator(
      `app-calid-context-menu[test-id="context-menu_${data.calId}"] .dropdown-icon`,
    );
  }

  /**
   * Находит пункт "View demo" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get viewDemoOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: buildExactPattern(data.viewDemoOption) });
  }

  /**
   * Находит отображаемый шаг визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка (заглавные буквы рисует CSS).
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит ошибку подвала активного шага визарда.
   * @returns Локатор текста ошибки рядом с кнопкой "Next".
   */
  get footerError(): Locator {
    return this.wizardStep.locator('app-modal-footer app-modal-footer-error');
  }

  /**
   * Находит поля шага "1. Review applicable vehicles".
   * @returns Локатор пар "название — значение" активного шага.
   */
  get vehicleFields(): Locator {
    return this.wizardStep.locator('app-pair');
  }

  /**
   * Находит элементы ввода внутри полей шага 1: поля ввода, списки и редактируемые блоки.
   * @returns Локатор элементов ввода всех полей.
   */
  get vehicleFieldControls(): Locator {
    return this.vehicleFields.locator(
      'input, textarea, select, app-dropdown, [contenteditable="true"]',
    );
  }

  /**
   * Находит поле шага 1 по названию.
   * @param key Ключ названия поля в данных кейса.
   * @returns Локатор пары "название — значение".
   */
  findVehicleField(key: FieldKey): Locator {
    return this.vehicleFields.filter({
      has: this.page.locator('app-pair-key', { hasText: data.fieldLabels[key] }),
    });
  }

  /**
   * Находит значение поля шага 1 по названию.
   * @param key Ключ названия поля в данных кейса.
   * @returns Локатор содержимого поля.
   */
  findVehicleFieldContent(key: FieldKey): Locator {
    return this.findVehicleField(key).locator('app-pair-content');
  }

  /**
   * Находит кнопку подвала активного шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  findWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text, 'i') });
  }

  /**
   * Находит плашки baseline-профилей активного шага.
   * @returns Локатор плашек; выбранная плашка получает класс selected.
   */
  get binaryItems(): Locator {
    return this.wizardStep.locator('.binary-list__item');
  }

  /**
   * Находит плашку baseline-профиля по названию.
   * @param name Название baseline-профиля.
   * @returns Локатор плашки.
   */
  findBinaryItem(name: string): Locator {
    return this.binaryItems.filter({
      has: this.page.locator('.binary__name', { hasText: buildExactPattern(name) }),
    });
  }

  /**
   * Находит плашку типа файла ("ECM" или "TCM") в плашке baseline-профиля.
   * @param item Плашка baseline-профиля.
   * @param badge Текст плашки типа файла.
   * @returns Локатор плашек с этим текстом.
   */
  findBinaryBadge(item: Locator, badge: string): Locator {
    return item.locator('app-badge').filter({ hasText: buildExactPattern(badge) });
  }

  /**
   * Находит загруженный в скрытом шаге 2 список baseline-профилей.
   * @returns Локатор плашек шага 2.
   */
  get hiddenBinaryItems(): Locator {
    return this.page.locator('app-modal-wizard-step.select-demo-binary .binary-list__item');
  }

  /**
   * Открывает таблицу всех Cal ID на вкладке PUBLIC или DRAFT и дожидается строки Cal ID кейса.
   * @param kind Вкладка раздела "ECU Profiles".
   */
  async openCalIdTable(kind: TableKind): Promise<void> {
    await this.openRoute(data.routes[kind]);
    await this.waitFor(this.calIdRow);
    await this.waitFor(this.calIdMenuButton);
  }

  /**
   * Выполняет Preconditions сессии техника: вход техником A и таблица Cal ID нужной вкладки.
   * @param kind Вкладка раздела "ECU Profiles".
   */
  async prepareSession(kind: TableKind): Promise<void> {
    await this.logIn();
    await this.openCalIdTable(kind);
  }

  /**
   * Записывает значения столбцов "Cal ID" и "Applicable Vehicles" строки Cal ID кейса.
   * @returns Значения столбцов строки.
   */
  async readCalIdRow(): Promise<CalIdRow> {
    const applicableVehicles = this.calIdRow.locator('.applicable-vehicles');
    await this.waitFor(applicableVehicles.filter({ hasText: /\S/ }));
    return test.step(`Прочитать строку таблицы [CalId=${data.calId}]`, async () => ({
      calId: normalizeSpaces(await this.calIdRow.locator('.calid-name').innerText()),
      applicableVehicles: normalizeSpaces(await applicableVehicles.innerText()),
    }));
  }

  /**
   * Читает дату браузера в формате MM/DD/YYYY — дату прогона.
   * @param timeZone Часовой пояс (например UTC); по умолчанию пояс браузера.
   * @returns Дата прогона.
   */
  async readRunDate(timeZone?: string): Promise<string> {
    return test.step(`Прочитать дату прогона [формат=${'MM/DD/YYYY'}, пояс=${timeZone ?? 'браузер'}]`, () =>
      this.page.evaluate(
        (zone) =>
          new Date().toLocaleDateString('en-US', {
            month: '2-digit',
            day: '2-digit',
            year: 'numeric',
            ...(zone ? { timeZone: zone } : {}),
          }),
        timeZone,
      ));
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
   * Дожидается в странице тел ответов визарда и списка baseline-профилей скрытого шага 2.
   */
  async waitForWizardLoaded(): Promise<void> {
    const loads = this.wizardLoads;
    if (!loads) throw new Error('Загрузка визарда "View demo" не отслеживается');
    await test.step(`Дождаться загрузки в странице [запросы=${data.api.wizardLoads.join(', ')}]`, () =>
      loads.evaluate((state) => state.received));
    await this.waitFor(this.hiddenBinaryItems.first(), 'attached');
  }

  /**
   * Подписывается на загрузки визарда и выбирает "View demo" в открытом меню 3dot строки Cal ID.
   */
  async clickViewDemo(): Promise<void> {
    await this.rememberWizardLoads();
    await this.click(this.viewDemoOption);
  }

  /**
   * Нажимает "Next" активного шага; повторное нажатие выполняет не раньше задержки app-button.
   */
  async clickNext(): Promise<void> {
    const previous = this.lastNextClickAt;
    if (previous !== undefined) {
      await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(
          (until) => performance.now() >= until,
          previous + data.buttonClickDelayMs,
        ));
    }
    await this.click(this.findWizardButton('Next'));
    this.lastNextClickAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Проверяет цвет рамки элемента с настроенными повторами.
   * @param locator Локатор проверяемого элемента.
   * @param color Ожидаемый цвет рамки (border-top-color) в формате rgb().
   * @param options Настройка not требует цвета рамки, отличного от ожидаемого.
   * @param expectedResult Текст пункта Expected results для шага проверки.
   */
  async checkBorderColor(
    locator: Locator,
    color: string,
    options: { not?: boolean } = {},
    expectedResult?: string,
  ): Promise<void> {
    await this.verify(
      `Проверить цвет рамки элемента [локатор=${locator}, условие=${options.not ? 'не совпадает' : 'совпадает'}, ожидается=${color}]`,
      () => {
        const assertion = expect(locator);
        return (options.not ? assertion.not : assertion).toHaveCSS('border-top-color', color);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет шаг "1. Review applicable vehicles": шесть полей видны, не редактируются и содержат
   * записанные значения строки Cal ID ("Years" + "Model" + "Engine" = "Applicable Vehicles").
   * @param recorded Значения столбцов строки Cal ID с вкладки PUBLIC.
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkVehicleFields(recorded: CalIdRow, expectedResult: string): Promise<void> {
    const keys = Object.keys(data.fieldLabels) as FieldKey[];
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.vehicles, 'i'),
      expectedResult,
    );
    await this.checkElementCount(this.vehicleFields, keys.length, expectedResult);
    await this.checkVisibility(
      keys.map((key) => this.findVehicleField(key)),
      expectedResult,
    );
    await this.checkElementCount(this.vehicleFieldControls, 0, expectedResult);
    for (const key of keys) {
      await this.checkText(this.findVehicleFieldContent(key), /\S/, expectedResult);
    }
    await this.checkText(
      this.findVehicleFieldContent('calId'),
      buildExactPattern(recorded.calId),
      expectedResult,
    );
    const shown =
      await test.step(`Прочитать значения полей [поля=${'Years, Model, Engine'}]`, async () => {
        const parts: string[] = [];
        for (const key of ['year', 'model', 'engine'] as const) {
          parts.push(normalizeSpaces(await this.findVehicleFieldContent(key).innerText()));
        }
        return parts.join(' ');
      });
    await this.checkEqual(
      shown,
      recorded.applicableVehicles,
      'поля "Years", "Model", "Engine" против столбца "Applicable Vehicles"',
      expectedResult,
    );
  }

  /**
   * Выполняет Cleanup сессии: закрывает визард demo-профиля крестиком без создания профиля.
   */
  async closeWizard(): Promise<void> {
    const step = this.wizardStep.last();
    if (!(await step.isVisible())) return;
    await this.click(step.locator('app-modal-close-button'));
    await this.waitFor(this.page.locator('app-modal-wizard-step').first(), 'detached');
  }

  /**
   * Сценарий AA-900453-001: "View demo" из строки Cal ID на вкладке PUBLIC — шаг 1, плашки
   * baseline-профилей, обязательный выбор, голубая обводка и шаг 3; затем "View demo" на вкладке DRAFT.
   * @param fixtures Две сессии техника, записанная строка Cal ID, дата прогона и текст ожидаемого результата.
   */
  static async checkDemoBinaryRequired({
    demoBinaryRequiredSessions: { publicPage, draftPage, recorded, runDates },
    expectedResult,
  }: DemoBinaryRequiredFixtures): Promise<void> {
    // Прогон может перейти полночь между созданием профилей и проверкой: подходит и дата проверки.
    // Дата плашки — по UTC: вечером по часам раннера она уже следующая.
    const runDate = buildRunDatePattern([
      ...runDates,
      await publicPage.readRunDate(),
      await publicPage.readRunDate('UTC'),
    ]);
    // Шаг 1: 3dot строки Cal ID на вкладке PUBLIC.
    await publicPage.click(publicPage.calIdMenuButton);
    await publicPage.checkVisibility(publicPage.viewDemoOption, data.expected.publicViewDemoOption);

    // Шаг 2: "View demo".
    await publicPage.clickViewDemo();
    await publicPage.checkVehicleFields(recorded, data.expected.publicVehiclesStep);

    // Шаг 3: "Next" после загрузки данных визарда.
    await publicPage.waitForWizardLoaded();
    await publicPage.clickNext();
    await publicPage.checkText(
      publicPage.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      data.expected.binaryStep,
    );
    await publicPage.checkVisibility(publicPage.binaryItems.first(), data.expected.binaryStep);

    const itemA = publicPage.findBinaryItem(data.baselineA);
    await publicPage.checkElementCount(itemA, 1, data.expected.baselineA);
    await publicPage.checkText(
      itemA.locator('.binary__name'),
      buildExactPattern(data.baselineA),
      data.expected.baselineA,
    );
    await publicPage.checkText(itemA.locator('.binary__date'), runDate, data.expected.baselineA);
    await publicPage.checkText(
      itemA.locator('.binary__description'),
      buildExactPattern(data.description),
      data.expected.baselineA,
    );
    await publicPage.checkElementCount(
      publicPage.findBinaryBadge(itemA, data.badges.ecm),
      1,
      data.expected.baselineA,
    );
    await publicPage.checkElementCount(
      publicPage.findBinaryBadge(itemA, data.badges.tcm),
      1,
      data.expected.baselineA,
    );

    const itemB = publicPage.findBinaryItem(data.baselineB);
    await publicPage.checkElementCount(itemB, 1, data.expected.baselineB);
    await publicPage.checkText(
      itemB.locator('.binary__name'),
      buildExactPattern(data.baselineB),
      data.expected.baselineB,
    );
    await publicPage.checkText(itemB.locator('.binary__date'), runDate, data.expected.baselineB);
    await publicPage.checkElementCount(
      publicPage.findBinaryBadge(itemB, data.badges.ecm),
      1,
      data.expected.baselineB,
    );
    await publicPage.checkElementCount(
      publicPage.findBinaryBadge(itemB, data.badges.tcm),
      0,
      data.expected.baselineB,
    );
    await publicPage.checkElementCount(
      itemB.locator('.binary__description').filter({ hasText: /\S/ }),
      0,
      data.expected.baselineB,
    );

    // Шаг 4: "Next" без выбора baseline-профиля.
    await publicPage.clickNext();
    await publicPage.checkText(
      publicPage.footerError,
      buildExactPattern(data.missingBinaryError),
      data.expected.missingBinary,
    );
    await publicPage.checkText(
      publicPage.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      data.expected.missingBinary,
    );

    // Шаг 5: плашка baseline-профиля A; до нажатия у неё нет голубой обводки.
    await publicPage.checkBorderColor(itemA, data.selectedBorderColor, { not: true });
    await publicPage.click(itemA);
    // Курсор уводится с плашки, чтобы обводка не была стилем наведения.
    await publicPage.hover(publicPage.wizardStepTitle);
    await publicPage.checkClass(itemA, /\bselected\b/, data.expected.selectedOutline);
    await publicPage.checkBorderColor(
      itemA,
      data.selectedBorderColor,
      {},
      data.expected.selectedOutline,
    );
    await publicPage.checkBorderColor(
      itemB,
      data.selectedBorderColor,
      { not: true },
      data.expected.selectedOutline,
    );

    // Шаг 6: "Next".
    await publicPage.clickNext();
    await publicPage.checkText(
      publicPage.wizardStepTitle,
      buildExactPattern(data.stepTitles.configuration, 'i'),
      data.expected.configurationStep,
    );

    // Шаг 7: 3dot строки Cal ID на вкладке DRAFT во второй сессии.
    await draftPage.click(draftPage.calIdMenuButton);
    await draftPage.checkVisibility(draftPage.viewDemoOption, data.expected.draftViewDemoOption);

    // Шаг 8: "View demo".
    await draftPage.clickViewDemo();
    await draftPage.checkVehicleFields(recorded, expectedResult);
  }
}
