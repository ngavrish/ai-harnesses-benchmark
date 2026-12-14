import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EMPLOYEE_RESTRICTED_ACCESS as data } from '../testdata/employeeRestrictedAccess.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.w5-1.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w5-1.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.w5-1.js';

type EmployeeRestrictedAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeRestrictedAccessFixtures.w5.js').test>[2]
>[0];

/** Состояние переключателя автошары: виден ли он, есть ли класс enabled, принимает ли клики. */
type SwitchState = { visible: boolean; enabled: boolean; pointerEvents: string };

/** Элементы создания профилей в списке Cal ID и внутри Cal ID. */
type CreationControls = {
  calIdListNewButtons: number;
  calIdListMenus: number;
  calIdFolderNewButtons: number;
  createProfileOptions: number;
  viewDemoOptions: number;
};

/** Найденные опции "Replace"/"Download" меню 3dot профиля. */
type ProfileOptions = { profile: string; options: string[] };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/** "Manage Employees" техника A: приглашение и удаление эмплои прогона, письма-приглашения. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /**
   * Связывает страницу "Manage Employees" со страницей техника A и адресом эмплои прогона.
   * @param page Браузерная страница техника A.
   * @param employeeEmail Адрес эмплои прогона.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит пункт удаления открытого меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(/^\s*Delete (invite|employee)\s*$/).first();
  }

  /** Вводит "First name", "Last name" и "Email" эмплои прогона в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/** Техник A: id профилей кейса со строк списка Cal ID и создание Demo-профиля визардом "View demo". */
class CaseDemoCreator extends DemoBinaryRequiredPage {
  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит строки таблицы папки Cal ID.
   * @returns Локатор строк.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице папки Cal ID по имени.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  findProfileRow(name: string): Locator {
    return this.page.locator(`app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`).filter({
      has: this.page.locator('.profile-name-link', { hasText: buildExactPattern(name) }),
    });
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.listRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.listRows.last().hover({ timeout: data.pageLoadTimeoutMs });
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.listRows)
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
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля.
   * Если первая порция не пришла или строки нет, папка открывается заново.
   * @param route Адрес корня Cal ID на вкладке PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(route: string, row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          data.listPortionPath.test(new URL(response.url()).pathname),
        { timeout: data.listTimeoutMs },
      );
      listed.catch(() => undefined);
      await this.openRoute(`${route}${data.folderQuery}`);
      const response = await test.step(`Дождаться порции списка [путь=${route}]`, () =>
        listed.catch(() => undefined));
      if (!response?.ok()) continue;
      await this.listRows
        .first()
        .waitFor({ timeout: data.listPortionTimeoutMs })
        .catch(() => undefined);
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
    throw new Error(`Подготовка: нет строки профиля в ${route} [строка=${row}]`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки ("ecu_profile_id_<id>").
   * @param row Строка профиля.
   * @returns Id профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await test.step(`Прочитать id профиля из строки [строка=${row}]`, () =>
      row.first().getAttribute('test-id'));
    const match = new RegExp(`^${data.profileRowIdPrefix}(\\d+)$`).exec(testId ?? '');
    if (!match) throw new Error(`Неожиданный test-id строки профиля: ${testId}`);
    return Number(match[1]);
  }

  /**
   * Читает id профилей кейса со строк корня Cal ID в сессии техника A: "AAT-REAL ECMTCM 1" — на вкладке
   * PUBLIC, профили с custom/extended-конфигурацией — на вкладке DRAFT.
   * @returns Id профилей по имени.
   */
  async readProfileIds(): Promise<Map<string, number>> {
    const ids = new Map<string, number>();
    const byFolder: [string, [string, ...string[]]][] = [
      [data.routes.calIdRoot, [data.profiles.editable]],
      [data.routes.draftCalId, [data.profiles.custom, data.profiles.extended]],
    ];
    for (const [route, names] of byFolder) {
      await this.openFolderAtRow(route, this.findProfileRow(names[0]));
      for (const name of names) {
        const row = this.findProfileRow(name);
        await this.scrollToListRow(row);
        ids.set(name, await this.readRowProfileId(row));
      }
    }
    return ids;
  }

