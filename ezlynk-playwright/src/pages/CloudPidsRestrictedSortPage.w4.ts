import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_SORT as data,
  type ArchiveFile,
  type CaseLetter,
  type RestrictedSortColumn,
} from '../testdata/cloudPidsRestrictedSort.w4.js';
import { WebPageObject } from './WebPageObject.w4.js';

type CloudPidsRestrictedSortFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSortFixtures.w4.js').test>[2]
>[0];

/** Порция списка restricted-конфигураций из ответа стенда на запрос приложения. */
type RestrictedPortion = {
  countTotal?: number;
  countFiltered?: number | null;
  records: Array<{ version: number; name: string }>;
};

/** Строка таблицы: версия, имя и показанное "Modified at". */
type TableRow = { version: number; name: string; modifiedAt: string };

/** Направление сортировки по индикатору столбца. */
type SortDirection = 'asc' | 'desc' | 'none';

/** Состояние таблицы после нажатия заголовка. */
type SortState = {
  direction: SortDirection;
  rows: TableRow[];
  sortBy: string | null;
  sortDir: string | null;
  total: number;
};

const ROW_SELECTOR = 'app-table-body-row';
/** Строка конфигурации в обработке: приложение ставит ей класс "_raw-applying". */
const APPLYING_ROW_SELECTOR = 'app-table-body-row._raw-applying';

/**
 * Сравнение имён по алфавиту (словарный порядок): буквы и цифры без учёта регистра, знаки
 * препинания и пробелы не учитываются — "AA-901305-bmad.7z" и "AA-901305-bmad-w4.7z" сравниваются
 * как "AA901305bmad7z" и "AA901305bmadw47z". Имена, отличающиеся только знаками, равны.
 */
const NAME_COLLATOR = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });

const MODIFIED_AT_PATTERN =
  /^(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{2}),\s+(?<hour>\d{1,2}):(?<minute>\d{2})\s+(?<half>AM|PM)$/u;

/**
 * Переводит показанное "Modified at" вида "11/20/26, 1:35 AM" в метку времени.
 * @param text Текст ячейки.
 * @returns Метка времени в мс или NaN, если формат не распознан.
 */
function parseModifiedAt(text: string): number {
  const groups = MODIFIED_AT_PATTERN.exec(text.trim())?.groups;
  if (!groups) return Number.NaN;
  const hour = (Number(groups.hour) % 12) + (groups.half === 'PM' ? 12 : 0);
  return Date.UTC(
    2000 + Number(groups.year),
    Number(groups.month) - 1,
    Number(groups.day),
    hour,
    Number(groups.minute),
  );
}

/**
 * Сравнивает две строки таблицы по значению столбца по возрастанию.
 * @param column Столбец таблицы.
 * @param left Первая строка.
 * @param right Вторая строка.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareRows(column: RestrictedSortColumn, left: TableRow, right: TableRow): number {
  switch (column.sortBy) {
    case 'version':
      return left.version - right.version;
    case 'name':
      return NAME_COLLATOR.compare(left.name, right.name);
    case 'modifiedAt':
      return parseModifiedAt(left.modifiedAt) - parseModifiedAt(right.modifiedAt);
  }
}

/**
 * Формирует ключ строки: версия и имя.
 * @param row Строка таблицы.
 * @returns Ключ строки.
 */
function formatRowKey(row: { version: number; name: string }): string {
  return `${row.version}|${row.name}`;
}

/**
 * Находит соседние пары строк, нарушающие порядок в направлении индикатора.
 * @param column Столбец таблицы.
 * @param rows Строки в порядке таблицы.
 * @param direction Направление индикатора.
 * @returns Описания нарушений (пусто — порядок верный; равные соседи допустимы).
 */
function findOrderViolations(
  column: RestrictedSortColumn,
  rows: TableRow[],
  direction: SortDirection,
): string[] {
  const sign = direction === 'desc' ? -1 : 1;
  const violations: string[] = [];
  rows.forEach((row, index) => {
    const next = rows[index + 1];
    if (next && sign * compareRows(column, row, next) > 0)
      violations.push(`${index}: ${JSON.stringify(row)} > ${JSON.stringify(next)}`);
  });
  return violations;
}

