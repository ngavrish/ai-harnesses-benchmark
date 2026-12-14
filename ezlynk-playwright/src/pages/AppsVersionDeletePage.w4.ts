import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Response,
} from '@playwright/test';
import { buildApkPackage } from '../testdata/apkPackage.js';
import { APPS_VERSION_DELETE as data, generateRunVersions } from '../testdata/appsVersionDelete.w4.js';
import { WebPageObject } from './WebPageObject.w4.js';

type AppsVersionDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/appsVersionDeleteFixtures.w4.js').test>[2]
>[0];

/** Номер версии приложения: имя и код. */
type VersionNumber = { versionName: string; versionCode: number };

/** Прочитанное состояние окна подтверждения удаления и списка до подтверждения. */
type ConfirmationState = {
  modalVisible: boolean;
  title: string;
  version: string;
  message: boolean;
  testRowVisible: boolean;
  deleteRequests: number;
};

/**
 * Собирает номер версии так, как он показан в столбце названия.
 * @param version Имя и код версии.
 * @returns Номер версии вида "9013.19.1234567890".
 */
function formatVersion({ versionName, versionCode }: VersionNumber): string {
  return `${versionName}.${versionCode}`;
}

/**
 * Приводит текст к сравнимому виду: пробельные последовательности схлопываются, края обрезаются.
 * @param text Текст со страницы.
 * @returns Нормализованный текст.
 */
function normalizeText(text: string | null): string {
  return (text ?? '').replace(/\s+/gu, ' ').trim();
}

/**
 * Убирает все пробельные символы: текст окна может быть разбит по элементам без пробелов.
 * @param text Текст со страницы или из данных.
 * @returns Текст без пробельных символов.
 */
function removeWhitespace(text: string | null): string {
  return (text ?? '').replace(/\s+/gu, '');
}

/**
 * Проверяет, что ответ — первая порция списка версий "APPS".
 * @param response Ответ браузера.
 * @param applicationId Идентификатор приложения фильтра; без него подходит любое приложение.
 * @returns true для GET первой порции списка.
 */
function isFirstListPage(response: Response, applicationId?: number): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.apps &&
    (url.searchParams.get('skip') ?? '0') === '0' &&
    (applicationId === undefined || url.searchParams.get('applicationId') === `${applicationId}`)
  );
}

/**
 * Проверяет, что ответ относится к пути и HTTP-методу.
 * @param response Ответ браузера.
 * @param method HTTP-метод.
 * @param path Путь запроса.
 * @returns true, если метод и путь совпадают.
 */
