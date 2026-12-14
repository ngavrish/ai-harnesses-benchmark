import { test, type Locator, type Response } from '@playwright/test';
import { CONFIGURATION_FILTER_PLACEHOLDER as data } from '../testdata/configurationFilterPlaceholder.w5.js';
import { EmployeesEmptyPlaceholderPage } from './EmployeesEmptyPlaceholderPage.w5-1.js';

type ConfigurationFilterPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationFilterPlaceholderFixtures.w5.js').test>[2]
>[0];

/** Фильтр списка конфигураций из данных кейса. */
type ConfigurationFilter = (typeof data.filters)[keyof typeof data.filters];

/**
 * Страница "Configurations" свежего техника для кейса AA-900628-001: фильтры "Module" и "Type"
 * без совпадений показывают плейсхолдер. Вход, регистрацию и подтверждение логина техника
 * наследует от EmployeesEmptyPlaceholderPage.
 */
export class ConfigurationFilterPlaceholderPage extends EmployeesEmptyPlaceholderPage {
  protected override readonly buildCaseEmail = data.buildTechnicianEmail;

  protected override technicianName = data.buildTechnicianName();

  /** Фильтры, значение которых выбрано тестом: Cleanup сбрасывает только их. */
  private readonly selectedFilters = new Set<ConfigurationFilter>();

  /**
   * Находит видимую ссылку "Configurations" бокового меню портала техника.
   * @returns Локатор пункта меню.
   */
  get configurationsMenuLink(): Locator {
    return this.page.locator(`a[href="${data.routes.configurations}"]:visible`).first();
  }

  /**
   * Находит дропдаун фильтра по его пункту: подпись фильтра заменяется выбранным значением.
   * @param filter Фильтр из данных кейса.
   * @returns Локатор дропдауна в панели фильтров.
   */
  getFilterDropdown(filter: ConfigurationFilter): Locator {
    return this.page.locator(
      `.filters-bar app-dropdown:has(app-dropdown-item[test-id$="_${filter.value}"])`,
    );
  }

  /**
   * Находит поле дропдауна фильтра (подпись или выбранное значение), открывающее список.
   * @param filter Фильтр из данных кейса.
   * @returns Локатор поля фильтра.
   */
  getFilterField(filter: ConfigurationFilter): Locator {
    return this.getFilterDropdown(filter).locator('app-dropdown-match-filter');
  }

  /**
   * Находит пункт значения фильтра в открытом дропдауне.
   * @param filter Фильтр из данных кейса.
   * @returns Локатор пункта.
   */
  getFilterOption(filter: ConfigurationFilter): Locator {
    return this.getFilterDropdown(filter).locator(`app-dropdown-item[test-id$="_${filter.value}"]`);
  }

  /**
   * Находит крестик сброса в выбранном значении фильтра.
   * @param filter Фильтр из данных кейса.
   * @returns Локатор крестика.
   */
  getFilterClearIcon(filter: ConfigurationFilter): Locator {
    return this.getFilterField(filter).locator('img.clear-icon');
  }

  /**
   * Находит заголовок плейсхолдера списка конфигураций.
   * @returns Локатор заголовка.
   */
  get configurationsPlaceholderTitle(): Locator {
    return this.page.locator('app-table-empty-placeholder h4');
  }

  /**
   * Находит текст плейсхолдера списка конфигураций.
   * @returns Локатор текста.
   */
  get configurationsPlaceholderMessage(): Locator {
    return this.page.locator('app-table-empty-placeholder .message');
  }

  /**
   * Находит строки списка конфигураций на экране.
   * @returns Локатор строк таблицы.
   */
  get configurationRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Дожидается отрисовки списка (строки или плейсхолдер) и считает строки на экране.
   * @returns Число видимых строк конфигураций.
   */
  async countRenderedConfigurations(): Promise<number> {
    await this.waitFor(
      this.configurationRows.or(this.page.locator('app-table-empty-placeholder')).first(),
    );
    return this.configurationRows.count();
  }

