import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  GLOBAL_SEARCH_ALL_MATCHES as data,
  type MatchType,
  type RecordedMatch,
} from '../testdata/globalSearchAllMatches.w6.js';
import { isRunName } from '../testdata/runData.w5.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w6-1.js';

type GlobalSearchAllMatchesFixtures = Parameters<
  Parameters<typeof import('../testdata/globalSearchAllMatchesFixtures.w6.js').test>[2]
>[0];

/** Список раздела, с экрана которого записываются имена перед шагом 1. */
type ListSection = {
  /** Название раздела для отчёта. */
  label: string;
  /** Путь страницы раздела. */
  route: string;
  /** Путь (или шаблон пути) запроса порции списка, который отправляет само приложение. */
  api: string | RegExp;
  /** Строки списка (все, включая папки): по ним считается догрузка порций. */
  rows: Locator;
  /** Читает имена записей из загруженных строк. */
  readNames: () => Promise<string[]>;
  /** Решает по уже прочитанным именам, догружать ли следующую порцию. */
  hasMoreToLoad?: (names: string[]) => boolean;
};

/**
 * Глобальный поиск в верхней панели портала техника A (AA-901000-001). Preconditions: вход, своя Custom
 * ECM-конфигурация "AAT-REAL Custom ECM …" визардом "Add configuration" (на стенде её нет), запись имён с
 * "AAT-REAL" с экрана разделов ECU Profiles (PUBLIC/DRAFT папки Cal ID), Configurations, Auto Lynk QUEUE и
 * Customers (стартовая страница). Cleanup: очистка поля поиска, крестик и удаление своей конфигурации по id.
 */
export class GlobalSearchAllMatchesPage extends ConfigurationCreationPage {
  /** Время появления текущего шага визарда "Add configuration" по performance.now() браузера. */
  private configStepShownAt = 0;
  /** Имя своей Custom ECM-конфигурации кейса. */
  readonly customConfigName: string;
  /** Идентификатор созданной конфигурации из ответа на "Create" (для Cleanup). */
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
   * Находит переключатель шага "1. Select type and module" по суффиксу test-id.
   * @param suffix Суффикс test-id ("type-custom", "module-ecm").
   * @returns Локатор метки переключателя.
   */
  getConfigRadio(suffix: string): Locator {
    return this.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"] label`);
  }

  /**
   * Находит строку Cal ID кейса на шаге "4. Link Cal IDs".
   * @returns Локатор строки Cal ID.
   */
  get configCalIdItem(): Locator {
    return this.wizardStep.locator('.data-list-item').filter({
      has: this.page.locator('.calid-name-column', {
        hasText: data.buildExactPattern(data.configWizard.calId),
      }),
    });
  }

