import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_EDIT_BUSY as data } from '../testdata/cloudPidsRestrictedEditBusy.w4.js';
import { type ArchiveFile } from '../testdata/cloudPidsRestrictedSort.w4.js';
import { WebPageObject } from './WebPageObject.w4.js';

type CloudPidsRestrictedEditBusyFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedEditBusyFixtures.w4.js').test>[2]
>[0];

/** Поля Restricted-конфигурации из ответа, который приложение получает при открытии Edit. */
type RestrictedDetails = {
  id: number;
  name: string;
  archiveFileName: string;
  privateComments: string | null;
  availableToItems: unknown[];
};

/** Строка таблицы конфигураций; у строки в обработке приложение ставит класс "_raw-applying". */
const ROW_SELECTOR = 'app-table-body-row';
const APPLYING_ROW_SELECTOR = 'app-table-body-row._raw-applying';

/**
 * Экранирует строку для регулярного выражения.
 * @param value Исходная строка.
 * @returns Строка с экранированными спецсимволами.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Проверяет, что путь адреса совпадает с путём API (без учёта регистра).
 * @param url Адрес запроса.
 * @param path Путь API в нижнем регистре или шаблон пути.
 * @returns true при совпадении.
 */
function isApiPath(url: string, path: string | RegExp): boolean {
  const pathname = new URL(url).pathname.toLowerCase();
  return typeof path === 'string' ? pathname === path : path.test(pathname);
}

/**
 * Вкладка "RESTRICTED" в сессии администратора: Edit тестовой конфигурации, пока применяется
 * другая (крупная) конфигурация, и окно "Configuration cannot be applied". Все данные читаются
 * с экрана и из ответов стенда на действия в UI.
 */
export class CloudPidsRestrictedEditBusyPage extends WebPageObject {
  /** Архив крупной конфигурации этого прогона (имя уникально для прогона). */
  private readonly largeArchive: ArchiveFile = data.buildLargeArchive();

