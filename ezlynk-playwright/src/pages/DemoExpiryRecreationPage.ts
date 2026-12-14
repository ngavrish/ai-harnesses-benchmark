import { test, type APIResponse, type JSHandle, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  DEMO_EXPIRY_RECREATION as data,
  type DemoExpiryTechnician,
} from '../testdata/demoExpiryRecreation.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.js';

type DemoExpiryRecreationFixtures = Parameters<
  Parameters<typeof import('../testdata/demoExpiryRecreationFixtures.js').test>[2]
>[0];

/** Состояние demo-профиля по API: есть, удалён или неизвестно (сбой запроса, опрос продолжается). */
export type DemoState = 'exists' | 'deleted' | `unknown: ${string}`;

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные буквы рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`, flags);
}

/**
 * Сеанс техника кейса AA-900461-001: корневая папка Cal ID, визард "View demo" с выбором
 * baseline-профиля A и конфигурации A, страница "ECU EDITOR" с окном "DISCLAIMER", ожидание
 * удаления demo-профиля через 48 часов по API и страница "Ooops" удалённого профиля.
 */
export class DemoExpiryRecreationPage extends WebPageObject {
  /** Обещание в странице: браузер дочитал ответы, без которых визард игнорирует "Next" шага 1. */
  private wizardLoads: JSHandle<{ received: Promise<void> }> | undefined;

  /** Время браузера (performance.now) последнего нажатия кнопки визарда. */
  private lastButtonClickAt: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей сеанса техника.
   * @param page Браузерная страница сеанса.
   * @param technician Техник сеанса: A или B.
   */
  constructor(
    readonly page: Page,
    readonly technician: DemoExpiryTechnician,
  ) {
    super();
  }

  /**
   * Находит кнопку "+ New" корневой папки Cal ID.
   * @returns Локатор кнопки.
   */
  get addButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button').first();
  }

  /**
   * Находит пункт "View demo" меню кнопки "+ New".
   * @returns Локатор пункта меню.
   */
  get viewDemoOption(): Locator {
    return this.page.getByText(data.viewDemoOption, { exact: true }).first();
  }

  /**
   * Находит отображаемый шаг визарда; скрытые шаги имеют класс hidden-step.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок активного шага визарда.
   * @returns Локатор заголовка.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит загруженный в скрытом шаге 2 список demo-бинарных файлов.
   * @returns Локатор пунктов списка шага 2.
   */
  get hiddenBinaryItems(): Locator {
    return this.page.locator('app-modal-wizard-step.select-demo-binary .binary-list__item');
  }

  /**
   * Находит кнопку подвала активного шага визарда по тексту.
   * @param text Текст кнопки: Next или Open.
   * @returns Локатор кнопки.
   */
  findWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text, 'i') });
  }

  /**
   * Находит плашку baseline-профиля активного шага по названию.
   * @param name Название baseline-профиля.
   * @returns Локатор плашки; выбранная плашка получает класс selected.
   */
  findBinaryItem(name: string): Locator {
    return this.wizardStep.locator('.binary-list__item').filter({
      has: this.page.locator('.binary__name', { hasText: buildExactPattern(name) }),
    });
  }

  /**
   * Находит конфигурацию активного шага по названию.
   * @param name Название конфигурации.
   * @returns Локатор опции; выбранная опция получает класс check.
   */
  findConfigItem(name: string): Locator {
    return this.wizardStep.locator('.list-item._config').filter({
      has: this.page.locator('.list-item__config-name', { hasText: buildExactPattern(name) }),
    });
  }

  /**
   * Находит заголовок портала страницы.
   * @returns Локатор заголовка ("ECU EDITOR" для ECU Editor).
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title .single-title');
  }

  /**
   * Находит модальное окно "DISCLAIMER" demo-профиля.
   * @returns Локатор окна.
   */
  get disclaimerModal(): Locator {
    return this.page.locator('.demo-disclaimer-container');
  }

  /**
   * Находит заголовок окна "DISCLAIMER".
   * @returns Локатор заголовка.
   */
  get disclaimerTitle(): Locator {
    return this.disclaimerModal.locator('.modal-header h4');
  }

  /**
   * Находит иконку крестика окна "DISCLAIMER".
   * @returns Локатор иконки закрытия.
   */
  get disclaimerCloseIcon(): Locator {
    return this.disclaimerModal.locator('.modal-header img');
  }

  /**
   * Находит текст плейсхолдера страницы "not found".
   * @returns Локатор текста плейсхолдера.
   */
  get notFoundMessage(): Locator {
    return this.page.locator('.not-found-page-error p');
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
   * Выполняет вход техником сеанса и выбирает портал TECHNICIAN.
   */
  async logInTechnician(): Promise<void> {
    const { email, password } = data.credentials[this.technician];
    await test.step(`Открыть форму входа [учётная_запись=${this.technician}]`, async () => {
      await this.page.goto(data.credentials.baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.logInButton }));
    await test.step(`Дождаться входа в портал [учётная_запись=${this.technician}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText(data.accessNow, { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает корневую папку тестового Cal ID на вкладке PUBLIC и дожидается кнопки "+ New".
   */
  async openCalIdRoot(): Promise<void> {
    await test.step(`Открыть корневую папку Cal ID [путь=${data.routes.publicFolder}]`, async () => {
      await this.page.goto(this.buildUrl(data.routes.publicFolder), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.addButton);
  }

  /**
   * Выполняет Preconditions сеанса: вход техником и корневая папка Cal ID.
   */
  async prepareSession(): Promise<void> {
    await this.logInTechnician();
    await this.openCalIdRoot();
  }

  /**
   * Подписывается в странице на завершение загрузки ответов визарда (тела ответов, а не заголовки).
   */
  async rememberWizardLoads(): Promise<void> {
    const paths = data.api.wizardLoads;
    this.wizardLoads =
      await test.step(`Запомнить загрузку в странице [запросы=${paths.join(', ')}]`, () =>
        this.page.evaluateHandle((expectedPaths) => {
          const startedAt = performance.now();
          const received = new Promise<void>((resolve) => {
            const pending = new Set(expectedPaths);
            const observer = new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (entry.startTime >= startedAt) pending.delete(new URL(entry.name).pathname);
              }
              if (pending.size === 0) {
                observer.disconnect();
                resolve();
              }
            });
            observer.observe({ type: 'resource', buffered: true });
          });
          return { received };
        }, paths));
  }

  /**
   * Дожидается в странице тел ответов визарда и списка demo-файлов скрытого шага 2.
   */
  async waitForWizardLoaded(): Promise<void> {
    const loads = this.wizardLoads;
    if (!loads) throw new Error('Визард "View demo" не открыт');
    await test.step(`Дождаться загрузки в странице [запросы=${data.api.wizardLoads.join(', ')}]`, () =>
      loads.evaluate((state) => state.received));
    await this.waitFor(this.hiddenBinaryItems.first(), 'attached');
  }

  /**
   * Дожидается в браузере задержки app-button после предыдущего нажатия кнопки визарда.
   */
  async waitForClickDelay(): Promise<void> {
    const previous = this.lastButtonClickAt;
    if (previous === undefined) return;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(
        (until) => performance.now() >= until,
        previous + data.buttonClickDelayMs,
      ));
  }

  /**
   * Нажимает кнопку подвала визарда не раньше задержки app-button и запоминает время нажатия.
   * @param text Текст кнопки: Next или Open.
   */
  async clickWizardButton(text: string): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.findWizardButton(text));
    this.lastButtonClickAt =
      await test.step(`Запомнить время нажатия кнопки [кнопка=${text}]`, () =>
        this.page.evaluate(() => performance.now()));
  }

  /**
   * Нажимает "+ New", выбирает "View demo" и дожидается данных визарда.
   */
  async openViewDemo(): Promise<void> {
    this.lastButtonClickAt = undefined;
    await this.rememberWizardLoads();
    await this.click(this.addButton);
    await this.click(this.viewDemoOption);
    await this.checkText(this.wizardStepTitle, buildExactPattern(data.stepTitles.vehicles, 'i'));
    await this.waitForWizardLoaded();
  }

  /**
   * Выбирает пункт списка шага визарда и проверяет отметку выбора.
   * @param item Плашка baseline-профиля или опция конфигурации.
   * @param selectedClass Класс выбранного пункта.
   */
  async selectItem(item: Locator, selectedClass: RegExp): Promise<void> {
    await this.click(item);
    await this.checkClass(item, selectedClass);
  }

  /**
   * Проверяет, что пункт списка шага визарда доступен: он один и отображается.
   * @param item Локатор плашки baseline-профиля или опции конфигурации.
   * @param expectedResult Пункт Expected results.
   */
  async checkListed(item: Locator, expectedResult: string): Promise<void> {
    await this.checkElementCount(item, 1, expectedResult);
    await this.checkVisibility(item, expectedResult);
  }

  /**
   * Нажимает "Open" и дожидается страницы ECU Editor в текущей вкладке.
   */
  async openDemo(): Promise<void> {
    await this.clickWizardButton('Open');
    await test.step(`Дождаться страницы ECU Editor [путь=${data.routes.editor}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.editor), {
        timeout: data.demoOpenTimeoutMs,
      });
    });
  }

  /**
   * Проходит визард "View demo" из корневой папки Cal ID с baseline-профилем A и конфигурацией A;
   * с пунктами Expected results проверяет доступность baseline-профиля и конфигурации.
   * @param expected Пункты Expected results; без них доступность проверяется как подготовка.
   * @param expected.binary Пункт шага "2. Select demo binary".
   * @param expected.config Пункт шага "3. Select configuration".
   */
  async createDemoFromA(expected?: { binary: string; config: string }): Promise<void> {
    await this.openViewDemo();
    await this.clickWizardButton('Next');
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      expected?.binary,
    );
    const binary = this.findBinaryItem(data.baselineA);
    if (expected) await this.checkListed(binary, expected.binary);
    await this.selectItem(binary, /\bselected\b/);

    await this.clickWizardButton('Next');
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.configuration, 'i'),
      expected?.config,
    );
    const config = this.findConfigItem(data.configA);
    if (expected) await this.checkListed(config, expected.config);
    await this.selectItem(config, /\bcheck\b/);

    await this.clickWizardButton('Next');
    await this.checkText(this.wizardStepTitle, buildExactPattern(data.stepTitles.viewDemo, 'i'));
    await this.openDemo();
  }

  /**
   * Строит шаблон адреса ECU Editor demo-профиля с URL возврата в корневую папку Cal ID.
   * @returns Регулярное выражение адреса.
   */
  buildEditorUrlPattern(): RegExp {
    const editor = formatRegExpLiteral(this.buildUrl(data.routes.editor));
    const returnUrl = formatRegExpLiteral(encodeURIComponent(data.routes.publicFolder));
    return new RegExp(`^${editor}\\d+\\?ecuProfileReturnUrl=${returnUrl}$`);
  }

  /**
   * Читает ID demo-профиля из адреса ECU Editor.
   * @returns Идентификатор demo ECU-профиля.
   */
  readDemoProfileId(): number {
    return Number(new URL(this.page.url()).pathname.slice(data.routes.editor.length));
  }

  /**
   * Подготовка: техник A создаёт demo-профиль из A и A и проверяет, что открылся ECU Editor.
   * @returns Сохранённый адрес ECU Editor.
   */
  async createInitialDemo(): Promise<string> {
    await this.createDemoFromA();
    await this.checkUrl(this.page, this.buildEditorUrlPattern());
    await this.checkVisibility(this.disclaimerTitle);
    return this.page.url();
  }

  /**
   * Проверяет страницу "ECU EDITOR" нового demo-профиля с окном "DISCLAIMER" в той же вкладке.
   * @param otherIds ID ранее созданных demo-профилей, от которых должен отличаться новый.
   * @param expectedResult Пункт Expected results.
   * @param finalExpectedResult Текст итогового шага теста для последней проверки пункта.
   * @returns ID открытого demo-профиля.
   */
  async checkNewDemoOpened(
    otherIds: number[],
    expectedResult: string,
    finalExpectedResult = expectedResult,
  ): Promise<number> {
    await this.checkUrl(this.page, this.buildEditorUrlPattern(), {}, expectedResult);
    await this.checkEqual(
      this.page.context().pages().length,
      1,
      'число вкладок после "Open"',
      expectedResult,
    );
    const demoId = this.readDemoProfileId();
    for (const otherId of otherIds) {
      await this.checkEqual(
        demoId === otherId,
        false,
        `совпадение ID demo-профиля ${demoId} с ранее созданным ${otherId}`,
        expectedResult,
      );
    }
    await this.checkText(
      this.portalTitle,
      buildExactPattern(data.editorTitle, 'i'),
      expectedResult,
    );
    await this.checkText(
      this.disclaimerTitle,
      buildExactPattern(data.disclaimerTitle, 'i'),
      finalExpectedResult,
    );
    return demoId;
  }

  /**
   * Запрашивает API в cookie-сессии браузерного профиля техника.
   * @param path Путь API.
   * @returns Ответ API.
   */
  fetchApi(path: string): Promise<APIResponse> {
    return this.page.request.get(this.buildUrl(path), {
      failOnStatusCode: false,
      maxRedirects: 0,
    });
  }

  /**
   * Определяет, что ответ API получен без аутентифицированной сессии: 401/403/419 или переадресация.
   * @param response Ответ API.
   * @returns true, если сессия истекла.
   */
  isSessionLost(response: APIResponse): boolean {
    const status = response.status();
    return data.sessionLostStatuses.includes(status) || (status >= 300 && status < 400);
  }

  /**
   * Подготовка: при истёкшей сессии выполняет вход техником сеанса заново.
   */
  async ensureSignedIn(): Promise<void> {
    const response =
      await test.step(`Прочитать сессию техника [учётная_запись=${this.technician}, запрос=${data.api.sessionInfo}]`, () =>
        this.fetchApi(data.api.sessionInfo));
    if (response.ok()) return;
    await this.logInTechnician();
  }

  /**
   * Переводит ответ API demo-профиля в его состояние.
   * @param response Ответ GET demo-профиля.
   * @returns Состояние demo-профиля.
   */
  async detectDemoState(response: APIResponse): Promise<DemoState> {
    if (response.ok()) return 'exists';
    const body = await response.text();
    if (response.status() === data.deletedStatus) {
      try {
        if ((JSON.parse(body) as { error?: unknown }).error === data.deletedError) return 'deleted';
      } catch {
        // Не JSON — состояние неизвестно, ниже возвращается описание ответа.
      }
    }
    return `unknown: HTTP ${response.status()} ${body.slice(0, 200)}`;
  }

  /**
   * Читает состояние demo-профиля по API; при истёкшей сессии входит заново и повторяет запрос.
   * Сбой запроса или входа не прерывает опрос: возвращается его описание.
   * @param demoId ID demo-профиля.
   * @returns Состояние demo-профиля.
   */
  readDemoState(demoId: number): Promise<DemoState> {
    const path = `${data.api.profileMaps}${demoId}`;
    return test.step(`Прочитать состояние demo-профиля [запрос=${path}]`, async (): Promise<DemoState> => {
      try {
        let response = await this.fetchApi(path);
        if (this.isSessionLost(response)) {
          await this.logInTechnician();
          response = await this.fetchApi(path);
        }
        return await this.detectDemoState(response);
      } catch (error) {
        return `unknown: ${String(error).slice(0, 200)}`;
      }
    });
  }

  /**
   * Шаг 1: ждёт истечения 48 часов с момента создания demo-профиля и его удаления стендом,
   * опрашивая API каждые 10 минут; удаление раньше 48 часов — нарушение пункта.
   * @param demoId ID demo-профиля.
   * @param createdAt Время создания demo-профиля (Date.now).
   * @param expectedResult Пункт Expected results.
   */
  async waitForDemoDeletion(
    demoId: number,
    createdAt: number,
    expectedResult: string,
  ): Promise<void> {
    const expiresAt = createdAt + data.lifetimeMs;
    const earliestDeletionAt = expiresAt - data.clockToleranceMs;
    const path = `${data.api.profileMaps}${demoId}`;
    let earlyDeletionAt: number | undefined;
    await this.recordCheck(
      `Проверить удаление demo-профиля [запрос=${path}, ожидается=${data.deletedError}]`,
      async () => {
        await expect
          .poll(
            async () => {
              // Состояние читается на каждом шаге опроса: так сессия техника не простаивает 48 часов.
              const state = await this.readDemoState(demoId);
              const now = Date.now();
              if (now >= earliestDeletionAt) return state;
              if (state === 'deleted') earlyDeletionAt ??= now;
              return `48 часов не истекли (${state})`;
            },
            {
              message: `demo-профиль ${demoId} удалён после 48 часов с момента создания`,
              // Таймаут 0 у expect.poll означает «без ограничения», поэтому не меньше 1 мс.
              timeout: Math.max(expiresAt + data.graceMs - Date.now(), 1),
              intervals: [data.pollIntervalMs],
            },
          )
          .toBe('deleted');
      },
      expectedResult,
    );
    await this.checkUndefined(
      earlyDeletionAt === undefined ? undefined : (earlyDeletionAt - createdAt) / data.hourMs,
      `часы жизни demo-профиля ${demoId}, если он удалён раньше 48 часов`,
      expectedResult,
    );
  }

  /**
   * Переходит по сохранённому адресу ECU Editor demo-профиля.
   * @param url Сохранённый адрес ECU Editor.
   */
  async openSavedEditor(url: string): Promise<void> {
    await test.step(`Открыть сохранённый адрес ECU Editor [адрес=${url}]`, async () => {
      await this.page.goto(url, { timeout: data.demoOpenTimeoutMs });
    });
  }

  /**
   * Проверяет страницу "ECU EDITOR" удалённого demo-профиля с плейсхолдером "Ooops".
   * @param demoId ID удалённого demo-профиля.
   * @param expectedResult Пункт Expected results.
   */
  async checkDeletedEditor(demoId: number, expectedResult: string): Promise<void> {
    const editor = formatRegExpLiteral(this.buildUrl(`${data.routes.editor}${demoId}`));
    await this.checkUrl(this.page, new RegExp(`^${editor}(\\?|$)`), {}, expectedResult);
    await this.checkText(
      this.portalTitle,
      buildExactPattern(data.editorTitle, 'i'),
      expectedResult,
    );
    await this.checkText(
      this.notFoundMessage,
      buildExactPattern(data.notFoundText),
      expectedResult,
    );
  }

  /**
   * Cleanup сеанса: закрывает ECU Editor крестиком окна "DISCLAIMER" или уходом в папку Cal ID.
   */
  async closeEditor(): Promise<void> {
    if (this.page.isClosed()) return;
    if (!this.page.url().startsWith('http')) return;
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.editor)) return;
    if (await this.disclaimerCloseIcon.isVisible()) {
      await this.click(this.disclaimerCloseIcon);
    } else {
      await this.openCalIdRoot();
    }
    await test.step(`Дождаться выхода из ECU Editor [путь=${data.routes.editor}]`, async () => {
      await this.page.waitForURL((url) => !url.pathname.startsWith(data.routes.editor), {
        timeout: data.demoOpenTimeoutMs,
      });
    });
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor во всех сеансах, даже если один из них упал.
   * @param sessions Сеансы техников кейса.
   */
  static async closeAllEditors(sessions: DemoExpiryRecreationPage[]): Promise<void> {
    await cleanUpAll(sessions.map((session) => () => session.closeEditor()));
  }

  /**
   * Сценарий AA-900461-001: через 48 часов стенд удаляет demo-профиль техника A, сохранённый
   * адрес открывает "ECU EDITOR" с плейсхолдером "Ooops"; техник A создаёт новый demo-профиль из
   * baseline-профиля A и конфигурации A, техник B независимо создаёт свой из тех же данных.
   * @param fixtures Сеансы техников, сохранённый адрес, ID и время создания demo-профиля, текст ожидаемого результата.
   */
  static async checkDemoExpiryRecreation({
    demoExpirySessions: { techA, techB, savedUrl, deletedDemoId, createdAt },
    expectedResult,
  }: DemoExpiryRecreationFixtures): Promise<void> {
    // Шаг 1: дождаться истечения 48 часов с момента создания demo-профиля.
    await techA.waitForDemoDeletion(deletedDemoId, createdAt, data.expected.deleted);

    // Подготовка после ожидания: сессии могли истечь; техник B снова в корневой папке Cal ID.
    await techA.ensureSignedIn();
    await techB.ensureSignedIn();
    await techB.openCalIdRoot();

    // Шаг 2: перейти по сохранённому адресу demo-профиля.
    await techA.openSavedEditor(savedUrl);
    await techA.checkDeletedEditor(deletedDemoId, data.expected.notFound);

    // Шаги 3–10: техник A из корневой папки Cal ID создаёт новый demo-профиль из A и A.
    await techA.openCalIdRoot();
    await techA.createDemoFromA({
      binary: data.expected.firstBinary,
      config: data.expected.firstConfig,
    });
    const newDemoId = await techA.checkNewDemoOpened([deletedDemoId], data.expected.firstDemo);

    // Шаги 11–18: техник B создаёт demo-профиль из A и A.
    await techB.createDemoFromA({
      binary: data.expected.secondBinary,
      config: data.expected.secondConfig,
    });
    await techB.checkNewDemoOpened(
      [deletedDemoId, newDemoId],
      data.expected.secondDemo,
      expectedResult,
    );
  }
}
