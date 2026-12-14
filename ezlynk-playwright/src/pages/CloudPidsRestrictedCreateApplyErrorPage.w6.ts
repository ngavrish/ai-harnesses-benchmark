import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import {
  CLOUD_PIDS_RESTRICTED_APPLY_ERROR as common,
  type ArchiveFile,
} from '../testdata/cloudPidsRestrictedApplyError.w6.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_APPLY_ERROR as data } from '../testdata/cloudPidsRestrictedCreateApplyError.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type CloudPidsRestrictedCreateApplyErrorFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateApplyErrorFixtures.w6.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций из ответа, который получило приложение. */
type RestrictedRecord = { id: number; name: string; inProcessing?: boolean | null };

/** Что вкладка "RESTRICTED" получила при открытии: первая порция списка и конфигурация с ошибкой. */
type RestrictedTabState = { records: RestrictedRecord[]; failedName: string };

/** Итог обработки созданной конфигурации. */
type ProcessingOutcome = 'pending' | 'failed' | 'applied';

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
 * мастер "Add configuration" с недопустимым файлом и уведомление об ошибке применения.
 * Состояние стенда читается только с экрана и из ответов, которые приложение получает само.
 */
export class CloudPidsRestrictedCreateApplyErrorPage extends WebPageObject {
  /** Недопустимый файл кейса: имя с меткой прогона фиксируется на весь тест. */
  readonly testFile: ArchiveFile = data.createTestFile();

  /** Название конфигурации, которое мастер заполнил по имени файла. */
  private configurationName = this.testFile.name;

