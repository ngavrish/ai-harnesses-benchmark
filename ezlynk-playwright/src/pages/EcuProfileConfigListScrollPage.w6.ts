import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CONFIG_LIST_SCROLL as data } from '../testdata/ecuProfileConfigListScroll.w6.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w2.w6.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type ConfigListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileConfigListScrollFixtures.w6.js').test>[2]
>[0];

/** Конфигурация из ответа myEcuMapConfigs, который запрашивает визард (data-model.md MapConfig). */
type MapConfig = { id: number; name: string; module: string; type: string };

/** Метрики прокрутки контейнера списка (data-model.md ScrollMetrics). */
type ScrollMetrics = { scrollHeight: number; clientHeight: number; scrollTop: number };

const { stepTitles, files } = ECU_PROFILE_PROPRIETARY;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Шаг "4. Select configuration" визарда "Create ECU Profile" папки Cal ID (AA-900411-001): список
 * "ECM CONFIGURATION" с типами конфигураций и вертикальным скроллом; Preconditions создают свои Custom
 * ECM-конфигурации (вместо отсутствующей "AAT-REAL Custom ECM" и для переполнения списка), Cleanup удаляет
 * их по id. Работает только через UI: данные — с экрана и из ответов на запросы самого приложения.
 */
export class EcuProfileConfigListScrollPage extends EcuProfileBinaryDownloadPage {
  /** Раздел "Configurations": визард "Add configuration". */
  readonly configurations: ConfigurationCreationPage;
  /** Номер повтора и попытки теста; входит в имена своих конфигураций. */
  private readonly attempt: number;
  /** Свои конфигурации, созданные этим прогоном (data-model.md CaseConfiguration.id/name). */
  private readonly caseConfigs: MapConfig[] = [];
  /** Скачанный ECM-файл F1112C67E.bin для шага "3. Upload binary files". */
  private ecmDownload: Download | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param attempt Номер повтора и попытки теста.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.attempt = attempt;
    this.configurations = new ConfigurationCreationPage(page);
  }

  /**
   * Возвращает имя первой своей Custom-конфигурации (замена "AAT-REAL Custom ECM").
   * @returns Имя конфигурации.
   */
  get customConfigName(): string {
    const first = this.caseConfigs[0];
    if (!first) throw new Error('Своя Custom-конфигурация не создана');
    return first.name;
  }

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create ECU Profile" открытого дропдауна "+ New".
   * @returns Локатор опции.
   */
  get createProfileOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.createOption) });
  }

  /**
   * Находит визард создания ECU-профиля.
   * @returns Локатор компонента визарда.
   */
  get creationWizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.creationWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага по тексту.
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит блок загрузки ECM-файла шага "3. Upload binary files".
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: files.ecm.uploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока загрузки ECM.
   * @returns Локатор переключателя.
   */
  get ecmOemNoRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({
      hasText: ECU_PROFILE_PROPRIETARY.oemNo,
    });
  }

  /**
   * Находит список "ECM CONFIGURATION" шага 4.
   * @returns Локатор блока списка.
   */
  get ecmList(): Locator {
    return this.activeStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: files.ecm.badge }),
    });
  }

  /**
   * Находит прокручиваемый контейнер списка "ECM CONFIGURATION".
   * @returns Локатор контейнера прокрутки.
   */
  get ecmScrollContainer(): Locator {
    return this.ecmList.locator('.list .scrollbar');
  }

  /**
   * Находит все строки списка "ECM CONFIGURATION" ("No configuration" и конфигурации).
   * @returns Локатор строк.
   */
  get ecmListItems(): Locator {
    return this.ecmScrollContainer.locator('.list-item');
  }

  /**
   * Находит строки конфигураций списка "ECM CONFIGURATION" (без "No configuration").
   * @returns Локатор строк конфигураций.
   */
  get ecmConfigItems(): Locator {
    return this.ecmScrollContainer.locator('.list-item._config');
  }

  /**
   * Находит строку "No configuration" списка ECM.
   * @returns Локатор строки.
   */
  get ecmNoConfigItem(): Locator {
    return this.ecmList.locator('[test-id$="_no-config"]');
  }

  /**
   * Находит строку конфигурации списка ECM по точному имени.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getEcmConfigItem(name: string): Locator {
    return this.ecmConfigItems.filter({
      has: this.page.locator('.list-item__config-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит плашку типа конфигурации в строке списка.
   * @param item Строка конфигурации.
   * @returns Локатор плашки типа.
   */
  getTypeBadge(item: Locator): Locator {
    return item.locator('app-badge-config-type app-badge');
  }

  /**
   * Находит кнопку закрытия визарда на видимом шаге.
   * @returns Локатор кнопки X.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит Cal ID кейса в списке шага привязки визарда "Add configuration".
   * @returns Локатор элемента списка; выбранный элемент получает класс selected.
   */
  get configurationCalIdItem(): Locator {
    return this.configurations.wizardStep.locator('app-link-cal-ids li').filter({
      has: this.page.locator('.calid-name-column', { hasText: formatExactText(data.calId) }),
    });
  }

  /**
   * Находит кнопку "Create" последнего шага визарда "Add configuration".
   * @returns Локатор кнопки.
   */
  get configurationCreateButton(): Locator {
    const footer = this.configurations.wizardStep.locator('app-modal-footer app-button');
    return footer.filter({ hasText: formatExactText('Create') });
  }

  /**
   * Ожидает HTTP-ответ на запрос приложения с увеличенным тайм-аутом, подключая слушатель сразу.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Нажимает app-button после задержки, в течение которой клик по только что показанной кнопке теряется.
   * @param locator Кнопка.
   */
  async clickSettledButton(locator: Locator): Promise<void> {
    await this.waitFor(locator);
    const shownAt = await this.page.evaluate(() => performance.now());
    const ms = ECU_PROFILE_PROPRIETARY.buttonClickDelayMs;
    await test.step(`Дождаться задержки кнопки [мс=${ms}]`, async () => {
      await this.page.waitForFunction(({ start, delay }) => performance.now() - start >= delay, {
        start: shownAt,
        delay: ms,
      });
    });
    await this.click(locator);
  }

  /**
   * Догружает порции ленивого списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока в DOM не появится нужная строка или пока список не перестанет расти.
   * @param row Локатор строки списка или элемента внутри неё.
   * @param readTotal Число записей папки из ответа порции, который запросило само приложение.
   */
  async scrollToListRow(
    row: Locator,
    readTotal: () => number | undefined = () => undefined,
  ): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает PUBLIC-папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если строка не догрузилась (оборванная порция), открывает папку заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    const link = row.locator('.profile-name-link');
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${data.routes.publicFolder}${data.folderSortQuery}`);
        await this.scrollToListRow(link, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await link.count()) > 0) return;
    }
    await this.waitFor(link.first());
  }

  /**
   * Нажимает "Next" визарда "Add configuration" и дожидается смены заголовка шага.
   */
  async openNextConfigurationStep(): Promise<void> {
    const title = this.configurations.wizardTitle;
    await this.waitFor(title);
    const current = ((await title.textContent()) ?? '').trim();
    await this.clickSettledButton(this.configurations.getFooterButton('_next'));
    await this.waitFor(title.filter({ hasNotText: formatExactText(current, 'i') }));
  }

  /**
   * Открывает таблицу "Configurations" и дожидается её списка и скрытия спиннера.
   */
  async openConfigurationList(): Promise<void> {
    const listed = this.configurations.trackListResponse(data.api.configurations);
    listed.catch(() => undefined);
    await this.openRoute(data.routes.configurations);
    await this.configurations.waitForListLoaded(data.api.configurations, listed);
  }

  /**
   * Создаёт свою Custom ECM-конфигурацию для Cal ID кейса визардом "Add configuration".
   * @param name Имя конфигурации с меткой прогона.
   * @returns Идентификатор созданной конфигурации из ответа на "Create".
   */
  async createCustomEcmConfig(name: string): Promise<number> {
    const wizard = this.configurations;
    await this.openConfigurationList();
    await this.click(wizard.addConfigurationButton);
    await this.waitFor(wizard.wizardTitle);
    for (const suffix of ['type-custom', 'module-ecm']) {
      const radio = wizard.wizardStep.locator(`app-radio[test-id$="_radio_${suffix}"]`);
      await this.click(radio.locator('label'));
      await this.checkClass(radio.locator('.dot'), /\bchecked\b/);
    }
    await this.openNextConfigurationStep();

    const validated = this.startSlowResponseWait(
      data.api.validateCsv,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.validateCsv,
      data.fileTransferTimeoutMs,
    );
    await test.step(`Выбрать файл конфигурации [файл=${data.csv.name}]`, () =>
      wizard.wizardStep.locator('app-file-uploader input[type="file"]').setInputFiles({
        name: data.csv.name,
        mimeType: 'text/csv',
        buffer: Buffer.from(data.csv.text),
      }));
    const validation = await validated();
    await this.checkEqual(validation.ok(), true, 'проверка CSV конфигурации принята стендом');
    await this.openNextConfigurationStep();

    const nameInput = wizard.wizardStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.openNextConfigurationStep();

    await this.click(this.configurationCalIdItem.locator('.data-list-item'));
    await this.checkClass(this.configurationCalIdItem, /\bselected\b/);
    await this.openNextConfigurationStep();
    await this.openNextConfigurationStep();

    const created = this.startSlowResponseWait(
      data.api.configurations,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.configurations,
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(this.configurationCreateButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание конфигурации принято стендом');
    const { id } = (await response.json()) as { id: number };
    await test.step(`Дождаться страницы конфигурации [путь=${data.routes.buildConfigInfo(id)}]`, () =>
      this.page.waitForURL((url) => url.pathname === data.routes.buildConfigInfo(id), {
        timeout: data.listTimeoutMs,
      }));
    return id;
  }

  /**
   * Удаляет конфигурацию на её странице: 3dot → "Delete" → "Delete" в окне подтверждения.
   * @param id Идентификатор конфигурации.
   */
  async deleteConfigById(id: number): Promise<void> {
    const path = `${data.api.configurations}/${id}`;
    const loaded = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === path,
      data.listTimeoutMs,
    );
    await this.openRoute(data.routes.buildConfigInfo(id));
    await loaded();
    await this.waitFor(this.configurations.visibleSpinner, 'hidden');
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.options.delete));
    const deleted = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'DELETE' && new URL(response.url()).pathname === path,
      ECU_PROFILE_PROPRIETARY.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-modal', data.options.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `конфигурация ${id} удалена`);
  }

  /**
   * Удаляет по id только конфигурации, созданные этим прогоном.
   */
  async deleteOwnConfigs(): Promise<void> {
    for (let config = this.caseConfigs.at(-1); config; config = this.caseConfigs.at(-1)) {
      await this.deleteConfigById(config.id);
      this.caseConfigs.pop();
    }
  }

  /**
   * Создаёт свои Custom ECM-конфигурации: минимум одну и столько, чтобы в списке было не меньше
   * data.minListRows строк (список фиксированной высоты переполняется).
   * @param existing ECM-конфигурации Cal ID, которые приложение получило при открытии визарда.
   */
  async createCaseConfigs(existing: MapConfig[]): Promise<void> {
    const rows = data.fixedListRows + existing.length;
    const needed = Math.max(1, data.minListRows - rows);
    for (let index = 1; index <= needed; index += 1) {
      const name = data.buildConfigName(this.attempt, index);
      const id = await this.createCustomEcmConfig(name);
      this.caseConfigs.push({ id, name, module: 'ECM', type: data.customType });
    }
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin профиля "AAT-REAL ECMTCM 1": строка профиля ищется прокруткой
   * PUBLIC-папки, id берётся из её test-id, файл скачивается с вкладки "BINARIES & CONFIGURATIONS".
   */
  async saveCaseEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const sourceName = ECU_PROFILE_PROPRIETARY.sourceProfileName;
    const row = this.getProfileRow(sourceName).first();
    await this.openFolderAtRow(row);
    const testId = (await row.getAttribute('test-id')) ?? '';
    const id = /ecu_profile_id_(\d+)/.exec(testId)?.[1];
    if (!id) throw new Error(`Нет id в строке профиля ${sourceName}: test-id="${testId}"`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: files.ecm.calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, ECU_PROFILE_PROPRIETARY.testPassword, {
      sensitive: true,
    });
    const download = await this.confirmDownload(
      ECU_PROFILE_PROPRIETARY.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    this.ecmDownload = download;
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${files.ecm.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Выбирает скачанный ECM-файл в блоке загрузки и дожидается проверки файла стендом и вопроса
   * "Is this file OEM?".
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error(`Файл ${files.ecm.name} не скачан`);
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startSlowResponseWait(
      files.ecm.validatePath,
      (response) => new URL(response.url()).pathname === files.ecm.validatePath,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${files.ecm.name}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: files.ecm.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ecm-файла принята стендом');
    await this.waitFor(this.ecmOemNoRadio);
  }

  /**
   * Нажимает "Next" видимого шага и дожидается следующего шага; стенд изредка теряет нажатие,
   * поэтому нажатие повторяется до data.nextAttempts раз.
   * @param title Заголовок следующего шага.
   */
  async openNextStepPersistently(title: RegExp): Promise<void> {
    for (let attempt = 1; attempt <= data.nextAttempts; attempt += 1) {
      await this.clickSettledButton(this.getActiveButton('Next'));
      if (await this.waitForStepTitle(title, attempt)) return;
    }
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Дожидается заголовка шага визарда, не прерывая сценарий при тайм-ауте.
   * @param title Заголовок ожидаемого шага.
   * @param attempt Номер нажатия "Next".
   * @returns true, если шаг открылся.
   */
  async waitForStepTitle(title: RegExp, attempt: number): Promise<boolean> {
    const target = this.activeTitle.filter({ hasText: title });
    return test.step(`Дождаться шага [шаг=${title}, попытка=${attempt}]`, async () => {
      try {
        await target.waitFor({ state: 'visible', timeout: data.nextWaitMs });
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * Открывает PUBLIC-папку Cal ID (первая порция, без перебора списка) и визард "+ New" →
   * "Create ECU Profile"; дожидается конфигураций Cal ID, которые запрашивает само приложение
   * (шаг 1 игнорирует "Next", пока они не загружены).
   * @returns ECM-конфигурации из ответа приложения.
   */
  async openCreationWizard(): Promise<MapConfig[]> {
    const configsLoaded = this.startSlowResponseWait(
      data.api.mapConfigs,
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.mapConfigs,
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicFolder);
    await this.click(this.newButton);
    await this.click(this.createProfileOption);
    await this.waitFor(this.activeTitle);
    const response = await configsLoaded();
    await this.checkEqual(response.ok(), true, 'конфигурации Cal ID загружены приложением');
    const configs = (await response.json()) as MapConfig[];
    return configs.filter((config) => config.module === 'ECM');
  }

  /**
   * Открывает визард "+ New" → "Create ECU Profile" в папке Cal ID и проходит шаги 1–3 до
   * "4. Select configuration" (имя профиля, ECM-файл, "Is this file OEM?" = "No").
   * @param profileName Имя профиля шага 2 с меткой прогона.
   */
  async openConfigurationStep(profileName: string = data.profileName): Promise<void> {
    await this.openCreationWizard();
    await this.openNextStepPersistently(stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, profileName);
    await this.checkValue(nameInput, profileName);
    await this.openNextStepPersistently(stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.ecmOemNoRadio.locator('label'));
    await this.checkClass(this.ecmOemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.openNextStepPersistently(stepTitles.configuration);
    await this.waitFor(this.ecmNoConfigItem);
  }

  /**
   * Выполняет Preconditions: вход техником A, ECM-файл, свои Custom ECM-конфигурации (число — по
   * конфигурациям, которые визард получил от стенда) и визард на шаге "4. Select configuration".
   */
  async prepareConfigListCase(): Promise<void> {
    await this.logIn();
    await this.saveCaseEcmFile();
    const existing = await this.openCreationWizard();
    await this.closeCreationWizard();
    await this.createCaseConfigs(existing);
    await this.openConfigurationStep();
  }

  /**
   * Закрывает визард создания профиля кнопкой X без создания профиля, если он открыт.
   */
  async closeCreationWizard(): Promise<void> {
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.checkElementCount(this.creationWizard.locator('app-modal-wizard-step'), 0);
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля, удаляет свои конфигурации и скачанный файл.
   */
  async cleanUpConfigListCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCreationWizard(),
      () => this.deleteOwnConfigs(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Читает высоту содержимого, видимую высоту и позицию прокрутки списка ECM.
   * @returns Метрики прокрутки.
   */
  async readScrollMetrics(): Promise<ScrollMetrics> {
    const container = this.ecmScrollContainer;
    return test.step(`Прочитать метрики прокрутки [локатор=${container}]`, () =>
      container.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        scrollTop: element.scrollTop,
      })));
  }

  /**
   * Прокручивает список ECM колесом мыши над ним до нижнего края.
   * @param distance Расстояние прокрутки в пикселях.
   */
  async scrollEcmListDown(distance: number): Promise<void> {
    const container = this.ecmScrollContainer;
    await this.hover(container);
    await test.step(`Прокрутить список колесом мыши [локатор=${container}, пикселей=${distance}]`, async () => {
      await this.page.mouse.wheel(0, distance);
      const handle = await container.elementHandle();
      await this.page.waitForFunction(
        (element) =>
          !!element && element.scrollTop + element.clientHeight >= element.scrollHeight - 1,
        handle,
        { timeout: data.nextWaitMs },
      );
    });
  }

  /**
   * Проверяет, попадает ли элемент в видимую область (с учётом обрезки контейнером прокрутки).
   * @param locator Проверяемый элемент.
   * @param visible true — элемент должен быть виден, false — скрыт за границей.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkInViewport(
    locator: Locator,
    visible: boolean,
    expectedResult?: string,
  ): Promise<void> {
    await this.verify(
      `Проверить видимость элемента в области списка [локатор=${locator}, виден=${visible}]`,
      () => (visible ? expect(locator).toBeInViewport() : expect(locator).not.toBeInViewport()),
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900411-001: список "ECM CONFIGURATION" содержит "No configuration", Default-, Extended- и
   * Custom-конфигурации с именами (1.1, 1.2) и прокручивается по вертикали к скрытым конфигурациям (2.1).
   * @param fixtures Визард на шаге "4. Select configuration" и текст последнего пункта.
   */
  static async checkConfigListScroll({
    configListScrollPage: page,
    expectedResult,
  }: ConfigListScrollFixtures): Promise<void> {
    // Шаг 1: просмотреть список "ECM CONFIGURATION".
    await page.checkText(
      page.ecmNoConfigItem,
      formatExactText(data.noConfiguration),
      data.expected.noConfiguration,
    );
    const expectedConfigs = [
      { ...data.defaultConfig, expected: data.expected.defaultConfig },
      { ...data.extendedConfig, expected: data.expected.extendedConfig },
      { name: page.customConfigName, type: data.customType, expected: data.expected.customConfig },
    ];
    for (const config of expectedConfigs) {
      const item = page.getEcmConfigItem(config.name);
      await page.checkElementCount(item, 1, config.expected);
      await page.checkText(page.getTypeBadge(item), formatExactText(config.type), config.expected);
    }

    // 1.2: у каждой конфигурации списка отображается непустое имя.
    const count = await page.ecmConfigItems.count();
    await page.checkMinimum(
      count,
      expectedConfigs.length,
      'конфигураций в списке',
      data.expected.names,
    );
    for (let index = 0; index < count; index += 1)
      await page.checkText(
        page.ecmConfigItems.nth(index).locator('.list-item__config-name'),
        /\S/,
        data.expected.names,
      );
    for (const config of page.caseConfigs)
      await page.checkText(
        page.getEcmConfigItem(config.name).locator('.list-item__config-name'),
        formatExactText(config.name),
        data.expected.names,
      );

    // Шаг 2: прокрутить переполненный список по вертикали.
    const before = await page.readScrollMetrics();
    await page.checkBelow(
      before.clientHeight,
      before.scrollHeight,
      'видимая высота списка меньше высоты содержимого',
      data.expected.scrollbar,
    );
    const lastItem = page.ecmListItems.last();
    await page.checkInViewport(lastItem, false, data.expected.hiddenBefore);
    await page.scrollEcmListDown(before.scrollHeight);
    const after = await page.readScrollMetrics();
    await page.checkMinimum(after.scrollTop, 1, 'позиция прокрутки списка', data.expected.scrolled);
    await page.checkInViewport(lastItem, true, expectedResult);
  }
}
