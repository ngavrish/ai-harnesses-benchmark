import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  GLOBAL_SEARCH_ALL_MATCHES as data,
  type MatchType,
  type RecordedMatch,
} from '../testdata/globalSearchAllMatches.js';
import { isRunName } from '../testdata/runData.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.w6.js';

type GlobalSearchAllMatchesFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchAllMatchesFixtures.js').test>[2]
>[0];

/** Запись списка раздела: поля, из которых берётся отображаемое имя. */
type ListRecord = Record<string, unknown>;

/**
 * Глобальный поиск в верхней панели портала техника A (AA-901000-001). Preconditions: вход, своя Custom
 * ECM-конфигурация "AAT-REAL Custom ECM …" (на стенде её нет), стартовая "Customers" и запись имён с
 * "AAT-REAL" из разделов Customers, ECU Profiles (PUBLIC/DRAFT папки Cal ID), Configurations и Auto Lynk
 * QUEUE. Cleanup: очистка поля поиска, крестик и удаление своей конфигурации.
 */
export class GlobalSearchAllMatchesPage extends ConfigurationCreationPage {
  /** Визард "Add configuration" и удаление конфигурации на той же странице техника A. */
  private readonly configCreator: SwitchCustomConfigPage;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной конфигурации (для Cleanup). */
  private customConfigId: number | undefined;
  /** Записи с поисковым запросом, записанные перед шагом 1. */
  private recorded: RecordedMatch[] = [];
  /** Общее число результатов поиска по ответу первой страницы. */
  private resultsTotal = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста; входит в имя своей конфигурации.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.configCreator = new SwitchCustomConfigPage(page, attempt);
    this.customConfigName = data.buildCustomConfigName(attempt);
  }

  /**
   * Находит блок глобального поиска в верхней панели.
   * @returns Локатор блока.
   */
  get searchGroup(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search .search-group');
  }

  /**
   * Находит иконку поиска (клик по центру контейнера поле не раскрывает).
   * @returns Локатор иконки.
   */
  get searchIcon(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search .container-icon img');
  }

  /**
   * Находит поле ввода поискового запроса.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search input.search-text-box');
  }

  /**
   * Находит крестик закрытия поля поиска.
   * @returns Локатор крестика.
   */
  get closeSearchIcon(): Locator {
    return this.page.locator('.main-navbar-right-item.global-search img.close-search-icon');
  }

  /**
   * Находит загруженные строки результатов поиска.
   * @returns Локатор строк.
   */
  get resultRows(): Locator {
    return this.page.locator('app-global-search-list app-table-body-row');
  }

  /**
   * Возвращает записи, записанные перед шагом 1 (для названий шагов и проверки).
   * @returns Копия набора записей.
   */
  listRecorded(): RecordedMatch[] {
    return [...this.recorded];
  }

  /**
   * Читает список раздела в сессии техника A (тот же запрос, что делает страница раздела, без постраничности).
   * @param path Путь API списка.
   * @param query Параметры запроса.
   * @returns Тело ответа.
   */
  async readList(path: string, query: string): Promise<Record<string, unknown>> {
    return test.step(`Прочитать список раздела [путь=${path}, параметры=${query}]`, async () => {
      const response = await this.page.request.get(
        new URL(`${path}?${query}`, data.readEnv('WEB_BASE_URL')).href,
        { timeout: data.listTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as Record<string, unknown>;
    });
  }

  /**
   * Отбирает имена с поисковым запросом; копии других параллельных прогонов (чужая метка в конце имени)
   * не входят, свои (метка текущего прогона) входят.
   * @param type Группа записей.
   * @param names Имена из списка раздела.
   * @returns Записи для набора кейса.
   */
  selectRecordable(type: MatchType, names: string[]): RecordedMatch[] {
    const query = data.query.toLowerCase();
    return names
      .map((name) => name.trim())
      .filter((name) => name.toLowerCase().includes(query))
      .filter((name) => isRunName(name) || !data.foreignRunNamePattern.test(name))
      .map((name) => ({ type, name }));
  }

  /**
   * Извлекает отображаемое имя кастомера из записи списка "Customers".
   * @param record Запись списка.
   * @returns Имя кастомера (или email, если имени нет).
   */
  extractCustomerName(record: ListRecord): string {
    const full = [record.firstName, record.lastName].filter((part) => typeof part === 'string');
    const name = record.name ?? record.fullName ?? (full.length ? full.join(' ') : record.email);
    return typeof name === 'string' ? name : '';
  }

  /**
   * Читает имена ECU-профилей уровня папки Cal ID на вкладке постранично (строки страницы — папки и профили;
   * один большой запрос под нагрузкой стенда не укладывается в таймаут).
   * @param tab Вкладка "PUBLIC" или "DRAFT".
   * @returns Имена профилей вкладки.
   */
  async readTabProfileNames(tab: 'public' | 'draft'): Promise<string[]> {
    const names: string[] = [];
    let skip = 0;
    let total = Infinity;
    while (skip < total) {
      const body = await this.readList(
        data.buildProfilesListPath(tab),
        data.buildProfilesQuery(skip),
      );
      const profiles = (body.profiles as ListRecord[] | undefined) ?? [];
      const folders = (body.folders as ListRecord[] | undefined) ?? [];
      names.push(...profiles.map((profile) => String(profile.name ?? '')));
      total = Number(body.countTotal ?? 0);
      if (profiles.length + folders.length === 0) break;
      skip += profiles.length + folders.length;
    }
    return names;
  }

  /**
   * Записывает перед шагом 1 имена с "AAT-REAL": кастомеры, ECU-профили вкладок PUBLIC и DRAFT папки
   * Cal ID, конфигурации и записи Auto Lynk QUEUE.
   */
  async recordMatches(): Promise<void> {
    const customers = await this.readList(data.api.customers, data.api.customersQuery);
    const customerRecords = (customers.records as ListRecord[] | undefined) ?? [];
    const profileNames: string[] = [];
    for (const tab of ['public', 'draft'] as const)
      profileNames.push(...(await this.readTabProfileNames(tab)));
    const configs = await this.readList(data.api.configurations, data.api.configurationsQuery);
    const configRecords = (configs.records as ListRecord[] | undefined) ?? [];
    const queue = await this.readList(data.api.autoLynkQueue, data.api.autoLynkQueueQuery);
    const queueNames = ((queue.records as ListRecord[] | undefined) ?? [])
      .filter((item) => JSON.stringify([item.value, item.notes]).includes(data.query))
      .map((item) => String(item.value ?? ''));
    this.recorded = [
      ...this.selectRecordable(
        'Customer',
        customerRecords.map((record) => this.extractCustomerName(record)),
      ),
      ...this.selectRecordable('ECU Profile', profileNames),
      ...this.selectRecordable(
        'Configuration',
        configRecords.map((config) => String(config.name ?? '')),
      ),
      ...this.selectRecordable('In Auto Lynk Queue', queueNames),
    ];
    await test.step(`Запомнить записи с запросом [запрос=${data.query}, записей=${this.recorded.length}, имена=${this.recorded.map((match) => data.formatMatchKey(match)).join('; ')}]`, async () => {
      const own = this.recorded.filter((match) => match.name === this.customConfigName);
      if (own.length !== 1)
        throw new Error(`Preconditions: своя конфигурация "${this.customConfigName}" не записана`);
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация "AAT-REAL Custom ECM …",
   * стартовая страница "Customers" и запись имён с "AAT-REAL" перед шагом 1.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.configCreator.createCustomConfig('ECM', 'custom', this.customConfigName);
    this.customConfigId = this.configCreator.getConfigId('ECM');
    const startPage = this.trackListResponse(data.api.customers);
    await this.openRoute(data.routes.customers);
    await this.waitForListLoaded(data.api.customers, startPage);
    await this.recordMatches();
    await this.waitFor(this.searchIcon);
  }

  /**
   * Шаг 1: нажимает иконку поиска в верхней панели и дожидается раскрытого поля.
   */
  async openSearch(): Promise<void> {
    await this.click(this.searchIcon);
    await this.checkClass(this.searchGroup, /\bfocused\b/, data.steps.searchOpened);
  }

  /**
   * Подписывается на ответ глобального поиска по запросу кейса с заданным смещением.
   * @param skip Смещение страницы результатов.
   * @returns Ожидание ответа; подписка создаётся сразу.
   */
  trackSearchPage(skip: number): Promise<Response> {
    return this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.globalSearch &&
          url.searchParams.get('query') === data.query &&
          Number(url.searchParams.get('skip') ?? '0') === skip
        );
      },
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Шаг 2: вводит запрос (поиск запускается вводом) и догружает все результаты прокруткой.
   */
  async fillQuery(): Promise<void> {
    const firstPage = this.trackSearchPage(0);
    await this.fill(this.searchInput, data.query);
    const response = await test.step(`Дождаться результатов поиска [запрос=${data.query}]`, () =>
      firstPage);
    if (!response.ok()) throw new Error(`GET ${data.api.globalSearch}: HTTP ${response.status()}`);
    this.resultsTotal = ((await response.json()) as { countTotal: number }).countTotal;
    await this.loadAllResults();
  }

  /**
   * Догружает результаты порциями: наведение на последнюю строку запрашивает следующую страницу.
   */
  async loadAllResults(): Promise<void> {
    await test.step(`Прокрутить результаты поиска до конца [всего=${this.resultsTotal}]`, async () => {
      if (this.resultsTotal === 0) return;
      await this.resultRows.first().waitFor({ timeout: data.loadTimeoutMs });
      let loaded = await this.resultRows.count();
      while (loaded < this.resultsTotal) {
        const nextPage = this.trackSearchPage(loaded);
        await this.resultRows.last().scrollIntoViewIfNeeded();
        await this.resultRows.last().hover();
        await nextPage;
        await this.resultRows.nth(loaded).waitFor({ timeout: data.loadTimeoutMs });
        loaded = await this.resultRows.count();
      }
    });
  }

  /**
   * Читает строки результатов: тип из первой ячейки и имя-ссылку.
   * @returns Ключи "<тип>: <имя>" всех загруженных строк.
   */
  async readResultKeys(): Promise<string[]> {
    return test.step(`Прочитать строки результатов поиска [локатор=${this.resultRows}]`, async () => {
      const rows = await this.resultRows.evaluateAll((elements) =>
        elements.map((element) => ({
          type: (element.querySelector('app-table-body-cell .main-info') as HTMLElement | null)
            ?.innerText,
          name: (element.querySelector('a.main-link') as HTMLElement | null)?.innerText,
        })),
      );
      return rows.map((row) =>
        data.formatMatchKey({ type: (row.type ?? '').trim(), name: row.name ?? '' }),
      );
    });
  }

  /**
   * Cleanup: очищает поле поиска и закрывает его крестиком (поле раскрывается иконкой, если свёрнуто).
   */
  async closeSearch(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const groupClass = (await this.searchGroup.getAttribute('class').catch(() => null)) ?? '';
    if (!/\bfocused\b/.test(groupClass)) await this.click(this.searchIcon);
    await this.fill(this.searchInput, '');
    await this.click(this.closeSearchIcon);
    await this.waitFor(
      this.page.locator('.main-navbar-right-item.global-search .search-group.focused'),
      'detached',
    );
  }

  /**
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона).
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.configCreator.deleteConfig(id);
    this.customConfigId = undefined;
  }

  /**
   * Сценарий AA-901000-001: иконка поиска (шаг 1), запрос "AAT-REAL" (шаг 2) — в результатах отображаются
   * все записи, записанные перед шагом 1 (2.1).
   * @param fixtures Подготовленная страница кейса и текст пункта 2.1.
   */
  static async checkAllMatchesShown({
    globalSearchAllMatchesPage: search,
    expectedResult,
  }: GlobalSearchAllMatchesFixtures): Promise<void> {
    // Шаг 1: нажать иконку поиска в верхней панели.
    await search.openSearch();
    // Шаг 2: ввести запрос "AAT-REAL".
    await search.fillQuery();
    const found = new Set(await search.readResultKeys());
    const expectedKeys = search
      .listRecorded()
      .map((match) => data.formatMatchKey(match))
      .sort();
    const shownKeys = expectedKeys.filter((key) => found.has(key));
    // 2.1: каждая записанная запись есть среди результатов.
    await search.checkDeepEqual(shownKeys, expectedKeys, data.expected, expectedResult);
  }
}
