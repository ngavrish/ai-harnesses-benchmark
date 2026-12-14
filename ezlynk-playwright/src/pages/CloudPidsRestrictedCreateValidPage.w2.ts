import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_CREATE_VALID as data } from '../testdata/cloudPidsRestrictedCreateValid.w2.js';
import {
  CLOUD_PIDS_RESTRICTED_EDIT_VALID as common,
  type EditArchiveFile,
} from '../testdata/cloudPidsRestrictedEditValid.w2.js';
import { WebPageObject } from './WebPageObject.w2.js';

type CloudPidsRestrictedCreateValidFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedCreateValidFixtures.w2.js').test>[2]
>[0];

/** Записи списка restricted-конфигураций из ответа, который получило приложение. */
const LIST_SCHEMA = z.object({
  records: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      privateComments: z.string().nullable().optional(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Запись restricted-конфигурации. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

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
 * создание Restricted-конфигурации визардом "Add configuration" с действительным архивом.
 * Состояние стенда читается только с экрана и из ответов, которые приложение получает само.
 */
export class CloudPidsRestrictedCreateValidPage extends WebPageObject {
  /** Архив кейса: имя с меткой попытки фиксируется на весь тест. */
  readonly archive: EditArchiveFile = data.createArchive();

  /** Идентификатор созданной конфигурации (0 — ещё не создана). */
  private createdId = 0;

  /** Отправил ли этот прогон визард "Submit" (тогда Cleanup ищет и удаляет свою конфигурацию). */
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
   * Находит поле поиска конфигураций по имени или версии.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит строки таблицы restricted-конфигураций.
   * @returns Локатор строк.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит визард restricted-конфигурации (создание и редактирование).
   * @returns Локатор визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-add-restricted-configuration-wizard');
  }

  /**
   * Находит первое окно визарда ("CONFIGURATION FILE", "VERSION", "CONFIGURATION NAME").
   * @returns Локатор шага.
   */
  get fileStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step').first();
  }

  /**
   * Находит второе окно визарда ("AVAILABLE TO", "PRIVATE COMMENTS").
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
   * Находит поле "VERSION" визарда.
   * @returns Локатор поля.
   */
  get versionInput(): Locator {
    return this.wizard.locator('input[formcontrolname="version"]');
  }

  /**
   * Находит поле "CONFIGURATION NAME" визарда.
   * @returns Локатор поля.
   */
  get configurationNameInput(): Locator {
    return this.wizard.locator('input[formcontrolname="configurationName"]');
  }

  /**
   * Находит поле ввода тегов "AVAILABLE TO".
   * @returns Локатор поля.
   */
  get availableToInput(): Locator {
    return this.detailsStep.locator('.tagify__input');
  }

  /**
   * Находит теги "AVAILABLE TO" окна деталей визарда.
   * @returns Локатор тегов.
   */
  get availableToTags(): Locator {
    return this.detailsStep.locator('tag.tagify__tag');
  }

  /**
   * Находит кнопки удаления тегов "AVAILABLE TO".
   * @returns Локатор кнопок.
   */
  get removeTagButtons(): Locator {
    return this.availableToTags.locator('.tagify__tag__removeBtn');
  }

  /**
   * Находит поле "PRIVATE COMMENTS".
   * @returns Локатор поля.
   */
  get privateCommentsInput(): Locator {
    return this.detailsStep.locator('textarea[formcontrolname="privateComments"]');
  }

  /**
   * Находит кнопку "Continue" первого окна визарда.
   * @returns Локатор кнопки.
   */
  get continueButton(): Locator {
    return this.wizard.locator('app-button.submit-button');
  }

  /**
   * Находит кнопку "Submit" второго окна визарда создания.
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.detailsStep.locator('app-button').filter({ hasText: common.texts.submit });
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
    return this.tableRows.filter({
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
   * @returns Ответ API.
   */
  async waitForOkResponse(pending: Promise<Response>, name: string): Promise<Response> {
    const response = await test.step(`Дождаться ответа API [запрос=${name}]`, () => pending);
    if (!response.ok()) throw new Error(`${name}: HTTP ${response.status()}`);
    return response;
  }

  /**
   * Ожидает успешный ответ списка restricted-конфигураций, который запросило приложение, и читает
   * записи порции сразу при получении (после следующей навигации тело уже недоступно).
   * @param select Условие на адрес запроса и записи ответа.
   * @returns Записи ответа.
   */
  waitForListRecords(
    select: (url: URL, records: RestrictedRecord[]) => boolean = () => true,
  ): Promise<RestrictedRecord[]> {
    let records: RestrictedRecord[] | undefined;
    const pending = this.page
      .waitForResponse(
        async (response) => {
          if (response.request().method() !== 'GET' || !response.ok()) return false;
          if (!isApiPath(response.url(), common.api.restricted)) return false;
          // Запрос take=0 приложение шлёт за счётчиком: строк списка в нём нет.
          if (new URL(response.url()).searchParams.get('take') === '0') return false;
          const body = LIST_SCHEMA.safeParse(await response.json().catch(() => null));
          if (!body.success || !select(new URL(response.url()), body.data.records)) return false;
          records = body.data.records;
          return true;
        },
        { timeout: common.pageLoadTimeoutMs },
      )
      .then(() => records ?? []);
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
    const route = common.routes.login;
    // Общий goto ограничен 15 с, а загрузка входа под нагрузкой стенда бывает дольше.
    await test.step(`Открыть страницу входа [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, this.baseUrl).href, {
        timeout: common.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await this.emailInput.waitFor({ timeout: common.pageLoadTimeoutMs });
    });
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(common.api.login, 'POST');
    await this.click(this.logInButton);
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться портала [адрес=${common.portalUrl.source}]`, () =>
      this.page.waitForURL(common.portalUrl, { timeout: common.pageLoadTimeoutMs }));
  }

  /**
   * Открывает вкладку "RESTRICTED" с новыми версиями сверху (конфигурации в обработке — самые
   * новые), как пользователь обновляет страницу; разовый сетевой сбой загрузки повторяется.
   * @returns Записи первой порции списка из ответа, который приложение получило при открытии.
   */
  async openRestrictedTab(): Promise<RestrictedRecord[]> {
    const url = `${common.routes.restrictedTab}${data.newestFirst}`;
    let records: RestrictedRecord[] = [];
    await test.step(`Открыть вкладку с повтором при сетевом сбое [путь=${url}]`, () =>
      expect(async () => {
        const list = this.waitForListRecords();
        await this.page.goto(new URL(url, this.baseUrl).href, {
          timeout: common.pageLoadTimeoutMs,
          waitUntil: 'domcontentloaded',
        });
        records = await test.step(`Дождаться ответа API [путь=${common.api.restricted}]`, () =>
          list);
        await this.waitFor(this.addConfigurationButton);
      }).toPass({ timeout: data.tabOpenTimeoutMs }));
    await this.waitForClickDelay();
    return records;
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
            (await this.openRestrictedTab())
              .filter((record) => select(record) && record.inProcessing === true)
              .map((record) => record.name),
          {
            message: `Restricted-конфигурации в обработке (${scope})`,
            timeout: common.processingWaitMs,
            intervals: [common.processingPollMs],
          },
        )
        .toEqual([]));
  }

  /**
   * Ищет конфигурацию кейса полем "Search by configuration name or version", как пользователь,
   * и читает ответ поиска, который получило приложение.
   * @returns Записи с точным названием кейса.
   */
  async readOwnRecords(): Promise<RestrictedRecord[]> {
    const { name } = this.archive;
    const found = this.waitForListRecords((url) => [...url.searchParams.values()].includes(name));
    await this.fill(this.searchInput, name);
    const records = await test.step(`Дождаться ответа поиска [название=${name}]`, () => found);
    return records.filter((record) => record.name === name);
  }

  /**
   * Регистрирует логин "Available to" формой "Create a login" в отдельном браузерном контексте
   * (сессия администратора не меняется), как пользователь. Подтверждение не нужно: поле принимает
   * зарегистрированный логин. Если логин уже зарегистрирован, форма показывает ошибку поля Email —
   * это тоже готовое состояние.
   * @param email Email логина.
   */
  async registerRecipient(email: string): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Нет браузера для отдельного контекста регистрации');
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const route = common.routes.signUp;
      await test.step(`Открыть страницу регистрации [путь=${route}]`, () =>
        page.goto(new URL(route, this.baseUrl).href, {
          timeout: common.pageLoadTimeoutMs,
          waitUntil: 'domcontentloaded',
        }));
      const emailField = page.locator('input[name="email"]');
      // Новый контекст грузит приложение без кеша: форма появляется дольше обычного.
      await test.step(`Дождаться формы регистрации [локатор=${emailField}]`, () =>
        emailField.waitFor({ timeout: common.pageLoadTimeoutMs }));
      const password = common.recipientPassword;
      await this.fill(emailField, email, { sensitive: true });
      await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
      await this.fill(page.locator('input[name="confirmPassword"]'), password, {
        sensitive: true,
      });
      const delayMs = common.buttonClickDelayMs;
      await test.step(`Дождаться задержки кнопки [мс=${delayMs}]`, async () => {
        await page.waitForFunction((ms) => performance.now() >= ms, delayMs);
      });
      const document = page.locator('app-legal-document-content:visible');
      const frame = document.locator('iframe[style*="min-height"]');
      const accept = page.locator('app-button.accept-button:visible:not(.disabled)');
      await this.click(page.locator('app-button').filter({ hasText: data.texts.proceed }));
      await this.waitFor(frame);
      await this.scrollToBottom(document);
      await this.click(accept);
      await this.waitFor(page.getByText(common.texts.privacy, { exact: false }).first());
      const signedUp = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && isApiPath(response.url(), common.api.signUp),
        { timeout: common.pageLoadTimeoutMs },
      );
      signedUp.catch(() => undefined);
      await this.waitFor(frame);
      await this.scrollToBottom(document);
      await this.click(accept);
      const response = await test.step(`Дождаться ответа API [путь=${common.api.signUp}]`, () =>
        signedUp);
      if (response.ok()) {
        await this.waitFor(page.getByText(common.texts.checkEmail, { exact: false }).first());
        return;
      }
      // Логин уже зарегистрирован: стенд отклоняет повторную регистрацию. Принят ли логин полем
      // "Available to", подтверждает создание конфигурации на шаге 5.
      test.info().annotations.push({
        type: 'prep-info',
        description: `Регистрация отклонена: HTTP ${response.status()}`,
      });
    } finally {
      await context.close();
    }
  }

  /**
   * Preconditions: вход администратором, логин "Available to" зарегистрирован на стенде,
   * обработка на стенде не идёт, стартовая страница — вкладка "RESTRICTED".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.registerRecipient(data.availableTo);
    // Блокировка обработки общая для стенда: новая конфигурация обрабатывается, когда очередь пуста.
    await this.waitForProcessingFinished('все', () => true);
  }

  /**
   * Читает последнюю версию Restricted-конфигураций с экрана (вкладка открывается заново, новые
   * версии сверху) и вычисляет ожидаемое значение "VERSION".
   * @returns Последняя версия + 1 или 0, если конфигураций нет.
   */
  async readExpectedVersion(): Promise<number> {
    const records = await this.openRestrictedTab();
    if (records.length === 0) {
      await this.checkElementCount(this.tableRows, 0);
      return 0;
    }
    const cell = this.tableRows.first().locator('.configuration-version');
    await this.waitFor(cell);
    const text = await test.step(`Прочитать последнюю версию [локатор=${cell}]`, () =>
      cell.innerText());
    const version = Number.parseInt(text.trim(), 10);
    if (!Number.isInteger(version)) throw new Error(`Версия в первой строке не число: ${text}`);
    return version + 1;
  }

  /** Шаг 1: нажимает "Add configuration" и ждёт окна "1. ADD RESTRICTED CONFIGURATION". */
  async openAddWizard(): Promise<void> {
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.checkTextContains(this.fileStep, data.texts.addStep1);
  }

  /** Шаг 2: выбирает архив кейса в поле "CONFIGURATION FILE" и ждёт успешной предзагрузки. */
  async attachArchive(): Promise<void> {
    const file = this.archive;
    const preUpload = this.waitForApi(common.api.preUpload, 'POST');
    await test.step(`Выбрать файл конфигурации [файл=${file.name}]`, () =>
      this.fileInput.setInputFiles(file));
    await this.waitForOkResponse(preUpload, `POST предзагрузка ${file.name}`);
    await this.waitFor(this.findSelectedFile(file.name));
  }

  /**
   * Шаг 3: нажимает "Continue" первого окна визарда и ждёт второго окна. Ранний клик app-button
   * (пока форма окна 1 не готова) стенд молча игнорирует, поэтому клик повторяется, пока открыто
   * окно 1.
   */
  async submitFileStep(): Promise<void> {
    await this.waitForClickDelay();
    await test.step(`Нажать кнопку до перехода к окну 2 [локатор=${this.continueButton}]`, () =>
      expect(async () => {
        if (!(await this.availableToInput.isVisible())) await this.click(this.continueButton);
        await expect(this.availableToInput).toBeVisible({ timeout: common.continueWaitMs });
      }).toPass({ timeout: common.pageLoadTimeoutMs }));
  }

  /**
   * Шаг 4: вводит "AVAILABLE TO" (один тег) и "PRIVATE COMMENTS".
   * @param email Email пользователя.
   * @param comments Текст "Private comments".
   */
  async fillDetails(email: string, comments: string): Promise<void> {
    while ((await this.removeTagButtons.count()) > 0) {
      const before = await this.removeTagButtons.count();
      await this.click(this.removeTagButtons.first());
      await this.waitFor(this.availableToTags.nth(before - 1), 'detached');
    }
    await this.click(this.availableToInput);
    await this.fill(this.availableToInput, email, { sensitive: true });
    await this.press(this.availableToInput, 'Enter');
    await this.waitFor(this.availableToTags.first());
    await this.fill(this.privateCommentsInput, comments);
  }

  /**
   * Шаг 5: нажимает "Submit", ждёт создания и списка, который приложение загрузило после создания.
   * @returns Запись новой конфигурации из ответа списка, который получило приложение.
   */
  async submitConfiguration(): Promise<RestrictedRecord> {
    const { name } = this.archive;
    const created = this.waitForApi(common.api.restricted, 'POST');
    const listed = this.waitForListRecords((_url, records) =>
      records.some((record) => record.name === name),
    );
    await this.click(this.submitButton);
    this.isSubmitted = true;
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    const records = await test.step(`Дождаться списка после создания [название=${name}]`, () =>
      listed);
    const record = records.find((item) => item.name === name);
    if (!record) throw new Error(`Нет конфигурации ${name} в списке`);
    this.createdId = record.id;
    await this.waitFor(this.wizard, 'detached');
    return record;
  }

  /**
   * Открывает визард "Edit" созданной конфигурации (поиск по названию → 3dot → "Edit") для чтения
   * сохранённых значений; карточку приложение загружает само.
   */
  async openCreatedEditWizard(): Promise<void> {
    const { name } = this.archive;
    await this.openRestrictedTab();
    await this.readOwnRecords();
    const row = this.findRow(name);
    await this.waitFor(row);
    await this.click(row.locator('app-context-menu'));
    const details = this.waitForApi(common.api.details.replace(':id', String(this.createdId)));
    await this.click(this.findMenuItem(common.texts.edit));
    await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    await this.checkTextContains(this.fileStep, common.texts.editStep1);
    await this.waitFor(this.privateCommentsInput, 'attached');
  }

  /**
   * Проверяет теги "Available to" визарда: один тег, равный ожидаемому Email без учёта регистра.
   * @param email Ожидаемый Email.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkAvailableToTag(email: string, expectedResult: string): Promise<void> {
    await this.checkElementCount(this.availableToTags, 1, expectedResult);
    const tag = await this.getAttribute(this.availableToTags, 'value', { required: true });
    await this.checkEqual(
      tag.toLowerCase(),
      email.toLowerCase(),
      'Тег "Available to" (без учёта регистра)',
      expectedResult,
    );
  }

  /**
   * Удаляет конфигурацию этого прогона через UI: поиск по названию → 3dot → "Delete" → "Delete".
   * Удаляется только своя строка (уникальное название с меткой попытки); пока на стенде идёт
   * обработка, стенд отвечает на удаление ошибкой — тогда вкладка открывается заново и удаление
   * повторяется.
   */
  async deleteOwnConfiguration(): Promise<void> {
    const { name } = this.archive;
    await test.step(`Выполнить удаление своей конфигурации через меню строки [имя=${name}]`, () =>
      expect(async () => {
        await this.openRestrictedTab();
        const own = await this.readOwnRecords();
        if (own.length === 0) return;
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
      }).toPass({ timeout: common.processingWaitMs, intervals: [common.processingPollMs] }));
  }

  /**
   * Cleanup: ждёт завершения обработки своей конфигурации (во время обработки удаление недоступно)
   * и удаляет её вместе с загруженным архивом. Чужие данные не трогаются.
   */
  async cleanCase(): Promise<void> {
    if (!this.isSubmitted) return;
    const { name } = this.archive;
    try {
      await this.waitForProcessingFinished(name, (record) => record.name === name);
    } finally {
      await this.deleteOwnConfiguration();
    }
  }

  /**
   * Сценарий AA-901278-001: создание Restricted-конфигурации с действительным архивом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 5.2.
   */
  static async checkRestrictedConfigurationCreation({
    cloudPidsRestrictedCreateValidPage: page,
    expectedResult,
  }: CloudPidsRestrictedCreateValidFixtures): Promise<void> {
    const { archive } = page;
    const { availableTo, privateComments } = data;
    const expectedVersion = await page.readExpectedVersion();
    // Шаг 1: "Add configuration".
    await page.openAddWizard();
    // Шаг 2: действительный архив в "CONFIGURATION FILE".
    await page.attachArchive();
    await page.checkValue(page.versionInput, String(expectedVersion), data.expectedVersion);
    await page.checkValue(page.configurationNameInput, archive.name, data.expectedName);
    // Шаг 3: "Continue" без изменения "CONFIGURATION NAME" и "VERSION".
    await page.submitFileStep();
    await page.checkTextContains(page.detailsStep, data.texts.addStep2);
    // Шаг 4: "AVAILABLE TO" и "PRIVATE COMMENTS".
    await page.fillDetails(availableTo, privateComments);
    // Шаг 5: "Submit".
    const record = await page.submitConfiguration();
    // 5.1: новая конфигурация в обработке.
    await page.checkEqual(
      record.inProcessing,
      true,
      'Новая конфигурация в обработке',
      data.expectedProcessing,
    );
    await page.checkTextContains(
      page.findRow(archive.name),
      common.texts.processing,
      data.expectedProcessing,
    );
    // 5.2: "Available to" и "Private comments" созданной конфигурации равны значениям визарда.
    await page.checkEqual(
      record.privateComments,
      privateComments,
      'Private comments созданной конфигурации',
      expectedResult,
    );
    await page.waitForProcessingFinished(archive.name, ({ id }) => id === record.id);
    await page.openCreatedEditWizard();
    await page.checkAvailableToTag(availableTo, expectedResult);
    await page.checkValue(page.privateCommentsInput, privateComments, expectedResult);
  }
}
