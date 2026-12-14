import {
  expect,
  test,
  type Download,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD as data,
  type ArchiveFile,
  type BulkDownloadCaseIndex,
} from '../testdata/cloudPidsRestrictedBulkDownload.js';
import { WebPageObject } from './WebPageObject.js';

type CloudPidsRestrictedBulkDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedBulkDownloadFixtures.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций. */
type RestrictedRecord = { id: number; name: string; inProcessing?: boolean };

/** Ответ списка restricted-конфигураций. */
type RestrictedList = { countTotal: number; records: RestrictedRecord[] };

/** Запись центрального каталога zip-архива: имя и несжатый размер. */
export type ArchiveEntry = { name: string; size: number };

/** Отметки строк кейса и состояние счётчика и иконок панели фильтров. */
type FiltersBarState = {
  firstChecked: boolean;
  secondChecked: boolean;
  unselectedChecked: boolean;
  counterText: string;
  counterDisabled: boolean;
  downloadDisabled: boolean;
  deleteDisabled: boolean;
};

/** Результат нажатия иконки скачивания. */
type DownloadResult = { status: number; ids: number[] | null; download: Download | null };

/** Сигнатура конца центрального каталога zip (EOCD). */
const ZIP_EOCD_SIGNATURE = 0x06054b50;

/** Сигнатура записи центрального каталога zip. */
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;

/** Размер записи EOCD без комментария, байт. */
const ZIP_EOCD_SIZE = 22;

/** Размер фиксированной части записи центрального каталога, байт. */
const ZIP_CENTRAL_HEADER_SIZE = 46;

/** Наибольшая длина комментария архива, байт. */
const ZIP_MAX_COMMENT = 0xffff;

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
 * Разбирает центральный каталог zip-архива (без распаковки содержимого).
 * @param archive Содержимое zip-архива.
 * @returns Записи архива: имя и несжатый размер.
 */
