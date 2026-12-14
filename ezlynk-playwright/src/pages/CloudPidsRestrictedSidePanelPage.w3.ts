import { expect, test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as restricted } from '../testdata/cloudPidsRestrictedApplyError.w3.js';
import {
  CLOUD_PIDS_RESTRICTED_SIDE_PANEL as data,
  type SidePanelValues,
} from '../testdata/cloudPidsRestrictedSidePanel.w3.js';
import { CloudPidsRestrictedApplyErrorPage } from './CloudPidsRestrictedApplyErrorPage.w3.js';

type CloudPidsRestrictedSidePanelFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSidePanelFixtures.w3.js').test>[2]
>[0];

/** Запись списка restricted-конфигураций из ответа поиска, который получило приложение. */
type RestrictedRecord = { id: number; name: string };

/** Результат сохранения "Available to": отклонённые стендом логины и HTTP-статус сохранения. */
type SaveAvailableToResult = { invalidItems: string[]; status: number };

/** Путь карточки restricted-конфигурации, которую приложение запрашивает при выборе строки. */
const DETAILS_PATH = /^\/api\/admin\/cloudpids\/configurations\/restricted\/\d+$/;

/** Карточка restricted-конфигурации: данные боковой панели. */
type ConfigurationDetails = {
  id: number;
  name: string;
  version: number;
  size: number;
  contains?: number | null;
  modifiedAt: string;
  privateComments?: string | null;
  availableToItems?: string[] | null;
};

/**
 * Приводит список логинов к виду для сравнения (стенд хранит их заглавными).
 * @param items Логины "Available to".
 * @returns Логины в нижнем регистре.
 */
function normalizeLogins(items: readonly string[] | null | undefined): string[] {
  return (items ?? []).map((item) => item.toLowerCase());
}

/**
 * Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps": боковая панель выбранной
 * Restricted-конфигурации с полями "Available to" и "Private comments". Всё состояние читается
 * с экрана и из ответов, которые приложение само получает на действия пользователя.
 */
export class CloudPidsRestrictedSidePanelPage extends CloudPidsRestrictedApplyErrorPage {
  /** Идентификатор тестовой конфигурации кейса (0 — ещё не выбрана на экране). */
  private sidePanelConfigurationId = 0;

  /**
   * Находит поле поиска над таблицей.
   * @returns Локатор поля ввода.
   */
  override get searchInput(): Locator {
    return this.page.locator(
      `app-table-filter-search input[placeholder="${data.searchPlaceholder}"]`,
    );
  }

  /**
   * Находит строку тестовой конфигурации кейса в таблице (первую, если их несколько).
   * @returns Локатор строки.
   */
  get caseRow(): Locator {
    return this.findRow(data.archiveFile.name).first();
  }

  /**
   * Находит ячейку версии строки тестовой конфигурации (нажатие имени скачивает архив).
   * @returns Локатор ячейки.
   */
  get caseVersionCell(): Locator {
    return this.caseRow.locator('.configuration-version');
  }

  /**
   * Находит боковую панель выбранной конфигурации (хост панели имеет нулевую высоту,
   * поэтому видимость проверяется по вложенным элементам).
   * @returns Локатор панели.
   */
  get sidePanel(): Locator {
    return this.page.locator('app-table-view-details').filter({ hasText: data.panelTitle });
  }

  /**
   * Находит значение пары боковой панели по подписи.
   * @param key Подпись: Version, Name, Size, Contains или Modified at.
   * @returns Локатор значения.
   */
  findPairContent(key: string): Locator {
    return this.sidePanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key').getByText(key, { exact: true }) })
      .locator('app-pair-content');
  }

  /**
   * Находит заголовок блока боковой панели.
   * @param title Текст заголовка.
   * @returns Локатор заголовка.
   */
  findPanelHeader(title: RegExp): Locator {
    return this.sidePanel.locator('app-panel-header .title').filter({ hasText: title });
  }

  /**
   * Находит поле "AVAILABLE TO" боковой панели.
   * @returns Локатор поля.
   */
  get availableToField(): Locator {
    return this.sidePanel.locator('app-email-or-agent-id-multiple-input');
  }

  /**
   * Находит поле ввода логинов "AVAILABLE TO".
   * @returns Локатор поля ввода.
   */
  get availableToInput(): Locator {
    return this.availableToField.locator('.tagify__input');
  }