  /** Отправлен ли мастер создания крупной конфигурации (её нужно удалить в Cleanup). */
  private largeSubmitted = false;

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
   * Находит первое окно мастера ("CONFIGURATION FILE", "CONFIGURATION NAME").
   * @returns Локатор шага.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит второе окно мастера ("AVAILABLE TO", "PRIVATE COMMENTS").
   * @returns Локатор шага.
   */
  get detailsStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').nth(1);
  }

  /**
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит всплывающее информационное окно.
   * @returns Локатор окна.
   */
  get infoModal(): Locator {
    return this.page.locator('app-info-modal');
  }

  /**
   * Находит заголовок всплывающего информационного окна.
   * @returns Локатор заголовка.
   */
  get infoModalTitle(): Locator {
    return this.infoModal.locator('app-modal-title .title');
  }

  /**
   * Находит модальное окно подтверждения удаления.
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит строку таблицы по точному имени конфигурации.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getRowByName(name: string): Locator {
    return this.configurationRows.filter({
      has: this.page.locator('.configuration-name', {
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(name)}\\s*$`, 'u'),
      }),
    });
  }

  /**
   * Находит открытый пункт контекстного меню строки по названию.
   * @param name Название пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(name: RegExp): Locator {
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
   * Ожидает ответ стенда на запрос приложения; слушатель подключается до действия.
   * @param path Путь API в нижнем регистре или шаблон пути.
   * @param method HTTP-метод запроса.
   * @param timeout Предельное время ожидания, мс.
   * @returns Ожидание ответа.
   */
  waitForApi(
    path: string | RegExp,
    method = 'GET',
    timeout = data.pageLoadTimeoutMs,
  ): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout },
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
   * Открывает вкладку "RESTRICTED" (свежие конфигурации — вверху: сортировка по версии по
   * убыванию) и ждёт списка и кнопки "Add configuration".
   */
  async openRestrictedTab(): Promise<void> {
    const route = `${data.routes.restrictedTab}?sortBy=version&sortDir=desc`;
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
   * Считает строки "в обработке" на открытой вкладке RESTRICTED (первая порция по версии по
   * убыванию: применяемая конфигурация — самая свежая).
   * @returns Число строк в обработке.
   */
  async countApplyingRows(): Promise<number> {
    await this.openRestrictedTab();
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
   * Ищет строку конфигурации полем поиска (список подгружается порциями).
   * @param name Имя конфигурации.
   * @returns Локатор строки (может отсутствовать, если конфигурации нет).
   */
  async findRowBySearch(name: string): Promise<Locator> {
    const list = this.waitForApi(data.api.restricted);
    await this.fill(this.searchInput, name);
    await this.waitForOkResponse(list, `GET поиск ${name}`);
    const row = this.getRowByName(name);
    await row
      .first()
      .waitFor({ timeout: data.rowWaitMs })
      .catch(() => undefined);
    return row;
  }

  /**
   * Открывает окно "1. EDIT RESTRICTED CONFIGURATION" через меню 3dot строки и читает поля
   * конфигурации из ответа стенда на запрос, который приложение отправляет при открытии.
   * @param row Строка конфигурации.
   * @returns Поля конфигурации.
   */
  async openEdit(row: Locator): Promise<RestrictedDetails> {
    const details = this.waitForApi(new RegExp(`^${data.api.restricted}/\\d+$`, 'u'));
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.texts.edit));
    const response = await this.waitForOkResponse(details, 'GET поля конфигурации');
    await this.waitFor(this.fileStep.locator('input[formcontrolname=configurationName]'));
    return (await response.json()) as RestrictedDetails;
  }

  /**
   * Сравнивает поля тестовой конфигурации с зафиксированными.
   * @param details Поля конфигурации.
   * @returns true, если поля совпадают.
   */
  hasFixedFields(details: RestrictedDetails): boolean {
    const name = data.formatTestConfigurationName();
    return (
      details.name === name &&
      details.archiveFileName === name &&
      (details.privateComments ?? '') === data.testPrivateComments &&
      details.availableToItems.length === 0
    );
  }

  /**
   * Загружает архив в поле "CONFIGURATION FILE" открытого мастера.
   * @param file Архив конфигурации.
   */
  async selectArchive(file: ArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST', data.uploadTimeoutMs);
    await test.step(`Выбрать файл конфигурации [файл=${file.name}, байт=${file.buffer.length}]`, () =>
      this.fileStep.locator('input[type=file]').setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(
      this.wizard.locator(`app-single-file app-truncate-text-middle[title="${file.name}"]`),
    );
  }

  /**
   * Создаёт конфигурацию мастером "Add configuration": архив → "Continue" → "Submit".
   * @param file Архив конфигурации (имя конфигурации — имя архива).
   * @param onSubmit Вызывается перед нажатием "Submit".
   */
  async createConfiguration(file: ArchiveFile, onSubmit?: () => void): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.selectArchive(file);
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    const created = this.waitForApi(data.api.restricted, 'POST', data.uploadTimeoutMs);
    onSubmit?.();
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit }));
    await this.waitForOkResponse(created, `POST создание ${file.name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * В открытом окне Edit возвращает тестовой конфигурации зафиксированные поля.
   * @param id Идентификатор тестовой конфигурации (из ответа на открытие Edit).
   */
  async saveFixedFields(id: number): Promise<void> {
    const name = data.formatTestConfigurationName();
    await this.selectArchive(data.buildTestArchive());
    await this.fill(this.fileStep.locator('input[formcontrolname=configurationName]'), name);
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    await this.fill(
      this.detailsStep.locator('textarea[formcontrolname=privateComments]'),
      data.testPrivateComments,
    );
    const saved = this.waitForApi(`${data.api.restricted}/${id}`, 'PUT');
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.save }));
    await this.waitForOkResponse(saved, `PUT восстановление ${name}`);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Возвращает тестовой конфигурации зафиксированные поля, если они изменились (Edit меню 3dot).
   * @returns true, если поля пришлось сохранять.
   */
  async restoreTestConfigurationIfChanged(): Promise<boolean> {
    const name = data.formatTestConfigurationName();
    await this.openRestrictedTab();
    const row = await this.findRowBySearch(name);
    if ((await row.count()) === 0) return false;
    const details = await this.openEdit(row.first());
    if (this.hasFixedFields(details)) return false;
    await this.saveFixedFields(details.id);
    return true;
  }

  /**
   * Готовит тестовую конфигурацию: создаёт при отсутствии, иначе возвращает зафиксированные поля.
   */
  async ensureTestConfiguration(): Promise<void> {
    const name = data.formatTestConfigurationName();
    await this.openRestrictedTab();
    if ((await (await this.findRowBySearch(name)).count()) === 0) {
      await this.openRestrictedTab();
      await this.createConfiguration(data.buildTestArchive());
      await this.waitForProcessingFinished();
    } else if (await this.restoreTestConfigurationIfChanged()) {
      await this.waitForProcessingFinished();
    }
    await this.openRestrictedTab();
    const row = await this.findRowBySearch(name);
    const ready = (await row.count()) === 1 && this.hasFixedFields(await this.openEdit(row));
    await test.step(`Проверить тестовую конфигурацию [имя=${name}, готово=${ready}]`, () => {
      if (!ready) throw new Error('Preconditions не выполнены: тестовая конфигурация не готова');
    });
  }

  /**
   * Preconditions: вход администратором, тестовая конфигурация с зафиксированными полями,
   * ни одна конфигурация не в обработке, вкладка RESTRICTED.
   */
  async prepareEditBusyCase(): Promise<void> {
    await this.logIn();
    await this.waitForProcessingFinished();
    await this.ensureTestConfiguration();
    await this.waitForProcessingFinished();
  }

  /**
   * Шаг 1: "Add configuration" → крупный архив → "Continue" → "Submit".
   */
  async addLargeConfiguration(): Promise<void> {
    await this.createConfiguration(this.largeArchive, () => {
      this.largeSubmitted = true;
    });
  }

  /**
   * Проверяет на экране, что крупная конфигурация шага 1 обрабатывается (условие шагов 2–3):
   * её строка отмечена как применяемая.
   */
  async checkLargeProcessing(): Promise<void> {
    const name = this.largeArchive.name;
    const row = await this.findRowBySearch(name);
    const processing = await row
      .and(this.page.locator(APPLYING_ROW_SELECTOR))
      .first()
      .waitFor({ timeout: data.rowWaitMs })
      .then(
        () => true,
        () => false,
      );
    await test.step(`Проверить обработку крупной конфигурации [имя=${name}, идёт=${processing}]`, () => {
      if (!processing)
        throw new Error(
          'Подготовка данных: обработка крупного архива не идёт после "Submit" — увеличьте архив',
        );
    });
  }

  /**
   * Шаг 2: в строке тестовой конфигурации 3dot → "Edit".
   */
  async openTestConfigurationEdit(): Promise<void> {
    const name = data.formatTestConfigurationName();
    const row = await this.findRowBySearch(name);
    if ((await row.count()) === 0) throw new Error(`Нет тестовой конфигурации ${name}`);
    await this.openEdit(row.first());
  }

  /**
   * Шаг 3: новый архив → "Continue" → "Save"; проверяет окно "Configuration cannot be applied"
   * (3.1).
   * @param expectedResult Пункт ожидаемого результата 3.1.
   */
  async checkSaveRejected(expectedResult: string): Promise<void> {
    await this.selectArchive(data.buildNewArchive());
    await this.click(this.fileStep.locator('app-button.submit-button'));
    await this.waitFor(this.detailsStep);
    await this.click(this.detailsStep.locator('app-button').filter({ hasText: data.texts.save }));
    await this.checkText(this.infoModalTitle, data.texts.cannotApplyTitle, expectedResult);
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
      await this.click(this.getMenuItem(data.texts.delete));
      await this.waitFor(this.confirmModal.locator('.title'));
      const removal = this.waitForApi(data.api.restricted, 'DELETE');
      await this.click(
        this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
      );
      const response = await test.step(`Дождаться удаления [имя=${name}, попытка=${attempt}]`, () =>
        removal);
      if (response.ok()) return;
    }
    throw new Error(`Конфигурация ${name} не удалена за ${data.deleteAttempts} попыток`);
  }

  /**
   * Cleanup: ждёт окончания применения, удаляет конфигурацию шага 1 (созданную этим прогоном)
   * и возвращает зафиксированные поля тестовой конфигурации, если они изменились.
   */
  async cleanEditBusyCase(): Promise<void> {
    if (this.largeSubmitted) await this.deleteOwnConfiguration(this.largeArchive.name);
    await this.waitForProcessingFinished();
    if (await this.restoreTestConfigurationIfChanged()) await this.waitForProcessingFinished();
  }

  /**
   * Сценарий AA-901298-001: Edit тестовой конфигурации во время обработки крупной.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkEditWhileApplying({
    cloudPidsRestrictedEditBusyPage: page,
    expectedResult,
  }: CloudPidsRestrictedEditBusyFixtures): Promise<void> {
    // Шаг 1.
    await page.addLargeConfiguration();
    await page.checkLargeProcessing();
    // Шаг 2.
    await page.openTestConfigurationEdit();
    // Шаг 3: 3.1.
    await page.checkSaveRejected(expectedResult);
  }
}
