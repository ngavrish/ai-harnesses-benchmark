import { expect, test, type Locator, type Response } from '@playwright/test';
import {
  type ConfigFilter,
  CONFIGURATION_FILTERS as data,
} from '../testdata/configurationFilters.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.w7.js';

type ConfigurationFiltersFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationFiltersFixtures.js').test>[2]
>[0];

/** Строка списка "Configurations": имя, связанные Cal ID, тип и модуль. */
type ConfigRow = { name: string; calIds: string[]; type: string; module: string };

/** Порция списка из ответа GET /api/ecuMapConfigs. */
type ConfigPortion = { countTotal: number; records: { name: string }[] };

/** Проверка параметров запроса списка конфигураций. */
type QueryMatcher = (params: URLSearchParams) => boolean;

/**
 * Страница "Configurations" техника A: панель фильтров Module, Type и Cal ID и список конфигураций
 * с подгрузкой порциями при прокрутке (кейс AA-900627-001). Preconditions — вход техником A и своя
 * custom ECM-конфигурация с меткой прогона; Cleanup — сброс фильтра "Cal ID" и удаление конфигурации.
 */
export class ConfigurationFiltersPage extends SwitchCustomConfigPage {
  /** Признак входа техником A: без него уборка данных не выполняется. */
  private caseSessionReady = false;

  /**
   * Находит строки таблицы списка "Configurations".
   * @returns Локатор строк.
   */
  get configRows(): Locator {
    return this.page.locator('app-configs-list app-table-body-row');
  }

  /**
   * Находит заголовок страницы "N Configurations".
   * @returns Локатор заголовка.
   */
  get listTitle(): Locator {
    return this.page.locator('.top-bar-container__title');
  }

  /**
   * Находит поле поиска в открытом списке значений фильтра "Cal ID".
   * @returns Локатор поля поиска.
   */
  get calIdSearchInput(): Locator {
    return this.findFilterList(data.filters.calId).locator('app-simple-search-input input');
  }

  /**
   * Находит выпадающий список фильтра в панели фильтров.
   * @param filter Фильтр кейса.
   * @returns Локатор выпадающего списка.
   */
  findFilter(filter: ConfigFilter): Locator {
    return this.page.locator('.filters-bar app-dropdown').nth(filter.index);
  }

  /**
   * Находит подпись фильтра: название или выбранное значение.
   * @param filter Фильтр кейса.
   * @returns Локатор подписи.
   */
  findFilterLabel(filter: ConfigFilter): Locator {
    return this.findFilter(filter).locator('app-dropdown-match-filter .text');
  }

  /**
   * Находит открытый список значений фильтра.
   * @param filter Фильтр кейса.
   * @returns Локатор списка значений.
   */
  findFilterList(filter: ConfigFilter): Locator {
    return this.findFilter(filter).locator('app-dropdown-items-container.open');
  }

  /**
   * Находит значение в открытом списке фильтра по точному тексту.
   * @param filter Фильтр кейса.
   * @param value Текст значения.
   * @returns Локатор значения.
   */
  findFilterOption(filter: ConfigFilter, value: string): Locator {
    return this.findFilterList(filter)
      .locator('app-dropdown-item')
      .filter({ hasText: data.buildExactPattern(value) });
  }

  /**
   * Находит крестик сброса выбранного значения фильтра.
   * @param filter Фильтр кейса.
   * @returns Локатор крестика.
   */
  findFilterClearIcon(filter: ConfigFilter): Locator {
    return this.findFilter(filter).locator('app-dropdown-match-filter img.clear-icon');
  }

  /**
   * Ставит ожидание ответа списка конфигураций с заданными параметрами запроса.
   * @param matcher Проверка параметров запроса.
   * @param description Описание ожидаемого запроса для отчёта.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startListWait(matcher: QueryMatcher, description: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname.toLowerCase() === data.api.configs.toLowerCase() &&
          matcher(url.searchParams)
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа списка конфигураций [запрос=${description}]`, () => pending);
  }

  /**
   * Ставит ожидание первой порции списка, в запросе которой фильтр имеет заданное значение.
   * @param filter Фильтр кейса.
   * @param value Значение фильтра или null, если фильтр сброшен.
   * @returns Функция ожидания ответа.
   */
  startFirstPortionWait(filter: ConfigFilter, value: string | null): () => Promise<Response> {
    return this.startListWait(
      (params) => params.get('skip') === '0' && params.get(filter.param) === value,
      `${filter.param}=${value ?? ''}`,
    );
  }

