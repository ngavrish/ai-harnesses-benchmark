import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  EMPLOYEE_USER_INFORMATION as data,
  type UserInformationValues,
} from '../testdata/employeeUserInformation.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import {
  CaseEmployeeAccount,
  EmployeeSupportedVehiclesPage,
} from './EmployeeSupportedVehiclesPage.js';

type EmployeeUserInformationFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeUserInformationFixtures.js').test>[2]
>[0];

/** Ответ GET /api/web-application/operation/info (только роль текущей сессии). */
type OperationInfo = { user?: { roleRealm?: { alias?: string } } };

/** Состояние портала после сохранения "USER INFORMATION". */
type PortalState = {
  modalClosed: boolean;
  employeePortal: boolean;
  sessionRole: string;
  technicianOnlyMenu: string[];
  settingsMenu: string[];
};

/** "Manage Employees" техника A: приглашение эмплои кейса AA-900824-001 и письма ему. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /** Email эмплои кейса. */
  override readonly employeeEmail = data.buildEmployeeEmail();

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Окно "USER INFORMATION" эмплои техника A (AA-900824-001).
 * Preconditions: эмплои кейса существует (иначе техник A приглашает его, эмплои принимает приглашение по письму),
 * эмплои вошёл в портал TECHNICIAN и открыл "Settings" → "User Information"; исходные значения полей запоминаются.
 * Cleanup: исходные значения полей сохраняются обратно в том же окне; письма-приглашения удаляются.
 */
export class EmployeeUserInformationPage extends EmployeeSupportedVehiclesPage {
  /** Email эмплои кейса. */
  override readonly employeeEmail = data.buildEmployeeEmail();

  /** Исходные значения полей окна, прочитанные в Preconditions. */
  private originalValues?: UserInformationValues;

  /** Были ли изменены поля окна (тогда Cleanup возвращает исходные значения). */
  private valuesChanged = false;

  /** Приглашение техника A, письма которого удаляются в Cleanup. */
  private caseInvite?: CaseEmployeeInvite;

