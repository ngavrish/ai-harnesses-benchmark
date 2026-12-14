import { test, type Locator, type Response } from '@playwright/test';
import { CONFIGURATIONS_COUNTER as data } from '../testdata/configurationsCounter.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.js';

type ConfigurationsCounterFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationsCounterFixtures.js').test>[2]
>[0];

/** Порция списка конфигураций из ответа GET /api/ecuMapConfigs. */
type ConfigurationsPageBody = { countTotal: number; records: unknown[] };

/**
 * Страница "Configurations" техника A (AA-900623-001): заголовок "N Configurations" и строки таблицы,
 * догружаемые прокруткой.
 */
export class ConfigurationsCounterPage extends ConfigurationCreationPage {
  /** Количество строк конфигураций, записанное в Preconditions после прокрутки до конца. */
  recordedRowCount = 0;

  /**
   * Находит заголовок списка "N Configurations".
   * @returns Локатор заголовка.
   */
  get counterHeader(): Locator {
    return this.page.locator('app-sticky-container .top-bar-container__title');
  }

  /**
   * Находит загруженные строки таблицы конфигураций.
   * @returns Локатор строк таблицы.
   */
  get rows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку таблицы конфигураций по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.rows.filter({
      has: this.page.locator('.name-cell-title', { hasText: name }),
    });
  }

  /**
   * Подписывается на ответ GET списка конфигураций с заданным смещением.
   * @param skip Смещение порции списка.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackConfigurationsPage(skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.configurations &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Открывает "Configurations" из бокового меню (или перезагружает страницу) и ждёт первую порцию.
   * @param reload Перезагрузить уже открытую страницу вместо клика в меню.
   * @returns Первая порция списка.
   */
  async openConfigurations(reload: boolean): Promise<ConfigurationsPageBody> {
    const firstPage = this.trackConfigurationsPage(0);
    if (reload) {
      await test.step(`Открыть страницу повторно [путь=${data.routes.configurations}]`, async () => {
        await this.page.reload();
      });
    } else {
      await this.click(this.configurationsMenuLink);
    }
    await this.waitForListLoaded(data.api.configurations, firstPage);
    await this.checkTitle(this.page, data.pageTitle);
    return (await (await firstPage).json()) as ConfigurationsPageBody;
  }

  /**
   * Прокручивает таблицу до конца и считает строки.
   * @param firstPage Первая порция списка.
   * @returns Число строк и признак того, что общее число записей не менялось во время прокрутки.
   */
  async scrollToEnd(firstPage: ConfigurationsPageBody): Promise<{ rows: number; stable: boolean }> {
    return test.step(`Прокрутить таблицу конфигураций до конца [путь=${data.routes.configurations}]`, async () => {
      await this.rows.first().waitFor({ timeout: data.loadTimeoutMs });
      const totals = new Set([firstPage.countTotal]);
      let lastBatch = firstPage.records.length;
      let loaded = await this.rows.count();
      while (lastBatch === data.pageSize && loaded < Math.max(...totals)) {
        const nextPage = this.trackConfigurationsPage(loaded);
        await this.rows.last().scrollIntoViewIfNeeded();
        const body = (await (await nextPage).json()) as ConfigurationsPageBody;
        totals.add(body.countTotal);
        lastBatch = body.records.length;
        if (lastBatch > 0) await this.rows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.rows.count();
      }
      return { rows: loaded, stable: totals.size === 1 };
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, страница "Configurations" без фильтров, прокрутка таблицы
   * до конца и запись числа строк (с default-конфигурациями Test Data). Если параллельный прогон изменил
   * число конфигураций во время прокрутки, подсчёт повторяется после перезагрузки страницы.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackLoginCustomers();
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    for (let attempt = 0; attempt < data.countAttempts; attempt++) {
      const firstPage = await this.openConfigurations(attempt > 0);
      const result = await this.scrollToEnd(firstPage);
      this.recordedRowCount = result.rows;
      if (result.stable) break;
    }
    for (const name of data.defaultConfigurations) {
      await this.waitFor(this.findRow(name));
    }
    await test.step(`Запомнить количество строк конфигураций [строк=${this.recordedRowCount}]`, async () => {
      await this.waitFor(this.counterHeader);
    });
  }

  /**
   * Сценарий AA-900623-001: число в заголовке "N Configurations" равно количеству строк, записанному
   * перед шагом 1 (1.1).
   * @param fixtures Страница "Configurations" техника A с записанным числом строк и текст пункта 1.1.
   */
  static async checkConfigurationsCounter({
    configurationsCounterPage: page,
    expectedResult,
  }: ConfigurationsCounterFixtures): Promise<void> {
    // Шаг 1: сравнить число в заголовке с записанным количеством строк.
    // 1.1: число в заголовке "N Configurations" равно записанному количеству строк.
    await page.checkText(
      page.counterHeader,
      data.buildHeaderPattern(page.recordedRowCount),
      expectedResult,
    );
  }
}