  /**
   * Дожидается отрисовки первой порции списка из ответа стенда и подгружает прокруткой остальные
   * порции, пока число строк не дойдёт до числа в заголовке.
   * @param response Ответ стенда на первую порцию.
   * @returns Строки списка.
   */
  async loadAllRows(response: Response): Promise<ConfigRow[]> {
    const first = (await response.json()) as ConfigPortion;
    await test.step(`Дождаться отрисовки списка [всего=${first.countTotal}]`, async () => {
      await expect(this.listTitle).toHaveText(
        new RegExp(`^\\s*${first.countTotal} Configurations?\\s*$`),
        { timeout: data.slowResponseTimeoutMs },
      );
      const [firstRecord] = first.records;
      if (!firstRecord) return;
      await expect(this.configRows.first().locator('.name-cell-title')).toHaveText(
        data.buildExactPattern(firstRecord.name),
        { timeout: data.slowResponseTimeoutMs },
      );
      await expect(this.configRows).not.toHaveCount(0);
    });
    for (let page = 0; page < data.maxPages; page += 1) {
      const loaded = await this.configRows.count();
      if (loaded >= first.countTotal) break;
      if (!(await this.scrollToNextPortion(loaded))) break;
    }
    return this.readRows();
  }

  /**
   * Прокручивает список к последней строке, дожидается следующей порции и её отрисовки.
   * @param loaded Число уже отрисованных строк.
   * @returns Признак того, что порция не пустая.
   */
  async scrollToNextPortion(loaded: number): Promise<boolean> {
    const next = this.startListWait(
      (params) => Number(params.get('skip')) > 0,
      `skip>0 после ${loaded} строк`,
    );
    await test.step(`Прокрутить список к последней строке [строк=${loaded}]`, () =>
      this.configRows.last().scrollIntoViewIfNeeded());
    const portion = (await (await next()).json()) as ConfigPortion;
    if (portion.records.length === 0) return false;
    await test.step(`Дождаться подгрузки строк [больше=${loaded}]`, () =>
      expect
        .poll(() => this.configRows.count(), { timeout: data.slowResponseTimeoutMs })
        .toBeGreaterThan(loaded));
    return true;
  }

  /**
   * Читает все отрисованные строки списка "Configurations".
   * @returns Имя, Cal ID, тип и модуль каждой строки.
   */
  async readRows(): Promise<ConfigRow[]> {
    return test.step(`Прочитать строки списка [локатор=${this.configRows}]`, () =>
      this.configRows.evaluateAll((rows) =>
        rows.map((row) => {
          const [name = '', calIds = '', type = '', module = ''] = [
            '.name-cell-title',
            '.name-cell-cal-ids',
            '.type-cell',
            '.module-cell',
          ].map((selector) =>
            (row.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim(),
          );
          return {
            name,
            calIds: calIds
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean),
            type,
            module,
          };
        }),
      ));
  }

  /**
   * Собирает различающиеся значения в алфавитном порядке.
   * @param items Значения столбца строк списка.
   * @returns Отсортированные значения без повторов.
   */
  static collectDistinct(items: string[]): string[] {
    return [...new Set(items)].sort();
  }

  /**
   * Открывает список значений фильтра нажатием на фильтр.
   * @param filter Фильтр кейса.
   */
  async openFilter(filter: ConfigFilter): Promise<void> {
    await this.click(this.findFilter(filter).locator('app-dropdown-match-filter'));
    await this.waitFor(this.findFilterList(filter));
  }

  /**
   * Выбирает значение фильтра Module или Type и подгружает отфильтрованный список целиком.
   * @param filter Фильтр кейса.
   * @param value Значение фильтра.
   * @returns Строки отфильтрованного списка.
   */
  async selectFilterOption(filter: ConfigFilter, value: string): Promise<ConfigRow[]> {
    const listed = this.startFirstPortionWait(filter, value);
    await this.click(this.findFilterOption(filter, value));
    return this.loadAllRows(await listed());
  }

