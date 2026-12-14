import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_SORT as data,
  type ArchiveFile,
  type RestrictedSortColumn,
} from '../testdata/cloudPidsRestrictedSort.js';
import { WebPageObject } from './WebPageObject.js';

type CloudPidsRestrictedSortFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSortFixtures.js').test>[2]
>[0];

/** Подсказка поля поиска конфигураций по имени или версии. */
const SEARCH_PLACEHOLDER = 'Search by configuration name or version';

/** Запись списка restricted-конфигураций (API). */
type RestrictedRecord = {
  id: number;
  name: string;
  version: number;
  modifiedAt: string;
  inProcessing?: boolean | null;
};

/** Ответ списка restricted-конфигураций. */
type RestrictedList = { countTotal?: number; records: RestrictedRecord[] };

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

/** Ответ браузерного запроса к API стенда. */
type BrowserResponse = { status: number; body: string };

const ROW_SELECTOR = 'app-table-body-row';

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
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * сортировка конфигураций по "Version", "Name", "Modified at".
 */
export class CloudPidsRestrictedSortPage extends WebPageObject {
  /** Состояние таблицы после первого нажатия на текущий столбец. */
  private firstClick: SortState | undefined;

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
   * Формирует абсолютный адрес стенда.
   * @param path Путь.
   * @returns Адрес.
   */
  formatUrl(path: string): string {
    return new URL(path, data.credentials.baseUrl).href;
  }

