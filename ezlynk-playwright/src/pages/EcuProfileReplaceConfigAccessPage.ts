import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_PROFILE_REPLACE_CONFIG_ACCESS as data,
  type ConfigAccessModule,
} from '../testdata/ecuProfileReplaceConfigAccess.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplaceNewSharedPage } from './EcuProfileReplaceNewSharedPage.js';
import { formatExactText } from './SharedCustomTierMapsRecipient.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type ReplaceConfigAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceConfigAccessFixtures.js').test>[2]
>[0];

/** Собственная конфигурация Cal ID из ответа myEcuMapConfigs. */
type OwnConfig = { name: string; module: string; type: string; isDeleted?: boolean };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Группа каталога мап: подгруппы — узлы дерева, группы параметров — строки внутри мапы. */
type CatalogGroup = {
  id: number;
  subGroups?: CatalogGroup[];
  parameterGroups?: Array<{ id: number }>;
};

/** Каталог мап профиля: тиры и корни каталога модулей (обычные и Extended). */
type ProfileMapsBody = {
  tiers?: Array<{ id: number; name: string; mapCatalogIds?: number[] }>;
  ecuProfileMaps?: Partial<Record<string, CatalogGroup | null>>;
};

/** Строка списка конфигураций шага "3. Select configuration": имя и бейдж типа. */
type ConfigRowText = { name: string; type: string };

/**
 * Визард "Replace profile" с "Create a new profile" и шагом "3. Select configuration" для профиля,
 * расшаренного технику B с кастомным тиром (кейс AA-900539-001). Preconditions: свои Custom-конфигурации
 * ECM и TCM, public-копия "AAT-REAL ECMTCM 1", шара технику B с тиром "Tier #3", скачанные ECM/TCM-файлы
 * и визард до шага 3. Cleanup: "Unshare" технику B, удаление профилей, конфигураций и файлов кейса.
 */
export class EcuProfileReplaceConfigAccessPage extends EcuProfileReplaceNewSharedPage {
  /** Визард "Add configuration" и список "Configurations" в той же сессии техника A. */
  readonly configurator: SwitchCustomConfigPage;

  /** Признак входа техником A: без него Cleanup не выполняется. */
  private configCaseLoggedIn = false;

  private configCaseSourceId: number | undefined;