  /**
   * Создаёт Demo-профиль: корень Cal ID → "+ New" → "View demo" → "Next" → первый baseline-профиль →
   * "Next" → первая конфигурация → "Next" → "Open"; возвращает URL открывшейся страницы "ECU EDITOR".
   * @returns Прямая ссылка на Demo-профиль.
   */
  async createDemoProfile(): Promise<string> {
    let action = 'открыть корень Cal ID';
    try {
      await this.openRoute(data.routes.calIdRoot);
      // Кнопка "+ New" несколько секунд имеет нулевой размер, пока папка дорисовывается.
      action = '"+ New"';
      await test.step(`Дождаться кнопки добавления [локатор=${this.newButton}]`, () =>
        this.newButton.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs }));
      await this.click(this.newButton);
      action = '"View demo"';
      await this.clickViewDemo();
      action = 'загрузка визарда';
      await this.waitForWizardLoaded();
      action = '"Next" шага 1';
      await this.clickNext();
      action = 'первый baseline-профиль';
      await this.click(this.binaryItems.first());
      await this.checkClass(this.binaryItems.first(), /\bselected\b/);
      action = '"Next" шага 2';
      await this.clickNext();
      action = 'первая конфигурация';
      // У baseline-профиля бывает несколько модулей (ECM и TCM): "Next" срабатывает, только когда
      // конфигурация выбрана в каждом модуле, поэтому выбирается первая конфигурация каждого модуля.
      const configs = this.wizardStep.locator('[test-id$="_default-config"]');
      await this.waitFor(configs.first());
      for (let index = 0; index < (await configs.count()); index += 1) {
        await this.click(configs.nth(index));
        await this.checkClass(configs.nth(index), /\bcheck\b/);
      }
      action = '"Next" шага 3';
      await this.clickNext();
      action = '"Open"';
      // Шаг с "Open" открывается после подготовки demo стендом: под нагрузкой дольше тайм-аута клика.
      const openButton = this.findWizardButton('Open');
      await test.step(`Дождаться кнопки [локатор=${openButton}]`, () =>
        openButton.waitFor({ state: 'visible', timeout: data.demoTimeoutMs }));
      const opened = this.page.waitForURL((url) => url.pathname.startsWith(data.routes.ecuEditor), {
        timeout: data.demoTimeoutMs,
      });
      opened.catch(() => undefined);
      await this.click(openButton);
      action = 'открытие ECU Editor';
      await test.step(`Дождаться открытия ECU Editor [путь=${data.routes.ecuEditor}]`, () =>
        opened);
      return this.page.url();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${message} [действие=${action}, ${await this.readWizardState()}]`, {
        cause: error,
      });
    }
  }

  /**
   * Описывает состояние страницы для сообщения об ошибке: путь, заголовок шага визарда и ошибку подвала.
   * @returns Строка состояния.
   */
  async readWizardState(): Promise<string> {
    /**
     * Читает текст первого элемента, если он есть.
     * @param locator Локатор элемента.
     * @returns Текст или "—".
     */
    const read = async (locator: Locator) =>
      (await locator.count()) > 0
        ? (
            (await locator
              .first()
              .textContent({ timeout: 1000 })
              .catch(() => '')) ?? ''
          ).trim()
        : '—';
    return (
      `путь=${new URL(this.page.url()).pathname}, шаг=${await read(this.wizardStepTitle)}, ` +
      `ошибка=${await read(this.footerError)}, плашек=${await this.binaryItems.count()}`
    );
  }
}

/**
 * Портал техника эмплои техника A для кейса AA-900831-001.
 * Preconditions: техник A (вторая сессия) приглашает эмплои прогона, эмплои принимает приглашение по письму
 * с паролем TEST_PASSWORD; техник A создаёт Demo-профиль и запоминает ссылку; эмплои входит и остаётся
 * на экране выбора портала. Cleanup: техник A удаляет эмплои прогона, письма-приглашения удаляются.
 */
export class EmployeeRestrictedAccessPage extends CaseEmployeeAccount {
  /** Адрес эмплои прогона. */
  readonly employeeEmail = data.buildEmployeeEmail();

  /** "Manage Employees" техника A. */
  private readonly invite: CaseEmployeeInvite;

  /** Demo-профиль и id профилей техника A. */
  private readonly demoCreator: CaseDemoCreator;

  /** Отправлено ли приглашение (тогда Cleanup удаляет эмплои и письма). */
  private invited = false;

  /** Прямая ссылка на Demo-профиль техника A. */
  demoUrl = '';

  /** Id профилей кейса по имени. */
  profileIds = new Map<string, number>();

  /**
   * Связывает страницу кейса со страницами эмплои и техника A.
   * @param page Браузерная страница эмплои.
   * @param techPage Браузерная страница техника A в отдельном контексте.
   */
  constructor(page: Page, techPage: Page) {
    super(page, data.readEnv('WEB_BASE_URL'));
    this.invite = new CaseEmployeeInvite(techPage, this.employeeEmail);
    this.demoCreator = new CaseDemoCreator(techPage);
  }

  /**
   * Находит пункт "Settings" бокового меню.
   * @returns Локатор пункта.
   */
  get settingsMenu(): Locator {
    return this.page.getByRole('button', { name: data.texts.settings });
  }

  /**
   * Находит пункты выпадающего меню "Settings".
   * @returns Локатор пунктов.
   */
  get settingsMenuItems(): Locator {
    return this.page
      .locator('.sidebar-menu div.dropdown')
      .filter({ has: this.settingsMenu })
      .locator('.dropdown-menu a');
  }

  /**
   * Находит все пункты бокового меню портала.
   * @returns Локатор пунктов.
   */
  get sidebarMenuItems(): Locator {
    return this.page.locator('.sidebar-menu a');
  }

  /**
   * Находит ссылку бокового меню по адресу.
   * @param href Адрес ссылки.
   * @returns Локатор видимой ссылки.
   */
  findSidebarLink(href: string): Locator {
    return this.page.locator(`.sidebar-menu a[href="${href}"]:visible`).first();
  }

  /**
   * Находит кнопку "Got it!" подсказки "You can switch between applications here.".
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText('Got it!', { exact: true }).first();
  }

  /**
   * Находит панель "Overview" страницы "Company Information".
   * @returns Локатор панели.
   */
  get companyOverviewPanel(): Locator {
    return this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-pair-key', { hasText: data.texts.companyFields[0] }),
    });
  }

  /**
   * Находит элементы ввода и действия панели "Overview": поля, редактируемые блоки, кнопки, меню.
   * @returns Локатор элементов.
   */
  get companyOverviewControls(): Locator {
    return this.companyOverviewPanel.locator(
      'input, textarea, select, [contenteditable="true"], app-button, app-button-icon, app-context-menu',
    );
  }

  /**
   * Находит верхнюю панель страницы "Auto Lynk".
   * @returns Локатор панели с заголовком и вкладками.
   */
  get autoLynkTopBar(): Locator {
    return this.page.locator('app-container.top-bar-container');
  }

  /**
   * Находит строку Cal ID кейса в списке Cal ID.
   * @returns Локатор строки.
   */
  get calIdRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.calid-name', { hasText: buildExactPattern(data.calId) }),
    });
  }

  /**
   * Находит вкладки раздела "ECU Profiles".
   * @returns Локатор вкладок.
   */
  get ecuProfileTabs(): Locator {
    return this.page.locator('a.tab');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор названия открытой страницы.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"] .item-title');
  }

  /**
   * Находит пункты контекстных меню, отрисованные на странице.
   * @param text Текст пункта.
   * @returns Локатор пунктов.
   */
  findMenuOption(text: string | RegExp): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: typeof text === 'string' ? buildExactPattern(text) : text });
  }

  /**
   * Находит строку шары профиля по названию компании получателя.
   * @param company Название компании.
   * @returns Локатор строки.
   */
  findShareRow(company: string): Locator {
    return this.page.locator('app-list-item.share-row').filter({
      has: this.page.locator('.company-name', { hasText: buildExactPattern(company) }),
    });
  }

  /**
   * Находит окно-предупреждение (app-info-modal).
   * @returns Локатор заголовка окна.
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal app-modal-title .title');
  }

  /**
   * Находит заголовок плейсхолдера "ACCESS DENIED".
   * @returns Локатор заголовка.
   */
  get accessDeniedHeader(): Locator {
    return this.page.locator('app-access-restriction .public-content__header-text');
  }

  /**
   * Preconditions: техник A приглашает эмплои прогона, эмплои принимает приглашение по письму; техник A
   * читает id профилей кейса и создаёт Demo-профиль; эмплои входит и видит экран выбора портала.
   */
  async prepareCase(): Promise<void> {
    await this.invite.logIn();
    await this.invite.openManageEmployees();
    await this.invite.openInviteModal();
    await this.invite.fillInvitee();
    this.invited = true;
    await this.invite.sendInvitation();
    const message = await this.invite.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${this.invite.mailPollSummary}`);
    await this.confirmInvite(this.readInviteUrl(message), this.employeeEmail);
    this.demoUrl = await this.runPrepareStage('Demo-профиль техника A', () =>
      this.demoCreator.createDemoProfile(),
    );
    this.profileIds = await this.runPrepareStage('id профилей кейса', () =>
      this.demoCreator.readProfileIds(),
    );
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== 'OK') throw new Error(`Подготовка: вход эмплои прогона не удался: ${code}`);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
  }

  /**
   * Выполняет этап подготовки и дописывает его название к ошибке: ошибка подготовки выводится в отчёт
   * как ошибка уборки, без стека.
   * @param stage Название этапа.
   * @param operation Этап подготовки.
   * @returns Результат этапа.
   */
  async runPrepareStage<T>(stage: string, operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Подготовка [этап=${stage}]: ${message}`, { cause: error });
    }
  }

  /**
   * Возвращает id профиля кейса.
   * @param name Имя профиля.
   * @returns Id профиля.
   */
  findProfileId(name: string): number {
    const id = this.profileIds.get(name);
    if (id === undefined) throw new Error(`Нет id профиля ${name}`);
    return id;
  }

  /** Шаг 1: "Access now" в блоке TECHNICIAN; дожидается портала и закрывает подсказку 9dot. */
  async openTechnicianPortal(): Promise<void> {
    await this.click(this.technicianAccessNowButton);
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
    await this.waitForPortalReady();
  }

  /** Дожидается бокового меню портала и закрывает подсказку "You can switch between applications here.". */
  async waitForPortalReady(): Promise<void> {
    await test.step(`Дождаться бокового меню [ссылка=${data.routes.customers}]`, () =>
      this.findSidebarLink(data.routes.customers).waitFor({ timeout: data.pageLoadTimeoutMs }));
    await this.page
      .locator('body.global-loading')
      .waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (await this.switchAppsHintButton.isVisible()) {
      await this.click(this.switchAppsHintButton);
      await this.waitFor(this.switchAppsHintButton, 'hidden');
    }
  }

  /**
   * Дожидается, пока пункт выпадающего меню выедет в видимую область (до этого клик перехватывает страница).
   * @param item Пункт меню.
   */
  async waitForSidebarClickable(item: Locator): Promise<void> {
    await this.waitFor(item);
    await test.step(`Дождаться открытия меню [пункт=${item}]`, async () => {
      await this.page.waitForFunction(
        (element) => {
          if (!element) return false;
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return hit !== null && (hit === element || element.contains(hit));
        },
        await item.elementHandle(),
        { timeout: data.pageLoadTimeoutMs },
      );
    });
  }

  /**
   * Открывает "Settings" → "Company Information" и читает панель "Overview".
   * @returns Подписи полей, число заполненных значений и число элементов ввода/действий панели.
   */
  async readCompanyInformation(): Promise<{
    fields: string[];
    filledValues: number;
    controls: number;
  }> {
    if ((await this.settingsMenu.getAttribute('aria-expanded')) !== 'true')
      await this.click(this.settingsMenu);
    const item = this.settingsMenuItems.filter({ hasText: data.texts.companyInformation });
    await this.waitForSidebarClickable(item);
    await this.click(item);
    await this.waitForRoute(data.routes.companyInformation);
    await test.step(`Дождаться панели [страница=${data.texts.companyInformation}]`, () =>
      this.companyOverviewPanel
        .locator('app-pair-content')
        .filter({ hasText: /\S/ })
        .nth(data.texts.companyFields.length - 1)
        .waitFor({ timeout: data.pageLoadTimeoutMs }));
    return test.step(`Прочитать панель [страница=${data.texts.companyInformation}]`, async () => ({
      fields: (await this.companyOverviewPanel.locator('app-pair-key').allInnerTexts()).map(
        (text) => text.replace(/\?/g, '').trim(),
      ),
      filledValues: await this.companyOverviewPanel
        .locator('app-pair-content')
        .filter({ hasText: /\S/ })
        .count(),
      controls: await this.companyOverviewControls.count(),
    }));
  }

  /**
   * Открывает "Auto Lynk" боковым меню и считает кнопки "Add lynk" (покупка лынка — расход токенов).
   * @returns Число кнопок "Add lynk".
   */
  async countAddLynkButtons(): Promise<number> {
    await this.click(this.findSidebarLink('/wp/autosharing/queue'));
    await test.step(`Дождаться страницы [страница=${data.texts.autoLynk}]`, async () => {
      await this.page
        .getByText(data.texts.quickFilters, { exact: true })
        .waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.autoLynkTopBar
        .locator('app-routed-tab')
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    return test.step(`Прочитать кнопки [текст=${data.texts.addLynk}]`, () =>
      this.page.getByText(data.texts.addLynk, { exact: true }).count());
  }

  /**
   * Читает состояние переключателя автошары без нажатия.
   * @param locator Переключатель (app-text-switch).
   * @param name Название переключателя для отчёта.
   * @returns Видимость, класс enabled и pointer-events.
   */
  async readSwitchState(locator: Locator, name: string): Promise<SwitchState> {
    await this.waitFor(locator);
    return test.step(`Прочитать переключатель автошары [переключатель=${name}]`, async () => ({
      visible: await locator.isVisible(),
      enabled: /\benabled\b/.test((await locator.getAttribute('class')) ?? ''),
      pointerEvents: await locator.evaluate((element) => getComputedStyle(element).pointerEvents),
    }));
  }

  /**
   * Открывает "ECU Profiles" боковым меню, затем Cal ID кейса; считает элементы создания профилей и demo
   * и читает переключатель автошары первой папки.
   * @returns Элементы создания, вкладки раздела и состояние переключателя папки.
   */
  async readEcuProfileLists(): Promise<{
    controls: CreationControls;
    tabs: string[];
    folderSwitch: SwitchState;
  }> {
    await this.click(this.findSidebarLink(data.routes.calIdList));
    await this.waitFor(this.calIdRow);
    await this.waitFor(this.calIdRow.locator('.profiles-count').filter({ hasText: /\d/ }));
    const listState =
      await test.step(`Прочитать список [страница=${data.texts.ecuProfiles}]`, async () => ({
        newButtons: await this.page.locator('app-ecu-profiles-add-button').count(),
        menus: await this.page.locator('app-calid-context-menu').count(),
        tabs: (await this.ecuProfileTabs.allInnerTexts()).map((text) => text.trim()),
      }));
    await this.click(this.calIdRow.locator('.calid-name'));
    await this.waitForRoute(data.routes.calIdRoot);
    await this.checkText(this.lastBreadcrumb, buildExactPattern(data.calId));
    const folderSwitch = this.page.locator('app-autoshare-folder-switch app-text-switch').first();
    const folderState = await this.readSwitchState(folderSwitch, 'папка');
    const folderControls = await test.step(`Прочитать папку [CalId=${data.calId}]`, async () => ({
      newButtons: await this.page.locator('app-ecu-profiles-add-button').count(),
      createOptions: await this.findMenuOption(
        new RegExp(`^\\s*(${data.texts.createOptions.join('|')})\\s*$`),
      ).count(),
      viewDemo: await this.findMenuOption(data.texts.viewDemo).count(),
    }));
    return {
      controls: {
        calIdListNewButtons: listState.newButtons,
        calIdListMenus: listState.menus,
        calIdFolderNewButtons: folderControls.newButtons,
        createProfileOptions: folderControls.createOptions,
        viewDemoOptions: folderControls.viewDemo,
      },
      tabs: listState.tabs,
      folderSwitch: folderState,
    };
  }

  /**
   * Открывает "INFO" профиля "AAT-REAL ECMTCM 1", ищет 3dot с "Open in Editor", затем пробует открыть
   * профиль в ECU Editor по его адресу; читает переключатель автошары профиля.
   * @returns Меню профиля, опции "Open in Editor", путь после открытия редактора и переключатель профиля.
   */
  async readProfileEditing(): Promise<{
    editing: { profileMenus: number; openInEditorOptions: number; editorPath: string };
    profileSwitch: SwitchState;
  }> {
    const id = this.findProfileId(data.profiles.editable);
    await this.openRoute(`${data.routes.publicProfile}${id}/info`);
    await this.checkText(this.lastBreadcrumb, buildExactPattern(data.profiles.editable));
    const profileSwitch = await this.readSwitchState(
      this.page.locator('app-autoshare-switch app-text-switch').first(),
      'профиль',
    );
    const menus =
      await test.step(`Прочитать меню профиля [профиль=${data.profiles.editable}]`, async () => ({
        profileMenus: await this.page.locator('app-ecu-profile-context-menu').count(),
        openInEditorOptions: await this.findMenuOption(data.texts.openInEditor).count(),
      }));
    await this.openRoute(`${data.routes.ecuEditor}${id}`);
    const editorPath = await this.waitForPathLeaving(data.routes.ecuEditor);
    return { editing: { ...menus, editorPath }, profileSwitch };
  }

  /**
   * Дожидается ухода со страницы с префиксом пути (перенаправление стенда) и возвращает итоговый путь.
   * Если стенд оставил страницу открытой, после ожидания возвращается её путь.
   * @param prefix Префикс пути открытой страницы.
   * @returns Путь страницы после ожидания.
   */
  async waitForPathLeaving(prefix: string): Promise<string> {
    await test.step(`Дождаться перенаправления [путь=${prefix}]`, async () => {
      await this.page
        .waitForURL(
          (url) =>
            !url.pathname.startsWith(prefix) &&
            (url.pathname.startsWith('/wp/') || url.pathname.startsWith('/account/')),
          { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
        )
        .catch(() => undefined);
    });
    return new URL(this.page.url()).pathname;
  }

  /**
   * Открывает профили с custom/extended-конфигурацией по адресу их вкладки "INFO" и ищет в меню 3dot
   * опции "Replace" и "Download".
   * @returns Найденные опции по профилям.
   */
  async readReplaceDownloadOptions(): Promise<ProfileOptions[]> {
    const result: ProfileOptions[] = [];
    for (const name of [data.profiles.custom, data.profiles.extended]) {
      const route = `${data.routes.draftProfile}${this.findProfileId(name)}/info`;
      await this.openRoute(route);
      await this.waitForPathLeaving(route);
      await this.waitForPortalReady();
      const menu = this.page.locator(
        'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
      );
      if (await menu.isVisible()) await this.click(menu);
      const options = await test.step(`Прочитать опции меню [профиль=${name}]`, async () => [
        ...(await this.findMenuOption(data.texts.replace).allInnerTexts()),
        ...(await this.findMenuOption(data.texts.download).allInnerTexts()),
      ]);
      result.push({ profile: name, options: options.map((text) => text.trim()) });
    }
    return result;
  }

  /**
   * Открывает очередь "Auto Lynk" за широкий период и читает переключатель автошары автолинка.
   * @returns Состояние переключателя.
   */
  async readAutoLynkSwitch(): Promise<SwitchState> {
    await this.openRoute(data.routes.autoLynkQueue);
    await this.waitForPortalReady();
    return this.readSwitchState(
      this.page.locator('app-table-body-row app-text-switch').first(),
      'автолинк',
    );
  }

  /**
   * Открывает "TECH-TO-TECH SHARING" профиля "AAT-REAL ECMTCM 1" и нажимает "Add uses" у шары технику B.
   * @returns Заголовок окна-предупреждения и число открытых окон добавления uses.
   */
  async clickAddUses(): Promise<{ restrictedTitle: string; addUsesModals: number }> {
    const id = this.findProfileId(data.profiles.editable);
    await this.openRoute(`${data.routes.publicProfile}${id}/sharing`);
    const row = this.findShareRow(data.techBCompany);
    await this.waitFor(row);
    await this.click(row.locator('.add-uses .g-button-link'));
    await this.waitFor(this.infoModalTitle);
    const state = await test.step(`Прочитать окно [кнопка=${data.texts.addUses}]`, async () => ({
      // Заглавные буквы заголовка рисует CSS: сравнивается текст DOM.
      restrictedTitle: ((await this.infoModalTitle.textContent()) ?? '').trim(),
      addUsesModals: await this.page.locator('.modal-adaptive-content-holder').count(),
    }));
    await this.click(
      this.page.locator('app-info-modal app-modal-footer app-button').filter({
        hasText: buildExactPattern(data.texts.ok),
      }),
    );
    await this.waitFor(this.infoModalTitle, 'detached');
    return state;
  }

  /**
   * Читает тексты пунктов бокового меню и меню "Settings" (включая свёрнутые подменю).
   * @returns Пункты бокового меню и пункты "Settings".
   */
  async readSidebarMenus(): Promise<{ sidebar: string[]; settings: string[] }> {
    await this.waitFor(
      this.settingsMenuItems.filter({ hasText: data.texts.companyInformation }),
      'attached',
    );
    return test.step(`Прочитать пункты меню [меню=${data.texts.settings}]`, async () => ({
      sidebar: await this.readMenuTexts(this.sidebarMenuItems),
      settings: await this.readMenuTexts(this.settingsMenuItems),
    }));
  }

  /**
   * Читает тексты пунктов меню без лишних пробелов.
   * @param items Пункты меню.
   * @returns Тексты пунктов.
   */
  readMenuTexts(items: Locator): Promise<string[]> {
    return items.evaluateAll((links) =>
      links.map((link) => (link.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  }

  /**
   * Пробует открыть вкладку DRAFT Cal ID кейса по адресу.
   * @returns Путь страницы после перехода.
   */
  async openDraftCalId(): Promise<string> {
    await this.openRoute(data.routes.draftCalId);
    return this.waitForPathLeaving(data.routes.draftCalId);
  }

  /** Открывает записанную прямую ссылку на Demo-профиль техника A. */
  async openDemoLink(): Promise<void> {
    await this.openRoute(this.demoUrl);
    await this.waitForPathLeaving(data.routes.ecuEditor);
  }

  /** Cleanup: техник A удаляет эмплои прогона из "Manage Employees", письма-приглашения удаляются. */
  async cleanUpCase(): Promise<void> {
    if (!this.invited) return;
    await cleanUpAll([() => this.invite.deleteInvitation(), () => this.invite.deleteInviteMails()]);
  }

  /**
   * Сценарий AA-900831-001: эмплои входит в портал TECHNICIAN (шаг 1) и пробует функции владельца
   * компании (шаг 2); каждая недоступность проверяется отдельно (2.1–2.13).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeRestrictedAccess({
    employeeRestrictedAccessPage: page,
    expectedResult,
  }: EmployeeRestrictedAccessFixtures): Promise<void> {
    const expected = data.expected;
    // Шаг 1: "Access now" в блоке TECHNICIAN.
    await page.openTechnicianPortal();
    // Шаг 2: "Settings" → "Company Information".
    await page.checkDeepEqual(
      await page.readCompanyInformation(),
      {
        fields: data.texts.companyFields,
        filledValues: data.texts.companyFields.length,
        controls: 0,
      },
      'Панель "Overview" страницы "Company Information" (поля и элементы ввода)',
      expected.companyInformation,
    );
    // Действие с расходом токенов: "Add lynk" на странице "Auto Lynk".
    await page.checkEqual(
      await page.countAddLynkButtons(),
      0,
      'Кнопки "Add lynk" страницы "Auto Lynk"',
      expected.tokens,
    );
    // "+ New" и опции создания ECU-профиля и demo-профиля в списке Cal ID и внутри Cal ID.
    const lists = await page.readEcuProfileLists();
    const noControls: CreationControls = {
      calIdListNewButtons: 0,
      calIdListMenus: 0,
      calIdFolderNewButtons: 0,
      createProfileOptions: 0,
      viewDemoOptions: 0,
    };
    await page.checkDeepEqual(
      lists.controls,
      noControls,
      'Элементы создания ECU-профиля в списке Cal ID и внутри Cal ID',
      expected.profileCreation,
    );
    // Открытие "AAT-REAL ECMTCM 1" на редактирование.
    const editing = await page.readProfileEditing();
    await page.checkDeepEqual(
      editing.editing,
      { profileMenus: 0, openInEditorOptions: 0, editorPath: data.routes.accessRestriction },
      'Меню 3dot, "Open in Editor" и ECU Editor профиля AAT-REAL ECMTCM 1',
      expected.profileEditing,
    );
    // Меню 3dot профилей "AAT-REAL AA-900675 copy" и "AAT-REAL AA-900676 copy".
    await page.checkDeepEqual(
      await page.readReplaceDownloadOptions(),
      [data.profiles.custom, data.profiles.extended].map((profile) => ({ profile, options: [] })),
      'Опции "Replace" и "Download" профилей с custom/extended-конфигурацией',
      expected.replaceDownload,
    );
    // Переключатели автошары профилей, папок и автолинков.
    const disabledSwitch: SwitchState = { visible: true, enabled: false, pointerEvents: 'none' };
    await page.checkDeepEqual(
      {
        profile: editing.profileSwitch,
        folder: lists.folderSwitch,
        autoLynk: await page.readAutoLynkSwitch(),
      },
      { profile: disabledSwitch, folder: disabledSwitch, autoLynk: disabledSwitch },
      'Переключатели автошары профиля, папки и автолинка',
      expected.autoShare,
    );
    // "Add uses" для шары технику B.
    await page.checkDeepEqual(
      await page.clickAddUses(),
      { restrictedTitle: data.texts.restrictedTitle, addUsesModals: 0 },
      'Окно после "Add uses" у шары AAT-ECU Tech B',
      expected.addUses,
    );
    // Пункты бокового меню "Configurations", "Tech-to-Tech ECU Profile Sharing", "Settings" → "Manage Employees".
    const menus = await page.readSidebarMenus();
    await page.checkDeepEqual(
      menus.sidebar.filter((item) => item === data.texts.configurationsMenu),
      [],
      'Пункт бокового меню Configurations',
      expected.configurations,
    );
    await page.checkDeepEqual(
      menus.sidebar.filter((item) => item === data.texts.techSharingMenu),
      [],
      'Пункт бокового меню Sharing To Techs',
      expected.techSharing,
    );
    await page.checkDeepEqual(
      menus.settings.filter((item) => item === data.texts.manageEmployees),
      [],
      'Пункт Manage Employees меню Settings',
      expected.manageEmployees,
    );
    // Вкладка "DRAFT (M)" Cal ID: вкладки нет, адрес DRAFT перенаправляется.
    const draftPath = await page.openDraftCalId();
    await page.checkDeepEqual(
      {
        draftTabs: lists.tabs.filter((tab) => data.texts.draftTab.test(tab)),
        draftListOpened: draftPath.startsWith(data.routes.draftCalId),
      },
      { draftTabs: [], draftListOpened: false },
      'Вкладка DRAFT и адрес DRAFT Cal ID',
      expected.drafts,
    );
    await page.checkDeepEqual(
      lists.controls,
      noControls,
      'Элементы создания demo-профиля в списке Cal ID и внутри Cal ID',
      expected.demoCreation,
    );
    // Прямая ссылка на Demo-профиль.
    await page.openDemoLink();
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.accessRestriction}$`),
      {},
      expected.demoLink,
    );
    await page.checkText(page.accessDeniedHeader, data.texts.accessDenied, expectedResult);
  }
}