  /**
   * Выбирает Cal ID через поиск открытого фильтра, закрывает список значений нажатием на заголовок
   * страницы и подгружает отфильтрованный список целиком.
   * @param calId Значение Cal ID.
   * @returns Строки отфильтрованного списка.
   */
  async selectCalId(calId: string): Promise<ConfigRow[]> {
    const filter = data.filters.calId;
    await this.fill(this.calIdSearchInput, calId);
    const option = this.findFilterOption(filter, calId);
    await this.waitFor(option);
    const listed = this.startFirstPortionWait(filter, calId);
    await this.click(option);
    const response = await listed();
    await this.click(this.listTitle);
    await this.waitFor(this.findFilterList(filter), 'detached');
    return this.loadAllRows(response);
  }

  /**
   * Сбрасывает фильтр крестиком в выбранном значении и подгружает весь список.
   * @param filter Фильтр кейса.
   * @returns Строки списка без фильтра.
   */
  async clearFilter(filter: ConfigFilter): Promise<ConfigRow[]> {
    const listed = this.startFirstPortionWait(filter, null);
    await this.click(this.findFilterClearIcon(filter));
    return this.loadAllRows(await listed());
  }

  /**
   * Выполняет Preconditions: вход техником A, своя custom ECM-конфигурация с Cal ID кейса,
   * стартовая страница — "Configurations" со сброшенными фильтрами (новый контекст браузера).
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.createCustomConfig('ECM', 'custom', data.customConfigName);
    await this.openConfigurations();
    await this.waitFor(this.configRows.first());
  }

  /**
   * Cleanup кейса: сбрасывает фильтр "Cal ID" крестиком, если он применён на странице списка.
   */
  async clearCalIdFilter(): Promise<void> {
    if (!this.caseSessionReady) return;
    if (new URL(this.page.url()).pathname !== data.routes.configurations) return;
    const clearIcon = this.findFilterClearIcon(data.filters.calId);
    if ((await clearIcon.count()) === 0) return;
    const listed = this.startFirstPortionWait(data.filters.calId, null);
    await this.click(clearIcon);
    await listed();
    await this.checkText(
      this.findFilterLabel(data.filters.calId),
      data.buildExactPattern(data.filters.calId.label),
    );
  }

  /**
   * Cleanup кейса: удаляет конфигурацию с run-именем этого прогона и повтора.
   */
  async cleanUpFiltersCase(): Promise<void> {
    if (!this.caseSessionReady) return;
    const leftovers = (await this.readConfigs()).filter(
      (item) => item.name === data.customConfigName,
    );
    for (const config of leftovers) await this.deleteConfig(config.id);
  }