/**
 * Находит строки, значение столбца которых не разобрано.
 * @param column Столбец таблицы.
 * @param rows Строки таблицы.
 * @returns Ключи строк с неразобранным значением.
 */
function findUnparsedRows(column: RestrictedSortColumn, rows: TableRow[]): string[] {
  return rows
    .filter(
      (row) =>
        !Number.isInteger(row.version) ||
        (column.sortBy === 'modifiedAt' && Number.isNaN(parseModifiedAt(row.modifiedAt))),
    )
    .map(formatRowKey);
}

/**
 * Возвращает противоположное направление сортировки.
 * @param direction Направление.
 * @returns Противоположное направление (none остаётся none).
 */
function getOppositeDirection(direction: SortDirection): SortDirection {
  if (direction === 'none') return 'none';
  return direction === 'asc' ? 'desc' : 'asc';
}

/**
 * Проверяет, что путь адреса совпадает с путём API (без учёта регистра).
 * @param url Адрес запроса.
 * @param path Путь API в нижнем регистре.
 * @returns true при совпадении.
 */
function isApiPath(url: string, path: string): boolean {
  return new URL(url).pathname.toLowerCase() === path;
}

/**
 * Читает число записей списка из ответа порции: при поиске — найденные, иначе — все.
 * @param body Ответ порции списка.
 * @returns Число записей или undefined, если в ответе его нет.
 */
function getPortionTotal(body: RestrictedPortion): number | undefined {
  if (typeof body.countFiltered === 'number') return body.countFiltered;
  return typeof body.countTotal === 'number' ? body.countTotal : undefined;
}

/**
 * Экранирует строку для регулярного выражения.
 * @param value Исходная строка.
 * @returns Строка с экранированными спецсимволами.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * сортировка конфигураций по "Version", "Name", "Modified at". Все данные читаются с экрана
 * и из ответов стенда на действия в UI.
 */
export class CloudPidsRestrictedSortPage extends WebPageObject {
  /** Состояние таблицы после первого нажатия на текущий столбец. */
  private firstClick: SortState | undefined;

  /** Метка набора конфигураций кейса: без метки — зафиксированный набор, иначе свой набор прогона. */
  private runTag: string | undefined;

  /** Имена конфигураций, созданных этим прогоном для своего набора (удаляются в Cleanup). */
  private readonly createdNames: string[] = [];