  /**
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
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
   * Дожидается ответа API и проверяет его успешность.
   * @param pending Ожидание ответа.
   * @param name Описание запроса для отчёта.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<void> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает все restricted-конфигурации стенда через API.
   * @returns Записи списка.
   */
  readRecords(): Promise<RestrictedRecord[]> {
    const path = `${data.api.restricted}?sortBy=version&sortDir=asc&skip=0&take=1000`;
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(this.formatUrl(path));
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as RestrictedList).records;
    });
  }

  /**
   * Отбирает конфигурации кейса по точным именам с меткой варианта.
   * @param records Записи или строки таблицы.
   * @returns Записи конфигураций кейса в исходном порядке.
   */
  selectCaseRows<T extends { name: string }>(records: T[]): T[] {
    const names = new Set(data.letters.map((letter) => data.formatConfigurationName(letter)));
    return records.filter((record) => names.has(record.name));
  }

  /**
   * Определяет букву конфигурации кейса по имени.
   * @param name Имя конфигурации.
   * @returns Буква или имя, если это не конфигурация кейса.
   */
  getCaseLetter(name: string): string {
    return data.letters.find((letter) => data.formatConfigurationName(letter) === name) ?? name;
  }

  /**
   * Отправляет запрос к API стенда из браузера (с сессией и заголовками приложения).
   * @param method HTTP-метод.
   * @param path Путь API.
   * @param body Тело запроса JSON.
   * @returns Статус и текст ответа.
   */
  sendBrowserRequest(method: string, path: string, body?: unknown): Promise<BrowserResponse> {
    return test.step(`Отправить запрос API [метод=${method}, путь=${path}]`, () =>
      this.page.evaluate(
        async (request) => {
          const response = await fetch(request.path, {
            method: request.method,
            headers: { 'content-type': 'application/json' },
            body: request.body === undefined ? undefined : JSON.stringify(request.body),
          });
          return { status: response.status, body: await response.text() };
        },
        { method, path, body },
      ));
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

  /** Открывает вкладку "RESTRICTED" и ждёт списка конфигураций и кнопки "Add configuration". */
  async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(data.api.restricted);
    await test.step(`Открыть вкладку RESTRICTED [путь=${data.routes.restrictedTab}]`, async () => {
      await this.page.goto(this.formatUrl(data.routes.restrictedTab), {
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
   * Ждёт, пока на стенде не останется restricted-конфигураций в обработке (блокировка общая).
   */
  async waitForProcessingFinished(): Promise<void> {
    await test.step(`Дождаться завершения обработки [таймаут_мс=${data.processingWaitMs}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readRecords())
              .filter((record) => record.inProcessing === true)
              .map((record) => record.name),
          {
            message: 'Restricted-конфигурации в обработке',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /**
   * Проверяет готовность Test Data: три конфигурации кейса, версии и минуты "Modified at"
   * попарно различны, порядок версий совпадает с порядком создания.
   * @returns true, если данные кейса готовы.
   */
  async isCaseDataReady(): Promise<boolean> {
    const records = this.selectCaseRows(await this.readRecords());
    const minutes = new Set(records.map((record) => record.modifiedAt.slice(0, 16)));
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
   * Удаляет restricted-конфигурации через UI: 3dot строки → "Delete" → "Delete" в окне подтверждения.
   * @param ids Идентификаторы конфигураций.
   */
  async deleteConfigurations(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    const wanted = new Set(ids);
    const names = (await this.readRecords())
      .filter((record) => wanted.has(record.id))
      .map((record) => record.name);
    for (const name of names) await this.deleteConfigurationRow(name);
  }

  /**
   * Удаляет одну строку конфигурации с заданным именем через UI, найдя строку поиском по имени.
   * @param name Точное имя конфигурации.
   */
  async deleteConfigurationRow(name: string): Promise<void> {
    const row = this.configurationRows
      .filter({
        has: this.page.locator('.configuration-name', {
          hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\s*$`, 'u'),
        }),
      })
      .first();
    // Таблица на прокрутку порции не догружает: строка находится поиском по имени, как у пользователя.
    const listed = this.waitForApi(data.api.restricted);
    await this.fill(
      this.page.locator(`app-table-filter-search input[placeholder="${SEARCH_PLACEHOLDER}"]`),
      name,
    );
    await this.waitForOkResponse(listed, `GET поиск ${name}`);
    await row.waitFor({ timeout: data.pageLoadTimeoutMs }).catch(() => undefined);
    if ((await row.count()) === 0) return;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: /^\s*Delete\s*$/u }),
    );
    const removal = this.waitForApi(data.api.restricted, 'DELETE');
    await this.click(
      this.page.locator('app-confirm-modal app-button').filter({ hasText: /^\s*Delete\s*$/u }),
    );
    await this.waitForOkResponse(removal, `DELETE ${name}`);
    await this.waitFor(this.page.locator('app-confirm-modal'), 'detached');
  }

  /**
   * Ждёт, пока часы не перейдут в следующую минуту после самого позднего "Modified at"
   * конфигураций кейса (в таблице значения показаны до минуты и должны различаться).
   */
  async waitForNextMinute(): Promise<void> {
    const latest = this.selectCaseRows(await this.readRecords())
      .map((record) => record.modifiedAt)
      .sort()
      .at(-1);
    if (!latest) return;
    // modifiedAt стенда — UTC без суффикса зоны.
    const readyAt = Date.parse(`${latest.slice(0, 16)}:00Z`) + 60_000 + data.minuteMarginMs;
    await test.step(`Дождаться следующей минуты [после=${latest.slice(0, 16)}]`, () =>
      expect
        .poll(() => Date.now() >= readyAt, {
          message: `Часы перешли в минуту после ${latest}`,
          timeout: data.minuteWaitMs,
          intervals: [1000],
        })
        .toBe(true));
  }

  /**
   * Создаёт конфигурацию кейса мастером "Add configuration".
   * @param file Архив конфигурации.
   * @param name Имя конфигурации в поле NAME (по умолчанию — имя архива).
   */
  async createConfiguration(file: ArchiveFile, name?: string): Promise<void> {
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
    await this.waitForOkResponse(created, `POST создание ${file.name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Готовит Test Data: три конфигурации кейса с попарно различными "Version", "Name"
   * и "Modified at". Готовые данные прошлых прогонов переиспользуются; иначе остатки удаляются
   * и конфигурации создаются заново (B, C, A), каждая в новой минуте.
   */
  async ensureCaseData(): Promise<void> {
    if (await this.isCaseDataReady()) return;
    await this.waitForProcessingFinished();
    await this.deleteConfigurations(
      this.selectCaseRows(await this.readRecords()).map((record) => record.id),
    );
    for (const letter of data.createOrder) {
      await this.waitForNextMinute();
      await this.waitForProcessingFinished();
      await this.openRestrictedTab();
      await this.createConfiguration(data.buildCaseArchive(letter));
    }
    await this.waitForProcessingFinished();
    const ready = await this.isCaseDataReady();
    await test.step(`Проверить данные кейса [конфигурации=${data.formatNamePrefix()}, готово=${ready}]`, () => {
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
      const body = (await response.json()) as RestrictedList;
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
      return body.countTotal ?? (await this.readRecords()).length;
    });
  }

  /**
   * Подгружает прокруткой все записи списка (порции по 15).
   * @param total Общее число конфигураций.
   * @returns Число конфигураций, до которого должна дойти подгрузка.
   */
  async loadAllRows(total: number): Promise<number> {
    let target = total;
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
      // Другой вариант мог удалить конфигурации: общее число перечитывается.
      if (!loaded) target = (await this.readRecords()).length;
      if (stalled >= data.scrollAttempts)
        throw new Error(`Список не подгружается: ${count} строк из ${target}`);
    }
    throw new Error(`Список не подгружен за ${data.maxScrolls} прокруток`);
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
   * Cleanup: кейс данные не изменяет. Конфигурации кейса — его зафиксированные Test Data,
   * они остаются на стенде и переиспользуются; сбрасывается только состояние страницы.
   */
  async cleanCase(): Promise<void> {
    await test.step(`Очистить состояние страницы [конфигурации=${data.formatNamePrefix()}]`, () => {
      this.firstClick = undefined;
    });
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
