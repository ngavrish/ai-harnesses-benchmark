import { test, type JSHandle, type Locator, type Response } from '@playwright/test';
import { DEMO_NO_BASELINES as data } from '../testdata/demoNoBaselines.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.js';

type DemoNoBaselinesFixtures = Parameters<
  Parameters<typeof import('../testdata/demoNoBaselinesFixtures.js').test>[2]
>[0];

type FieldKey = keyof typeof data.fieldLabels;

/** Значения полей шага "1. Review applicable vehicles", прочитанные из GET /api/calIds/{calId}. */
export type VehicleValues = Record<FieldKey, string>;

type CalIdBody = {
  calId?: string;
  make?: { name?: string } | null;
  yearRange?: { value?: string } | null;
  modelRange?: { name?: string } | null;
  engine?: { name?: string } | null;
  transmission?: { name?: string } | null;
};

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заголовки шагов, заглавные рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${formatLiteralPattern(text)}\\s*$`, flags);
}

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в регулярное выражение.
 */
function formatLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Корневая папка Cal ID на вкладке PUBLIC и подпапка на вкладке DRAFT раздела "ECU Profiles":
 * "+ New" → "View demo" → шаги "1. Review applicable vehicles" и "2. Select demo binary" без
 * baseline-профилей → "Finish"; подготовка подпапки DRAFT через "Create folder" и её удаление через 3dot.
 */
export class DemoNoBaselinesPage extends EcuProfileBinaryDownloadPage {
  /** Обещание в странице: браузер дочитал ответы, без которых визард игнорирует "Next" шага 1. */
  private wizardLoads: JSHandle<{ received: Promise<void> }> | undefined;

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции.
   * @returns Локатор опции дропдауна.
   */
  findMenuOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит опцию "View demo" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get viewDemoOption(): Locator {
    return this.findMenuOption(data.viewDemoOption);
  }

  /**
   * Находит все шаги визарда, включая скрытые.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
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
   * @returns Локатор заголовка (заглавные буквы рисует CSS).
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит поля шага "1. Review applicable vehicles".
   * @returns Локатор пар "название — значение" активного шага.
   */
  get vehicleFields(): Locator {
    return this.wizardStep.locator('app-pair');
  }

  /**
   * Находит элементы ввода внутри полей шага 1: поля ввода, списки и редактируемые блоки.
   * @returns Локатор элементов ввода всех полей.
   */
  get vehicleFieldControls(): Locator {
    return this.vehicleFields.locator(
      'input, textarea, select, app-dropdown, [contenteditable="true"]',
    );
  }

  /**
   * Находит поле шага 1 по названию.
   * @param key Ключ названия поля в данных кейса.
   * @returns Локатор пары "название — значение".
   */
  findVehicleField(key: FieldKey): Locator {
    return this.vehicleFields.filter({
      has: this.page.locator('app-pair-key', { hasText: data.fieldLabels[key] }),
    });
  }

  /**
   * Находит значение поля шага 1 по названию.
   * @param key Ключ названия поля в данных кейса.
   * @returns Локатор содержимого поля.
   */
  findVehicleFieldContent(key: FieldKey): Locator {
    return this.findVehicleField(key).locator('app-pair-content');
  }

  /**
   * Находит кнопку подвала активного шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  findWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text, 'i') });
  }

  /**
   * Находит плейсхолдер пустого списка baseline-профилей активного шага.
   * @returns Локатор плейсхолдера.
   */
  get binaryPlaceholder(): Locator {
    return this.wizardStep.locator('.binary-placeholder');
  }

  /**
   * Находит плашки baseline-профилей активного шага.
   * @returns Локатор плашек.
   */
  get binaryItems(): Locator {
    return this.wizardStep.locator('.binary-list__item');
  }

  /**
   * Находит плейсхолдер скрытого шага 2, отрисованный после загрузки списка baseline-профилей.
   * @returns Локатор плейсхолдера шага "2. Select demo binary".
   */
  get hiddenBinaryPlaceholder(): Locator {
    return this.page.locator('app-modal-wizard-step.select-demo-binary .binary-placeholder');
  }

  /**
   * Находит тексты хлебных крошек страницы.
   * @returns Локатор названий элементов хлебных крошек.
   */
  get breadcrumbTitles(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item .item-title');
  }

  /**
   * Находит открытое модальное окно создания или удаления папки.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.modal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  findModalButton(text: string): Locator {
    return this.modal
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactPattern(text) });
  }

  /**
   * Находит пункт "Delete" открытого меню 3dot строки папки.
   * @returns Локатор пункта меню.
   */
  get deleteMenuItem(): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: buildExactPattern(data.deleteOption) });
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  findFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Подключает ожидание GET списка корневой папки Cal ID или её подпапки.
   * @param listPath Путь API списка вкладки PUBLIC или DRAFT.
   * @param folderId Id подпапки; без него ожидается список корня.
   * @returns Ответ API со списком папки.
   */
  waitForFolderList(listPath: string, folderId?: number): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === listPath &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    // Ошибка ожидания всплывёт в await вызывающего кода; здесь только не даём ей стать необработанной.
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает страницу папки и дожидается её списка и кнопки "+ New".
   * @param path Путь страницы папки.
   * @param listPath Путь API списка вкладки.
   * @param folderId Id подпапки; без него — корень Cal ID.
   * @returns Тело ответа со списком папки.
   */
  async openFolderPage(path: string, listPath: string, folderId?: number): Promise<FolderListBody> {
    const listed = this.waitForFolderList(listPath, folderId);
    await this.openRoute(path);
    const response = await test.step(`Дождаться списка папки [путь=${listPath}]`, () => listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC.
   */
  async openPublicRoot(): Promise<void> {
    await this.openFolderPage(data.routes.publicRoot, data.api.publicList);
  }

  /**
   * Открывает корневую папку Cal ID на вкладке DRAFT.
   * @returns Тело ответа со списком корня.
   */
  async openDraftRoot(): Promise<FolderListBody> {
    return this.openFolderPage(data.routes.draftRoot, data.api.draftList);
  }

  /**
   * Открывает тестовую подпапку Cal ID на вкладке DRAFT.
   * @param folderId Id подпапки.
   */
  async openDraftFolder(folderId: number): Promise<void> {
    await this.openFolderPage(
      `${data.routes.draftRoot}/folder/${folderId}`,
      data.api.draftList,
      folderId,
    );
  }

  /**
   * Выполняет GET API стенда в куках сессии страницы и возвращает JSON ответа.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  async readApi(path: string): Promise<unknown> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.listTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path} вернул ${response.status()}`);
      return response.json();
    });
  }

  /**
   * Читает значения полей шага 1 из GET /api/calIds/{calId}.
   * @returns Ожидаемые значения полей "Make", "Years", "Model", "Engine", "Transmission", "Cal ID".
   */
  async readVehicleValues(): Promise<VehicleValues> {
    const body = (await this.readApi(data.api.calId)) as CalIdBody;
    const values = {
      make: body.make?.name,
      year: body.yearRange?.value,
      model: body.modelRange?.name,
      engine: body.engine?.name,
      transmission: body.transmission?.name,
      calId: body.calId,
    };
    const missing = Object.entries(values)
      .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
      .map(([key]) => key);
    if (missing.length) {
      throw new Error(`В ответе ${data.api.calId} нет значений полей: ${missing.join(', ')}`);
    }
    return values as VehicleValues;
  }

  /**
   * Проверяет Test Data: для Cal ID кейса не существует baseline-профилей; иначе подготовка падает.
   */
  async ensureNoBaselines(): Promise<void> {
    const body = await this.readApi(data.api.baselines);
    if (!Array.isArray(body) || body.length !== 0) {
      throw new Error(
        `Test Data нарушены: ${data.api.baselines} вернул ${JSON.stringify(body)}, ожидается []`,
      );
    }
  }

  /**
   * Удаляет папку текущей таблицы через 3dot → "Delete" → "Delete" в окне предупреждения.
   * @param name Имя папки.
   */
  async deleteFolder(name: string): Promise<void> {
    // Дубли от прерванных прогонов удаляются по одному: берём первую строку и ждём, пока строк станет меньше.
    const rows = this.findFolderRow(name);
    await this.waitFor(rows.first());
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.deleteMenuItem);
    await this.waitFor(
      this.modal.locator('app-modal-title').filter({ hasText: data.deleteModalTitle }),
    );
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.findModalButton(data.deleteOption));
    await deleted;
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Удаляет из корня Cal ID на вкладке DRAFT все папки "AA-900454 <вариант>".
   */
  async deleteCaseFolders(): Promise<void> {
    const { folders = [] } = await this.openDraftRoot();
    const count = folders.filter(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    ).length;
    // Строки дублей сверяются с API до удаления, чтобы не считать недорисованную таблицу.
    await this.checkElementCount(this.findFolderRow(data.folderName), count);
    for (let index = 0; index < count; index += 1) await this.deleteFolder(data.folderName);
  }

  /**
   * Создаёт в корне Cal ID на вкладке DRAFT подпапку "AA-900454 <вариант>" через "+ New" → "Create folder".
   * @returns Id созданной подпапки из обновлённого списка корня.
   */
  async createCaseFolder(): Promise<number> {
    await this.click(this.newButton);
    await this.click(this.findMenuOption(data.createFolderOption));
    await this.fill(this.folderNameInput, data.folderName);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder &&
        response.ok(),
    );
    const listed = this.waitForFolderList(data.api.draftList);
    await this.click(this.findModalButton(data.createButton));
    await created;
    const response = await test.step(`Дождаться списка папки [путь=${data.api.draftList}]`, () =>
      listed);
    await this.waitFor(this.modal, 'detached');
    const { folders = [] } = (await response.json()) as FolderListBody;
    const folder = folders.find(
      (entry) => entry.name === data.folderName && entry.parentId === null,
    );
    if (!folder) throw new Error(`В корне Cal ID на вкладке DRAFT нет папки ${data.folderName}`);
    return folder.id;
  }

  /**
   * Выполняет Preconditions второй вкладки: подпапка DRAFT без дублей прошлых прогонов создана и открыта.
   * @returns Id тестовой подпапки.
   */
  async prepareDraftFolder(): Promise<number> {
    await this.deleteCaseFolders();
    const folderId = await this.createCaseFolder();
    await this.openDraftFolder(folderId);
    return folderId;
  }

  /**
   * Подписывается в странице на завершение загрузки ответов визарда.
   * Событие ответа Playwright приходит по заголовкам, а визард записывает данные, только
   * когда страница дочитает тела; колбэк PerformanceObserver вызывается после этого.
   */
  async rememberWizardLoads(): Promise<void> {
    const paths = data.api.wizardLoads;
    this.wizardLoads =
      await test.step(`Запомнить загрузку в странице [запросы=${paths.join(', ')}]`, () =>
        this.page.evaluateHandle(
          ({ expectedPaths, timeoutMs }) => {
            const startedAt = performance.now();
            const received = new Promise<void>((resolve, reject) => {
              const pending = new Set(expectedPaths);
              const observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  if (entry.startTime >= startedAt) pending.delete(new URL(entry.name).pathname);
                }
                if (pending.size === 0) {
                  clearTimeout(timer);
                  observer.disconnect();
                  resolve();
                }
              });
              const timer = setTimeout(() => {
                observer.disconnect();
                reject(new Error(`Не загружены ответы визарда: ${[...pending].join(', ')}`));
              }, timeoutMs);
              observer.observe({ type: 'resource', buffered: true });
            });
            // Отказ до ожидания в тесте не должен считаться необработанным.
            received.catch(() => undefined);
            return { received };
          },
          { expectedPaths: paths, timeoutMs: data.wizardLoadTimeoutMs },
        ));
  }

  /**
   * Дожидается в странице тел ответов визарда и плейсхолдера скрытого шага 2.
   */
  async waitForWizardLoaded(): Promise<void> {
    const loads = this.wizardLoads;
    if (!loads) throw new Error('Загрузка визарда "View demo" не отслеживается');
    await test.step(`Дождаться загрузки в странице [запросы=${data.api.wizardLoads.join(', ')}]`, () =>
      loads.evaluate((state) => state.received));
    await this.waitFor(this.hiddenBinaryPlaceholder, 'attached');
  }

  /**
   * Подписывается на загрузки визарда и POST создания demo-профиля, затем выбирает "View demo".
   */
  async clickViewDemo(): Promise<void> {
    this.trackRequests(this.page, { method: 'POST', pathname: data.api.createDemo });
    await this.rememberWizardLoads();
    await this.click(this.viewDemoOption);
  }

  /**
   * Проверяет шаг "1. Review applicable vehicles": шесть полей видны, не редактируются и содержат
   * значения Cal ID из API.
   * @param values Ожидаемые значения полей из GET /api/calIds/{calId}.
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkVehicleFields(values: VehicleValues, expectedResult: string): Promise<void> {
    const keys = Object.keys(data.fieldLabels) as FieldKey[];
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.vehicles, 'i'),
      expectedResult,
    );
    await this.checkElementCount(this.vehicleFields, keys.length, expectedResult);
    await this.checkVisibility(
      keys.map((key) => this.findVehicleField(key)),
      expectedResult,
    );
    await this.checkElementCount(this.vehicleFieldControls, 0, expectedResult);
    for (const key of keys) {
      await this.checkText(
        this.findVehicleFieldContent(key),
        buildExactPattern(values[key]),
        expectedResult,
      );
    }
  }

  /**
   * Проверяет шаг "2. Select demo binary": плейсхолдер вместо списка baseline-профилей и кнопка "Finish".
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkEmptyBinaryStep(expectedResult: string): Promise<void> {
    await this.checkText(
      this.wizardStepTitle,
      buildExactPattern(data.stepTitles.binary, 'i'),
      expectedResult,
    );
    await this.checkText(
      this.binaryPlaceholder,
      buildExactPattern(data.binaryPlaceholder),
      expectedResult,
    );
    await this.checkVisibility(
      [this.binaryPlaceholder, this.findWizardButton(data.finishButton)],
      expectedResult,
    );
    await this.checkElementCount(this.binaryItems, 0, expectedResult);
  }

  /**
   * Проверяет закрытие визарда без demo-профиля: шагов визарда нет, POST создания не было,
   * ECU Editor не открыт, адрес и хлебные крошки стартовой страницы сохранились.
   * @param startPath Путь стартовой страницы без query-параметров.
   * @param breadcrumbs Ожидаемые тексты хлебных крошек по порядку.
   * @param expectedResult Текст пункта Expected results для шагов проверки.
   */
  async checkWizardFinished(
    startPath: string,
    breadcrumbs: string[],
    expectedResult: string,
  ): Promise<void> {
    await this.checkElementCount(this.wizardSteps, 0, expectedResult);
    await this.checkRequestCount(
      this.page,
      { method: 'POST', pathname: data.api.createDemo },
      0,
      expectedResult,
    );
    await this.checkUrl(
      this.page,
      new RegExp(formatLiteralPattern(data.routes.ecuEditor)),
      { not: true },
      expectedResult,
    );
    await this.checkUrl(
      this.page,
      new RegExp(`${formatLiteralPattern(startPath)}(\\?|$)`),
      {},
      expectedResult,
    );
    await this.checkElementCount(this.breadcrumbTitles, breadcrumbs.length, expectedResult);
    for (const [index, title] of breadcrumbs.entries()) {
      await this.checkText(
        this.breadcrumbTitles.nth(index),
        buildExactPattern(title),
        expectedResult,
      );
    }
  }

  /**
   * Выполняет Cleanup вкладки: закрывает визард demo-профиля крестиком без создания профиля.
   */
  async closeWizard(): Promise<void> {
    if (this.page.isClosed()) return;
    const step = this.wizardStep.last();
    if (!(await step.isVisible())) return;
    await this.click(step.locator('app-modal-close-button'));
    await this.waitFor(this.wizardSteps.first(), 'detached');
  }

  /**
   * Сценарий AA-900454-001: "+ New" → "View demo" → "Next" → "Finish" для Cal ID без baseline-профилей
   * в корневой папке PUBLIC (первая вкладка) и в подпапке DRAFT (вторая вкладка).
   * @param fixtures Две вкладки техника, значения Cal ID, подпапка DRAFT и текст ожидаемого результата.
   */
  static async checkNoBaselinesFinish({
    demoNoBaselinesTabs: { publicPage, draftPage, vehicle, folderId },
    expectedResult,
  }: DemoNoBaselinesFixtures): Promise<void> {
    // Шаг 1: "+ New" в первой вкладке.
    await publicPage.click(publicPage.newButton);
    await publicPage.checkVisibility(publicPage.viewDemoOption, data.expected.publicViewDemoOption);

    // Шаг 2: "View demo".
    await publicPage.clickViewDemo();
    await publicPage.checkVehicleFields(vehicle, data.expected.publicVehiclesStep);

    // Шаг 3: "Next" после загрузки данных визарда.
    await publicPage.waitForWizardLoaded();
    await publicPage.click(publicPage.findWizardButton(data.nextButton));
    await publicPage.checkEmptyBinaryStep(data.expected.publicBinaryStep);

    // Шаг 4: "Finish".
    await publicPage.click(publicPage.findWizardButton(data.finishButton));
    await publicPage.checkWizardFinished(
      data.routes.publicRoot,
      [data.breadcrumbs.publicRoot, data.calId],
      data.expected.publicFinished,
    );

    // Шаг 5: "+ New" во второй вкладке.
    await draftPage.click(draftPage.newButton);
    await draftPage.checkVisibility(draftPage.viewDemoOption, data.expected.draftViewDemoOption);

    // Шаг 6: "View demo".
    await draftPage.clickViewDemo();
    await draftPage.checkVehicleFields(vehicle, data.expected.draftVehiclesStep);

    // Шаг 7: "Next" после загрузки данных визарда.
    await draftPage.waitForWizardLoaded();
    await draftPage.click(draftPage.findWizardButton(data.nextButton));
    await draftPage.checkEmptyBinaryStep(data.expected.draftBinaryStep);

    // Шаг 8: "Finish".
    await draftPage.click(draftPage.findWizardButton(data.finishButton));
    await draftPage.checkWizardFinished(
      `${data.routes.draftRoot}/folder/${folderId}`,
      [data.breadcrumbs.draftRoot, data.calId, data.folderName],
      expectedResult,
    );
  }
}
