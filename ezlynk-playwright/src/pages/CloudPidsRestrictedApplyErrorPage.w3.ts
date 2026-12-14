import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR as data,
  type ArchiveFile,
} from '../testdata/cloudPidsRestrictedApplyError.w3.js';
import { WebPageObject } from './WebPageObject.w3.js';

type CloudPidsRestrictedApplyErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedApplyErrorFixtures.w3.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций из ответа, который получило приложение. */
type RestrictedRecord = { id: number; name: string; inProcessing?: boolean | null };

/** Сохранённое состояние конфигурации: имя архива и время изменения. */
type ConfigurationState = { archiveFileName: string | null; modifiedAt: string | null };

/** Что вкладка "RESTRICTED" получила при открытии: первая порция списка и конфигурация с ошибкой. */
type RestrictedTabState = { records: RestrictedRecord[]; failedName: string };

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
 * мастер "Add configuration" (Preconditions), мастер "Edit" и уведомление об ошибке применения.
 */
export class CloudPidsRestrictedApplyErrorPage extends WebPageObject {
  /** Исходный архив собственной конфигурации: имя с меткой прогона фиксируется на весь тест. */
  readonly originalFile: ArchiveFile = data.createOriginalFile();

  /** Идентификатор тестовой конфигурации (0 — ещё не создана). */
  private configurationId = 0;

  /** Создана ли этим прогоном собственная тестовая конфигурация (удаляется в Cleanup). */
  private isCreated = false;

  /** Состояние тестовой конфигурации до редактирования. */
  private stateBefore: ConfigurationState | undefined;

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
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
   * @returns Локатор кнопки.
   */
  get addConfigurationButton(): Locator {
    return this.page.locator('app-button-icon.filters-bar__add-button');
  }

  /**
   * Находит мастер restricted-конфигурации (создание и редактирование).
   * @returns Локатор мастера.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит первое окно мастера ("CONFIGURATION FILE", "VERSION", "CONFIGURATION NAME").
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
   * Находит скрытое поле выбора файла "CONFIGURATION FILE".
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.wizard.locator('app-cloud-based-pids-file-upload input[type=file]');
  }

  /**
   * Находит поле "VERSION" мастера.
   * @returns Локатор поля.
   */
  get versionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит кнопку "Continue" первого окна мастера.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Submit" второго окна мастера создания.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Находит кнопку "Save" окна "2. EDIT CONFIGURATION DETAILS".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Находит уведомление вверху страницы об ошибке применения конфигурации.
   * @returns Локатор уведомления.
   */
  get failedNotification(): Locator {
    return this.page.locator('app-page-notification').filter({
      has: this.page.locator('.page-notification__label', {
        hasText: data.texts.failedLabelPrefix,
      }),
    });
  }

  /**
   * Находит заголовок уведомления об ошибке применения.
   * @returns Локатор заголовка.
   */
  get notificationLabel(): Locator {
    return this.failedNotification.locator('.page-notification__label');
  }

  /**
   * Находит текст уведомления об ошибке применения.
   * @returns Локатор текста.
   */
  get notificationDescription(): Locator {
    return this.failedNotification.locator('.page-notification__description');
  }

  /**
   * Находит крестик уведомления об ошибке применения.
   * @returns Локатор крестика.
   */
  get notificationClose(): Locator {
    return this.failedNotification.locator('.page-notification__close img');
  }

  /**
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит окно подтверждения удаления "Confirm configuration removal".
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal');
  }

  /**
   * Находит выбранный архив в поле "CONFIGURATION FILE" (title — полное имя файла).
   * @param name Имя файла архива.
   * @returns Локатор имени выбранного файла.
   */
  findSelectedFile(name: string): Locator {
    return this.wizard.locator(
      `app-cloud-based-pids-file-upload app-single-file app-truncate-text-middle[title="${name}"]`,
    );
  }