  /** Время стенда (заголовок Date) в ответе на создание последней конфигурации, мс. */
  private lastCreatedAt: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки таблицы конфигураций.
   * @returns Локатор строк.
   */
  get configurationRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит кнопку "Add configuration".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get configurationSearchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит модальное окно подтверждения удаления конфигурации.
   * @returns Локатор окна.
   */
  get removalModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит мастер restricted-конфигурации.
   * @returns Локатор мастера.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит второе окно мастера ("AVAILABLE TO", "PRIVATE COMMENTS").
   * @returns Локатор шага.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит заголовок сортируемого столбца.
   * @param name Название столбца.
   * @returns Локатор нажимаемой части заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page.locator('app-table-header-cell .cell.cursor-pointer').filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
    });
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param name Название столбца.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(name: string): Locator {
    return this.getHeaderCell(name).locator('.sort-triangle span.active-sorting');
  }

  /**
   * Находит строку таблицы по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  findConfigurationRow(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name', {
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(name)}\\s*$`, 'u'),
      }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню строки по названию.
   * @param name Название пункта.
   * @returns Локатор пункта.
   */
  getOpenMenuItem(name: RegExp): Locator {
    return this.page.locator('app-context-menu.open app-context-menu-item').filter({
      hasText: name,
    });
  }

  /**
   * Формирует абсолютный адрес стенда.
   * @param path Путь.
   * @returns Адрес.
   */
  formatUrl(path: string): string {
    return new URL(path, data.credentials.baseUrl).href;
  }

  /**
   * Ожидает ответ стенда на запрос приложения (путь без учёта регистра); слушатель
   * подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET'): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout: data.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается ответа стенда на запрос приложения и проверяет его успешность.
   * @param pending Ожидание ответа.
   * @param name Описание запроса для отчёта.
   * @returns Ответ стенда.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<Response> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
    return response;
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Имя конфигурации кейса в текущем наборе.
   * @param letter Буква конфигурации.
   * @returns Имя конфигурации.
   */
  getCaseName(letter: CaseLetter): string {
    return data.formatConfigurationName(letter, this.runTag);
  }

  /**
   * Отбирает конфигурации текущего набора кейса по точным именам.
   * @param records Строки таблицы.
   * @returns Конфигурации набора в исходном порядке.
   */
  selectCaseRows<T extends { name: string }>(records: T[]): T[] {
    const names = new Set(data.letters.map((letter) => this.getCaseName(letter)));
    return records.filter((record) => names.has(record.name));
  }

  /**
   * Определяет букву конфигурации текущего набора по имени.
   * @param name Имя конфигурации.
   * @returns Буква или имя, если это не конфигурация набора.
   */
  getCaseLetter(name: string): string {
    return data.letters.find((letter) => this.getCaseName(letter) === name) ?? name;
  }

  /** Входит администратором через форму и дожидается портала. */
  async logIn(): Promise<void> {
    const { email, password } = data.credentials;
    await this.page.context().clearCookies();
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(this.formatUrl(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await this.page.locator('input[name="email"]').waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${data.portalUrl.source}]`, () =>
      // После входа стенд иногда не доводит загрузку "/" до события load: ждём смены адреса.
      this.page.waitForURL(data.portalUrl, {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'commit',
      }));
  }

  /**
   * Открывает вкладку "RESTRICTED" и ждёт списка конфигураций и кнопки "Add configuration".
   * @param query Параметры адреса вкладки (например, сортировка), по умолчанию — без них.
   */
  async openRestrictedTab(query = ''): Promise<void> {
    const route = `${data.routes.restrictedTab}${query}`;
    const list = this.waitForApi(data.api.restricted);
    await test.step(`Открыть вкладку RESTRICTED [путь=${route}]`, async () => {
      await this.page.goto(this.formatUrl(route), {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
    await this.waitForOkResponse(list, 'GET список restricted-конфигураций');
    await this.waitFor(this.addConfigurationButton);
    await this.waitFor(this.configurationRows.first());
    await this.waitForClickDelay();
  }

  /**
   * Считает строки "в обработке" на вкладке RESTRICTED (первая порция по версии по убыванию:
   * применяемая конфигурация — самая свежая).
   * @returns Число строк в обработке.
   */
  async countApplyingRows(): Promise<number> {
    await this.openRestrictedTab('?sortBy=version&sortDir=desc');
    return test.step(`Прочитать число строк в обработке [селектор=${APPLYING_ROW_SELECTOR}]`, () =>
      this.page.locator(APPLYING_ROW_SELECTOR).count());
  }

  /**
   * Ждёт, пока на вкладке RESTRICTED не останется строк в обработке (блокировка общая).
   */
  async waitForProcessingFinished(): Promise<void> {
    await test.step(`Дождаться завершения обработки [таймаут_мс=${data.processingWaitMs}]`, () =>
      expect
        .poll(() => this.countApplyingRows(), {
          message: 'Restricted-конфигурации в обработке на экране',
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .toBe(0));
  }

  /**
   * Вводит текст в поле поиска и ждёт ответа на запрос списка, который отправляет приложение.
   * @param text Текст поиска (пустая строка — сбросить поиск).
   * @returns Число найденных конфигураций из ответа списка.
   */
  async fillConfigurationSearch(text: string): Promise<number> {
    const list = this.waitForApi(data.api.restricted);
    await this.fill(this.configurationSearchInput, text);
    const response = await this.waitForOkResponse(list, `GET поиск [${text}]`);
    const body = (await response.json()) as RestrictedPortion;
    // Неполная первая порция — это весь результат поиска.
    const take = Number(new URL(response.url()).searchParams.get('take'));
    if (body.records.length < take) return body.records.length;
    return getPortionTotal(body) ?? body.records.length;
  }

  /**
   * Находит строку конфигурации полем поиска.
   * @param name Имя конфигурации.
   * @returns Локатор строки (может отсутствовать, если конфигурации нет).
   */
  async findRowBySearch(name: string): Promise<Locator> {
    await this.fillConfigurationSearch(name);
    const row = this.findConfigurationRow(name);
    await row
      .first()
      .waitFor({ timeout: data.rowWaitMs })
      .catch(() => undefined);
    return row;
  }

  /**
   * Находит полем поиска все конфигурации кейса этого варианта и читает их строки с экрана.
   * @returns Строки найденных конфигураций.
   */
  async readCaseCandidates(): Promise<TableRow[]> {
    await this.openRestrictedTab();
    const found = await this.fillConfigurationSearch(data.formatNamePrefix());
    if (found > 0) {
      await this.waitFor(this.configurationRows.first());
      await this.loadAllRows(found);
    }
    const rows = found > 0 ? await this.readTableRows() : [];
    await this.fillConfigurationSearch('');
    return rows;
  }

  /**
   * Проверяет по строкам с экрана готовность текущего набора: три конфигурации, версии и
   * показанные "Modified at" попарно различны, порядок версий совпадает с порядком создания.
   * @param rows Строки таблицы.
   * @returns true, если набор готов.
   */
  isCaseSetReady(rows: TableRow[]): boolean {
    const records = this.selectCaseRows(rows);
    const minutes = new Set(records.map((record) => record.modifiedAt));
    const versions = new Set(records.map((record) => record.version));
    const versionOrder = [...records]
      .sort((left, right) => left.version - right.version)
      .map((record) => this.getCaseLetter(record.name));
    return (
      records.length === data.letters.length &&
      minutes.size === data.letters.length &&
      versions.size === data.letters.length &&
      versionOrder.join() === data.createOrder.join()
    );
  }

  /**
   * Ждёт, пока часы не перейдут в следующую минуту после создания предыдущей конфигурации
   * набора (в таблице "Modified at" показано до минуты и должно различаться).
   */
  async waitForNextMinute(): Promise<void> {
    const createdAt = this.lastCreatedAt;
    if (createdAt === undefined) return;
    const readyAt = Math.floor(createdAt / 60_000) * 60_000 + 60_000 + data.minuteMarginMs;
    await test.step(`Дождаться следующей минуты [после=${new Date(createdAt).toISOString()}]`, () =>
      expect
        .poll(() => Date.now() >= readyAt, {
          message: `Часы перешли в минуту после ${new Date(createdAt).toISOString()}`,
          timeout: data.minuteWaitMs,
          intervals: [1000],
        })
        .toBe(true));
  }

  /**
   * Создаёт конфигурацию мастером "Add configuration".
   * @param file Архив конфигурации.
   * @param name Имя конфигурации в поле NAME (по умолчанию — имя архива).
   * @returns Ответ стенда на создание.
   */
  async createConfiguration(file: ArchiveFile, name?: string): Promise<Response> {
    await this.click(this.addConfigurationButton);
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizard.locator('app-cloud-based-pids-file-upload input[type=file]').setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(
      this.wizard.locator(`app-single-file app-truncate-text-middle[title="${file.name}"]`),
    );
    if (name !== undefined)
      await this.fill(this.wizard.locator('input[formcontrolname=configurationName]'), name);
    await this.click(this.wizard.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit }));
    const response = await this.waitForOkResponse(created, `POST создание ${file.name}`);
    await this.waitFor(this.wizard, 'detached');
    return response;
  }

  /**
   * Создаёт набор конфигураций кейса (B, C, A), каждую в новой минуте.
   */
  async createCaseSet(): Promise<void> {
    for (const letter of data.createOrder) {
      await this.waitForNextMinute();
      await this.waitForProcessingFinished();
      await this.openRestrictedTab();
      const file = data.buildCaseArchive(letter, this.runTag);
      if (this.runTag) this.createdNames.push(file.name);
      const response = await this.createConfiguration(file);
      const serverDate = Date.parse(response.headers()['date'] ?? '');
      this.lastCreatedAt = Number.isNaN(serverDate) ? Date.now() : serverDate;
    }
    await this.waitForProcessingFinished();
  }

  /**
   * Готовит Test Data: три конфигурации кейса с попарно различными "Version", "Name"
   * и "Modified at", прочитанными с экрана. Готовый зафиксированный набор переиспользуется;
   * если его нет совсем — создаётся; если он неполон или испорчен, прогон не трогает его и
   * создаёт свой набор с меткой прогона, который удаляет в Cleanup.
   */
  async ensureCaseData(): Promise<void> {
    const candidates = await this.readCaseCandidates();
    if (this.isCaseSetReady(candidates)) return;
    if (this.selectCaseRows(candidates).length > 0) this.runTag = Date.now().toString(36);
    await this.createCaseSet();
    const ready = this.isCaseSetReady(await this.readCaseCandidates());
    await test.step(`Проверить данные кейса [конфигурации=${this.getCaseName('A')}, готово=${ready}]`, () => {
      if (!ready)
        throw new Error('Preconditions не выполнены: данные кейса не совпали с заданными');
    });
  }

  /**
   * Preconditions: вход администратором, Test Data кейса, стартовая страница — вкладка RESTRICTED.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.ensureCaseData();
    await this.openRestrictedTab();
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока таблица покажет первую порцию ответа на этот клик.
   * @param column Столбец таблицы.
   * @returns Общее число конфигураций из ответа списка.
   */
  async clickHeader(column: RestrictedSortColumn): Promise<number> {
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname.toLowerCase() === data.api.restricted &&
          url.searchParams.get('sortBy') === column.sortBy &&
          url.searchParams.get('skip') === '0' &&
          Number(url.searchParams.get('take')) > 0
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listRequest.catch(() => undefined);
    await this.click(this.getHeaderCell(column.name));
    return test.step(`Дождаться списка конфигураций [sortBy=${column.sortBy}]`, async () => {
      const response = await (await listRequest).response();
      if (!response?.ok()) throw new Error(`Список не загрузился: ${response?.status()}`);
      const body = (await response.json()) as RestrictedPortion;
      const keys = body.records.map(formatRowKey);
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll<HTMLElement>(selector)]
            .map(
              (row) =>
                `${(row.querySelector<HTMLElement>('.configuration-version')?.innerText ?? '').trim()}|${(row.querySelector<HTMLElement>('.configuration-name')?.innerText ?? '').trim()}`,
            )
            .join('\n') === expected.join('\n'),
        { selector: ROW_SELECTOR, expected: keys },
        { timeout: data.listTimeoutMs },
      );
      const total = getPortionTotal(body);
      if (total === undefined) throw new Error('В ответе списка нет числа записей');
      return total;
    });
  }

  /**
   * Подгружает прокруткой все записи списка (порции по 15). Общее число берётся из ответов
   * стенда на запросы порций, которые отправляет приложение (другой вариант мог удалить
   * конфигурации).
   * @param total Общее число конфигураций.
   * @returns Число конфигураций, до которого должна дойти подгрузка.
   */
  async loadAllRows(total: number): Promise<number> {
    let target = total;
    /**
     * Запоминает общее число из ответа на запрос порции списка.
     * @param response Ответ страницы.
     */
    const collectTotal = (response: Response) => {
      if (
        response.request().method() !== 'GET' ||
        !isApiPath(response.url(), data.api.restricted) ||
        !response.ok()
      )
        return;
      response.json().then(
        (body: RestrictedPortion) => {
          target = getPortionTotal(body) ?? target;
        },
        () => undefined,
      );
    };
    this.page.on('response', collectTotal);
    try {
      let stalled = 0;
      for (let scroll = 1; scroll <= data.maxScrolls; scroll++) {
        const count = await this.configurationRows.count();
        if (count >= target) return target;
        const loaded =
          await test.step(`Прокрутить список конфигураций [строк=${count}, всего=${target}]`, async () => {
            await this.configurationRows.last().scrollIntoViewIfNeeded();
            const viewport = this.page.viewportSize();
            if (!viewport) throw new Error('Нет размеров окна браузера');
            await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
            await this.page.mouse.wheel(0, data.scrollStepPx);
            return this.page
              .waitForFunction(
                ({ selector, rows }) => document.querySelectorAll(selector).length > rows,
                { selector: ROW_SELECTOR, rows: count },
                { timeout: data.scrollWaitMs },
              )
              .then(
                () => true,
                () => false,
              );
          });
        stalled = loaded ? 0 : stalled + 1;
        if (stalled >= data.scrollAttempts)
          throw new Error(`Список не подгружается: ${count} строк из ${target}`);
      }
      throw new Error(`Список не подгружен за ${data.maxScrolls} прокруток`);
    } finally {
      this.page.off('response', collectTotal);
    }
  }

  /**
   * Читает строки таблицы: версию, имя и показанное "Modified at".
   * @returns Строки в порядке таблицы.
   */
  readTableRows(): Promise<TableRow[]> {
    return test.step(`Прочитать строки таблицы [селектор=${ROW_SELECTOR}]`, () =>
      this.configurationRows.evaluateAll((rows) =>
        rows.map((row) => {
          const cells = row.querySelectorAll<HTMLElement>('app-table-body-cell');
          return {
            version: Number(
              (row.querySelector<HTMLElement>('.configuration-version')?.innerText ?? '').trim(),
            ),
            name: (row.querySelector<HTMLElement>('.configuration-name')?.innerText ?? '').trim(),
            modifiedAt: (cells[3]?.innerText ?? '').trim(),
          };
        }),
      ));
  }

  /**
   * Читает направление сортировки с индикатора заголовка столбца.
   * @param column Столбец таблицы.
   * @returns asc — стрелка вверх, desc — вниз, none — столбец не активен.
   */
  async readDirection(column: RestrictedSortColumn): Promise<SortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    const active = await test.step(`Прочитать индикатор сортировки [столбец=${column.name}]`, () =>
      indicator.count());
    if (active === 0) return 'none';
    const classes = await this.getAttribute(indicator.first(), 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Нажимает заголовок столбца, подгружает весь список и читает индикатор, строки и адрес.
   * @param column Столбец таблицы.
   * @returns Состояние таблицы.
   */
  async sortByColumn(column: RestrictedSortColumn): Promise<SortState> {
    const total = await this.loadAllRows(await this.clickHeader(column));
    const rows = await this.readTableRows();
    const params = new URL(this.page.url()).searchParams;
    return {
      direction: await this.readDirection(column),
      rows,
      sortBy: params.get('sortBy'),
      sortDir: params.get('sortDir'),
      total,
    };
  }

  /**
   * Первое нажатие (X.1): индикатор активен и совпадает с адресом, весь список подгружен,
   * все строки упорядочены по столбцу в направлении индикатора, конфигурации кейса — в
   * ожидаемом порядке.
   * @param column Столбец таблицы (шаг кейса).
   */
  async checkFirstClickOrder(column: RestrictedSortColumn): Promise<void> {
    const state = await this.sortByColumn(column);
    this.firstClick = state;
    const caseOrder = this.selectCaseRows(state.rows).map((row) => this.getCaseLetter(row.name));
    const expectedCaseOrder =
      state.direction === 'desc' ? [...column.caseOrderAsc].reverse() : [...column.caseOrderAsc];
    await this.checkDeepEqual(
      {
        indicatorActive: state.direction !== 'none',
        sortBy: state.sortBy,
        sortDir: state.sortDir,
        allRowsLoaded: state.rows.length >= state.total,
        unparsed: findUnparsedRows(column, state.rows),
        violations: findOrderViolations(column, state.rows, state.direction),
        caseOrder,
      },
      {
        indicatorActive: true,
        sortBy: column.sortBy,
        sortDir: state.direction,
        allRowsLoaded: true,
        unparsed: [],
        violations: [],
        caseOrder: expectedCaseOrder,
      },
      `${column.expectedFirst.slice(0, 3)} Порядок конфигураций по "${column.name}" (${state.direction}, строк ${state.rows.length})`,
      column.expectedFirst,
    );
  }

  /**
   * Повторное нажатие (X.2): направление индикатора и адреса противоположное, записи,
   * присутствующие в обоих списках, идут в обратном порядке.
   * @param column Столбец таблицы (шаг кейса).
   * @param expectedResult Пункт ожидаемого результата X.2.
   */
  async checkSecondClickOrder(column: RestrictedSortColumn, expectedResult: string): Promise<void> {
    const first = this.firstClick;
    if (!first) throw new Error('Нет состояния таблицы после первого нажатия');
    const state = await this.sortByColumn(column);
    const firstKeys = first.rows.map(formatRowKey);
    const secondKeys = state.rows.map(formatRowKey);
    const common = new Set(firstKeys.filter((key) => secondKeys.includes(key)));
    const opposite = getOppositeDirection(first.direction);
    await this.checkDeepEqual(
      {
        direction: state.direction,
        sortDir: state.sortDir,
        allRowsLoaded: state.rows.length >= state.total,
        caseRowsInBoth: this.selectCaseRows(first.rows).filter((row) =>
          common.has(formatRowKey(row)),
        ).length,
        reversed:
          secondKeys.filter((key) => common.has(key)).join('\n') ===
          firstKeys
            .filter((key) => common.has(key))
            .reverse()
            .join('\n'),
      },
      {
        direction: opposite,
        sortDir: opposite,
        allRowsLoaded: true,
        caseRowsInBoth: data.letters.length,
        reversed: true,
      },
      `${expectedResult.slice(0, 3)} Обратный порядок конфигураций по "${column.name}" (${state.direction}, общих строк ${common.size})`,
      expectedResult,
    );
  }

  /**
   * Удаляет свою конфигурацию через меню 3dot → "Delete" → "Delete". Пока применяется любая
   * конфигурация, стенд отвечает на удаление ошибкой: тогда ждёт окончания и повторяет.
   * @param name Имя конфигурации, созданной этим прогоном.
   */
  async deleteOwnConfiguration(name: string): Promise<void> {
    for (let attempt = 1; attempt <= data.deleteAttempts; attempt += 1) {
      await this.waitForProcessingFinished();
      const row = await this.findRowBySearch(name);
      if ((await row.count()) === 0) return;
      await this.click(row.first().locator('app-context-menu .dropdown-icon'));
      await this.click(this.getOpenMenuItem(data.texts.delete));
      await this.waitFor(this.removalModal.locator('.title'));
      const removal = this.waitForApi(data.api.restricted, 'DELETE');
      await this.click(
        this.removalModal.locator('app-button').filter({ hasText: data.texts.delete }),
      );
      const response = await test.step(`Дождаться удаления [имя=${name}, попытка=${attempt}]`, () =>
        removal);
      if (response.ok()) return;
    }
    throw new Error(`Конфигурация ${name} не удалена за ${data.deleteAttempts} попыток`);
  }

  /**
   * Cleanup: кейс данные не изменяет. Зафиксированный набор остаётся на стенде и
   * переиспользуется; свой набор прогона (если пришлось создать) удаляется через UI.
   */
  async cleanCase(): Promise<void> {
    await test.step(`Очистить состояние страницы [конфигурации=${data.formatNamePrefix()}]`, () => {
      this.firstClick = undefined;
    });
    for (const name of this.createdNames) await this.deleteOwnConfiguration(name);
  }

  /**
   * Сценарий AA-901300-001: по два нажатия на "Version", "Name" и "Modified at".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.2.
   */
  static async checkColumnSorting({
    cloudPidsRestrictedSortPage: page,
    expectedResult,
  }: CloudPidsRestrictedSortFixtures): Promise<void> {
    const { version, name, modifiedAt } = data.columns;
    // Шаг 1: "Version" — 1.1, 1.2.
    await page.checkFirstClickOrder(version);
    await page.checkSecondClickOrder(version, version.expectedSecond);
    // Шаг 2: "Name" — 2.1, 2.2.
    await page.checkFirstClickOrder(name);
    await page.checkSecondClickOrder(name, name.expectedSecond);
    // Шаг 3: "Modified at" — 3.1, 3.2.
    await page.checkFirstClickOrder(modifiedAt);
    await page.checkSecondClickOrder(modifiedAt, expectedResult);
  }
}