  /**
   * Находит теги логинов "AVAILABLE TO".
   * @returns Локатор тегов.
   */
  get availableToTags(): Locator {
    return this.availableToField.locator('tag.tagify__tag');
  }

  /**
   * Находит кнопку сохранения "AVAILABLE TO" (✓).
   * @returns Локатор кнопки.
   */
  get availableToSaveButton(): Locator {
    return this.availableToField.locator('.save-control__button-ok');
  }

  /**
   * Находит поле "Private comments" боковой панели.
   * @returns Локатор поля.
   */
  get commentsField(): Locator {
    return this.sidePanel.locator('app-textarea');
  }

  /**
   * Находит карандаш редактирования "Private comments".
   * @returns Локатор кнопки.
   */
  get commentsEditButton(): Locator {
    return this.commentsField.locator('.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода "Private comments" в режиме редактирования.
   * @returns Локатор textarea.
   */
  get commentsInput(): Locator {
    return this.commentsField.locator('textarea');
  }

  /**
   * Находит показанный текст "Private comments".
   * @returns Локатор текста.
   */
  get commentsPreview(): Locator {
    return this.commentsField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит кнопку сохранения "Private comments" (✓).
   * @returns Локатор кнопки.
   */
  get commentsSaveButton(): Locator {
    return this.commentsField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Подставляет идентификатор выбранной тестовой конфигурации в путь сохранения панели.
   * @param template Путь API с ":id".
   * @returns Путь API конфигурации кейса.
   */
  buildCasePath(template: string): string {
    if (!this.sidePanelConfigurationId) throw new Error('Тестовая конфигурация не выбрана');
    return template.replace(':id', String(this.sidePanelConfigurationId));
  }

  /**
   * Открывает страницу стенда с таймаутом загрузки страницы: загрузка стенда бывает дольше
   * общего таймаута метода WebPageObject.goto.
   * @param path Путь страницы.
   */
  async openStandPage(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, this.baseUrl).href, {
        timeout: restricted.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /** Открывает вкладку "RESTRICTED" и ждёт таблицы и кнопки "Add configuration". */
  override async openRestrictedTab(): Promise<void> {
    const list = this.waitForApi(restricted.api.restricted);
    await this.openStandPage(restricted.routes.restrictedTab);
    await this.waitForOkResponse(list, 'GET список restricted-конфигураций');
    await this.waitFor(this.addConfigurationButton);
    await this.waitForClickDelay();
  }

  /**
   * Входит администратором; после входа стенд иногда не завершает загрузку "/", поэтому
   * портал ждётся до фиксации навигации.
   */
  override async logIn(): Promise<void> {
    const { email, password } = restricted.admin;
    await this.page.context().clearCookies();
    await this.openStandPage(restricted.routes.login);
    await this.waitFor(this.emailInput);
    await this.fill(this.emailInput, email, { sensitive: true });
    await this.fill(this.passwordInput, password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(restricted.api.login, 'POST');
    await this.click(this.logInButton);
    await this.waitForOkResponse(login, 'POST вход администратора');
    await test.step(`Дождаться ухода со страницы входа [путь=${restricted.routes.login}]`, () =>
      this.page.waitForURL((url) => !url.pathname.toLowerCase().startsWith('/account/login'), {
        timeout: restricted.pageLoadTimeoutMs,
        waitUntil: 'commit',
      }));
  }

  /**
   * Ищет тестовую конфигурацию варианта полем "Search by configuration name or version" и читает
   * записи из ответа поиска, который получило само приложение.
   * @returns true, если конфигурация с названием архива варианта есть в результатах поиска.
   */
  async findCaseConfiguration(): Promise<boolean> {
    const { name } = data.archiveFile;
    const listPath = restricted.api.restricted;
    const found: { records?: RestrictedRecord[] } = {};
    const listed = this.page.waitForResponse(
      async (response) => {
        if (response.request().method() !== 'GET' || !response.ok()) return false;
        const url = new URL(response.url());
        if (url.pathname.toLowerCase() !== listPath) return false;
        if (url.searchParams.get('search') !== name) return false;
        const body = (await response.json().catch(() => null)) as {
          records?: RestrictedRecord[];
        } | null;
        found.records = body?.records;
        return found.records !== undefined;
      },
      { timeout: restricted.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.fill(this.searchInput, name);
    await test.step(`Дождаться ответа API [путь=${listPath}, поиск=${name}]`, () => listed);
    return (found.records ?? []).some((record) => record.name === name);
  }

  /** Создаёт тестовую конфигурацию кейса мастером "Add configuration" без "Available to" и комментария. */
  override async createCaseConfiguration(): Promise<void> {
    const file = data.archiveFile;
    await this.click(this.addConfigurationButton);
    await this.waitFor(this.fileStep);
    await this.attachArchive(file);
    await this.submitFileStep();
    const created = this.waitForApi(restricted.api.restricted, 'POST');
    await this.click(this.submitButton);
    await this.waitForOkResponse(created, 'POST создание restricted-конфигурации');
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Проверяет, что значения карточки равны заданным (логины — без учёта регистра).
   * @param details Карточка конфигурации.
   * @param values Ожидаемые значения.
   * @returns true при совпадении.
   */
  isMatchingValues(details: ConfigurationDetails, values: SidePanelValues): boolean {
    return (
      JSON.stringify(normalizeLogins(details.availableToItems)) ===
        JSON.stringify(normalizeLogins(values.availableTo)) &&
      (details.privateComments ?? '') === values.privateComments
    );
  }

  /**
   * Открывает вкладку "RESTRICTED" и находит тестовую конфигурацию поиском по названию.
   * @returns true, если строка тестовой конфигурации показана.
   */
  async openCaseRow(): Promise<boolean> {
    await this.openRestrictedTab();
    if (!(await this.findCaseConfiguration())) return false;
    await this.waitFor(this.caseRow);
    return true;
  }

  /**
   * Шаг 1: нажимает версию в строке тестовой конфигурации, ждёт боковую панель и читает карточку
   * из ответа, который приложение получило при выборе строки (из него же — идентификатор).
   * @returns Карточка конфигурации.
   */
  async selectCaseConfiguration(): Promise<ConfigurationDetails> {
    const details = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        DETAILS_PATH.test(new URL(response.url()).pathname.toLowerCase()),
      { timeout: restricted.pageLoadTimeoutMs },
    );
    details.catch(() => undefined);
    await this.click(this.caseVersionCell);
    const response = await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    const card = (await response.json()) as ConfigurationDetails;
    this.sidePanelConfigurationId = card.id;
    await this.waitFor(this.findPairContent(data.pairKeys.name));
    return card;
  }

  /**
   * Вводит на боковой панели заданные значения "Available to" и "Private comments" (только
   * отличающиеся от карточки) и проверяет статусы сохранений, которые отправило приложение.
   * @param details Карточка конфигурации, прочитанная при выборе строки.
   * @param values Значения полей.
   */
  async fillPanelValues(details: ConfigurationDetails, values: SidePanelValues): Promise<void> {
    const statuses: number[] = [];
    if (!this.isMatchingValues({ ...details, privateComments: values.privateComments }, values))
      statuses.push(await this.updateAvailableTo(values.availableTo));
    if ((details.privateComments ?? '') !== values.privateComments)
      statuses.push(await this.updatePrivateComments(values.privateComments));
    if (statuses.some((status) => status !== 200))
      throw new Error(`Сохранение значений на панели: HTTP ${statuses.join(', ')}`);
  }

  /**
   * Вводит на боковой панели заданные значения и проверяет их по карточке, которую приложение
   * получает при повторном выборе строки. Повторное открытие вкладки закрывает режим
   * редактирования, если тест упал посреди него.
   * @param values Значения полей.
   */
  async resetValuesOnPanel(values: SidePanelValues): Promise<void> {
    const { name } = data.archiveFile;
    await test.step(`Заполнить поля боковой панели [конфигурация=${name}]`, () =>
      expect(async () => {
        if (!(await this.openCaseRow())) throw new Error(`Нет конфигурации ${name}`);
        const details = await this.selectCaseConfiguration();
        if (this.isMatchingValues(details, values)) return;
        await this.fillPanelValues(details, values);
        await this.openCaseRow();
        if (!this.isMatchingValues(await this.selectCaseConfiguration(), values))
          throw new Error(`Значения конфигурации ${name} не сохранились`);
      }).toPass({
        timeout: restricted.processingWaitMs,
        intervals: [restricted.processingPollMs],
      }));
  }

  /**
   * Preconditions: вход администратором, тестовая конфигурация варианта (создаётся мастером при
   * отсутствии), зафиксированные исходные значения, вкладка "RESTRICTED" со строкой конфигурации.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    if (!(await this.openCaseRow())) {
      // Блокировка обработки общая для стенда: создание ждёт окончания чужой обработки.
      await this.waitForProcessingFinished('все', () => true);
      await this.openRestrictedTab();
      await this.createCaseConfiguration();
    }
    // Сохранения не должны попасть на чужую обработку.
    await this.waitForProcessingFinished('все', () => true);
    // Новый логин "Available to" должен быть известен стенду (незавершённые регистрации стенд
    // со временем удаляет): если стенд его не принял, логин регистрируется формой "Create a login".
    const [login] = data.updated.availableTo;
    if (login && !(await this.readLoginAccepted(login))) {
      try {
        await this.registerRecipientLogin(login);
      } catch (error) {
        // Логин мог зарегистрировать параллельный прогон: решает повторная проверка.
        test.info().annotations.push({ type: 'prep-warning', description: String(error) });
      }
      if (!(await this.readLoginAccepted(login)))
        throw new Error(
          'Preconditions не выполнены: стенд не принимает новый логин "Available to"',
        );
    }
    await this.resetValuesOnPanel(data.original);
    if (!(await this.openCaseRow()))
      throw new Error(`Preconditions не выполнены: нет конфигурации ${data.archiveFile.name}`);
  }

  /**
   * Заменяет теги "AVAILABLE TO" боковой панели заданными логинами (без сохранения).
   * @param logins Логины.
   */
  async fillAvailableToTags(logins: readonly string[]): Promise<void> {
    const removeButtons = this.availableToTags.locator('.tagify__tag__removeBtn');
    for (let count = await removeButtons.count(); count > 0; count--) {
      await this.click(removeButtons.first());
      await this.checkElementCount(this.availableToTags, count - 1);
    }
    for (const [index, login] of logins.entries()) {
      await this.click(this.availableToInput);
      await this.fill(this.availableToInput, login, { sensitive: true });
      await this.press(this.availableToInput, 'Enter');
      await this.checkElementCount(this.availableToTags, index + 1);
    }
  }

  /**
   * Сохраняет поле "AVAILABLE TO" (✓). Приложение сначала проверяет логины на стенде и отправляет
   * сохранение, только если стенд принял все логины.
   * @param hasLogins Есть ли в поле логины (пустое поле приложение не проверяет).
   * @returns Отклонённые стендом логины и HTTP-статус сохранения (0 — сохранение не отправлено).
   */
  async saveAvailableTo(hasLogins: boolean): Promise<SaveAvailableToResult> {
    const validation: { invalidItems?: string[] } = {};
    const validated = this.page.waitForResponse(
      async (response) => {
        if (response.request().method() !== 'POST' || !response.ok()) return false;
        if (new URL(response.url()).pathname.toLowerCase() !== data.api.validateAvailableTo)
          return false;
        const body = (await response.json().catch(() => null)) as {
          invalidItems?: string[];
        } | null;
        validation.invalidItems = body?.invalidItems ?? [];
        return true;
      },
      { timeout: restricted.pageLoadTimeoutMs },
    );
    validated.catch(() => undefined);
    const saved = this.waitForApi(this.buildCasePath(data.api.availableTo), 'PATCH');
    await this.click(this.availableToSaveButton);
    if (hasLogins) {
      const path = data.api.validateAvailableTo;
      await test.step(`Дождаться ответа API [путь=${path}]`, () => validated);
      const invalidItems = validation.invalidItems ?? [];
      if (invalidItems.length > 0) return { invalidItems, status: 0 };
    }
    return { invalidItems: [], status: (await saved).status() };
  }

  /**
   * Вводит логины "AVAILABLE TO" на боковой панели (прежние теги удаляются) и сохраняет поле (✓).
   * @param logins Логины.
   * @returns HTTP-статус сохранения.
   */
  async updateAvailableTo(logins: readonly string[]): Promise<number> {
    await this.fillAvailableToTags(logins);
    const { invalidItems, status } = await this.saveAvailableTo(logins.length > 0);
    if (invalidItems.length > 0)
      throw new Error(`Стенд не принял логины "Available to": ${invalidItems.join(', ')}`);
    return status;
  }

  /**
   * Проверяет на боковой панели, принимает ли стенд логин "Available to": логин вводится в поле
   * и сохраняется (✓), ответ — проверка, которую отправило приложение. Принятый логин остаётся
   * сохранённым, исходные значения возвращает resetValuesOnPanel.
   * @param login Логин.
   * @returns true, если стенд принял логин.
   */
  async readLoginAccepted(login: string): Promise<boolean> {
    if (!(await this.openCaseRow())) throw new Error(`Нет конфигурации ${data.archiveFile.name}`);
    await this.selectCaseConfiguration();
    await this.fillAvailableToTags([login]);
    const { invalidItems, status } = await this.saveAvailableTo(true);
    if (invalidItems.length === 0 && status !== 200)
      throw new Error(`Сохранение "Available to" на панели: HTTP ${status}`);
    return invalidItems.length === 0;
  }

  /**
   * Регистрирует логин формой "Create a login" в отдельном браузерном контексте (сессия
   * администратора не меняется). Подтверждение не нужно: "Available to" принимает
   * зарегистрированный логин.
   * @param login Логин (email).
   */
  async registerRecipientLogin(login: string): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Нет браузера для отдельного контекста регистрации');
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const { signUpRoute, signUpTexts } = data;
      await test.step(`Открыть страницу регистрации [путь=${signUpRoute}]`, async () => {
        await page.goto(new URL(signUpRoute, this.baseUrl).href, {
          timeout: restricted.pageLoadTimeoutMs,
          waitUntil: 'domcontentloaded',
        });
      });
      const password = data.recipientPassword;
      await this.fill(page.locator('input[name="email"]'), login, { sensitive: true });
      await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
      await this.fill(page.locator('input[name="confirmPassword"]'), password, {
        sensitive: true,
      });
      const delayMs = restricted.buttonClickDelayMs;
      await test.step(`Дождаться задержки кнопки [мс=${delayMs}]`, async () => {
        await page.waitForFunction((ms) => performance.now() >= ms, delayMs);
      });
      const document = page.locator('app-legal-document-content:visible');
      const frame = document.locator('iframe[style*="min-height"]');
      const accept = page.locator('app-button.accept-button:visible:not(.disabled)');
      await this.click(page.locator('app-button').filter({ hasText: /^\s*Proceed\s*$/ }));
      await this.waitFor(frame);
      await this.scrollToBottom(document);
      await this.click(accept);
      await this.waitFor(page.getByText(signUpTexts.privacy, { exact: true }));
      const signedUp = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname.toLowerCase() === data.api.signUp,
        { timeout: restricted.pageLoadTimeoutMs },
      );
      signedUp.catch(() => undefined);
      await this.waitFor(frame);
      await this.scrollToBottom(document);
      await this.click(accept);
      const response = await test.step(`Дождаться ответа API [путь=${data.api.signUp}]`, () =>
        signedUp);
      if (!response.ok()) throw new Error(`POST ${data.api.signUp}: HTTP ${response.status()}`);
      await this.waitFor(page.getByText(signUpTexts.checkEmail, { exact: false }).first());
    } finally {
      await context.close();
    }
  }

  /**
   * Вводит текст "Private comments" на боковой панели (карандаш → текст → ✓).
   * @param text Текст комментария.
   * @returns HTTP-статус сохранения.
   */
  async updatePrivateComments(text: string): Promise<number> {
    await this.click(this.commentsEditButton);
    await this.waitFor(this.commentsInput);
    await this.fill(this.commentsInput, text);
    const saved = this.waitForApi(this.buildCasePath(data.api.privateComments), 'PATCH');
    await this.click(this.commentsSaveButton);
    return (await saved).status();
  }

  /**
   * Читает логины тегов "AVAILABLE TO" боковой панели.
   * @returns Логины в нижнем регистре.
   */
  async readPanelLogins(): Promise<string[]> {
    return test.step(`Прочитать теги поля [локатор=${this.availableToTags}]`, async () =>
      normalizeLogins(
        await this.availableToTags.evaluateAll((tags) =>
          tags.map((tag) => tag.getAttribute('value') ?? ''),
        ),
      ));
  }

  /**
   * Cleanup: вводит исходные значения на боковой панели. Тестовая конфигурация варианта остаётся
   * на стенде для следующих прогонов; другие конфигурации не трогаются.
   */
  override async cleanCase(): Promise<void> {
    if (!this.sidePanelConfigurationId) return;
    await this.resetValuesOnPanel(data.original);
  }

  /**
   * Сценарий AA-901305-001: боковая панель Restricted-конфигурации показывает её данные
   * и позволяет править "Available to" и "Private comments".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkSidePanel({
    cloudPidsRestrictedSidePanelPage: page,
    expectedResult,
  }: CloudPidsRestrictedSidePanelFixtures): Promise<void> {
    const { pairKeys, original, updated } = data;
    // Шаг 1: выбрать тестовую Restricted-конфигурацию в списке.
    const details = await page.selectCaseConfiguration();
    // 1.1 Версия.
    const version = page.findPairContent(pairKeys.version);
    await page.checkVisibility(version, data.expectedVersion);
    await page.checkText(version, String(details.version), data.expectedVersion);
    // 1.2 Имя.
    const name = page.findPairContent(pairKeys.name);
    await page.checkVisibility(name, data.expectedName);
    await page.checkText(name, data.archiveFile.name, data.expectedName);
    // 1.3 Размер.
    const size = page.findPairContent(pairKeys.size);
    await page.checkVisibility(size, data.expectedSize);
    await page.checkText(size, `${details.size} bytes`, data.expectedSize);
    // 1.4 "Contains".
    const contains = page.findPairContent(pairKeys.contains);
    await page.checkVisibility(contains, data.expectedContains);
    await page.checkText(contains, data.containsPattern, data.expectedContains);
    // 1.5 "Modified at": формат стенда и тот же текст, что в строке таблицы.
    const modifiedAt = page.findPairContent(pairKeys.modifiedAt);
    await page.checkVisibility(modifiedAt, data.expectedModifiedAt);
    await page.checkText(modifiedAt, data.modifiedAtPattern, data.expectedModifiedAt);
    const modifiedAtText = (await modifiedAt.innerText()).trim();
    await page.checkTextContains(page.caseRow, modifiedAtText, data.expectedModifiedAt);
    // 1.6 Поле "Available to" с исходными (зафиксированными) логинами.
    await page.checkVisibility(
      [page.findPanelHeader(data.availableToTitle), page.availableToInput],
      data.expectedAvailableTo,
    );
    await page.checkDeepEqual(
      await page.readPanelLogins(),
      normalizeLogins(original.availableTo),
      '1.6 Логины поля "Available to" до правки',
      data.expectedAvailableTo,
    );
    // 1.7 Поле "Private comments" с исходным текстом.
    await page.checkVisibility(
      [page.findPanelHeader(data.privateCommentsTitle), page.commentsPreview],
      data.expectedPrivateComments,
    );
    await page.checkText(
      page.commentsPreview,
      original.privateComments,
      data.expectedPrivateComments,
    );
    // Шаг 2: ввести новые значения "Available to" и "Private comments" на боковой панели.
    const availableToStatus = await page.updateAvailableTo(updated.availableTo);
    const commentsStatus = await page.updatePrivateComments(updated.privateComments);
    // 2.1 Оба поля сохранены и показаны на панели; после повторного открытия вкладки карточка,
    // которую приложение получает при выборе строки, содержит новые значения.
    await page.checkEqual(
      availableToStatus,
      200,
      '2.1 HTTP-статус сохранения "Available to"',
      expectedResult,
    );
    await page.checkEqual(
      commentsStatus,
      200,
      '2.1 HTTP-статус сохранения "Private comments"',
      expectedResult,
    );
    await page.checkDeepEqual(
      await page.readPanelLogins(),
      normalizeLogins(updated.availableTo),
      '2.1 Логины поля "Available to" на панели после правки',
      expectedResult,
    );
    await page.checkText(page.commentsPreview, updated.privateComments, expectedResult);
    await page.openCaseRow();
    const saved = await page.selectCaseConfiguration();
    await page.checkDeepEqual(
      {
        availableTo: normalizeLogins(saved.availableToItems),
        privateComments: saved.privateComments,
      },
      {
        availableTo: normalizeLogins(updated.availableTo),
        privateComments: updated.privateComments,
      },
      '2.1 Значения конфигурации после повторного выбора строки',
      expectedResult,
    );
  }
}