  /**
   * Находит строку конфигурации в таблице по точному названию.
   * @param name Название конфигурации.
   * @returns Локатор строки.
   */
  findRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.configuration-name').getByText(name, { exact: true }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню строки.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  findMenuItem(name: RegExp): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: name });
  }

  /**
   * Возвращает путь API конфигурации кейса.
   * @param template Шаблон пути с ":id".
   * @returns Путь с идентификатором тестовой конфигурации.
   */
  getCasePath(template: string): string {
    return template.replace(':id', String(this.configurationId));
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
   * @returns Успешный ответ.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<Response> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
    return response;
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Открывает вкладку "RESTRICTED" с новыми версиями сверху (конфигурации в обработке — самые
   * новые), как пользователь обновляет страницу, и читает ответы, которые приложение само получило
   * при открытии: первую порцию списка и последнюю конфигурацию с ошибкой применения.
   * @returns Записи первой порции и название конфигурации с ошибкой (пустое, если её нет).
   */
  async readTabState(): Promise<RestrictedTabState> {
    const list = this.waitForApiText(data.api.restricted);
    const failed = this.waitForApiText(data.api.failed);
    const url = `${data.routes.restrictedTab}${data.routes.newestFirst}`;
    await this.goto(this.page, new URL(url, this.baseUrl).href);
    const listPath = data.api.restricted;
    const failedPath = data.api.failed;
    const listText = await test.step(`Дождаться ответа API [путь=${listPath}]`, () => list);
    const failedText = await test.step(`Дождаться ответа API [путь=${failedPath}]`, () => failed);
    const { records } = JSON.parse(listText) as { records: RestrictedRecord[] };
    const failedName = failedText
      ? ((JSON.parse(failedText) as { name?: string | null } | null)?.name ?? '')
      : '';
    return { records, failedName };
  }

  /**
   * Ожидает успешный ответ GET API, который запросило приложение, и читает его тело сразу при
   * получении (после следующей навигации тело уже недоступно).
   * @param path Путь API в нижнем регистре.
   * @returns Текст тела ответа без пробелов по краям.
   */
  waitForApiText(path: string): Promise<string> {
    let text: string | undefined;
    const pending = this.page
      .waitForResponse(
        async (response) => {
          if (response.request().method() !== 'GET') return false;
          if (!isApiPath(response.url(), path) || !response.ok()) return false;
          text = (await response.text().catch(() => undefined))?.trim();
          return text !== undefined;
        },
        { timeout: data.pageLoadTimeoutMs },
      )
      .then(() => text ?? '');
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Ждёт, пока среди выбранных restricted-конфигураций вкладки не останется конфигураций
   * в обработке (блокировка обработки общая для стенда): вкладка открывается заново.
   * @param scope Описание выбранных конфигураций для отчёта.
   * @param select Отбирает конфигурации, обработку которых нужно дождаться.
   */
  async waitForProcessingFinished(
    scope: string,
    select: (record: RestrictedRecord) => boolean,
  ): Promise<void> {
    await test.step(`Дождаться завершения обработки [конфигурации=${scope}]`, () =>
      expect
        .poll(
          async () =>
            (await this.readTabState()).records
              .filter((record) => select(record) && record.inProcessing === true)
              .map((record) => record.name),
          {
            message: `Restricted-конфигурации в обработке (${scope})`,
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
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    await this.click(this.logInButton);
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
    await this.waitForClickDelay();
  }

  /**
   * Выбирает архив в поле "CONFIGURATION FILE" и ждёт успешной предзагрузки.
   * @param file Архив.
   */
  async attachArchive(file: ArchiveFile): Promise<void> {
    const preUpload = this.waitForApi(data.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Нажимает "Continue" первого окна мастера до перехода ко второму окну (ранний клик app-button
   * стенд молча игнорирует).
   */
  async submitFileStep(): Promise<void> {
    await this.waitForClickDelay();
    await test.step(`Нажать кнопку до перехода к окну 2 [локатор=${this.continueButton}]`, () =>
      expect(async () => {
        if (!(await this.detailsStep.isVisible())) await this.click(this.continueButton);
        await expect(this.detailsStep).toBeVisible({ timeout: data.continueWaitMs });
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Создаёт собственную тестовую Restricted-конфигурацию мастером "Add configuration" (имя — имя
   * архива с меткой прогона) и запоминает её идентификатор из списка, который приложение само
   * загружает заново после создания.
   */
  async createCaseConfiguration(): Promise<void> {
    const file = this.originalFile;
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.attachArchive(file);
    await this.submitFileStep();
    const created = this.waitForApi(data.api.restricted, 'POST');
    const found: { record?: RestrictedRecord } = {};
    const listed = this.page.waitForResponse(
      async (response) => {
        if (response.request().method() !== 'GET') return false;
        if (!isApiPath(response.url(), data.api.restricted) || !response.ok()) return false;
        const body = (await response.json().catch(() => null)) as {
          records?: RestrictedRecord[];
        } | null;
        found.record = body?.records?.find((item) => item.name === file.name);
        return found.record !== undefined;
      },
      { timeout: data.processingWaitMs },
    );
    listed.catch(() => undefined);
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    this.isCreated = true;
    await this.waitForOkResponse(listed, 'GET список с новой конфигурацией');
    if (!found.record) throw new Error(`Нет конфигурации ${file.name} в списке`);
    this.configurationId = found.record.id;
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Preconditions: вход администратором, собственная тестовая Restricted-конфигурация с исходным
   * архивом (создаётся и обрабатывается), стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    const name = this.originalFile.name;
    await this.logIn();
    // Блокировка обработки общая для стенда: создание ждёт окончания чужой обработки.
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
    await this.createCaseConfiguration();
    await this.waitForProcessingFinished(name, ({ id }) => id === this.configurationId);
    const { failedName } = await this.readTabState();
    if (failedName === name)
      throw new Error(`Preconditions не выполнены: исходный архив не применён [имя=${name}]`);
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
    await this.waitFor(this.findRow(name));
  }

  /**
   * Возвращает состояние тестовой конфигурации до редактирования.
   * @returns Архив и время изменения.
   */
  get originalState(): ConfigurationState {
    if (!this.stateBefore) throw new Error('Нет состояния конфигурации до редактирования');
    return this.stateBefore;
  }

  /**
   * Открывает окно "1. EDIT RESTRICTED CONFIGURATION" собственной конфигурации (3dot → "Edit")
   * и читает её карточку из ответа, который приложение получило при открытии окна.
   * @returns Архив и время изменения конфигурации.
   */
  async openEditWizardState(): Promise<ConfigurationState> {
    await this.click(this.findRow(this.originalFile.name).locator('app-context-menu'));
    const details = this.waitForApi(this.getCasePath(data.api.details));
    await this.click(this.findMenuItem(data.texts.edit));
    const response = await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    const card = (await response.json()) as Partial<ConfigurationState>;
    await this.checkTextContains(this.fileStep, data.texts.editStep1);
    await this.waitFor(this.versionInput);
    return { archiveFileName: card.archiveFileName ?? null, modifiedAt: card.modifiedAt ?? null };
  }

  /**
   * Шаг 1: 3dot в строке тестовой конфигурации → "Edit", ждёт окна "1. EDIT RESTRICTED CONFIGURATION"
   * и запоминает состояние конфигурации до редактирования (в ней применён исходный архив).
   */
  async openEditWizard(): Promise<void> {
    const state = await this.openEditWizardState();
    if (state.archiveFileName !== this.originalFile.name)
      throw new Error(
        `Preconditions не выполнены: в конфигурации архив ${state.archiveFileName ?? '—'}`,
      );
    this.stateBefore = state;
  }

  /**
   * Шаг 2: загружает "AA-901296.7z", нажимает "Continue", затем "Save" и ждёт сохранения.
   */
  async saveInvalidArchive(): Promise<void> {
    await this.attachArchive(data.testFile);
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.editStep2);
    const saved = this.waitForApi(this.getCasePath(data.api.details), 'PUT');
    await this.click(this.saveButton);
    await this.waitForOkResponse(saved, 'PUT сохранение restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Ждёт результата обработки, начатой "Save": вкладка открывается заново, пока стенд не назовёт
   * собственную конфигурацию последней с ошибкой применения либо пока её обработка не завершится
   * применением нового архива (тогда изменения применены и 2.1 не выполняется).
   * @returns Название конфигурации, которую стенд считает последней с ошибкой применения.
   */
  async waitForEditResult(): Promise<string> {
    const name = this.originalFile.name;
    let failedName = '';
    await test.step(`Дождаться результата обработки [конфигурация=${name}]`, () =>
      expect
        .poll(
          async () => {
            const state = await this.readTabState();
            failedName = state.failedName;
            if (failedName === name) return true;
            const own = state.records.find((record) => record.id === this.configurationId);
            if (!own || own.inProcessing === true) return false;
            return (await this.openEditWizardState()).archiveFileName === data.testFile.name;
          },
          {
            message: `Обработка конфигурации ${name} после "Save" не завершилась`,
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toBe(true));
    return failedName;
  }

  /**
   * Скрывает уведомление об ошибке применения крестиком, только если оно относится к собственной
   * конфигурации этого прогона; чужие уведомления не трогаются.
   */
  async closeOwnFailedNotification(): Promise<void> {
    if ((await this.readTabState()).failedName !== this.originalFile.name) return;
    await this.waitFor(this.notificationClose);
    const dismissed = this.waitForApi(data.api.failed, 'DELETE');
    await this.click(this.notificationClose);
    await this.waitForOkResponse(dismissed, 'DELETE уведомление об ошибке применения');
    await this.waitFor(this.failedNotification, 'detached');
  }

  /**
   * Удаляет собственную конфигурацию этого прогона через UI: поиск по имени → 3dot → "Delete" →
   * "Delete". Пока на стенде идёт обработка любой конфигурации, стенд отвечает на удаление
   * ошибкой — тогда вкладка открывается заново и удаление повторяется.
   */
  async deleteOwnConfiguration(): Promise<void> {
    const name = this.originalFile.name;
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}, id=${this.configurationId}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        const list = this.waitForApi(data.api.restricted);
        await this.fill(this.searchInput, name);
        await this.waitForOkResponse(list, 'GET поиск restricted-конфигураций');
        const row = this.findRow(name);
        if ((await row.count()) === 0) return;
        await this.click(row.locator('app-context-menu'));
        await this.click(this.findMenuItem(data.texts.delete));
        const removal = this.waitForApi(data.api.restricted, 'DELETE');
        await this.click(
          this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
        );
        await this.waitForOkResponse(removal, 'DELETE restricted-конфигурация');
        await this.waitFor(row, 'detached');
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
    this.isCreated = false;
  }

  /**
   * Cleanup: ждёт завершения обработки собственной конфигурации, скрывает её уведомление
   * об ошибке применения и удаляет её через UI. Чужие конфигурации не трогаются.
   */
  async cleanCase(): Promise<void> {
    if (!this.isCreated) return;
    try {
      await this.waitForProcessingFinished(
        this.originalFile.name,
        ({ id }) => id === this.configurationId,
      );
    } finally {
      try {
        await this.closeOwnFailedNotification();
      } finally {
        await this.deleteOwnConfiguration();
      }
    }
  }

  /**
   * Сценарий AA-901296-001: редактирование Restricted-конфигурации архивом "AA-901296.7z",
   * применение которого завершается ошибкой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.2.
   */
  static async checkEditFailedToApply({
    cloudPidsRestrictedApplyErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedApplyErrorFixtures): Promise<void> {
    const name = page.originalFile.name;
    // Шаг 1: 3dot в строке тестовой конфигурации → "Edit".
    await page.openEditWizard();
    const before = page.originalState;
    // Шаг 2: "AA-901296.7z", "Continue", "Save".
    await page.saveInvalidArchive();
    const failedName = await page.waitForEditResult();
    // 2.1: изменения не применены — стенд считает обработку неуспешной, а карточка конфигурации
    // (её читает само приложение при открытии "Edit") хранит прежние архив и время изменения.
    await page.checkEqual(
      failedName,
      name,
      '2.1 Последняя конфигурация с ошибкой применения после "Save"',
      data.expectedNotApplied,
    );
    await page.openRestrictedTab();
    await page.checkDeepEqual(
      await page.openEditWizardState(),
      before,
      '2.1 Архив и время изменения конфигурации после ошибки применения',
      data.expectedNotApplied,
    );
    // 2.2: уведомление "Configuration failed to apply: {name}" с текстом "Please try again.".
    // Вкладка запрашивает уведомление при загрузке и при опросе строк "в обработке"; если обработка
    // упала до перезагрузки списка после "Save", опроса нет — поэтому вкладка открывается заново.
    await page.openRestrictedTab();
    await page.waitFor(page.notificationLabel);
    await page.checkText(page.notificationLabel, data.getFailedLabel(name), expectedResult);
    await page.checkText(
      page.notificationDescription,
      data.texts.failedDescription,
      expectedResult,
    );
  }
}