  /**
   * Возвращает записи, записанные перед шагом 1 (для названий шагов и проверки).
   * @returns Копия набора записей.
   */
  listRecorded(): RecordedMatch[] {
    return [...this.recorded];
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.toLowerCase() === path.toLowerCase(),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться ответа стенда [путь=${path}]`, () => pending);
  }

  /**
   * Запоминает момент появления шага визарда по часам браузера.
   */
  async recordConfigStepShown(): Promise<void> {
    this.configStepShownAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается задержки app-button после появления шага: более раннее нажатие стенд отбрасывает.
   */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: this.configStepShownAt, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      ));
  }

  /**
   * Нажимает "Next" шага визарда после задержки и дожидается следующего шага.
   * @param nextTitle Заголовок следующего шага.
   */
  async submitConfigStep(nextTitle: RegExp): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.getFooterButton('_next'));
    await this.checkText(this.wizardTitle, nextTitle);
    await this.recordConfigStepShown();
  }

  /**
   * Сохраняет sample_config.csv по ссылке "Sample file" шага загрузки. Временный файл загрузки — без
   * расширения, а поле принимает только .csv, поэтому файл передаётся буфером с исходным именем.
   * @returns Файл для поля загрузки: имя, тип и содержимое.
   */
  async saveSampleFile(): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
    const { sampleFileName } = data.configWizard;
    const pending = this.page.waitForEvent('download', { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    await this.click(this.wizardStep.locator('.sample-config-link'));
    const download = await test.step(`Дождаться файла [имя=${sampleFileName}]`, () => pending);
    await this.checkEqual(
      download.suggestedFilename(),
      sampleFileName,
      'имя файла примера конфигурации',
    );
    const buffer = await readFile(await download.path());
    return { name: sampleFileName, mimeType: 'text/csv', buffer };
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию визардом "Add configuration": тип и модуль →
   * sample_config.csv → имя → Cal ID → "Next" → "Create"; id берётся из ответа на "Create".
   */
  async createCustomConfig(): Promise<void> {
    const { titles, buttons } = data.configWizard;
    const listed = this.startAppResponseWait('GET', data.api.configurations);
    await this.openRoute(data.routes.configurations);
    await listed();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.getConfigRadio('type-custom'));
    await this.recordConfigStepShown();
    await this.click(this.getConfigRadio('type-custom'));
    await this.click(this.getConfigRadio('module-ecm'));
    await this.submitConfigStep(titles.upload);
    const file = await this.saveSampleFile();
    const validated = this.startAppResponseWait('POST', data.api.validateConfigFile);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles(file));
    await this.checkEqual((await validated()).ok(), true, 'файл конфигурации принят стендом');
    await this.waitFor(this.wizardStep.locator('app-file-uploader app-single-file'));
    await this.submitConfigStep(titles.name);
    await this.fill(
      this.wizardStep.locator('input[formcontrolname="name"]'),
      this.customConfigName,
    );
    await this.submitConfigStep(titles.calIds);
    await this.click(this.configCalIdItem);
    await this.waitFor(this.configCalIdItem.locator('.calid-icon-column img[src*="blue-tick"]'));
    await this.submitConfigStep(titles.comments);
    await this.submitConfigStep(titles.notes);
    const created = this.startAppResponseWait('POST', data.api.configurations);
    await this.waitForClickDelay();
    await this.click(
      this.wizardStep
        .locator('app-modal-footer app-button')
        .filter({ hasText: data.buildExactPattern(buttons.create) }),
    );
    const response = await created();
    await this.checkEqual(response.ok(), true, 'своя Custom ECM-конфигурация создана');
    const id = ((await response.json()) as { id: number }).id;
    this.customConfigId = id;
    const infoPath = data.routes.buildConfigInfo(id);
    await test.step(`Дождаться страницы конфигурации [путь=${infoPath}]`, () =>
      this.page.waitForURL((url) => url.pathname === infoPath, {
        timeout: data.slowResponseTimeoutMs,
      }));
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации, созданной этим прогоном.
   */
  async deleteOwnConfigById(id: number): Promise<void> {
    const deleteText = data.buildExactPattern(data.configWizard.buttons.delete);
    const loaded = this.startAppResponseWait('GET', data.api.buildConfig(id));
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.page.locator('app-context-menu-item').filter({ hasText: deleteText }));
    const deleted = this.startAppResponseWait('DELETE', data.api.buildConfig(id));
    await this.click(
      this.page.locator('app-delete-modal app-button').filter({ hasText: deleteText }),
    );
    await this.checkEqual((await deleted()).ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Проверяет, что ответ — первая порция списка раздела, которую запросило приложение.
   * @param response Ответ страницы.
   * @param api Путь или шаблон пути запроса списка.
   * @returns true для GET-ответа первой порции списка.
   */
  static isFirstPortion(response: Response, api: string | RegExp): boolean {
    if (response.request().method() !== 'GET') return false;
    const url = new URL(response.url());
    const path = url.pathname.toLowerCase();
    const isList = typeof api === 'string' ? path === api.toLowerCase() : api.test(path);
    return isList && Number(url.searchParams.get('skip') ?? '0') === 0;
  }

  /**
   * Догружает следующую порцию ленивого списка прокруткой колёсиком над последней строкой, как пользователь.
   * @param rows Строки списка.
   * @param shown Сколько строк уже показано.
   * @returns true, если строк стало больше.
   */
  async loadNextPortion(rows: Locator, shown: number): Promise<boolean> {
    for (let attempt = 1; attempt <= data.scrollAttempts; attempt += 1) {
      await test.step(`Прокрутить список до следующей порции [локатор=${rows}, строк=${shown}, попытка=${attempt}]`, async () => {
        const last = rows.last();
        await last.scrollIntoViewIfNeeded();
        await last.hover();
        await this.page.mouse.wheel(0, data.wheelPx);
      });
      const grown = await expect(rows)
        .not.toHaveCount(shown, { timeout: data.portionTimeoutMs })
        .then(
          () => true,
          () => false,
        );
      if (grown) return true;
    }
    return false;
  }

  /**
   * Открывает раздел, дожидается первой порции списка и догружает порции прокруткой, пока показаны не все
   * записи и раздел просит продолжать; затем читает имена с экрана.
   * @param section Список раздела.
   * @returns Имена записей, показанных на экране.
   */
  async loadListSection(section: ListSection): Promise<string[]> {
    const { label, route, api, rows, readNames, hasMoreToLoad } = section;
    const first = this.page.waitForResponse(
      (response) => GlobalSearchAllMatchesPage.isFirstPortion(response, api),
      { timeout: data.slowResponseTimeoutMs },
    );
    first.catch(() => undefined);
    await this.openRoute(route);
    const response = await test.step(`Дождаться первой порции списка [раздел=${label}]`, () =>
      first);
    if (!response.ok()) throw new Error(`${label}: HTTP ${response.status()}`);
    const body = (await response.json()) as { countTotal?: unknown };
    const total = Number(body.countTotal ?? 0);
    await this.waitFor(this.visibleSpinner, 'hidden');
    if (total === 0) return [];
    await this.waitFor(rows.first());
    for (let portion = 1; portion < data.maxPortions; portion += 1) {
      const shown = await rows.count();
      if (shown >= total) break;
      if (hasMoreToLoad && !hasMoreToLoad(await readNames())) break;
      if (!(await this.loadNextPortion(rows, shown))) break;
    }
    return test.step(`Прочитать имена записей раздела [раздел=${label}, локатор=${rows}]`, () =>
      readNames());
  }

  /**
   * Читает имена из атрибута title (полное имя при обрезке) или текста элементов.
   * @param locator Элементы с именами.
   * @returns Имена.
   */
  static async readTitledNames(locator: Locator): Promise<string[]> {
    return locator.evaluateAll((elements) =>
      elements.map((element) => {
        const text = (element as HTMLElement).innerText.split('\n')[0] ?? '';
        return element.getAttribute('title') || text;
      }),
    );
  }

  /**
   * Читает значения (VIN / Agent SN) строк QUEUE, в тексте которых есть поисковый запрос.
   * @param rows Строки списка QUEUE.
   * @returns Значения строк с запросом.
   */
  static async readQueueValues(rows: Locator): Promise<string[]> {
    const values = await rows.evaluateAll((elements) =>
      elements.map((element) => {
        const value = element.querySelector('.item-value') as HTMLElement | null;
        return { text: (element as HTMLElement).innerText, value: value?.innerText ?? '' };
      }),
    );
    return values.filter((row) => row.text.includes(data.query)).map((row) => row.value);
  }

  /**
   * Отбирает имена с поисковым запросом; копии других параллельных прогонов (чужая метка в конце имени)
   * не входят, свои (метка текущего прогона) входят.
   * @param type Группа записей.
   * @param names Имена с экрана раздела.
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
   * Читает с экрана имена ECU-профилей вкладки папки Cal ID, отсортированной по имени по убыванию:
   * догружает порции, пока за папками идут подряд строки с "AAT-REAL".
   * @param tab Вкладка "PUBLIC" или "DRAFT".
   * @returns Имена профилей вкладки, показанные на экране.
   */
  async readTabProfileNames(tab: 'public' | 'draft'): Promise<string[]> {
    const query = data.query.toLowerCase();
    const links = this.page.locator(data.lists.profileNameLinks);
    return this.loadListSection({
      label: `ECU Profiles ${tab.toUpperCase()}`,
      route: data.buildProfilesRoute(tab),
      api: data.api.profilesList,
      rows: this.page.locator(data.lists.profileRows),
      /**
       * Читает имена профилей из ссылок строк.
       * @returns Имена профилей.
       */
      readNames: () => GlobalSearchAllMatchesPage.readTitledNames(links),
      /**
       * Решает, догружать ли порцию: пока профилей нет (только папки) или последний — "AAT-REAL …".
       * @param names Имена уже показанных профилей.
       * @returns true, если нужна следующая порция.
       */
      hasMoreToLoad: (names) =>
        names.length === 0 || (names[names.length - 1] ?? '').toLowerCase().includes(query),
    });
  }

  /**
   * Читает с экрана имена конфигураций раздела "Configurations".
   * @returns Имена конфигураций.
   */
  async readConfigurationNames(): Promise<string[]> {
    const rows = this.page.locator(data.lists.configurationRows);
    const names = rows.locator('.name-cell-title');
    return this.loadListSection({
      label: 'Configurations',
      route: data.routes.configurations,
      api: data.api.configurations,
      rows,
      /**
       * Читает имена конфигураций из ячеек имени.
       * @returns Имена конфигураций.
       */
      readNames: () => GlobalSearchAllMatchesPage.readTitledNames(names),
    });
  }

  /**
   * Читает с экрана значения (VIN / Agent SN) строк вкладки "QUEUE" раздела "Auto Lynk" с поисковым запросом.
   * @returns Значения строк с запросом.
   */
  async readQueueNames(): Promise<string[]> {
    const rows = this.page.locator(data.lists.queueRows);
    return this.loadListSection({
      label: 'Auto Lynk QUEUE',
      route: data.routes.autoLynkQueue,
      api: data.api.autoLynkQueue,
      rows,
      /**
       * Читает значения строк QUEUE, в тексте которых есть поисковый запрос.
       * @returns Значения строк.
       */
      readNames: () => GlobalSearchAllMatchesPage.readQueueValues(rows),
    });
  }

  /**
   * Открывает стартовую страницу "Customers" и читает с экрана имена кастомеров (первая ячейка строки).
   * @returns Имена кастомеров.
   */
  async readCustomerNames(): Promise<string[]> {
    const rows = this.page.locator(data.lists.customerRows);
    const cells = rows.locator('app-table-body-cell:first-child');
    return this.loadListSection({
      label: 'Customers',
      route: data.routes.customers,
      api: data.api.customers,
      rows,
      /**
       * Читает имена кастомеров из первой ячейки строк.
       * @returns Имена кастомеров.
       */
      readNames: () => GlobalSearchAllMatchesPage.readTitledNames(cells),
    });
  }

  /**
   * Записывает перед шагом 1 имена с "AAT-REAL" с экрана разделов: ECU-профили вкладок PUBLIC и DRAFT папки
   * Cal ID, конфигурации, записи Auto Lynk QUEUE и кастомеры (последней открывается стартовая "Customers").
   */
  async recordMatches(): Promise<void> {
    const profileNames: string[] = [];
    for (const tab of ['public', 'draft'] as const)
      profileNames.push(...(await this.readTabProfileNames(tab)));
    const configNames = await this.readConfigurationNames();
    const queueNames = await this.readQueueNames();
    const customerNames = await this.readCustomerNames();
    this.recorded = [
      ...this.selectRecordable('Customer', customerNames),
      ...this.selectRecordable('ECU Profile', profileNames),
      ...this.selectRecordable('Configuration', configNames),
      ...this.selectRecordable('In Auto Lynk Queue', queueNames),
    ];
    await test.step(`Запомнить записи с запросом [запрос=${data.query}, записей=${this.recorded.length}, имена=${this.recorded.map((match) => data.formatMatchKey(match)).join('; ')}]`, async () => {
      const own = this.recorded.filter((match) => match.name === this.customConfigName);
      if (own.length !== 1)
        throw new Error(`Preconditions: своя конфигурация "${this.customConfigName}" не записана`);
      if (!this.recorded.some((match) => match.type === 'ECU Profile'))
        throw new Error('Preconditions: с экрана ECU Profiles не записано ни одного профиля');
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, своя Custom ECM-конфигурация "AAT-REAL Custom ECM …",
   * запись имён с "AAT-REAL" перед шагом 1 и стартовая страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(data.api.customers);
    await this.logIn();
    await this.waitForListLoaded(data.api.customers, customers);
    await this.createCustomConfig();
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
   * Cleanup: удаляет свою Custom ECM-конфигурацию кейса (только имя с меткой прогона) по id через UI.
   */
  async deleteCustomConfig(): Promise<void> {
    const id = this.customConfigId;
    if (id === undefined || !isRunName(this.customConfigName)) return;
    await this.deleteOwnConfigById(id);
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
