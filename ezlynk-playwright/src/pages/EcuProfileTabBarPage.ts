import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TAB_BAR as data } from '../testdata/ecuProfileTabBar.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.w3.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type TabBarFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileTabBarFixtures.js').test>[2]
>[0];

type CaseFolder = 'public' | 'draft';

type ListedProfile = { id: number; name: string };

/** Поля ответа GET /api/ECUProfile/<id>, по которым сверяются счётчики вкладок. */
type ProfileCounters = {
  sharedWith?: unknown[];
  canCommandsCount?: number;
  customerCount?: number;
};

/**
 * Формирует регулярное выражение точного совпадения текста без учёта регистра и пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactLabel(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/**
 * Панель вкладок страницы ECU-профиля (кейс AA-900329-001) и подготовка: копия шаблона, публикация
 * в корень Cal ID, шара технику B; уборка профиля кейса из PUBLIC и DRAFT.
 */
export class EcuProfileTabBarPage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

  private caseProfileCounters: ProfileCounters | undefined;

  private lastWizardClickAt: number | undefined;

  /**
   * Находит все вкладки страницы профиля.
   * @returns Локатор ссылок вкладок.
   */
  get profileTabs(): Locator {
    return this.page.locator('a.tab');
  }

  /**
   * Находит вкладку страницы профиля по окончанию адреса.
   * @param route Окончание адреса вкладки ("info", "sharing" и т. д.).
   * @returns Локатор ссылки вкладки.
   */
  getProfileTab(route: string): Locator {
    return this.page.locator(`a.tab[href$="/${route}"]`);
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит отображаемый шаг визарда "NEW SHARE".
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит название активного шага в цепочке шагов визарда.
   * @returns Локатор активной крошки визарда.
   */
  get shareActiveCrumb(): Locator {
    return this.shareWizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.shareWizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
  }

  /**
   * Находит видимую кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки ("Next", "Share").
   * @returns Локатор кнопки.
   */
  getShareButton(text: string): Locator {
    return this.shareWizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: formatExactLabel(text) });
  }

  /**
   * Находит отмеченную строку профиля кейса в дереве шага "3. SELECT PROFILES".
   * @returns Локатор отмеченной строки профиля.
   */
  get checkedCaseTreeRow(): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._checked[title="${this.caseProfileName}"]`,
    );
  }

  /**
   * Возвращает имя профиля кейса, которое получает копия шаблона; наследники кейсов подменяют его.
   * @returns Имя профиля кейса.
   */
  get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит строки папок и профилей таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get folderContentRows(): Locator {
    return this.page.locator(
      'app-table-body-row[test-id^="ecu_folder_id_"], app-table-body-row[test-id^="ecu_profile_id_"]',
    );
  }

  /**
   * Открывает корневую папку Cal ID кейса и дожидается ответа API со списком её содержимого.
   * @param folder Вкладка раздела ECU Profiles.
   */
  async openCaseFolder(folder: CaseFolder): Promise<void> {
    const apiPath = folder === 'public' ? data.api.publicList : data.api.draftList;
    const listed = this.startSlowResponseWait(
      apiPath,
      (response) => new URL(response.url()).pathname === apiPath && response.ok(),
      data.slowResponseTimeoutMs,
    );
    await this.openRoute(folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder);
    await listed();
  }

  /**
   * Прокручивает таблицу папки, пока бесконечная прокрутка не подгрузит строку.
   * @param row Строка таблицы.
   */
  async scrollToFolderRow(row: Locator): Promise<void> {
    await this.waitFor(this.folderContentRows.first());
    if (await row.count()) {
      await row.scrollIntoViewIfNeeded();
      return;
    }
    await test.step(`Прокрутить таблицу до строки [локатор=${row}]`, async () => {
      await expect(async () => {
        if (!(await row.count())) await this.scrollToListRow(row.first());
        if (!(await row.count())) {
          const last = this.folderContentRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await row.scrollIntoViewIfNeeded();
      }).toPass({ timeout: data.slowResponseTimeoutMs });
    });
  }

  /**
   * Нажимает кнопку визарда не раньше интервала app-button после предыдущего нажатия.
   * @param button Кнопка визарда.
   */
  async clickWizardButton(button: Locator): Promise<void> {
    const since = this.lastWizardClickAt;
    if (since !== undefined)
      await test.step(`Дождаться интервала кнопки визарда [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        }));
    await this.click(button);
    this.lastWizardClickAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Читает все профили корневой папки Cal ID через API списка в контексте страницы.
   * @param folder Вкладка раздела ECU Profiles.
   * @returns Профили корневой папки Cal ID.
   */
  async readFolderProfiles(folder: CaseFolder): Promise<ListedProfile[]> {
    const path = `${folder === 'public' ? data.api.publicList : data.api.draftList}${data.api.listQuery}`;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный список, прочитанный до создания профилей.
        const response = await fetch(`${url}&t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: ListedProfile[] };
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Открывает вкладку INFO профиля и дожидается его имени в хлебных крошках.
   * @param folder Вкладка раздела ECU Profiles.
   * @param id Идентификатор профиля.
   * @param name Имя профиля.
   */
  async openCaseInfo(folder: CaseFolder, id: number, name: string): Promise<void> {
    const root = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${root}/profile/${id}/info`);
    await this.waitForSlowElement(this.breadcrumbLast.filter({ hasText: formatExactLabel(name) }));
  }

  /**
   * Публикует draft-профиль в корень Cal ID: 3dot → "Publish" → "Next" → "Publish"; стенд сам
   * переходит на INFO public-профиля.
   * @param id Идентификатор draft-профиля.
   * @param name Имя профиля.
   */
  async publishDraftProfile(id: number, name: string): Promise<void> {
    await this.openCaseInfo('draft', id, name);
    await this.selectProfileOption(data.options.publish);
    await this.waitForSlowElement(this.wizardTitle.filter({ hasText: data.publishSteps.folder }));
    await this.click(this.getWizardButton('Next'));
    await this.waitForSlowElement(this.wizardTitle.filter({ hasText: data.publishSteps.confirm }));
    const path = `${data.api.profile}${id}${data.api.publish}`;
    const published = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getWizardButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    const route = `${data.routes.publicFolder}/profile/${id}/info`;
    await test.step(`Дождаться адреса страницы [путь=${route}]`, () =>
      this.page.waitForURL((url) => url.pathname === route, {
        timeout: data.slowResponseTimeoutMs,
      }));
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /**
   * Копирует шаблон из строки PUBLIC-папки Cal ID: 3dot → "Copy" → имя → снятый "Open in editor" →
   * "Create" → "OK"; копия попадает в DRAFT.
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @returns Идентификатор draft-копии.
   */
  async copyTemplateFromRow(templateId: number): Promise<number> {
    const row = this.getProfileRowById(templateId);
    await this.openFolderAtRow('public', row);
    await this.scrollToFolderRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    // Окно Copy само подставляет имя ответом CopyName; своё имя вводится только после него.
    const nameSuggested = this.startSlowResponseWait(
      data.api.copyName,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getMenuItem(data.options.copy));
    await nameSuggested();
    await this.fill(this.copyNameInput, this.caseProfileName);
    await this.checkValue(this.copyNameInput, this.caseProfileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id?: unknown };
    if (typeof id !== 'number') throw new Error('Ответ копирования профиля не содержит id');
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Расшаривает открытый public-профиль технику B: 3dot → "Share with technician" → Email → "Next"
   * на шагах 1–3 без изменений → "Share" с пустым "Add uses:".
   */
  async submitRecipientShare(): Promise<void> {
    this.lastWizardClickAt = undefined;
    await this.selectProfileOption(data.options.share);
    await this.waitFor(this.technicianEmailInput);
    await this.fill(this.technicianEmailInput, data.readRecipientEmail(), { sensitive: true });
    const next = this.getShareButton('Next');
    await this.waitFor(next.and(this.page.locator(':not(.disabled)')));
    const companyFound = this.startSlowResponseWait(
      data.api.companyId,
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.companyId,
      data.slowResponseTimeoutMs,
    );
    await this.clickWizardButton(next);
    const company = await companyFound();
    await this.checkEqual(company.ok(), true, 'техник B найден стендом');
    await this.waitForSlowElement(this.shareActiveCrumb.filter({ hasText: data.shareSteps.calId }));
    await this.clickWizardButton(next);
    await this.waitForSlowElement(
      this.shareActiveCrumb.filter({ hasText: data.shareSteps.profiles }),
    );
    await this.waitForSlowElement(this.checkedCaseTreeRow);
    await this.clickWizardButton(next);
    await this.waitForSlowElement(this.shareActiveCrumb.filter({ hasText: data.shareSteps.uses }));
    const shared = this.startSlowResponseWait(
      data.api.share,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.share,
      data.slowResponseTimeoutMs,
    );
    await this.clickWizardButton(this.getShareButton('Share'));
    const response = await shared();
    await this.checkEqual(response.ok(), true, 'шара профиля технику B принята стендом');
    await this.waitFor(this.shareWizard, 'detached');
  }

  /**
   * Открывает вкладку INFO профиля кейса и запоминает счётчики из ответа API профиля.
   * @param id Идентификатор public-профиля кейса.
   */
  async openCaseProfileInfo(id: number): Promise<void> {
    const path = `${data.api.profile}${id}`;
    const loaded = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    await this.openCaseInfo('public', id, data.profileName);
    const response = await loaded();
    await this.checkEqual(response.ok(), true, 'профиль кейса загружен стендом');
    this.caseProfileCounters = (await response.json()) as ProfileCounters;
    // Число и подписи вкладок — проверка 1.1; при подготовке ждём только появления панели.
    await this.waitForSlowElement(this.profileTabs.first());
  }

  /**
   * Удаляет профиль строки таблицы открытой папки: чекбокс строки → корзина → "Delete" в окне
   * "DELETE 1 ITEM".
   * @param id Идентификатор профиля.
   */
  async deleteProfileWithCheckbox(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    await this.scrollToFolderRow(row);
    await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    await this.waitFor(this.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.slowResponseTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.options.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Удаляет профили кейса этого варианта из корневой папки Cal ID на вкладке PUBLIC или DRAFT.
   * @param folder Вкладка раздела ECU Profiles.
   */
  async deleteFolderCaseProfiles(folder: CaseFolder): Promise<void> {
    // Остатки ищутся по префиксу варианта: прогоны с другим номером повтора тоже убираются.
    const leftovers = (await this.readFolderProfiles(folder)).filter((profile) =>
      profile.name.startsWith(data.profileNamePrefix),
    );
    if (!leftovers.length) return;
    await this.openCaseFolder(folder);
    for (const profile of leftovers) {
      await this.deleteProfileWithCheckbox(profile.id);
      if (profile.id === this.caseProfileId) this.caseProfileId = undefined;
    }
  }

  /**
   * Удаляет профиль кейса и остатки прошлых прогонов этого варианта из PUBLIC и DRAFT; ошибки
   * каждой папки собираются вместе.
   */
  async deleteTabBarProfiles(): Promise<void> {
    await cleanUpAll([
      () => this.deleteFolderCaseProfiles('public'),
      () => this.deleteFolderCaseProfiles('draft'),
    ]);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, копия шаблона, публикация в корень
   * Cal ID, шара технику B и открытая вкладка INFO профиля кейса.
   */
  async prepareTabBarCase(): Promise<void> {
    await this.logIn();
    await this.deleteTabBarProfiles();
    const template = findSeededProfile(data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    const id = await this.copyTemplateFromRow(template.id);
    this.caseProfileId = id;
    await this.publishDraftProfile(id, data.profileName);
    await this.submitRecipientShare();
    await this.openCaseProfileInfo(id);
  }

  /**
   * Читает отображаемые подписи вкладок профиля (innerText учитывает заглавные буквы из CSS).
   * @returns Подписи вкладок по порядку с нормализованными пробелами.
   */
  async readTabLabels(): Promise<string[]> {
    return test.step(`Прочитать подписи вкладок профиля [локатор=${this.profileTabs}]`, async () =>
      (await this.profileTabs.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()));
  }

  /**
   * Читает счётчик в скобках из подписи вкладки профиля.
   * @param route Окончание адреса вкладки.
   * @returns Число в скобках подписи вкладки.
   */
  async readTabCounter(route: string): Promise<number> {
    const tab = this.getProfileTab(route);
    return test.step(`Прочитать счётчик вкладки [вкладка=${route}]`, async () => {
      const text = await tab.innerText();
      const match = /\((\d+)\)/.exec(text);
      if (!match) throw new Error(`Во вкладке ${route} нет счётчика: "${text}"`);
      return Number(match[1]);
    });
  }

  /**
   * Читает общее число CAN-команд профиля через API списка вкладки "CAN COMMANDS".
   * @param id Идентификатор профиля.
   * @returns Значение countTotal списка CAN-команд.
   */
  async readCanCommandsTotal(id: number): Promise<number> {
    const path = `${data.api.canCommands}${id}${data.api.canCommandsQuery}`;
    return test.step(`Прочитать список CAN-команд [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Список CAN-команд: HTTP ${response.status}`);
        return ((await response.json()) as { countTotal: number }).countTotal;
      }, path));
  }

  /**
   * Сценарий AA-900329-001: панель вкладок страницы профиля и счётчики X, Y, Z.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProfileTabBar({
    tabBarPage: page,
    tabBarRecipient: recipient,
    expectedResult,
  }: TabBarFixtures): Promise<void> {
    const id = page.caseProfileId;
    const counters = page.caseProfileCounters;
    if (id === undefined || !counters) throw new Error('Профиль кейса не подготовлен');

    // Шаг 1, пункт 1.1: пять вкладок с точными подписями.
    for (const tab of data.tabs)
      await page.checkText(
        page.getProfileTab(tab.route),
        formatExactLabel(tab.label),
        data.expected.tabs,
      );
    await page.checkDeepEqual(
      await page.readTabLabels(),
      data.tabs.map((tab) => tab.label),
      'подписи вкладок профиля',
      data.expected.tabs,
    );

    // Пункт 1.2: X — число техников, которым профиль расшарен.
    const shares = await page.readTabCounter('sharing');
    await page.checkEqual(
      shares,
      data.counters.shares,
      'X вкладки TECH-TO-TECH SHARING',
      data.expected.shares,
    );
    await page.checkEqual(
      shares,
      counters.sharedWith?.length,
      'X и число получателей sharedWith профиля',
      data.expected.shares,
    );
    // Для полученного от другого техника профиля X равно 0: тот же профиль в сессии техника B.
    await recipient.openReceivedProfileInfo();
    await recipient.checkText(
      recipient.getProfileTab('sharing'),
      formatExactLabel(`TECH-TO-TECH SHARING (${data.receivedShares})`),
      data.expected.shares,
    );
    await recipient.checkEqual(
      await recipient.readTabCounter('sharing'),
      data.receivedShares,
      'X полученного техником B профиля',
      data.expected.shares,
    );

    // Пункт 1.3: Y — число CAN-команд профиля.
    const canCommands = await page.readTabCounter('can-commands');
    await page.checkEqual(
      canCommands,
      data.counters.canCommands,
      'Y вкладки CAN COMMANDS',
      data.expected.canCommands,
    );
    await page.checkEqual(
      canCommands,
      counters.canCommandsCount,
      'Y и canCommandsCount профиля',
      data.expected.canCommands,
    );
    await page.checkEqual(
      canCommands,
      await page.readCanCommandsTotal(id),
      'Y и countTotal списка CAN-команд',
      data.expected.canCommands,
    );

    // Пункт 1.4: Z — число кастомеров с установленным профилем.
    const customers = await page.readTabCounter('customers');
    await page.checkEqual(
      customers,
      data.counters.customers,
      'Z вкладки CUSTOMERS',
      data.expected.customers,
    );
    await page.checkEqual(
      customers,
      counters.customerCount,
      'Z и customerCount профиля',
      expectedResult,
    );
  }
}