  /**
   * Связывает страницу кейса с браузерной страницей эмплои.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Находит пункт "Settings" бокового меню.
   * @returns Локатор пункта.
   */
  get settingsMenu(): Locator {
    return this.page.getByRole('button', { name: data.texts.settingsMenu });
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
   * Находит пункт "User Information" меню "Settings".
   * @returns Локатор пункта.
   */
  get userInformationMenuItem(): Locator {
    return this.settingsMenuItems.filter({ hasText: data.texts.userInformation });
  }

  /**
   * Находит все пункты бокового меню портала.
   * @returns Локатор пунктов.
   */
  get sidebarMenuItems(): Locator {
    return this.page.locator('.sidebar-menu a');
  }

  /**
   * Находит окно "USER INFORMATION" (хост компонента имеет нулевой размер, поэтому — его содержимое).
   * @returns Локатор окна.
   */
  get userInformationModal(): Locator {
    return this.page.locator('app-user-information-edit-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит поле "First name" окна.
   * @returns Локатор поля.
   */
  get firstNameInput(): Locator {
    return this.userInformationModal.locator('input[name="firstName"]');
  }

  /**
   * Находит поле "Last name" окна.
   * @returns Локатор поля.
   */
  get lastNameInput(): Locator {
    return this.userInformationModal.locator('input[name="lastName"]');
  }

  /**
   * Находит поле "Contact phone" окна (intl-tel, код страны показан отдельно).
   * @returns Локатор поля.
   */
  get phoneInput(): Locator {
    return this.userInformationModal.locator('input[type="tel"]');
  }

  /**
   * Находит кнопку "Save" окна.
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.userInformationModal.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Preconditions: эмплои кейса вошёл в портал TECHNICIAN, открыто окно "USER INFORMATION",
   * исходные значения полей запомнены.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openUserInformation();
    this.originalValues = await this.readValues();
  }

  /**
   * Техник A приглашает эмплои кейса через "INVITE EMPLOYEE"; эмплои открывает ссылку письма
   * и задаёт пароль TEST_PASSWORD.
   */
  override async registerEmployee(): Promise<void> {
    await this.page.context().clearCookies();
    const invite = new CaseEmployeeInvite(this.page);
    this.caseInvite = invite;
    await invite.prepareCase();
    await invite.openInviteModal();
    await invite.fillInvitee();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message) throw new Error(`Письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    const account = new CaseEmployeeAccount(this.page, data.readEnv('WEB_BASE_URL'));
    await account.confirmInvite(account.readInviteUrl(message), this.employeeEmail);
  }

  /** Открывает "Settings" → "User Information" и дожидается окна "USER INFORMATION" с данными. */
  async openUserInformation(): Promise<void> {
    await this.closeSwitchAppsHint();
    if ((await this.settingsMenu.getAttribute('aria-expanded')) !== 'true')
      await this.click(this.settingsMenu);
    await this.waitForSidebarClickable(this.userInformationMenuItem);
    await this.click(this.userInformationMenuItem);
    await this.waitFor(this.firstNameInput);
    await test.step(`Дождаться данных окна [окно=${data.texts.userInformation}]`, async () => {
      await this.page.waitForFunction(
        (input) => (input as HTMLInputElement | null)?.value !== '',
        await this.firstNameInput.elementHandle(),
        { timeout: data.pageLoadTimeoutMs },
      );
    });
  }

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    const gotIt = this.page.getByText('Got it!', { exact: true });
    if (!(await gotIt.isVisible())) return;
    await this.click(gotIt);
    await this.waitFor(gotIt, 'hidden');
  }

  /**
   * Дожидается, пока пункт выпадающего меню выедет в видимую область (до этого клик перехватывает страница).
   * @param item Пункт меню.
   */
  async waitForSidebarClickable(item: Locator): Promise<void> {
    await this.waitFor(item);
    await test.step(`Дождаться открытия меню [пункт=${data.texts.userInformation}]`, async () => {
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
   * Читает значения полей окна "USER INFORMATION".
   * @returns Значения "First name", "Last name", "Contact phone".
   */
  async readValues(): Promise<UserInformationValues> {
    return {
      firstName: await this.getInputValue(this.firstNameInput),
      lastName: await this.getInputValue(this.lastNameInput),
      phone: await this.getInputValue(this.phoneInput),
    };
  }

  /**
   * Шаг 1: вводит значения в поля "First name", "Last name" и "Contact phone".
   * @param values Вводимые значения.
   */
  async fillValues(values: UserInformationValues): Promise<void> {
    this.valuesChanged = true;
    await this.fill(this.firstNameInput, values.firstName);
    await this.fill(this.lastNameInput, values.lastName);
    await this.fill(this.phoneInput, values.phone);
  }

  /**
   * Шаг 2: нажимает "Save" и дожидается ответа PUT /api/companyEmployee/me.
   * @returns Ответ сохранения.
   */
  async saveValues(): Promise<Response> {
    const response = this.waitForResponse(
      this.page,
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.saveRequest.path.toLowerCase() &&
        r.request().method() === data.saveRequest.method,
    );
    await this.click(this.saveButton);
    return response;
  }

  /**
   * Читает роль текущей сессии из GET /api/web-application/operation/info.
   * @returns Алиас роли сессии.
   */
  async readSessionRole(): Promise<string> {
    return test.step(`Прочитать роль сессии [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.readAppLoadResponse(
        this.page,
        data.infoRequest.path,
        data.readEnv('WEB_BASE_URL'),
      );
      if (!response.isOk) throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status}`);
      const info = response.body as OperationInfo;
      return info.user?.roleRealm?.alias ?? '';
    });
  }

  /**
   * Читает тексты пунктов меню (включая свёрнутые подменю).
   * @param items Пункты меню.
   * @returns Тексты пунктов без лишних пробелов.
   */
  async readMenuTexts(items: Locator): Promise<string[]> {
    return test.step(`Прочитать пункты меню [число=${await items.count()}]`, async () =>
      items.evaluateAll((links) =>
        links.map((link) => (link.textContent ?? '').replace(/\s+/g, ' ').trim()),
      ));
  }

  /**
   * Читает состояние портала после сохранения: окно, заголовок портала, роль сессии и меню.
   * @returns Состояние портала.
   */
  async readPortalState(): Promise<PortalState> {
    await this.waitFor(this.userInformationModal, 'detached');
    const title = await this.readVisibleText(this.portalTitle, 'заголовок портала');
    const sidebar = await this.readMenuTexts(this.sidebarMenuItems);
    return {
      modalClosed: (await this.userInformationModal.count()) === 0,
      employeePortal: data.employeePortalTitle.test(title),
      sessionRole: await this.readSessionRole(),
      technicianOnlyMenu: data.technicianOnlyMenu.filter((item) => sidebar.includes(item)),
      settingsMenu: await this.readMenuTexts(this.settingsMenuItems),
    };
  }

  /**
   * Cleanup: возвращает исходные значения полей окна "USER INFORMATION" и удаляет письма-приглашения.
   */
  override async cleanUpCase(): Promise<void> {
    if (this.originalValues && this.valuesChanged) {
      const original = this.originalValues;
      if (!(await this.firstNameInput.isVisible())) await this.openUserInformation();
      await this.fillValues(original);
      const response = await this.saveValues();
      if (!response.ok())
        throw new Error(
          `Cleanup: ${data.saveRequest.method} ${data.saveRequest.path} HTTP ${response.status()}`,
        );
      await this.waitFor(this.userInformationModal, 'detached');
    }
    if (this.caseInvite) await this.caseInvite.deleteInviteMails();
  }

  /**
   * Сценарий AA-900824-001: эмплои вводит значения в "USER INFORMATION" (шаг 1), сохраняет (шаг 2)
   * и оказывается в портале AA эмплои с ограниченным набором функций (2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUserInformationSave({
    employeeUserInformationPage: page,
    expectedResult,
  }: EmployeeUserInformationFixtures): Promise<void> {
    // Шаг 1: ввод значений формы.
    await page.fillValues(data.formValues);
    // Шаг 2: сохранение.
    const response = await page.saveValues();
    await page.checkEqual(
      response.ok(),
      true,
      `Успешность ${data.saveRequest.method} ${data.saveRequest.path}`,
    );
    const state = await page.readPortalState();
    await page.checkDeepEqual(
      state,
      {
        modalClosed: true,
        employeePortal: true,
        sessionRole: data.employeeRole,
        technicianOnlyMenu: [],
        settingsMenu: data.employeeSettingsMenu,
      },
      'Портал AA эмплои с ограниченным набором функций',
      expectedResult,
    );
  }
}
