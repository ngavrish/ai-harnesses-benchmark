import { test, type Locator } from '@playwright/test';
import { CLOUD_PIDS_RESTRICTED_APPLY_ERROR as restricted } from '../testdata/cloudPidsRestrictedApplyError.js';
import {
  CLOUD_PIDS_RESTRICTED_SIDE_PANEL as data,
  type SidePanelValues,
} from '../testdata/cloudPidsRestrictedSidePanel.js';
import { CloudPidsRestrictedApplyErrorPage } from './CloudPidsRestrictedApplyErrorPage.js';

type CloudPidsRestrictedSidePanelFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedSidePanelFixtures.js').test>[2]
>[0];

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
 * Restricted-конфигурации с полями "Available to" и "Private comments".
 */
export class CloudPidsRestrictedSidePanelPage extends CloudPidsRestrictedApplyErrorPage {
  /** Идентификатор тестовой конфигурации кейса (0 — ещё не найдена). */
  private sidePanelConfigurationId = 0;

  /**
   * Находит поле поиска над таблицей.
   * @returns Локатор поля ввода.
   */
  get searchInput(): Locator {
    return this.page.locator(
      `app-table-filter-search input[placeholder="${data.searchPlaceholder}"]`,
    );
  }

  /**
   * Находит строку тестовой конфигурации кейса в таблице.
   * @returns Локатор строки.
   */
  get caseRow(): Locator {
    return this.findRow(data.archiveFile.name);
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
   * Подставляет идентификатор тестовой конфигурации в путь API.
   * @param template Путь API с ":id".
   * @returns Путь API конфигурации кейса.
   */
  buildCasePath(template: string): string {
    if (!this.sidePanelConfigurationId) throw new Error('Нет идентификатора тестовой конфигурации');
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
   * Находит конфигурации кейса этого варианта по названию.
   * @returns Идентификаторы по возрастанию.
   */
  override async findCaseIds(): Promise<number[]> {
    const { name } = data.archiveFile;
    return (await this.readRecords())
      .filter((record) => record.name === name)
      .map((record) => record.id)
      .sort((left, right) => left - right);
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
   * Читает карточку тестовой конфигурации через API.
   * @returns Карточка конфигурации.
   */
  async readCaseDetails(): Promise<ConfigurationDetails> {
    return this.readApi<ConfigurationDetails>(this.buildCasePath(data.api.details));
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

  /** Проверяет, что стенд принимает новый логин "Available to" (зарегистрированный пользователь). */
  async validateUpdatedLogin(): Promise<void> {
    const response = await this.sendBrowserRequest('POST', data.api.validateAvailableTo, {
      items: data.updated.availableTo,
    });
    if (response.status !== 200)
      throw new Error(`POST ${data.api.validateAvailableTo}: HTTP ${response.status}`);
    const { invalidItems } = JSON.parse(response.body) as { invalidItems: string[] };
    if (invalidItems.length > 0)
      throw new Error('Preconditions не выполнены: стенд не принимает новый логин "Available to"');
  }

  /**
   * Возвращает через API заданные значения "Available to" и "Private comments" и проверяет их.
   * @param values Значения полей.
   */
  async resetValuesByApi(values: SidePanelValues): Promise<void> {
    const details = await this.readCaseDetails();
    if (this.isMatchingValues(details, values)) return;
    const availableTo = await this.sendBrowserRequest(
      'PATCH',
      this.buildCasePath(data.api.availableTo),
      { items: values.availableTo },
    );
    const comments = await this.sendBrowserRequest(
      'PATCH',
      this.buildCasePath(data.api.privateComments),
      { comments: values.privateComments },
    );
    if (availableTo.status !== 200 || comments.status !== 200)
      throw new Error(
        `PATCH значений конфигурации: HTTP ${availableTo.status}, ${comments.status}`,
      );
    if (!this.isMatchingValues(await this.readCaseDetails(), values))
      throw new Error(`Значения конфигурации ${data.archiveFile.name} не сохранились через API`);
  }

  /** Открывает вкладку "RESTRICTED" и ищет тестовую конфигурацию по названию. */
  async openCaseRow(): Promise<void> {
    await this.openRestrictedTab();
    const { name } = data.archiveFile;
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === restricted.api.restricted &&
        new URL(response.url()).searchParams.get('search') === name,
      { timeout: restricted.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.fill(this.searchInput, name);
    await this.waitForOkResponse(listed, 'GET поиск restricted-конфигурации');
    await this.waitFor(this.caseRow);
  }

  /**
   * Preconditions: вход администратором, тестовая конфигурация варианта (создаётся при отсутствии),
   * зафиксированные исходные значения, вкладка "RESTRICTED" со строкой тестовой конфигурации.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedTab();
    if ((await this.findCaseIds()).length === 0) {
      await this.waitForProcessingFinished('все', () => true);
      await this.createCaseConfiguration();
    }
    const [id, ...duplicates] = await this.findCaseIds();
    if (id === undefined)
      throw new Error(`Preconditions не выполнены: нет конфигурации ${data.archiveFile.name}`);
    this.sidePanelConfigurationId = id;
    await this.deleteConfigurations(duplicates);
    await this.validateUpdatedLogin();
    // Блокировка обработки общая для стенда: сохранения не должны попасть на чужую обработку.
    await this.waitForProcessingFinished('все', () => true);
    await this.resetValuesByApi(data.original);
    await this.openCaseRow();
  }

  /** Шаг 1: нажимает версию в строке тестовой конфигурации и ждёт карточку и боковую панель. */
  async selectCaseConfiguration(): Promise<void> {
    const details = this.waitForApi(this.buildCasePath(data.api.details));
    await this.click(this.caseVersionCell);
    await this.waitForOkResponse(details, 'GET карточка restricted-конфигурации');
    await this.waitFor(this.findPairContent(data.pairKeys.name));
  }

  /**
   * Вводит логины "AVAILABLE TO" на боковой панели (прежние теги удаляются) и сохраняет поле (✓).
   * @param logins Логины.
   * @returns HTTP-статус сохранения.
   */
  async updateAvailableTo(logins: readonly string[]): Promise<number> {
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
    const saved = this.waitForApi(this.buildCasePath(data.api.availableTo), 'PATCH');
    await this.click(this.availableToSaveButton);
    return (await saved).status();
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
   * Cleanup: вводит исходные значения на боковой панели; при сбое панели — через API.
   * Тестовая конфигурация остаётся на стенде для следующих прогонов.
   */
  override async cleanCase(): Promise<void> {
    if (!this.sidePanelConfigurationId) return;
    try {
      const details = await this.readCaseDetails();
      if (!this.isMatchingValues(details, data.original)) {
        // Повторное открытие вкладки закрывает режим редактирования, если тест упал посреди него.
        await this.openCaseRow();
        await this.selectCaseConfiguration();
        const { availableTo, privateComments } = data.original;
        const statuses: number[] = [];
        if (!this.isMatchingValues({ ...details, privateComments }, data.original))
          statuses.push(await this.updateAvailableTo(availableTo));
        if ((details.privateComments ?? '') !== privateComments)
          statuses.push(await this.updatePrivateComments(privateComments));
        if (statuses.some((status) => status !== 200))
          throw new Error(`PATCH на панели: HTTP ${statuses.join(', ')}`);
      }
    } catch (error) {
      test.info().annotations.push({ type: 'cleanup-warning', description: String(error) });
    }
    await this.resetValuesByApi(data.original);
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
    await page.selectCaseConfiguration();
    const details = await page.readCaseDetails();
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
    // 2.1 Оба поля сохранены и показаны на панели; карточка API содержит новые значения.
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
    const saved = await page.readCaseDetails();
    await page.checkDeepEqual(
      {
        availableTo: normalizeLogins(saved.availableToItems),
        privateComments: saved.privateComments,
      },
      {
        availableTo: normalizeLogins(updated.availableTo),
        privateComments: updated.privateComments,
      },
      '2.1 Значения конфигурации в API после правки на панели',
      expectedResult,
    );
  }
}