  /**
   * Ожидает ответ списка конфигураций с заданным значением фильтра (или без него).
   * @param filter Фильтр из данных кейса.
   * @param value Ожидаемое значение параметра запроса; null — фильтр сброшен.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackConfigurationList(filter: ConfigurationFilter, value: string | null): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          url.searchParams.get(filter.param) === value
        );
      },
      { timeout: data.pageLoadTimeoutMs },
    );
  }

  /**
   * Preconditions: свежий подтверждённый техник с меткой прогона авторизован, открыта страница
   * "Configurations", в фильтре "Module" выбрано "TCM".
   */
  override async prepareCase(): Promise<void> {
    await this.page.addLocatorHandler(this.gotItButton, (button) => button.click());
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.openCustomers();
    await this.openConfigurations();
    await this.openFilter(data.filters.module);
    await this.selectFilterValue(data.filters.module);
  }

  /** Открывает "Configurations" из бокового меню и дожидается списка конфигураций. */
  async openConfigurations(): Promise<void> {
    await this.waitForRenderedClickDelay(this.configurationsMenuLink);
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.configurations,
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.click(this.configurationsMenuLink);
    await this.waitForRoute(data.routes.configurations);
    await listed;
    await this.checkTitle(this.page, data.pageTitle);
  }

  /**
   * Открывает дропдаун фильтра и дожидается пункта значения кейса.
   * @param filter Фильтр из данных кейса.
   */
  async openFilter(filter: ConfigurationFilter): Promise<void> {
    await this.waitForRenderedClickDelay(this.getFilterField(filter));
    await this.click(this.getFilterField(filter));
    await this.waitFor(this.getFilterOption(filter));
  }

  /**
   * Выбирает значение кейса в открытом дропдауне фильтра и дожидается отфильтрованного списка.
   * @param filter Фильтр из данных кейса.
   */
  async selectFilterValue(filter: ConfigurationFilter): Promise<void> {
    const listed = this.trackConfigurationList(filter, filter.value);
    await this.click(this.getFilterOption(filter));
    this.selectedFilters.add(filter);
    await listed;
    await this.checkText(this.getFilterField(filter), filter.value);
  }

  /**
   * Cleanup: сбрасывает выбранные тестом фильтры крестиками ("Type", затем "Module") и удаляет
   * письма подтверждения логина техника.
   */
  override async cleanCase(): Promise<void> {
    try {
      for (const filter of [data.filters.type, data.filters.module]) {
        if (!this.selectedFilters.has(filter)) continue;
        await test.step(`Очистить фильтр крестиком [фильтр=${filter.name}, значение=${filter.value}]`, async () => {
          const listed = this.trackConfigurationList(filter, null);
          await this.click(this.getFilterClearIcon(filter));
          await listed;
          await this.checkText(this.getFilterField(filter), filter.name);
          this.selectedFilters.delete(filter);
        });
      }
    } finally {
      await super.cleanCase();
    }
  }

  /**
   * Сценарий AA-900628-001: Module = TCM и Type = Custom без совпадений показывают плейсхолдер
   * "No configurations to display".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNoMatchPlaceholder({
    configurationFilterPlaceholderPage: configurations,
    expectedResult,
  }: ConfigurationFilterPlaceholderFixtures): Promise<void> {
    // Шаг 1: открыть фильтр "Type".
    await configurations.openFilter(data.filters.type);
    // Шаг 2: выбрать "Custom".
    await configurations.selectFilterValue(data.filters.type);
    // Подготовка: у техника кейса нет custom-конфигураций TCM (иначе сбой Preconditions, а не кейса).
    const rows = await configurations.countRenderedConfigurations();
    if (rows !== data.noMatchesCount)
      throw new Error(
        `Preconditions: у техника кейса ${rows} custom-конфигураций TCM, ожидалось 0`,
      );
    // 2.1: заголовок плейсхолдера.
    await configurations.checkText(
      configurations.configurationsPlaceholderTitle,
      data.texts.placeholderTitle,
      data.expected.placeholderTitle,
    );
    // 2.2: текст плейсхолдера.
    await configurations.checkText(
      configurations.configurationsPlaceholderMessage,
      data.texts.placeholderMessage,
      expectedResult,
    );
  }
}