  private configCaseCompanyId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.configurator = new SwitchCustomConfigPage(page, repeatIndex);
  }

  /**
   * Возвращает идентификатор исходного профиля кейса, созданного в Preconditions.
   * @returns Идентификатор профиля.
   */
  get configCaseSourceIdValue(): number {
    if (this.configCaseSourceId === undefined) throw new Error('Исходный профиль кейса не создан');
    return this.configCaseSourceId;
  }

  /**
   * Находит список конфигураций модуля шага "3. Select configuration".
   * @param module ECM или TCM.
   * @returns Локатор списка.
   */
  getConfigList(module: ConfigAccessModule): Locator {
    return this.wizardStep.locator('app-ecu-profile-map-configs .config').filter({
      has: this.page.locator('.head app-badge', { hasText: formatExactText(module) }),
    });
  }

  /**
   * Находит прокручиваемую область списка конфигураций модуля.
   * @param module ECM или TCM.
   * @returns Локатор области прокрутки.
   */
  getConfigScroll(module: ConfigAccessModule): Locator {
    return this.getConfigList(module).locator('.scrollbar');
  }

  /**
   * Находит строки списка конфигураций модуля.
   * @param module ECM или TCM.
   * @returns Локатор всех строк списка.
   */
  getConfigRows(module: ConfigAccessModule): Locator {
    return this.getConfigList(module).locator('.list-item');
  }

  /**
   * Находит строку конфигурации по имени.
   * @param module ECM или TCM.
   * @param name Имя конфигурации.
   * @returns Локатор строки.
   */
  getConfigRow(module: ConfigAccessModule, name: string): Locator {
    return this.getConfigList(module)
      .locator('.list-item._config')
      .filter({
        has: this.page.locator('.list-item__config-name', { hasText: formatExactText(name) }),
      });
  }

  /**
   * Находит строку списка по виду из test-id ("_no-config" или "_default-config").
   * @param module ECM или TCM.
   * @param kind Суффикс test-id строки.
   * @returns Локатор строки.
   */
  getConfigRowByKind(module: ConfigAccessModule, kind: string): Locator {
    return this.getConfigList(module).locator(`.list-item[test-id$="${kind}"]`);
  }

  /**
   * Находит отмеченные строки списка конфигураций модуля.
   * @param module ECM или TCM.
   * @returns Локатор строк с галочкой.
   */
  getCheckedConfigRows(module: ConfigAccessModule): Locator {
    return this.getConfigList(module).locator('.list-item.check');
  }

  /**
   * Находит имя конфигурации модуля в блоке "PROFILE CONFIGURATION" вкладки "BINARIES & CONFIGURATIONS".
   * @param module ECM или TCM.
   * @returns Локатор значения поля.
   */
  getProfileConfigValue(module: ConfigAccessModule): Locator {
    return this.page
      .locator('app-container.container-ecu-profile-files > app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: data.panelTitle }) })
      .locator('app-pair-group > app-pair')
      .filter({ hasText: data.fieldLabels[module] });
  }

  /**
   * Находит окно "MY SHARED ECU PROFILES".
   * @returns Локатор содержимого окна.
   */
  get sharedProfilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит секцию окна "MY SHARED ECU PROFILES".
   * @param section Класс заголовка секции: "_shared" (ALREADY SHARED) или "_to-share" (AVAILABLE).
   * @returns Локатор секции.
   */
  getSharedProfilesSection(section: '_shared' | '_to-share'): Locator {
    return this.sharedProfilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator(`.shared-by-me-ecu-profiles-list__title.${section}`),
    });
  }

  /**
   * Находит строку исходного профиля кейса в секции окна.
   * @param section Класс заголовка секции.
   * @returns Локатор строки профиля.
   */
  getSharedProfileRow(section: '_shared' | '_to-share'): Locator {
    return this.getSharedProfilesSection(section).locator(
      `li._ecu-profile[title="${data.sourceName}"]`,
    );
  }

  /**
   * Находит дропдаун тира исходного профиля в секции "ALREADY SHARED".
   * @returns Локатор дропдауна.
   */
  get sharedTierControl(): Locator {
    return this.getSharedProfileRow('_shared').locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown',
    );
  }

  /**
   * Ставит ожидание ответа API с увеличенным тайм-аутом.
   * @param method HTTP-метод.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startConfigCaseWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Прокручивает подгружаемый порциями список до строки: пока строки нет, прокручивает к последней.
   * @param rows Все строки списка.
   * @param row Искомая строка.
   */
  async scrollToLazyRow(rows: Locator, row: Locator): Promise<void> {
    await this.waitForSlowElement(rows.first());
    await test.step(`Прокрутить список до строки [локатор=${row}]`, () =>
      expect(async () => {
        if (!(await row.count())) await rows.last().scrollIntoViewIfNeeded();
        await row.first().waitFor({ state: 'attached', timeout: data.scrollAttemptMs });
      }).toPass({ timeout: data.slowResponseTimeoutMs }));
    await row.first().scrollIntoViewIfNeeded();
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" записи Cal ID кейса у техника B.
   */
  async openSharedProfilesModal(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    const listed = this.startConfigCaseWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = (await (await listed()).json()) as { records?: SharedByMeRecord[] };
    const email = data.recipientEmail.toLowerCase();
    const record = (body.records ?? []).find((item) => item.companyEmail?.toLowerCase() === email);
    if (record?.companyId === undefined)
      throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
    this.configCaseCompanyId = record.companyId;
    await this.openRoute(`${data.routes.sharedByMe}/${this.configCaseCompanyId}`);
    const countCell = this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }) })
      .locator('.calid-count');
    await this.waitForSlowElement(countCell);
    const lists = this.startConfigCaseWait('POST', data.api.sharedByMeProfiles);
    await this.click(countCell);
    await lists();
    await this.waitForSlowElement(this.sharedProfilesModal);
  }

  /**
   * Нажимает "Done" окна "MY SHARED ECU PROFILES" и дожидается сохранения шары.
   * @returns Тело запроса шары.
   */
  async submitSharedProfilesDone(): Promise<string> {
    const saved = this.startConfigCaseWait('PUT', data.api.share);
    await this.click(this.sharedProfilesModal.locator('app-button.done-button'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'изменение шары принято стендом');
    await this.waitFor(this.sharedProfilesModal, 'detached');
    return response.request().postData() ?? '';
  }

  /**
   * Шарит исходный профиль технику B и назначает шаре тир "Tier #3" в окне "MY SHARED ECU PROFILES".
   */
  async submitCustomTierShare(): Promise<void> {
    await this.openSharedProfilesModal();
    const available = this.getSharedProfilesSection('_to-share').locator('li._ecu-profile');
    const row = this.getSharedProfileRow('_to-share');
    await this.scrollToLazyRow(available, row);
    await this.click(row.locator('.share-ecu-profiles-and-folders-tree__share-button._to-share'));
    await this.waitFor(
      row.locator('.share-ecu-profiles-and-folders-tree__share-button._to-unshare'),
    );
    await this.submitSharedProfilesDone();

    await this.openSharedProfilesModal();
    const shared = this.getSharedProfilesSection('_shared').locator('li._ecu-profile');
    await this.scrollToLazyRow(shared, this.getSharedProfileRow('_shared'));
    const option = this.sharedTierControl
      .locator('app-dropdown-item:visible')
      .filter({ hasText: formatExactText(data.caseTier) });
    await this.click(this.sharedTierControl);
    await this.click(option);
    await this.checkText(
      this.sharedTierControl.locator('app-dropdown-match .content'),
      formatExactText(data.caseTier),
    );
    const body = await this.submitSharedProfilesDone();
    await this.checkPattern(body, /"tierId":\d+/, 'кастомный тир шары в запросе');
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   * @param templateId Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async saveConfigCaseFiles(templateId: number): Promise<void> {
    const { uploader } = this;
    await uploader.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.buildFiles(templateId));
    await uploader.saveSourceFile('ecm');
    await uploader.saveSourceFile('tcm');
  }

  /**
   * Preconditions техника A: вход, уборка остатков, свои Custom-конфигурации ECM и TCM, public-копия
   * "AAT-REAL ECMTCM 1", шара технику B с тиром "Tier #3", скачанные ECM- и TCM-файлы.
   */
  async prepareConfigAccessCase(): Promise<void> {
    await this.logIn();
    this.configCaseLoggedIn = true;
    await this.deleteConfigAccessData();
    for (const module of data.modules)
      await this.configurator.createCustomConfig(module, 'custom', data.buildConfigName(module));
    const profiles = await this.readSectionProfiles('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.configCaseSourceId = await this.createCaseProfile(template.id, data.sourceName);
    await this.submitCustomTierShare();
    await this.saveConfigCaseFiles(template.id);
  }

  /**
   * Дожидается, пока списки шага 3 покажут все собственные конфигурации из ответа стенда
   * (строки не-Default конфигураций дорисовываются позже списка).
   * @param own Собственные конфигурации Cal ID.
   */
  async waitForConfigLists(own: OwnConfig[]): Promise<void> {
    for (const module of data.modules) {
      const expected = own.filter((item) => item.module === module).length;
      await test.step(`Дождаться строк списка конфигураций [модуль=${module}, строк=${expected + 2}]`, () =>
        expect(this.getConfigRows(module)).toHaveCount(expected + 2, {
          timeout: data.slowResponseTimeoutMs,
        }));
    }
  }

  /**
   * Читает собственные конфигурации Cal ID через API стенда (их показывает шаг "3. Select configuration").
   * @returns Конфигурации без удалённых.
   */
  async readOwnConfigs(): Promise<OwnConfig[]> {
    const path = data.api.myConfigs;
    const body = await test.step(`Прочитать конфигурации CalId [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Конфигурации Cal ID: HTTP ${response.status}`);
        return (await response.json()) as OwnConfig[];
      }, path));
    return body.filter((item) => !item.isDeleted);
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "3. Select configuration": 3dot →
   * "Replace profile" → "Next" при "Create a new profile" → ECM- и TCM-файлы с OEM "No" → "Next".
   * @returns Собственные конфигурации Cal ID, которые показывает шаг.
   */
  async openConfigStep(): Promise<OwnConfig[]> {
    const { uploader } = this;
    await this.openProfileInfo('public', this.configCaseSourceIdValue);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(uploader.creatingToggleDot, /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    for (const kind of ['ecm', 'tcm'] as const) {
      await uploader.selectBinaryFile(kind);
      const no = uploader.getOemRadio(kind, 'no');
      await this.click(no.locator('label'));
      await this.checkClass(no.locator('.dot'), /\bchecked\b/);
    }
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.config);
    const own = await this.readOwnConfigs();
    await this.waitForConfigLists(own);
    return own;
  }

  /**
   * Читает имена и бейджи типов строк конфигураций списка модуля (кроме "No configuration").
   * @param module ECM или TCM.
   * @returns Строки списка.
   */
  async readConfigRows(module: ConfigAccessModule): Promise<ConfigRowText[]> {
    const rows = this.getConfigList(module).locator('.list-item._config');
    return test.step(`Прочитать строки списка конфигураций [модуль=${module}]`, () =>
      rows.evaluateAll((elements) =>
        elements.map((element) => ({
          name: (element.querySelector('.list-item__config-name')?.textContent ?? '').trim(),
          type: (
            element.querySelector('app-badge-config-type app-badge')?.textContent ?? ''
          ).trim(),
        })),
      ));
  }

  /**
   * Читает прозрачность иконки галочки строки списка конфигураций.
   * @param row Строка списка.
   * @returns Значение CSS opacity.
   */
  async readTickOpacity(row: Locator): Promise<string> {
    return test.step(`Прочитать прозрачность галочки [локатор=${row}]`, () =>
      row.locator('.check-icon').evaluate((icon) => getComputedStyle(icon).opacity));
  }

  /**
   * Читает класс строки списка, отмеченной до выбора (класс check), чтобы проверить снятие галочки.
   * @param module ECM или TCM.
   * @returns test-id отмеченной строки.
   */
  async readCheckedRowId(module: ConfigAccessModule): Promise<string> {
    await this.checkElementCount(this.getCheckedConfigRows(module), 1);
    return this.getAttribute(this.getCheckedConfigRows(module), 'test-id', { required: true });
  }

  /**
   * Выбирает конфигурацию в списке модуля и проверяет галочку: она есть у новой строки и снята
   * с предыдущей.
   * @param module ECM или TCM.
   * @param name Имя выбираемой конфигурации.
   * @param expectedResult Текст пункта Expected results.
   */
  async selectConfigWithTick(
    module: ConfigAccessModule,
    name: string,
    expectedResult: string,
  ): Promise<void> {
    const previousId = await this.readCheckedRowId(module);
    const previous = this.getConfigList(module).locator(`.list-item[test-id="${previousId}"]`);
    const row = this.getConfigRow(module, name);
    await this.checkEqual(await this.readTickOpacity(row), '0', `галочка у "${name}" до выбора`);
    await this.click(row);
    await this.checkClass(row, data.checkedClass, expectedResult);
    await this.checkEqual(
      await this.readTickOpacity(row),
      '1',
      `галочка у новой конфигурации "${name}"`,
      expectedResult,
    );
    await this.checkElementCount(this.getCheckedConfigRows(module), 1, expectedResult);
    await this.checkEqual(
      ((await this.getAttribute(previous, 'class')) ?? '').split(/\s+/).includes('check'),
      false,
      `отметка предыдущей строки ${previousId}`,
      expectedResult,
    );
    await this.checkEqual(
      await this.readTickOpacity(previous),
      '0',
      `галочка у предыдущей строки ${previousId}`,
      expectedResult,
    );
  }

  /**
   * Проверяет список конфигураций модуля: "No configuration", Default-конфигурация Cal ID и все
   * собственные конфигурации из ответа стенда с их типами.
   * @param module ECM или TCM.
   * @param own Собственные конфигурации Cal ID.
   * @param types Типы, которые должны присутствовать в списке.
   */
  async checkConfigListContent(
    module: ConfigAccessModule,
    own: OwnConfig[],
    types: string[],
  ): Promise<void> {
    const { expected } = data;
    const noConfig = this.getConfigRowByKind(module, data.configRowKinds.noConfig);
    await this.checkElementCount(noConfig, 1, expected.lists);
    await this.checkText(noConfig, formatExactText(data.noConfiguration), expected.lists);
    const defaultRow = this.getConfigRowByKind(module, data.configRowKinds.defaultConfig);
    await this.checkText(
      defaultRow.locator('app-badge-config-type app-badge'),
      formatExactText(data.defaultBadge),
      expected.lists,
    );
    const rows = await this.readConfigRows(module);
    await this.checkDeepEqual(
      rows
        .filter((row) => row.type !== data.defaultBadge)
        .map((row) => this.formatConfigRow(row))
        .sort(),
      own
        .filter((item) => item.module === module)
        .map((item) => this.formatConfigRow({ name: item.name, type: item.type }))
        .sort(),
      `собственные конфигурации в списке ${module}`,
      expected.lists,
    );
    const shownTypes = new Set(rows.map((row) => row.type));
    for (const type of types)
      await this.checkContains(
        [...shownTypes],
        type,
        `тип ${type} в списке ${module}`,
        expected.lists,
      );
  }

  /**
   * Формирует строку "тип: имя" конфигурации для сравнения списков.
   * @param row Имя и тип конфигурации.
   * @returns Строка сравнения.
   */
  formatConfigRow(row: ConfigRowText): string {
    return `${row.type}: ${row.name}`;
  }

  /**
   * Читает каталог мап профиля и его тиры через API стенда (запрос требует xsrf-заголовок).
   * @param id Идентификатор профиля.
   * @returns Каталог мап профиля.
   */
  async readProfileMaps(id: number): Promise<ProfileMapsBody> {
    const path = `${data.api.profileMaps}${id}`;
    return test.step(`Прочитать каталог мап профиля [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Каталог мап: HTTP ${response.status}`);
        const body = (await response.json()) as ProfileMapsBody;
        return { tiers: body.tiers, ecuProfileMaps: body.ecuProfileMaps };
      }, path));
  }

  /**
   * Собирает id узлов каталога (группы мап) и id строк параметров.
   * @param group Группа каталога.
   * @param nodes Накопитель id узлов.
   * @param parameters Накопитель id строк параметров.
   */
  collectCatalogIds(
    group: CatalogGroup | null | undefined,
    nodes: Set<number>,
    parameters: Set<number>,
  ): void {
    if (!group) return;
    nodes.add(group.id);
    for (const parameter of group.parameterGroups ?? []) parameters.add(parameter.id);
    for (const child of group.subGroups ?? []) this.collectCatalogIds(child, nodes, parameters);
  }

  /**
   * Вычисляет все узлы дерева мап профиля и узлы, которые даёт тир "Full access".
   * @param body Каталог мап профиля.
   * @returns Отсортированные id всех узлов и узлов тира "Full access"; названия тиров профиля.
   */
  buildMapCatalog(body: ProfileMapsBody): { all: number[]; fullAccess: number[]; tiers: string[] } {
    const nodes = new Set<number>();
    const parameters = new Set<number>();
    for (const key of ['ecm', 'tcm', 'ecmExtended', 'tcmExtended'])
      this.collectCatalogIds(body.ecuProfileMaps?.[key], nodes, parameters);
    const full = (body.tiers ?? []).find((tier) => tier.name === data.fullAccessTier);
    return {
      all: [...nodes].sort((a, b) => a - b),
      fullAccess: (full?.mapCatalogIds ?? [])
        .filter((id) => !parameters.has(id))
        .sort((a, b) => a - b),
      tiers: (body.tiers ?? []).map((tier) => tier.name),
    };
  }

  /**
   * Находит профили кейса этого прогона в корне раздела: исходный и созданные заменой (их имя —
   * имя исходного с суффиксом даты и времени).
   * @param section Раздел ECU Profiles.
   * @returns Профили кейса.
   */
  async findConfigCaseProfiles(
    section: 'public' | 'draft',
  ): Promise<{ id: number; name: string }[]> {
    if (!isRunName(data.sourceName)) throw new Error('Имя исходного профиля без метки прогона');
    return (await this.readSectionProfiles(section)).filter((item) =>
      item.name.startsWith(data.sourceName),
    );
  }

  /**
   * Удаляет данные кейса этого прогона: снимает шары технику B и удаляет профили кейса через INFO →
   * 3dot → "Delete", затем собственные конфигурации кейса (по точному имени с меткой прогона).
   */
  async deleteConfigAccessData(): Promise<void> {
    for (const section of ['public', 'draft'] as const)
      for (const profile of await this.findConfigCaseProfiles(section)) {
        if (section === 'public') await this.stopRecipientSharing(profile.id);
        await this.uploader.deleteProfileFromInfo(section, profile.id);
      }
    const names = data.modules.map((module) => data.buildConfigName(module));
    const configs = (await this.configurator.readConfigs()).filter(
      (item) => names.includes(item.name) && isRunName(item.name),
    );
    for (const config of configs) await this.configurator.deleteConfig(config.id);
  }

  /**
   * Cleanup кейса: "Unshare" технику B и удаление профилей, конфигураций и скачанных файлов.
   */
  async cleanUpConfigAccessCase(): Promise<void> {
    if (!this.configCaseLoggedIn || this.page.isClosed()) return;
    await cleanUpAll([
      () => this.deleteConfigAccessData(),
      () => this.uploader.deleteDownloadedFiles(),
    ]);
    this.configCaseSourceId = undefined;
  }

  /**
   * Сценарий AA-900539-001: на шаге "3. Select configuration" техник A выбирает другие ECM- и
   * TCM-конфигурации и завершает замену; техник B видит в ECU Editor все мапы нового профиля.
   * @param fixtures Визард на шаге 3, собственные конфигурации, сессия техника B и пункт 10.1.
   */
  static async checkConfigChangeGivesFullAccess({
    replaceConfigAccessPage: page,
    replaceConfigAccessRecipient: recipient,
    expectedResult,
  }: ReplaceConfigAccessFixtures): Promise<void> {
    const { expected } = data;
    const own = await page.readOwnConfigs();
    const tcmTarget = data.buildConfigName('TCM');

    // Шаг 1: прокрутка списка "ECM CONFIGURATION" до другой конфигурации.
    const ecmScroll = page.getConfigScroll('ECM');
    const ecmTarget = page.getConfigRow('ECM', data.ecmTargetConfig);
    const before = await page.readScrollState(ecmScroll);
    await page.checkMinimum(
      before.scrollHeight - before.clientHeight,
      1,
      'высота содержимого ECM-списка больше видимой области',
      expected.lists,
    );
    await test.step(`Прокрутить список ECM до конфигурации [конфигурация=${data.ecmTargetConfig}]`, () =>
      ecmTarget.scrollIntoViewIfNeeded());
    const after = await page.readScrollState(ecmScroll);
    await page.checkMinimum(
      after.scrollTop,
      1,
      'вертикальная прокрутка ECM-списка',
      expected.lists,
    );
    await page.checkVisibility(ecmTarget, expected.lists);
    await page.checkConfigListContent('ECM', own, ['Extended', 'Custom']);
    await page.checkConfigListContent('TCM', own, ['Custom']);

    // Шаг 2: другая ECM-конфигурация.
    await page.selectConfigWithTick('ECM', data.ecmTargetConfig, expected.ecmTick);

    // Шаг 3: другая TCM-конфигурация.
    await page.selectConfigWithTick('TCM', tcmTarget, expected.tcmTick);

    // Шаги 4–6: "Next" на шагах 3, 4 и 5.
    await page.submitReplaceNext();
    await page.checkText(page.wizardTitle, data.stepTitles.info, expected.infoStep);
    await page.submitReplaceNext();
    await page.checkText(page.wizardTitle, data.stepTitles.notes, expected.notesStep);
    await page.submitReplaceNext();
    await page.checkText(page.wizardTitle, data.stepTitles.confirm, expected.confirmStep);

    // Шаг 7: "Confirm".
    const sourceId = page.configCaseSourceIdValue;
    const replaced = page.startConfigCaseWait('POST', data.api.buildReplacement(sourceId));
    await page.click(page.getWizardButton(data.buttons.confirm));
    await page.checkEqual(
      (await replaced()).ok(),
      true,
      'замена принята стендом',
      expected.replaced,
    );
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replaced);
    await page.checkElementCount(page.wizardSteps, 0, expected.replaced);

    // Шаг 8: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', data.buttons.ok));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 9: вкладка "BINARIES & CONFIGURATIONS" нового профиля.
    const created = (await page.findConfigCaseProfiles('public')).filter(
      (item) => item.id !== sourceId,
    );
    await page.checkEqual(
      created.length,
      1,
      'новый профиль замены в PUBLIC',
      expected.profileConfig,
    );
    const newProfile = created[0];
    if (!newProfile) throw new Error('Новый профиль замены не найден');
    await page.openNewProfileFilesTab(newProfile.id);
    await page.checkTextContains(
      page.getProfileConfigValue('ECM'),
      data.ecmTargetConfig,
      expected.profileConfig,
    );
    await page.checkTextContains(
      page.getProfileConfigValue('TCM'),
      tcmTarget,
      expected.profileConfig,
    );

    // Шаг 10: техник B открывает новый профиль в ECU Editor.
    const catalog = page.buildMapCatalog(await page.readProfileMaps(newProfile.id));
    await page.checkMinimum(catalog.all.length, 1, 'узлы каталога мап нового профиля');
    await recipient.openProfileInEditor(newProfile.name);
    const tree = await recipient.readTreeNodeIds(catalog.all.length);
    await recipient.checkDeepEqual(
      catalog.all.filter((id) => !tree.includes(id)),
      [],
      'мапы нового профиля, отсутствующие в дереве получателя',
      expected.fullAccess,
    );
    await recipient.checkDeepEqual(
      catalog.fullAccess,
      catalog.all,
      'тир "Full access" нового профиля содержит все мапы',
      expected.fullAccess,
    );
    await recipient.checkDeepEqual(tree, catalog.all, 'узлы дерева мап получателя', expectedResult);
  }

  /**
   * Читает высоту содержимого, видимую высоту и позицию прокрутки области списка.
   * @param scroll Область прокрутки.
   * @returns Размеры и позиция прокрутки.
   */
  async readScrollState(
    scroll: Locator,
  ): Promise<{ scrollHeight: number; clientHeight: number; scrollTop: number }> {
    return test.step(`Прочитать прокрутку списка [локатор=${scroll}]`, () =>
      scroll.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        scrollTop: element.scrollTop,
      })));
  }

  /**
   * Открывает вкладку INFO нового профиля и переходит на вкладку "BINARIES & CONFIGURATIONS".
   * @param id Идентификатор нового профиля.
   */
  async openNewProfileFilesTab(id: number): Promise<void> {
    await this.openProfileInfo('public', id);
    await this.click(this.page.locator('a.tab', { hasText: /^\s*binaries & configurations\s*$/i }));
    await this.checkUrl(this.page, new RegExp(`${data.routes.buildFiles(id)}$`));
    await this.waitForSlowElement(this.getProfileConfigValue('ECM'));
  }
}