function isRequest(response: Response, method: string, path: string): boolean {
  return response.request().method() === method && new URL(response.url()).pathname === path;
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions": мастер "Add version" и удаление версии. */
export class AppsVersionDeletePage extends WebPageObject {
  /** Версии и комментарий этого запуска (свои для каждого экземпляра страницы). */
  private readonly run = generateRunVersions();

  /** Идентификатор созданной версии-компаньона. */
  private companionId: number | undefined;

  /** Идентификатор созданной тестовой версии. */
  private testVersionId: number | undefined;

  /** Был ли нажат Confirm мастера (после этого нужен cleanup). */
  private creationStarted = false;

  /** Количество запросов DELETE тестовой версии с момента нажатия корзины. */
  private deleteRequests = 0;

  /** Статус ответа DELETE тестовой версии после подтверждения. */
  private deleteStatus: number | undefined;

  /** Число DELETE тестовой версии непосредственно перед нажатием Delete в окне. */
  private deleteRequestsBeforeConfirm: number | undefined;

  /** Исчезла ли строка тестовой версии после подтверждения. */
  private testRowRemoved = false;

  /** Обработчик запросов, считающий DELETE тестовой версии; снимается в cleanup. */
  private deleteListener: ((request: Request) => void) | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное приложение в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка приложений.
   */
  get applicationDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит кнопку "Add version".
   * @returns Локатор кнопки.
   */
  get addVersionButton(): Locator {
    return this.page.locator('app-ezlynk-display-app-version-create-button');
  }

  /**
   * Находит окно мастера "Add version".
   * @returns Локатор модального окна мастера.
   */
  get wizard(): Locator {
    return this.page
      .locator('app-modal')
      .filter({ has: this.page.locator('app-modal-wizard-step') });
  }

  /**
   * Находит выпадающий список приложения в мастере.
   * @returns Локатор поля выбора приложения.
   */
  get wizardAppMatch(): Locator {
    return this.wizard.locator('app-dropdown[formcontrolname="appTypes"] app-dropdown-match');
  }

  /**
   * Находит пункт "Test app" раскрытого списка приложений мастера.
   * @returns Локатор пункта списка.
   */
  get wizardAppItem(): Locator {
    return this.wizard
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${data.application.name}\\s*$`, 'u') });
  }

  /**
   * Находит поле выбора APK-файла мастера.
   * @returns Локатор input[type=file].
   */
  get apkInput(): Locator {
    return this.wizard.locator('input[type="file"][accept=".apk"]');
  }

  /**
   * Находит видимую кнопку Next текущего шага мастера.
   * @returns Локатор кнопки Next.
   */
  get wizardNextButton(): Locator {
    return this.wizard
      .locator(`app-button[test-id$="${data.testIdSuffixes.next}"]`)
      .filter({ visible: true });
  }

  /**
   * Находит поле "Private comments" второго шага мастера.
   * @returns Локатор textarea.
   */
  get commentsInput(): Locator {
    return this.wizard.locator('textarea[name="privateComments"]');
  }

  /**
   * Находит видимую кнопку Confirm шага "Confirm adding version".
   * @returns Локатор кнопки Confirm.
   */
  get wizardConfirmButton(): Locator {
    return this.wizard
      .locator('app-button')
      .filter({ hasText: /^\s*Confirm\s*$/u })
      .filter({ visible: true });
  }

  /**
   * Находит боковую панель версии (экземпляр с полем версии).
   * @returns Локатор панели.
   */
  get sidePanel(): Locator {
    return this.page.locator('app-table-view-details').filter({
      has: this.page.locator(`app-pair-content[test-id$="${data.testIdSuffixes.version}"]`),
    });
  }

  /**
   * Находит значение поля версии боковой панели.
   * @returns Локатор значения версии.
   */
  get panelVersion(): Locator {
    return this.sidePanel.locator(`app-pair-content[test-id$="${data.testIdSuffixes.version}"]`);
  }

  /**
   * Находит видимый значок корзины ("Delete version") на панели действий.
   * @returns Локатор значка корзины.
   */
  get trashButton(): Locator {
    return this.page
      .locator(`app-panel-action-bar app-button-icon[test-id$="${data.testIdSuffixes.delete}"]`)
      .filter({ visible: true });
  }

  /**
   * Находит окно подтверждения удаления.
   * @returns Локатор app-delete-modal.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок окна подтверждения удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит значение "Version:" окна подтверждения удаления.
   * @returns Локатор значения версии.
   */
  get deleteModalVersion(): Locator {
    return this.deleteModal.locator('.g-value-container .value');
  }

  /**
   * Находит кнопку Delete окна подтверждения удаления.
   * @returns Локатор кнопки Delete.
   */
  get deleteModalButton(): Locator {
    return this.deleteModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/u });
  }

  /**
   * Находит строку версии в списке по точному тексту столбца названия.
   * @param version Имя и код версии.
   * @returns Локатор строки версии.
   */
  locateRow(version: VersionNumber): Locator {
    const name = formatVersion(version).replaceAll('.', '\\.');
    return this.page
      .locator('app-table-body app-table-body-row')
      .filter({ has: this.page.locator('.name', { hasText: new RegExp(`^\\s*${name}\\s*$`) }) });
  }

  /**
   * Строит абсолютный адрес стенда по пути.
   * @param path Путь страницы или API.
   * @returns Абсолютный адрес.
   */
  buildUrl(path: string): string {
    return new URL(path, data.credentials.baseUrl).href;
  }

  /**
   * Подключает ожидание ответа API до действия, которое отправляет запрос.
   * @param method HTTP-метод.
   * @param path Путь запроса.
   * @returns Ожидание ответа; неожиданный отказ без await не роняет процесс.
   */
  waitForApiResponse(method: string, path: string): Promise<Response> {
    const pending = this.page.waitForResponse((response) => isRequest(response, method, path), {
      timeout: data.requestTimeoutMs,
    });
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${data.routes.portal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.portal), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Открывает вкладку "APPS" и ждёт первую порцию списка версий.
   */
  async openAppsTab(): Promise<void> {
    const list = this.page.waitForResponse(isFirstListPage, { timeout: data.loginTimeoutMs });
    list.catch(() => undefined);
    await test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, async () => {
      await this.page.goto(this.buildUrl(data.routes.apps), { timeout: data.loginTimeoutMs });
    });
    await test.step(`Дождаться списка версий [api=${data.api.apps}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий не загрузился: ${response.status()}`);
    });
    await this.waitFor(this.addVersionButton);
  }

  /**
   * Открывает мастер "Add version"; потерянный клик повторяется до появления окна.
   * @param version Номер версии, которую создаёт мастер.
   */
  async openAddVersionWizard(version: string): Promise<void> {
    await test.step(`Открыть мастер Add version [версия=${version}]`, () =>
      expect(async () => {
        if (!(await this.wizardAppMatch.isVisible())) await this.addVersionButton.click();
        await expect(this.wizardAppMatch).toBeVisible({ timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
  }

  /**
   * Выбирает приложение "Test app" в выпадающем списке мастера.
   */
  async selectApplication(): Promise<void> {
    const { name } = data.application;
    await test.step(`Выбрать приложение в мастере [приложение=${name}]`, async () => {
      await expect(async () => {
        if (!(await this.wizardAppItem.isVisible())) await this.wizardAppMatch.click();
        await expect(this.wizardAppItem).toBeVisible({ timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs });
      await this.wizardAppItem.click();
    });
    await this.checkTextContains(this.wizardAppMatch, name);
  }

  /**
   * Передаёт сгенерированный APK в поле файла и ждёт успешной предзагрузки.
   * @param version Имя и код версии в манифесте APK.
   */
  async attachApk(version: VersionNumber): Promise<void> {
    const fileName = `aa901319-${version.versionCode}.apk`;
    const buffer = buildApkPackage({ packageName: data.application.packageName, ...version });
    const preupload = this.waitForApiResponse('POST', data.api.preupload);
    await test.step(`Выполнить загрузку APK [файл=${fileName}]`, async () => {
      await this.apkInput.setInputFiles({ name: fileName, mimeType: data.apkMimeType, buffer });
    });
    await test.step(`Дождаться предзагрузки APK [api=${data.api.preupload}]`, async () => {
      const response = await preupload;
      const text = await response.text();
      if (response.status() !== 200)
        throw new Error(`Preconditions: предзагрузка APK вернула ${response.status()}: ${text}`);
    });
  }

  /**
   * Нажимает Next текущего шага мастера до появления признака следующего шага.
   * Повторный клик выполняется только пока следующий шаг не показан, чтобы не пропустить шаг.
   * @param step Название текущего шага для отчёта.
   * @param nextStep Элемент, появляющийся на следующем шаге.
   */
  async clickWizardNext(step: string, nextStep: Locator): Promise<void> {
    await test.step(`Нажать кнопку Next мастера [шаг=${step}]`, () =>
      expect(async () => {
        if (!(await nextStep.isVisible())) await this.wizardNextButton.click();
        await expect(nextStep).toBeVisible({ timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
  }

  /**
   * Нажимает Confirm мастера, ждёт сохранения версии, закрытия мастера и перезагрузки списка.
   * Потерянный клик повторяется, пока запрос создания версии не отправлен.
   * @param version Номер создаваемой версии для отчёта.
   * @returns Идентификатор созданной версии.
   */
  async confirmAdding(version: string): Promise<number> {
    let posted = false;
    /**
     * Отмечает отправку запроса создания версии.
     * @param request Исходящий запрос страницы.
     */
    const recordPost = (request: Request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === data.api.apps)
        posted = true;
    };
    const created = this.waitForApiResponse('POST', data.api.apps);
    const list = this.page.waitForResponse(
      (response) => isFirstListPage(response, data.application.id),
      { timeout: data.requestTimeoutMs },
    );
    list.catch(() => undefined);
    const timeout = data.clickTimeoutMs;
    this.page.on('request', recordPost);
    try {
      await test.step(`Нажать кнопку Confirm мастера [версия=${version}]`, () =>
        expect(async () => {
          this.creationStarted = true;
          if (!posted) await this.wizardConfirmButton.click();
          await expect.poll(() => posted, { timeout }).toBe(true);
        }).toPass({ timeout: data.loginTimeoutMs }));
    } finally {
      this.page.off('request', recordPost);
    }
    const id = await test.step(`Дождаться сохранения версии [api=${data.api.apps}]`, async () => {
      const response = await created;
      const text = await response.text();
      if (response.status() !== 200)
        throw new Error(`Preconditions: создание версии вернуло ${response.status()}: ${text}`);
      const body = JSON.parse(text) as { id?: unknown };
      if (typeof body.id !== 'number')
        throw new Error(`Preconditions: в ответе создания версии нет id: ${text}`);
      return body.id;
    });
    await this.waitFor(this.wizard, 'hidden');
    await test.step(`Дождаться списка Test app [api=${data.api.apps}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий не загрузился: ${response.status()}`);
    });
    return id;
  }

  /**
   * Создаёт версию "Test app" через мастер "Add version".
   * @param version Имя и код создаваемой версии.
   * @returns Идентификатор созданной версии.
   */
  async addVersion(version: VersionNumber): Promise<number> {
    const label = formatVersion(version);
    await this.openAddVersionWizard(label);
    await this.selectApplication();
    await this.attachApk(version);
    await this.clickWizardNext('APK', this.commentsInput);
    await this.fill(this.commentsInput, this.run.privateComments);
    await this.clickWizardNext('Private comments', this.wizardConfirmButton);
    const id = await this.confirmAdding(label);
    await this.waitFor(this.locateRow(version));
    return id;
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "APPS", версия-компаньон и тестовая
   * версия "Test app" созданы через "Add version", список показывает обе.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAppsTab();
    this.companionId = await this.addVersion(this.run.companion);
    this.testVersionId = await this.addVersion(this.run.testVersion);
    await this.checkText(this.applicationDropdown, data.application.name);
    await this.checkVisibility([
      this.locateRow(this.run.companion),
      this.locateRow(this.run.testVersion),
    ]);
  }

  /**
   * Шаг 1: выбирает тестовую версию в списке и ждёт боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется до появления панели;
   * уже выбранную строку повторно не нажимает, чтобы не снять выбор.
   */
  async selectTestVersion(): Promise<void> {
    const version = formatVersion(this.run.testVersion);
    const row = this.locateRow(this.run.testVersion);
    await test.step(`Выбрать версию приложения [версия=${version}]`, () =>
      expect(async () => {
        const rowClasses = ((await row.getAttribute('class')) ?? '').split(/\s+/u);
        if (!rowClasses.includes('selected')) await row.click();
        await expect(this.panelVersion).toHaveText(version, { timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
  }

  /**
   * Шаг 2: нажимает корзину боковой панели и ждёт окно подтверждения; с этого момента считает
   * запросы DELETE тестовой версии. Повторный клик — только пока окно не появилось.
   */
  async openDeleteConfirmation(): Promise<void> {
    const path = `${data.api.apps}/${this.testVersionId}`;
    this.deleteListener = (request: Request) => {
      if (request.method() === 'DELETE' && new URL(request.url()).pathname === path)
        this.deleteRequests++;
    };
    this.page.on('request', this.deleteListener);
    await test.step(`Нажать значок корзины [версия=${formatVersion(this.run.testVersion)}]`, () =>
      expect(async () => {
        const modalShown = await this.deleteModalTitle.isVisible();
        if (!modalShown && this.deleteRequests === 0) await this.trashButton.click();
        await expect(this.deleteModalTitle).toBeVisible({ timeout: data.clickTimeoutMs });
      })
        .toPass({ timeout: data.loginTimeoutMs })
        // Если окно так и не появилось, это фиксирует проверка 2.1, а не тайм-аут действия.
        .catch(() => undefined));
  }

  /**
   * Читает текст элемента, если он есть на странице; иначе возвращает пустую строку без ожидания.
   * @param locator Локатор элемента.
   * @returns Текст DOM элемента или пустая строка.
   */
  async readOptionalText(locator: Locator): Promise<string> {
    return (await locator.count()) ? ((await locator.first().textContent()) ?? '') : '';
  }

  /**
   * Читает окно подтверждения и наличие тестовой версии в списке на экране до подтверждения.
   * Заголовок может выводиться заглавными через CSS, поэтому читается textContent.
   * @returns Состояние окна и списка.
   */
  readConfirmation(): Promise<ConfirmationState> {
    const version = formatVersion(this.run.testVersion);
    return test.step(`Прочитать окно подтверждения [версия=${version}]`, async () => {
      const modalText = removeWhitespace(await this.readOptionalText(this.deleteModal));
      return {
        modalVisible: await this.deleteModalTitle.isVisible(),
        title: normalizeText(await this.readOptionalText(this.deleteModalTitle)),
        version: normalizeText(await this.readOptionalText(this.deleteModalVersion)),
        message: modalText.includes(removeWhitespace(data.deleteModal.message)),
        testRowVisible: await this.locateRow(this.run.testVersion).isVisible(),
        deleteRequests: this.deleteRequests,
      };
    });
  }

  /**
   * Ждёт состояния элемента и возвращает результат вместо ошибки: итог проверяет assert пункта.
   * @param locator Локатор элемента.
   * @param state Ожидаемое состояние.
   * @returns true, если состояние достигнуто за тайм-аут.
   */
  waitForState(locator: Locator, state: 'visible' | 'detached'): Promise<boolean> {
    return test.step(`Дождаться состояния элемента [локатор=${locator}, состояние=${state}]`, () =>
      locator.waitFor({ state, timeout: data.requestTimeoutMs }).then(
        () => true,
        () => false,
      ));
  }

  /**
   * Шаг 3: нажимает Delete в окне подтверждения, ждёт ответ DELETE и исчезновения строки.
   * Запоминает число DELETE до нажатия; потерянный клик повторяется, пока новый DELETE не отправлен.
   */
  async confirmDeletion(): Promise<void> {
    const path = `${data.api.apps}/${this.testVersionId}`;
    const deleted = this.waitForApiResponse('DELETE', path);
    const timeout = data.clickTimeoutMs;
    const before = this.deleteRequests;
    this.deleteRequestsBeforeConfirm = before;
    await test.step(`Нажать кнопку Delete окна подтверждения [api=${path}]`, () =>
      expect(async () => {
        if (this.deleteRequests === before) await this.deleteModalButton.click();
        await expect.poll(() => this.deleteRequests, { timeout }).toBeGreaterThan(before);
      }).toPass({ timeout: data.loginTimeoutMs }));
    await test.step(`Дождаться ответа на удаление версии [api=${path}]`, async () => {
      this.deleteStatus = (await deleted).status();
    });
    this.testRowRemoved = await this.waitForState(this.locateRow(this.run.testVersion), 'detached');
  }

  /**
   * Открывает вкладку "APPS" с фильтром "Test app" заново и ждёт первую порцию списка, которую
   * запрашивает само приложение: так список на экране отражает текущее состояние стенда.
   * @param purpose Назначение перезагрузки для отчёта.
   */
  async openTestAppList(purpose: string): Promise<void> {
    const route = `${data.routes.apps}?applicationId=${data.application.id}`;
    const list = this.page.waitForResponse(
      (response) => isFirstListPage(response, data.application.id),
      { timeout: data.loginTimeoutMs },
    );
    list.catch(() => undefined);
    await test.step(`Открыть заново вкладку APPS [путь=${route}, цель=${purpose}]`, async () => {
      await this.page.goto(this.buildUrl(route), { timeout: data.loginTimeoutMs });
    });
    await test.step(`Дождаться списка Test app [api=${data.api.apps}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список версий не загрузился: ${response.status()}`);
    });
    await this.checkText(this.applicationDropdown, data.application.name);
  }

  /**
   * Открывает список "Test app" заново и читает с экрана, какие версии этого запуска в нём есть.
   * @returns Число строк тестовой версии и видимость строки компаньона.
   */
  async readReloadedList(): Promise<{ testRows: number; companionRowVisible: boolean }> {
    await this.openTestAppList('проверка 3.1');
    const companion = this.locateRow(this.run.companion);
    await this.waitForState(companion, 'visible');
    return {
      testRows: await this.locateRow(this.run.testVersion).count(),
      companionRowVisible: await companion.isVisible(),
    };
  }

  /**
   * Cleanup: удаляет свою версию через UI — строка → корзина → Delete — и ждёт ответ на DELETE,
   * который отправило приложение (по id, если он известен). Нет строки — версия уже удалена.
   * @param version Имя и код своей версии (уникальны для запуска).
   * @param id Идентификатор своей версии, если ответ создания успел прийти.
   */
  async deleteOwnVersion(version: VersionNumber, id: number | undefined): Promise<void> {
    const label = formatVersion(version);
    const row = this.locateRow(version);
    const isListed =
      await test.step(`Дождаться строки своей версии в списке [версия=${label}]`, () =>
        row.waitFor({ timeout: data.cleanupRowTimeoutMs }).then(
          () => true,
          () => false,
        ));
    if (!isListed) return;
    await test.step(`Выбрать свою версию для cleanup [версия=${label}]`, () =>
      expect(async () => {
        const rowClasses = ((await row.getAttribute('class')) ?? '').split(/\s+/u);
        if (!rowClasses.includes('selected')) await row.click();
        await expect(this.panelVersion).toHaveText(label, { timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
    await test.step(`Открыть окно подтверждения для cleanup [версия=${label}]`, () =>
      expect(async () => {
        if (!(await this.deleteModalButton.isVisible())) await this.trashButton.click();
        await expect(this.deleteModalButton).toBeVisible({ timeout: data.clickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
    const path = id === undefined ? `${data.api.apps}/` : `${data.api.apps}/${id}`;
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        (id === undefined
          ? new URL(response.url()).pathname.startsWith(path)
          : new URL(response.url()).pathname === path),
      { timeout: data.requestTimeoutMs },
    );
    deleted.catch(() => undefined);
    await this.click(this.deleteModalButton);
    const response = await test.step(`Дождаться удаления своей версии [api=${path}]`, () =>
      deleted);
    if (!response.ok()) throw new Error(`удаление ${label}: HTTP ${response.status()}`);
    await this.waitForState(row, 'detached');
  }

  /**
   * Cleanup: через UI удаляет только версии, созданные этим запуском: компаньона и тестовую версию,
   * если сценарий её не удалил. Чужие версии и остатки других запусков не трогает.
   */
  async cleanCase(): Promise<void> {
    if (this.deleteListener) this.page.off('request', this.deleteListener);
    if (!this.creationStarted) return;
    const own: { version: VersionNumber; id: number | undefined }[] = [];
    if (this.deleteStatus !== 200)
      own.push({ version: this.run.testVersion, id: this.testVersionId });
    own.push({ version: this.run.companion, id: this.companionId });
    await this.openTestAppList('cleanup');
    const failures: string[] = [];
    for (const { version, id } of own) {
      try {
        await this.deleteOwnVersion(version, id);
      } catch (error) {
        failures.push(`${formatVersion(version)}: ${String(error)}`);
      }
    }
    if (failures.length) throw new Error(`Cleanup: версии не удалены: ${failures.join(', ')}`);
  }

  /**
   * Сценарий AA-901319-001: удаление версии приложения выполняется только после подтверждения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkDeleteConfirmation({
    appsVersionDeletePage: page,
    expectedResult,
  }: AppsVersionDeleteFixtures): Promise<void> {
    // Шаг 1: выбрать тестовую версию в списке.
    await page.selectTestVersion();
    // Шаг 2: нажать корзину на боковой панели.
    await page.openDeleteConfirmation();
    const confirmation = await page.readConfirmation();
    // 2.1: окно подтверждения с тестовой версией; версия ещё в списке, DELETE не отправлен.
    await page.checkDeepEqual(
      confirmation,
      {
        modalVisible: true,
        title: data.deleteModal.title,
        version: formatVersion(page.run.testVersion),
        message: true,
        testRowVisible: true,
        deleteRequests: 0,
      },
      '2.1 Окно подтверждения удаления показано, тестовая версия остаётся в списке',
      data.expected.confirmation,
    );
    // Шаг 3: подтвердить удаление.
    await page.confirmDeletion();
    const testRows = await page.locateRow(page.run.testVersion).count();
    const companionRowVisible = await page.locateRow(page.run.companion).isVisible();
    const reloaded = await page.readReloadedList();
    // 3.1: до нажатия Delete DELETE не отправлялся, после — ровно один и успешный; строки тестовой
    // версии нет ни сразу, ни в заново загруженном списке; компаньон остаётся.
    await page.checkDeepEqual(
      {
        deleteRequestsBeforeConfirm: page.deleteRequestsBeforeConfirm,
        deleteRequests: page.deleteRequests,
        deleteStatus: page.deleteStatus,
        testRowRemoved: page.testRowRemoved,
        testRows,
        companionRowVisible,
        testRowsAfterReload: reloaded.testRows,
        companionRowAfterReload: reloaded.companionRowVisible,
      },
      {
        deleteRequestsBeforeConfirm: 0,
        deleteRequests: 1,
        deleteStatus: 200,
        testRowRemoved: true,
        testRows: 0,
        companionRowVisible: true,
        testRowsAfterReload: 0,
        companionRowAfterReload: true,
      },
      '3.1 Тестовая версия удалена из списка',
      expectedResult,
    );
  }
}