  /**
   * Сценарий AA-900627-001: фильтр Module = ECM и сброс, фильтр Type = Default и сброс, фильтр
   * Cal ID = F_SUPERDUTY_1112_67LCA; в списке каждый раз только подходящие конфигурации.
   * @param fixtures Стартовая страница "Configurations" и текст пункта 8.1.
   */
  static async checkConfigFilters({
    configurationFiltersPage: page,
    expectedResult,
  }: ConfigurationFiltersFixtures): Promise<void> {
    const { expected, filters, values, configs } = data;
    const own = data.customConfigName;
    const listNames = 'имена конфигураций списка';

    // Шаг 1: открыть фильтр "Module".
    await page.openFilter(filters.module);
    await page.checkVisibility(
      [
        page.findFilterList(filters.module),
        ...filters.module.options.map((value) => page.findFilterOption(filters.module, value)),
      ],
      expected.moduleOpened,
    );

    // Шаг 2: выбрать "ECM".
    const ecmRows = await page.selectFilterOption(filters.module, values.module);
    const ecmNames = ecmRows.map((row) => row.name);
    await page.checkText(
      page.findFilterLabel(filters.module),
      data.buildExactPattern(values.module),
      expected.moduleApplied,
    );
    await page.checkDeepEqual(
      ConfigurationFiltersPage.collectDistinct(ecmRows.map((row) => row.module)),
      [values.module],
      'модули строк списка',
      expected.moduleApplied,
    );
    await page.checkContains(ecmNames, own, listNames, expected.moduleApplied);
    await page.checkContains(ecmNames, configs.fordEngine, listNames, expected.moduleApplied);
    await page.checkEqual(
      ecmNames.includes(configs.fordTransmission),
      false,
      `${configs.fordTransmission} в списке`,
      expected.moduleApplied,
    );

    // Шаг 3: сбросить "Module" крестиком.
    const moduleClearedRows = await page.clearFilter(filters.module);
    const moduleClearedNames = moduleClearedRows.map((row) => row.name);
    await page.checkText(
      page.findFilterLabel(filters.module),
      data.buildExactPattern(filters.module.label),
      expected.moduleCleared,
    );
    await page.checkDeepEqual(
      ConfigurationFiltersPage.collectDistinct(moduleClearedRows.map((row) => row.module)),
      [values.module, values.otherModule],
      'модули строк списка',
      expected.moduleCleared,
    );
    for (const name of [own, configs.fordEngine, configs.fordTransmission]) {
      await page.checkContains(moduleClearedNames, name, listNames, expected.moduleCleared);
    }

    // Шаг 4: открыть фильтр "Type".
    await page.openFilter(filters.type);
    await page.checkVisibility(
      [
        page.findFilterList(filters.type),
        ...filters.type.options.map((value) => page.findFilterOption(filters.type, value)),
      ],
      expected.typeOpened,
    );

    // Шаг 5: выбрать "Default".
    const defaultRows = await page.selectFilterOption(filters.type, values.type);
    const defaultNames = defaultRows.map((row) => row.name);
    await page.checkText(
      page.findFilterLabel(filters.type),
      data.buildExactPattern(values.type),
      expected.typeApplied,
    );
    await page.checkDeepEqual(
      ConfigurationFiltersPage.collectDistinct(defaultRows.map((row) => row.type)),
      [values.type],
      'типы строк списка',
      expected.typeApplied,
    );
    await page.checkContains(defaultNames, configs.fordEngine, listNames, expected.typeApplied);
    await page.checkContains(
      defaultNames,
      configs.fordTransmission,
      listNames,
      expected.typeApplied,
    );
    await page.checkEqual(
      defaultNames.includes(own),
      false,
      `${own} в списке`,
      expected.typeApplied,
    );

    // Шаг 6: сбросить "Type" крестиком.
    const typeClearedRows = await page.clearFilter(filters.type);
    const typeClearedNames = typeClearedRows.map((row) => row.name);
    await page.checkText(
      page.findFilterLabel(filters.type),
      data.buildExactPattern(filters.type.label),
      expected.typeCleared,
    );
    await page.checkDeepEqual(
      ConfigurationFiltersPage.collectDistinct(typeClearedRows.map((row) => row.type)),
      ConfigurationFiltersPage.collectDistinct(filters.type.options),
      'типы строк списка',
      expected.typeCleared,
    );
    for (const name of [own, configs.fordEngine, configs.fordTransmission]) {
      await page.checkContains(typeClearedNames, name, listNames, expected.typeCleared);
    }

    // Шаг 7: открыть фильтр "Cal ID".
    await page.openFilter(filters.calId);
    await page.checkVisibility(
      [
        page.findFilterList(filters.calId),
        page.calIdSearchInput,
        page.findFilterList(filters.calId).locator('app-dropdown-item').first(),
      ],
      expected.calIdOpened,
    );

    // Шаг 8: выбрать "F_SUPERDUTY_1112_67LCA".
    const calIdRows = await page.selectCalId(values.calId);
    const calIdNames = calIdRows.map((row) => row.name);
    await page.checkDeepEqual(
      calIdRows.filter((row) => !row.calIds.includes(values.calId)).map((row) => row.name),
      [],
      `строки без Cal ID ${values.calId}`,
      expected.calIdApplied,
    );
    await page.checkContains(calIdNames, configs.realExtended, listNames, expected.calIdApplied);
    await page.checkContains(calIdNames, own, listNames, expectedResult);
  }
}