  /** Отправил ли этот прогон мастер "Submit" (тогда Cleanup ищет и удаляет свою конфигурацию). */
  private isSubmitted = false;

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
    return this.page.locator('form app-button').filter({ hasText: common.texts.logIn });
  }

  /**
   * Находит кнопку "Add configuration" вкладки "RESTRICTED".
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
   * Находит поле "CONFIGURATION NAME" мастера.
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.wizard.locator('input[formcontrolname="configurationName"]');
  }

  /**
   * Находит кнопку "Continue" первого окна мастера.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Submit" второго окна мастера.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: common.texts.submit });
  }

  /**
   * Находит уведомление вверху страницы об ошибке применения конфигурации.
   * @returns Локатор уведомления.
   */
  get failedNotification(): Locator {
    return this.page.locator('app-page-notification').filter({
      has: this.page.locator('.page-notification__label', {
        hasText: common.texts.failedLabelPrefix,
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
   * Возвращает название конфигурации кейса.
   * @returns Название из поля "CONFIGURATION NAME".
   */
  get caseName(): string {
    return this.configurationName;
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
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET'): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout: common.pageLoadTimeoutMs },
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

  /**
   * Ожидает успешный ответ GET API, который запросило приложение, и читает его тело сразу при
   * получении (после следующей навигации тело уже недоступно).
   * @param path Путь API в нижнем регистре.
   * @param matchUrl Дополнительное условие на адрес запроса.
   * @returns Текст тела ответа без пробелов по краям.
   */
  waitForApiText(path: string, matchUrl: (url: URL) => boolean = () => true): Promise<string> {
    let text: string | undefined;
    const pending = this.page
      .waitForResponse(
        async (response) => {
          if (response.request().method() !== 'GET') return false;
          if (!isApiPath(response.url(), path) || !response.ok()) return false;
          if (!matchUrl(new URL(response.url()))) return false;
          text = (await response.text().catch(() => undefined))?.trim();
          return text !== undefined;
        },
        { timeout: common.pageLoadTimeoutMs },
      )
      .then(() => text ?? '');
    pending.catch(() => undefined);
    return pending;
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${common.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, common.buttonClickDelayMs);
    });
  }

  /**
   * Входит администратором через форму и дожидается портала.
   */
  async logIn(): Promise<void> {
    const { email, password } = common.admin;
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(common.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(common.api.login, 'POST');
    await this.click(this.logInButton);
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${common.portalUrl.source}]`, () =>
      this.page.waitForURL(common.portalUrl, { timeout: common.pageLoadTimeoutMs }));
  }

  /** Открывает вкладку "RESTRICTED" и ждёт таблицы и кнопки "Add configuration". */
  async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(common.api.restricted);
    await this.goto(this.page, new URL(common.routes.restrictedTab, this.baseUrl).href);
    await this.waitForOkResponse(list, 'GET список restricted-конфигураций');
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
  }

  /**
   * Открывает вкладку "RESTRICTED" с новыми версиями сверху (конфигурации в обработке — самые
   * новые), как пользователь обновляет страницу, и читает ответы, которые приложение само получило
   * при открытии: первую порцию списка и последнюю конфигурацию с ошибкой применения.
   * @returns Записи первой порции и название конфигурации с ошибкой (пустое, если её нет).
   */
  async readTabState(): Promise<RestrictedTabState> {
    const list = this.waitForApiText(common.api.restricted);
    const failed = this.waitForApiText(common.api.failed);
    const url = `${common.routes.restrictedTab}${data.newestFirst}`;
    await this.goto(this.page, new URL(url, this.baseUrl).href);
    const listPath = common.api.restricted;
    const failedPath = common.api.failed;
    const listText = await test.step(`Дождаться ответа API [путь=${listPath}]`, () => list);
    const failedText = await test.step(`Дождаться ответа API [путь=${failedPath}]`, () => failed);
    const { records } = JSON.parse(listText) as { records: RestrictedRecord[] };
    const failedName = failedText
      ? ((JSON.parse(failedText) as { name?: string | null } | null)?.name ?? '')
      : '';
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
    return { records, failedName };
  }

  /**
   * Ищет конфигурации кейса полем "Search by configuration name or version", как пользователь,
   * и читает ответ поиска, который получило приложение.
   * @returns Записи с точным названием кейса.
   */
  async readOwnRecords(): Promise<RestrictedRecord[]> {
    const name = this.configurationName;
    const found = this.waitForApiText(common.api.restricted, (url) =>
      [...url.searchParams.values()].includes(name),
    );
    await this.fill(this.searchInput, name);
    const text = await test.step(`Дождаться ответа поиска [название=${name}]`, () => found);
    const { records } = JSON.parse(text) as { records: RestrictedRecord[] };
    return records.filter((record) => record.name === name);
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
   * Preconditions: вход администратором, обработка конфигураций на стенде не идёт (блокировка общая),
   * стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.waitForProcessingFinished('все', () => true);
    await this.openRestrictedTab();
  }

  /** Шаг 1: "Add configuration" — ждёт окна "1. ADD RESTRICTED CONFIGURATION". */
  async openAddWizard(): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.checkTextContains(this.fileStep, data.texts.addStep1);
  }

  /** Шаг 2: загружает недопустимый файл в "CONFIGURATION FILE" и запоминает название конфигурации. */
  async attachInvalidArchive(): Promise<void> {
    const file = this.testFile;
    const preUpload = this.waitForApi(common.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
    this.configurationName =
      await test.step(`Прочитать название конфигурации [поле=${this.nameInput}]`, async () => {
        await expect(this.nameInput).not.toHaveValue('');
        return this.nameInput.inputValue();
      });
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
      }).toPass({ timeout: common.pageLoadTimeoutMs }));
  }

  /**
   * Шаг 3: не меняя "CONFIGURATION NAME" и "VERSION", нажимает "Continue", затем "Submit" в окне
   * "2. SPECIFY CONFIGURATION DETAILS" и ждёт создания.
   */
  async submitConfiguration(): Promise<void> {
    await this.submitFileStep();
    await this.checkTextContains(this.detailsStep, data.texts.addStep2);
    const created = this.waitForApi(common.api.restricted, 'POST');
    await this.click(this.submitButton);
    this.isSubmitted = true;
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Определяет итог обработки созданной конфигурации по вкладке, открытой заново.
   * @returns "failed" — приложение получило уведомление об ошибке применения своей конфигурации;
   * "applied" — поиск находит конфигурацию и она не в обработке; "pending" — обработка идёт.
   */
  async readProcessingOutcome(): Promise<ProcessingOutcome> {
    if ((await this.readTabState()).failedName === this.configurationName) return 'failed';
    const records = await this.readOwnRecords();
    return records.length > 0 && records.every((record) => record.inProcessing !== true)
      ? 'applied'
      : 'pending';
  }

  /** Ждёт, пока стенд завершит обработку созданной конфигурации (ошибкой или применением). */
  async waitForCreateOutcome(): Promise<void> {
    await test.step(`Дождаться результата обработки [конфигурация=${this.configurationName}]`, () =>
      expect
        .poll(() => this.readProcessingOutcome(), {
          message: `Обработка конфигурации ${this.configurationName} не завершилась`,
          timeout: data.processingWaitMs,
          intervals: [data.processingPollMs],
        })
        .not.toBe('pending'));
  }

  /**
   * Скрывает уведомление об ошибке применения крестиком, только если оно относится к конфигурации
   * этого прогона; чужие уведомления не трогаются.
   */
  async closeOwnFailedNotification(): Promise<void> {
    if ((await this.readTabState()).failedName !== this.configurationName) return;
    await this.waitFor(this.notificationClose);
    const dismissed = this.waitForApi(common.api.failed, 'DELETE');
    await this.click(this.notificationClose);
    await this.waitForOkResponse(dismissed, 'DELETE уведомление об ошибке применения');
    await this.waitFor(this.failedNotification, 'detached');
  }

  /**
   * Удаляет конфигурацию этого прогона через UI, если она появилась в списке: поиск по названию →
   * 3dot → "Delete" → "Delete". Пока на стенде идёт обработка любой конфигурации, стенд отвечает на
   * удаление ошибкой — тогда вкладка открывается заново и удаление повторяется.
   */
  async deleteOwnConfiguration(): Promise<void> {
    const name = this.configurationName;
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        if ((await this.readOwnRecords()).length === 0) return;
        const row = this.findRow(name);
        await this.waitFor(row);
        await this.click(row.locator('app-context-menu'));
        await this.click(this.findMenuItem(data.texts.delete));
        const removal = this.waitForApi(common.api.restricted, 'DELETE');
        await this.click(
          this.confirmModal.locator('app-button').filter({ hasText: data.texts.delete }),
        );
        await this.waitForOkResponse(removal, 'DELETE restricted-конфигурация');
        await this.waitFor(row, 'detached');
      }).toPass({ timeout: data.processingWaitMs, intervals: [data.processingPollMs] }));
  }

  /**
   * Cleanup: ждёт завершения обработки конфигурации кейса, скрывает её уведомление об ошибке
   * применения и удаляет конфигурацию, если она появилась в списке. Чужие данные не трогаются.
   */
  async cleanCase(): Promise<void> {
    if (!this.isSubmitted) return;
    const name = this.configurationName;
    try {
      await this.waitForProcessingFinished(name, (record) => record.name === name);
    } finally {
      try {
        await this.closeOwnFailedNotification();
      } finally {
        await this.deleteOwnConfiguration();
      }
    }
  }

  /**
   * Сценарий AA-901285-001: создание Restricted-конфигурации с недопустимым файлом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.2.
   */
  static async checkCreateFailedToApply({
    cloudPidsRestrictedCreateApplyErrorPage: page,
    expectedResult,
  }: CloudPidsRestrictedCreateApplyErrorFixtures): Promise<void> {
    // Шаг 1: "Add configuration".
    await page.openAddWizard();
    // Шаг 2: файл "AA-901285.7z" в "CONFIGURATION FILE".
    await page.attachInvalidArchive();
    // Шаг 3: "Continue", затем "Submit".
    await page.submitConfiguration();
    await page.waitForCreateOutcome();
    // Вкладка запрашивает уведомление при загрузке и при опросе строк "в обработке"; если обработка
    // упала до перезагрузки списка после "Submit", опроса нет — поэтому вкладка открывается заново.
    await page.openRestrictedTab();
    const name = page.caseName;
    // 3.1: изменения не применены — поиск по названию кейса не находит конфигурацию ни в ответе,
    // который получило приложение, ни в таблице на экране.
    await page.checkDeepEqual(
      (await page.readOwnRecords()).map(({ id }) => id),
      [],
      '3.1 Конфигурации с названием кейса в поиске после "Submit"',
      data.expectedNotApplied,
    );
    await page.checkElementCount(page.findRow(name), 0, data.expectedNotApplied);
    // 3.2: уведомление "Configuration failed to apply: {name}" с текстом "Please try again.".
    await page.waitFor(page.notificationLabel);
    await page.checkText(page.notificationLabel, data.getFailedLabel(name), expectedResult);
    await page.checkText(
      page.notificationDescription,
      data.texts.failedDescription,
      expectedResult,
    );
  }
}