export function parseZipEntries(archive: Buffer): ArchiveEntry[] {
  if (archive.length < ZIP_EOCD_SIZE)
    throw new Error(`Скачанный файл не является zip-архивом: ${archive.length} байт`);
  const lowest = Math.max(0, archive.length - ZIP_EOCD_SIZE - ZIP_MAX_COMMENT);
  let eocd = -1;
  for (let offset = archive.length - ZIP_EOCD_SIZE; offset >= lowest; offset--) {
    if (archive.readUInt32LE(offset) === ZIP_EOCD_SIGNATURE) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('Скачанный файл не является zip-архивом: нет записи EOCD');
  const count = archive.readUInt16LE(eocd + 10);
  let offset = archive.readUInt32LE(eocd + 16);
  const entries: ArchiveEntry[] = [];
  for (let index = 0; index < count; index++) {
    if (
      offset + ZIP_CENTRAL_HEADER_SIZE > eocd ||
      archive.readUInt32LE(offset) !== ZIP_CENTRAL_SIGNATURE
    )
      throw new Error(`Повреждён центральный каталог zip: запись ${index}, смещение ${offset}`);
    const size = archive.readUInt32LE(offset + 24);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const nameStart = offset + ZIP_CENTRAL_HEADER_SIZE;
    entries.push({ name: archive.toString('utf8', nameStart, nameStart + nameLength), size });
    offset = nameStart + nameLength + extraLength + commentLength;
  }
  return entries;
}

/**
 * Проверяет, что среди классов элемента есть класс неактивного состояния.
 * @param classes Значение атрибута class.
 * @returns true, если есть класс с суффиксом "_disabled".
 */
function hasDisabledClass(classes: string | null): boolean {
  return (classes ?? '').split(/\s+/u).some((name) => name.endsWith(data.disabledClassSuffix));
}

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps" в сессии администратора:
 * отметка строк, массовое скачивание выбранных конфигураций архивом.
 */
export class CloudPidsRestrictedBulkDownloadPage extends WebPageObject {
  /** Конфигурации кейса по номеру (идентификаторы из API). */
  private readonly caseIds = new Map<BulkDownloadCaseIndex, number>();

  /** Скачивания этого теста — их удаляет Cleanup. */
  private readonly downloads: Download[] = [];

  /** Нажата ли иконка скачивания (после неё открывается окно "REQUEST COMPLETE"). */
  private downloadClicked = false;

  /** Состояние строк и панели фильтров до шага 1. */
  private selectionBefore: FiltersBarState | null = null;

  /**
   * Связывает страницу с браузерной страницей и адресом стенда.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
  ) {
    super();
  }

  /**
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит мастер "Add configuration".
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
   * Находит строки таблицы конфигураций.
   * @returns Локатор строк.
   */
  get configurationRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит панель фильтров со счётчиком выбранных строк и иконками действий.
   * @returns Локатор панели.
   */
  get filtersBar(): Locator {
    return this.page.locator('.filters-bar__buttons-wrapper');
  }

  /**
   * Находит счётчик "Selected: N" панели фильтров.
   * @returns Локатор счётчика.
   */
  get selectedCounter(): Locator {
    return this.filtersBar.locator('.filters-bar__counter');
  }

  /**
   * Находит иконку скачивания (первая иконка панели фильтров).
   * @returns Локатор иконки.
   */
  get downloadIcon(): Locator {
    return this.filtersBar.locator('.filters-bar__button').nth(0);
  }

  /**
   * Находит иконку удаления (вторая иконка панели фильтров).
   * @returns Локатор иконки.
   */
  get deleteIcon(): Locator {
    return this.filtersBar.locator('.filters-bar__button').nth(1);
  }

  /**
   * Находит кнопку OK окна "REQUEST COMPLETE".
   * @returns Локатор кнопки.
   */
  get infoModalOkButton(): Locator {
    return this.page
      .locator('app-info-modal')
      .filter({ hasText: data.texts.requestComplete })
      .locator('app-button')
      .filter({ hasText: data.texts.ok });
  }

  /**
   * Находит строку таблицы по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getConfigurationRow(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Находит кликабельную метку чекбокса строки.
   * @param index Номер конфигурации кейса.
   * @returns Локатор метки чекбокса.
   */
  getRowCheckboxLabel(index: BulkDownloadCaseIndex): Locator {
    return this.getConfigurationRow(data.formatConfigurationName(index)).locator(
      'app-check-box.configuration-checkbox label',
    );
  }

  /**
   * Находит поле чекбокса строки (состояние отметки).
   * @param index Номер конфигурации кейса.
   * @returns Локатор input чекбокса.
   */
  getRowCheckboxInput(index: BulkDownloadCaseIndex): Locator {
    return this.getConfigurationRow(data.formatConfigurationName(index)).locator(
      'app-check-box.configuration-checkbox input[type=checkbox]',
    );
  }

  /**
   * Возвращает идентификатор конфигурации кейса.
   * @param index Номер конфигурации.
   * @returns Идентификатор из API.
   */
  getCaseId(index: BulkDownloadCaseIndex): number {
    const id = this.caseIds.get(index);
    if (id === undefined) throw new Error(`Нет конфигурации кейса №${index}`);
    return id;
  }

  /**
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @param timeout Тайм-аут ожидания.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET', timeout = data.pageLoadTimeoutMs): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout },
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

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Читает все restricted-конфигурации стенда одним запросом в сессии администратора.
   * @returns Записи списка.
   */
  readRecords(): Promise<RestrictedRecord[]> {
    return test.step(`Прочитать список конфигураций [api=${data.api.restricted}]`, async () => {
      const first = await this.readList(1);
      const list = await this.readList(Math.max(first.countTotal, 1));
      return list.records;
    });
  }

  /**
   * Читает порцию списка restricted-конфигураций.
   * @param take Сколько записей запросить.
   * @returns Ответ списка.
   */
  async readList(take: number): Promise<RestrictedList> {
    const url = new URL(data.getListPath(take), this.baseUrl).href;
    const response = await this.page.request.get(url);
    if (!response.ok()) throw new Error(`GET список restricted: HTTP ${response.status()}`);
    return (await response.json()) as RestrictedList;
  }

  /**
   * Ждёт, пока конфигурации кейса не выйдут из обработки.
   */
  async waitForProcessingFinished(): Promise<void> {
    const names = data.indexes.map((index) => data.formatConfigurationName(index));
    await test.step(`Дождаться завершения обработки [конфигураций=${names.length}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readRecords())
              .filter((record) => names.includes(record.name) && record.inProcessing === true)
              .map((record) => record.name),
          {
            message: 'Restricted-конфигурации кейса в обработке',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /**
   * Ждёт, пока на стенде не останется restricted-конфигураций в обработке: стенд обрабатывает
   * один архив за раз и на создание во время чужой обработки отвечает 405 archive_processing_in_progress.
   */
  async waitForStandIdle(): Promise<void> {
    await test.step(`Дождаться свободной обработки архивов [таймаут_мс=${data.processingWaitMs}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readRecords())
              .filter((record) => record.inProcessing === true)
              .map((record) => record.name),
          {
            message: 'Restricted-конфигурации стенда в обработке',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /**
   * Входит администратором через форму и дожидается портала.
   */
  async logIn(): Promise<void> {
    const { email, password } = data.admin;
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${data.portalUrl.source}]`, () =>
      this.page.waitForURL(data.portalUrl, { timeout: data.pageLoadTimeoutMs }));
  }

  /** Открывает вкладку "RESTRICTED" и ждёт таблицы и кнопки "Add configuration". */
  async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(data.api.restricted);
    await this.goto(this.page, new URL(data.routes.restrictedTab, this.baseUrl).href);
    await this.waitForOkResponse(list, 'GET список restricted-конфигураций');
    await this.waitFor(this.addConfigurationButton);
    await this.waitFor(this.configurationRows.first());
    await this.waitForClickDelay();
  }

  /**
   * Создаёт конфигурацию кейса мастером "Add configuration" (название — имя архива).
   * @param file Архив конфигурации.
   */
  async createConfiguration(file: ArchiveFile): Promise<void> {
    await this.waitForStandIdle();
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.wizard.locator('app-modal-wizard-step').first());
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.wizard.locator('app-cloud-based-pids-file-upload input[type=file]').setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(
      this.wizard.locator(
        `app-cloud-based-pids-file-upload app-single-file app-truncate-text-middle[title="${file.name}"]`,
      ),
    );
    await this.click(this.wizard.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    const created = this.waitForApi(data.api.restricted, 'POST');
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit }));
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Готовит Test Data: три конфигурации кейса (недостающие создаются, готовые переиспользуются)
   * и запоминает их идентификаторы.
   */
  async ensureCaseConfigurations(): Promise<void> {
    const existing = new Set((await this.readRecords()).map((record) => record.name));
    for (const index of data.indexes)
      if (!existing.has(data.formatConfigurationName(index)))
        await this.createConfiguration(data.buildArchiveFile(index));
    await this.waitForProcessingFinished();
    const records = await this.readRecords();
    for (const index of data.indexes) {
      const record = records.find((item) => item.name === data.formatConfigurationName(index));
      if (!record) throw new Error(`Preconditions не выполнены: нет конфигурации кейса №${index}`);
      this.caseIds.set(index, record.id);
    }
    if (records.length < data.indexes.length)
      throw new Error(`Preconditions не выполнены: конфигураций меньше ${data.indexes.length}`);
  }

  /**
   * Подгружает прокруткой порции таблицы, пока в ней не появятся строки всех конфигураций кейса.
   */
  async loadCaseRows(): Promise<void> {
    const names = data.indexes.map((index) => data.formatConfigurationName(index));
    await test.step(`Дождаться строк конфигураций кейса [строк=${names.length}]`, () =>
      expect(async () => {
        const missing: string[] = [];
        for (const name of names)
          if ((await this.getConfigurationRow(name).count()) === 0) missing.push(name);
        if (missing.length === 0) return;
        await this.configurationRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, 2000);
        throw new Error(`В таблице ещё нет строк: ${missing.join(', ')}`);
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Preconditions: вход администратором, конфигурации кейса, стартовая страница — вкладка
   * "RESTRICTED" со строками конфигураций кейса.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    await this.ensureCaseConfigurations();
    await this.openRestrictedTab();
    await this.loadCaseRows();
  }

  /**
   * Читает отметку чекбокса строки конфигурации.
   * @param index Номер конфигурации.
   * @returns true, если чекбокс отмечен.
   */
  readRowChecked(index: BulkDownloadCaseIndex): Promise<boolean> {
    return this.performAction(
      `Прочитать отметку чекбокса [конфигурация=${data.formatConfigurationName(index)}]`,
      () => this.getRowCheckboxInput(index).isChecked(),
    );
  }

  /**
   * Читает отметки строк кейса, текст счётчика и неактивность счётчика и иконок панели фильтров.
   * @returns Состояние строк и панели фильтров.
   */
  async readFiltersBarState(): Promise<FiltersBarState> {
    const [first, second] = data.selectedIndexes;
    if (first === undefined || second === undefined)
      throw new Error('В данных кейса нет двух выбираемых конфигураций');
    const counterText = await this.performAction(
      `Прочитать текст счётчика [ожидается=${data.selectedCounterText}]`,
      async () => (await this.selectedCounter.innerText()).trim(),
    );
    return {
      firstChecked: await this.readRowChecked(first),
      secondChecked: await this.readRowChecked(second),
      unselectedChecked: await this.readRowChecked(data.unselectedIndex),
      counterText,
      counterDisabled: hasDisabledClass(await this.getAttribute(this.selectedCounter, 'class')),
      downloadDisabled: hasDisabledClass(await this.getAttribute(this.downloadIcon, 'class')),
      deleteDisabled: hasDisabledClass(await this.getAttribute(this.deleteIcon, 'class')),
    };
  }

  /**
   * Шаг 1: отмечает чекбоксы строк двух выбираемых конфигураций и ждёт счётчика "Selected: 2".
   */
  async selectCaseRows(): Promise<void> {
    this.selectionBefore = await this.readFiltersBarState();
    for (const index of data.selectedIndexes) {
      await this.click(this.getRowCheckboxLabel(index));
      await test.step(`Дождаться отметки строки [конфигурация=${data.formatConfigurationName(index)}]`, async () => {
        // Несовпадение покажет проверка 1.1 по фактическому состоянию.
        await expect(this.getRowCheckboxInput(index))
          .toBeChecked({ timeout: data.selectionWaitMs })
          .catch(() => undefined);
      });
    }
    await test.step(`Дождаться счётчика выбранных строк [ожидается=${data.selectedCounterText}]`, async () => {
      await expect(this.selectedCounter)
        .toHaveText(data.selectedCounterText, { timeout: data.selectionWaitMs })
        .catch(() => undefined);
    });
  }

  /**
   * Пункт 1.1: сверяет переход от состояния до шага 1 (строки не отмечены, счётчик и иконки
   * неактивны) к состоянию после него (две строки отмечены, "Selected: 2", иконки активны).
   * @param expectedResult Пункт ожидаемого результата 1.1.
   */
  async checkSelectionState(expectedResult: string): Promise<void> {
    await this.checkDeepEqual(
      { before: this.selectionBefore, after: await this.readFiltersBarState() },
      {
        before: {
          firstChecked: false,
          secondChecked: false,
          unselectedChecked: false,
          counterText: data.initialCounterText,
          counterDisabled: true,
          downloadDisabled: true,
          deleteDisabled: true,
        },
        after: {
          firstChecked: true,
          secondChecked: true,
          unselectedChecked: false,
          counterText: data.selectedCounterText,
          counterDisabled: false,
          downloadDisabled: false,
          deleteDisabled: false,
        },
      },
      '1.1 Отметки строк и панель фильтров RESTRICTED до и после шага 1',
      expectedResult,
    );
  }

  /**
   * Шаг 2: нажимает иконку скачивания и ждёт ответа на запрос архива и события download.
   * @returns Статус ответа, идентификаторы из тела запроса и скачивание.
   */
  async saveSelectedArchive(): Promise<DownloadResult> {
    const requested = this.waitForApi(data.api.download, 'POST', data.downloadTimeoutMs);
    // Скачивание попадает в список уборки сразу, даже если следующий шаг упадёт.
    const pendingDownload = this.page
      .waitForEvent('download', { timeout: data.downloadTimeoutMs })
      .then((download) => {
        this.downloads.push(download);
        return download;
      });
    pendingDownload.catch(() => undefined);
    await this.click(this.downloadIcon);
    this.downloadClicked = true;
    const response =
      await test.step(`Дождаться ответа на скачивание [путь=${data.api.download}]`, () =>
        requested);
    const body = response.request().postDataJSON() as { explicitEntities?: unknown } | null;
    const ids = Array.isArray(body?.explicitEntities)
      ? body.explicitEntities.map(Number).sort((left, right) => left - right)
      : null;
    if (!response.ok()) return { status: response.status(), ids, download: null };
    const download =
      await test.step(`Дождаться скачивания архива [путь=${data.api.download}]`, () =>
        pendingDownload);
    return { status: response.status(), ids, download };
  }

  /**
   * Пункт 2.1: нажимает иконку скачивания и сверяет статус ответа, идентификаторы выбранных
   * конфигураций в запросе, тип архива и завершение скачивания.
   * @param expectedResult Пункт ожидаемого результата 2.1.
   */
  async checkArchiveDownload(expectedResult: string): Promise<void> {
    const { status, ids, download } = await this.saveSelectedArchive();
    const fileName = download?.suggestedFilename() ?? '';
    const failure = await test.step(`Дождаться завершения скачивания [файл=${fileName}]`, () =>
      download ? download.failure() : 'нет события download');
    await this.checkDeepEqual(
      {
        status,
        ids,
        zipFileName: fileName.toLowerCase().endsWith(data.archiveExtension),
        failure,
      },
      {
        status: 200,
        ids: data.selectedIndexes
          .map((index) => this.getCaseId(index))
          .sort((left, right) => left - right),
        zipFileName: true,
        failure: null,
      },
      `2.1 Скачивание архива выбранных конфигураций (${fileName})`,
      expectedResult,
    );
  }

  /**
   * Шаг 3: читает скачанный архив и разбирает его записи.
   * @returns Записи архива: имя и несжатый размер.
   */
  async readArchiveEntries(): Promise<ArchiveEntry[]> {
    const download = this.downloads.at(-1);
    if (!download) throw new Error('Архив не скачан: нет события download');
    return test.step(`Открыть скачанный архив [файл=${download.suggestedFilename()}]`, async () => {
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
      return parseZipEntries(Buffer.concat(chunks));
    });
  }

  /**
   * Пункт 3.1: сверяет, что файлы архива — ровно выбранные конфигурации, среди них нет файлов
   * невыбранных конфигураций стенда и все файлы непустые.
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkArchiveEntries(expectedResult: string): Promise<void> {
    const entries = (await this.readArchiveEntries()).filter((entry) => !entry.name.endsWith('/'));
    const selectedNames = data.selectedIndexes.map((index) => data.formatConfigurationName(index));
    const otherNames = new Set(
      (await this.readRecords())
        .map((record) => record.name)
        .filter((name) => !selectedNames.includes(name)),
    );
    const names = entries.map((entry) => entry.name);
    await this.checkDeepEqual(
      {
        entries: [...names].sort(),
        unselectedEntries: names.filter((name) => otherNames.has(name.split('/').pop() ?? name)),
        emptyEntries: entries.filter((entry) => entry.size === 0).map((entry) => entry.name),
      },
      { entries: [...selectedNames].sort(), unselectedEntries: [], emptyEntries: [] },
      '3.1 Файлы скачанного архива Restricted-конфигураций',
      expectedResult,
    );
  }

  /** Cleanup: закрывает окно "REQUEST COMPLETE", если скачивание запускалось. */
  async closeRequestCompleteModal(): Promise<void> {
    if (!this.downloadClicked) return;
    await test.step(`Дождаться окна завершения запроса [мс=${data.selectionWaitMs}]`, async () => {
      // Окна может не быть, если запрос не ушёл: тогда закрывать нечего.
      await this.infoModalOkButton
        .waitFor({ timeout: data.selectionWaitMs })
        .catch(() => undefined);
    });
    if ((await this.infoModalOkButton.count()) === 0) return;
    await this.click(this.infoModalOkButton);
    await this.waitFor(this.page.locator('app-info-modal'), 'detached');
  }

  /** Cleanup: снимает отметки с отмеченных строк конфигураций кейса. */
  async clearRowSelection(): Promise<void> {
    for (const index of data.indexes) {
      const input = this.getRowCheckboxInput(index);
      if ((await input.count()) === 0 || !(await input.isChecked())) continue;
      await this.click(this.getRowCheckboxLabel(index));
      await test.step(`Дождаться снятия отметки [конфигурация=${data.formatConfigurationName(index)}]`, () =>
        expect(input).not.toBeChecked({ timeout: data.selectionWaitMs }));
    }
  }

  /** Cleanup: удаляет только архивы, скачанные в этом тесте. */
  async clearDownloadedFiles(): Promise<void> {
    await test.step(`Очистить скачанные архивы [файлов=${this.downloads.length}]`, async () => {
      for (const download of this.downloads.splice(0)) await download.delete();
    });
  }

  /**
   * Cleanup: закрывает окно "REQUEST COMPLETE", снимает отметки и удаляет скачанный архив.
   * Конфигурации кейса остаются на стенде и переиспользуются.
   */
  async cleanCase(): Promise<void> {
    try {
      await this.closeRequestCompleteModal();
      await this.clearRowSelection();
    } finally {
      await this.clearDownloadedFiles();
    }
  }

  /**
   * Сценарий AA-901303-001: отметить две конфигурации, скачать архив и проверить его состав.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkSelectedArchiveDownload({
    cloudPidsRestrictedBulkDownloadPage: page,
    expectedResult,
  }: CloudPidsRestrictedBulkDownloadFixtures): Promise<void> {
    // Шаг 1 (1.1): отметить чекбоксы двух зафиксированных конфигураций.
    await page.selectCaseRows();
    await page.checkSelectionState(data.expectedSelected);
    // Шаг 2 (2.1): нажать иконку скачивания рядом со счётчиком "Selected: 2".
    await page.checkArchiveDownload(data.expectedDownload);
    // Шаг 3 (3.1): открыть скачанный архив.
    await page.checkArchiveEntries(expectedResult);
  }
}
