import { test, type Locator, type Response } from '@playwright/test';
import { EMPLOYEES_EMPTY_PLACEHOLDER as data } from '../testdata/employeesEmptyPlaceholder.w5.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w5-1.js';

type EmployeesEmptyPlaceholderFixtures = Parameters<
  Parameters<typeof import('../testdata/employeesEmptyPlaceholderFixtures.w5-1.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника без эмплои для кейса AA-900793-001.
 * Preconditions: подтверждённый логин техника с меткой прогона (регистрация и письмо
 * "Confirm your EZ LYNK login" по IMAP), "Access now" в блоке TECHNICIAN, форма
 * "Fill in to complete the registration", стартовая страница Customers. Наследует вход,
 * регистрацию и подтверждение логина от GuestTechnicianRegistrationPage.
 */
export class EmployeesEmptyPlaceholderPage extends GuestTechnicianRegistrationPage {
  /** Строит email техника кейса по номеру адреса; наследники подставляют адрес своего кейса. */
  protected readonly buildCaseEmail: (attempt: number) => string = data.buildTechnicianEmail;

  /** "Name displayed" регистрационной формы техника; наследники подставляют имя своего кейса. */
  protected technicianName: string = data.form.name;

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает элементы шапки.
   * @returns Локатор кнопки.
   */
  get gotItButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит индикатор глобальной загрузки приложения: до его исчезновения клики по меню теряются.
   * @returns Локатор body с классом global-loading.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит пункт "Settings" боковой панели (доступное имя удвоено, поэтому регулярное выражение).
   * @returns Локатор пункта.
   */
  get settingsMenu(): Locator {
    return this.page.getByRole('button', { name: data.texts.settings });
  }

  /**
   * Находит пункт "Manage Employees" раскрытого меню "Settings".
   * @returns Локатор пункта.
   */
  get manageEmployeesMenuItem(): Locator {
    return this.page.getByRole('link', { name: data.texts.manageEmployees, exact: true });
  }

  /**
   * Находит плейсхолдер пустой таблицы эмплои.
   * @returns Локатор плейсхолдера.
   */
  get emptyPlaceholder(): Locator {
    return this.page.locator('app-table-empty-placeholder');
  }

  /**
   * Находит заголовок плейсхолдера пустой таблицы.
   * @returns Локатор заголовка.
   */
  get placeholderTitle(): Locator {
    return this.emptyPlaceholder.locator('h4');
  }

  /**
   * Находит текст плейсхолдера пустой таблицы.
   * @returns Локатор текста.
   */
  get placeholderMessage(): Locator {
    return this.emptyPlaceholder.locator('.message');
  }

  /**
   * Preconditions: подтверждённый техник кейса с заполненной регистрационной формой
   * авторизован, открыта страница Customers портала техника.
   */
  async prepareCase(): Promise<void> {
    await this.page.addLocatorHandler(this.gotItButton, (button) => button.click());
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.openCustomers();
  }

  /**
   * Перебирает адреса техника кейса и оставляет авторизованным первый пригодный:
   * подтверждённый, неподтверждённый (подтверждает по письму) или свободный (регистрирует).
   * @returns Email техника, под которым выполнен вход.
   */
  async selectTechnicianEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = this.buildCaseEmail(attempt);
      const code = await this.submitLogin(email);
      if (code === data.loginCodes.ok) return email;
      if (code === data.loginCodes.unknownEmail) await this.registerEmail(email);
      else if (code !== data.loginCodes.unconfirmed) continue;
      await this.confirmEmail(email);
      await this.checkEqual(
        await this.submitLogin(email),
        data.loginCodes.ok,
        'Код входа логина техника',
      );
      return email;
    }
    throw new Error(`Нет пригодного адреса техника среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN; если аккаунта техника ещё нет — заполняет
   * и отправляет "Fill in to complete the registration".
   */
  async openTechnicianPortal(): Promise<void> {
    const roles = await this.readAccountRoles();
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    // После "Access now" стенд перезагружает "/" и только потом открывает Customers.
    await this.waitForRoute(data.routes.customers);
    if (!roles.includes(data.roles.technician)) await this.submitTechnicianForm();
  }

  /**
   * Заполняет "Name displayed", "Send replies to", "Contact phone" и нажимает "Submit";
   * дожидается успешного POST confirm-technician и аккаунта техника.
   */
  async submitTechnicianForm(): Promise<void> {
    await this.openRoute(data.routes.technicianCreate);
    await this.checkValue(this.emailInput, this.email);
    await this.fill(this.nameInput, this.technicianName);
    await this.fill(this.supportEmailInput, this.email, { sensitive: true });
    await this.fill(this.phoneInput, data.form.phone);
    const submitResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.submitRequest),
    );
    await this.click(this.submitButton);
    await this.checkEqual(
      (await submitResponse).ok(),
      true,
      `Успешность ${data.submitRequest.method} ${data.submitRequest.path}`,
    );
    await this.checkAccountRole(data.roles.technician);
  }

  /**
   * Открывает "Customers" и дожидается списка клиентов, данных пользователя и спиннера:
   * до этого клики по боковой панели теряются.
   */
  async openCustomers(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.customers}]`, async () => {
      const customersLoaded = this.page.waitForResponse(
        (response) => this.isRequest(response, data.customerListRequest),
        { timeout: data.pageLoadTimeoutMs },
      );
      await this.page.goto(new URL(data.routes.customers, this.page.url()).href, {
        timeout: data.pageLoadTimeoutMs,
      });
      await customersLoaded;
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.page
        .locator('.loading-spinner-container-new')
        .first()
        .waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
      await this.settingsMenu.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Ждёт отрисовки элемента и задержки app-button: клик раньше 300 мс после отрисовки теряется.
   * @param button Кнопка или пункт меню.
   */
  async waitForRenderedClickDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const renderedAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /** Шаг 1: "Settings" → "Manage Employees" в боковом меню; ждёт ответа списка эмплои. */
  async openManageEmployees(): Promise<void> {
    await this.waitForRenderedClickDelay(this.settingsMenu);
    await this.click(this.settingsMenu);
    await this.waitForRenderedClickDelay(this.manageEmployeesMenuItem);
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.click(this.manageEmployeesMenuItem);
    await this.waitForRoute(data.routes.manageEmployees);
    await list;
  }

  /**
   * Сценарий AA-900793-001: у техника без эмплои "Manage Employees" показывает плейсхолдер "No employees".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyEmployeesPlaceholder({
    employeesEmptyPlaceholderPage: employees,
    expectedResult,
  }: EmployeesEmptyPlaceholderFixtures): Promise<void> {
    // Шаг 1: "Settings" → "Manage Employees".
    await employees.openManageEmployees();
    // 1.1: заголовок и текст плейсхолдера.
    await employees.checkText(
      employees.placeholderTitle,
      data.texts.placeholderTitle,
      data.expected.placeholder,
    );
    await employees.checkText(
      employees.placeholderMessage,
      data.texts.placeholderMessage,
      expectedResult,
    );
  }
}
