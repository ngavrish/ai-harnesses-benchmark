import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { SUPPORT_EMPLOYEE_ROW_COLUMNS as data } from '../testdata/supportEmployeeRowColumns.js';
import { WebPageObject } from './WebPageObject.w7.js';

type SupportEmployeeRowColumnsFixtures = Parameters<
  Parameters<typeof import('../testdata/supportEmployeeRowColumnsFixtures.js').test>[2]
>[0];

/** Запись ответа GET /api/admin/adminEmployee/list. */
type SupportEmployeeRecord = {
  id: number;
  name: string | null;
  email: string;
  phone: string | null;
  status: string;
  registrationDate: string;
};

/** Ответ GET /api/admin/adminEmployee/list. */
type SupportEmployeeList = { records: SupportEmployeeRecord[] };

/** Учётные данные входа в AA web. */
type Credentials = { baseUrl: string; email: string; password: string };

/**
 * Страница AA web кейса AA-901199-001. Для администратора — раздел "Manage Support Personnel"
 * (меню "Users Settings") и строка сотрудника поддержки; для сотрудника поддержки — окно
 * "User Information", где подготовка задаёт телефон, а Cleanup возвращает исходный.
 */
export class SupportEmployeeRowColumnsPage extends WebPageObject {
  /** Запись сотрудника поддержки из ответа списка — эталон значений строки. */
  private employee: SupportEmployeeRecord | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей.
   * @param page Браузерная страница администратора или сотрудника поддержки.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку-гамбургер свёрнутого бокового меню.
   * @returns Локатор кнопки.
   */
  get hamburgerButton(): Locator {
    return this.page.locator('div.hamburger');
  }

  /**
   * Находит раскрытую кнопку-гамбургер.
   * @returns Локатор кнопки в состоянии "open".
   */
  get openHamburgerButton(): Locator {
    return this.page.locator('div.hamburger.open');
  }

  /**
   * Находит окно "User Information" сотрудника поддержки.
   * @returns Локатор окна.
   */
  get userInformationModal(): Locator {
    return this.page
      .locator('app-modal-responsive')
      .filter({ has: this.page.locator('.title', { hasText: data.menu.userInformation }) });
  }

  /**
   * Находит поле "Name" окна "User Information".
   * @returns Локатор поля.
   */
  get userNameInput(): Locator {
    return this.userInformationModal.locator('input[name="name"]');
  }

  /**
   * Находит поле "Contact phone" окна "User Information".
   * @returns Локатор поля телефона.
   */
  get contactPhoneInput(): Locator {
    return this.userInformationModal.locator('app-phone-formats input[type="tel"]');
  }

  /**
   * Находит кнопку "Save" окна "User Information".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.userInformationModal.locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Находит поле поиска списка сотрудников поддержки.
   * @returns Локатор поля "Search by name, email".
   */
  get searchInput(): Locator {
    return this.page.locator('app-table-filter-search input[formcontrolname="search"]');
  }

  /**
   * Находит заголовки столбцов списка сотрудников.
   * @returns Локатор ячеек заголовка.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-cell');
  }

  /**
   * Находит строки списка сотрудников.
   * @returns Локатор строк таблицы.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит раскрывающуюся группу бокового меню по подписи.
   * @param name Подпись группы.
   * @returns Локатор контейнера группы.
   */
  getMenuGroup(name: string): Locator {
    return this.page.locator('.sidebar-menu div.dropdown').filter({
      has: this.page.locator('a.dropdown-toggle.sidebar-item', { hasText: name }),
    });
  }

  /**
   * Находит пункт раскрытой группы бокового меню.
   * @param group Подпись группы.
   * @param name Подпись пункта.
   * @returns Локатор пункта.
   */
  getMenuGroupItem(group: string, name: string): Locator {
    return this.getMenuGroup(group).locator('.dropdown-menu a').filter({ hasText: name });
  }

  /**
   * Входит в AA web и ждёт бокового меню портала.
   * @param credentials Адрес стенда, логин и пароль.
   * @param accountEnvName Имя переменной окружения учётной записи (для отчёта).
   */
  async logIn(credentials: Credentials, accountEnvName: string): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${accountEnvName}]`, async () => {
      await this.page.goto(credentials.baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), credentials.email, {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), credentials.password, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться бокового меню [локатор=${this.hamburgerButton}]`, async () => {
      await expect(this.hamburgerButton).toBeVisible({ timeout: data.loginTimeoutMs });
      await this.page.waitForLoadState('networkidle', { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Раскрывает группу бокового меню и нажимает её пункт; свёрнутое меню сначала раскрывается.
   * @param group Подпись группы.
   * @param name Подпись пункта.
   */
  async clickMenuGroupItem(group: string, name: string): Promise<void> {
    const isOpen =
      await test.step(`Прочитать состояние меню [локатор=${this.hamburgerButton}]`, () =>
        this.openHamburgerButton.count());
    if (isOpen === 0) await this.click(this.hamburgerButton);
    await this.waitFor(this.openHamburgerButton);
    await this.click(this.getMenuGroup(group).locator('a.dropdown-toggle.sidebar-item'));
    await this.click(this.getMenuGroupItem(group, name));
  }

  /**
   * Открывает окно "User Information" сотрудника поддержки и ждёт загрузки его данных.
   * @returns Значение поля "Contact phone" (пустая строка — телефон не заполнен).
   */
  async openUserInformation(): Promise<string> {
    await this.clickMenuGroupItem(data.menu.settings, data.menu.userInformation);
    await test.step(`Дождаться данных окна [локатор=${this.userNameInput}]`, async () => {
      await expect(this.userNameInput).not.toHaveValue('', { timeout: data.loginTimeoutMs });
    });
    return this.getInputValue(this.contactPhoneInput);
  }

  /**
   * Сохраняет поле "Contact phone" окна "User Information" и ждёт ответа стенда.
   * @param phone Номер телефона; пустая строка очищает поле.
   */
  async savePhone(phone: string): Promise<void> {
    await this.fill(this.contactPhoneInput, phone);
    await test.step(`Нажать кнопку и дождаться сохранения [локатор=${this.saveButton}, путь=${data.api.me}]`, async () => {
      const saved = this.page.waitForResponse(
        (response) =>
          response.request().method() === 'PUT' && new URL(response.url()).pathname === data.api.me,
        { timeout: data.loginTimeoutMs },
      );
      await this.saveButton.click();
      expect((await saved).ok(), 'Ответ сохранения "User Information"').toBe(true);
    });
    await this.waitFor(this.userInformationModal, 'hidden');
  }

  /**
   * Выполняет часть Preconditions за сотрудника поддержки: телефон должен быть заполнен.
   * Если телефона нет, задаёт его в окне "User Information".
   * @returns true, если подготовка задала телефон и Cleanup должен его очистить.
   */
  async fillPhoneIfEmpty(): Promise<boolean> {
    await this.logIn(data.supportCredentials, 'SUPPORT_EMAIL');
    const phone = await this.openUserInformation();
    if (phone !== '') return false;
    await this.savePhone(data.preparedPhone);
    return true;
  }

  /**
   * Выполняет Cleanup за сотрудника поддержки: возвращает исходный пустой телефон.
   */
  async clearPhone(): Promise<void> {
    await this.logIn(data.supportCredentials, 'SUPPORT_EMAIL');
    await this.openUserInformation();
    await this.savePhone('');
  }

  /**
   * Выполняет Preconditions за администратора: вход и раздел "Manage Support Personnel"
   * через меню "Users Settings".
   */
  async prepareCase(): Promise<void> {
    await this.logIn(data.adminCredentials, 'ADMIN_EMAIL');
    await this.clickMenuGroupItem(data.menu.usersSettings, data.menu.manageSupportPersonnel);
    await test.step(`Дождаться строк списка [путь=${data.routes.supportPersonnel}]`, async () => {
      await expect(this.page).toHaveURL((url) => url.pathname === data.routes.supportPersonnel, {
        timeout: data.loginTimeoutMs,
      });
      await expect(this.employeeRows.first()).toBeVisible({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Шаг 1: находит строку сотрудника поддержки поиском по Email и запоминает его запись
   * из ответа списка как эталон.
   * @returns Строка сотрудника в таблице.
   */
  async findEmployeeRow(): Promise<Locator> {
    const { email } = data.supportCredentials;
    const listResponse = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('query') === email &&
          response.ok()
        );
      },
      { timeout: data.loginTimeoutMs },
    );
    await this.fill(this.searchInput, email, { sensitive: true });
    const employee =
      await test.step(`Дождаться ответа списка [путь=${data.api.list}]`, async () => {
        const list = (await (await listResponse).json()) as SupportEmployeeList;
        return list.records.find((record) => record.email === email);
      });
    if (!employee) throw new Error('Сотрудник поддержки SUPPORT_EMAIL не найден в списке');
    if (employee.status !== data.texts.activeStatus)
      throw new Error(`Сотрудник поддержки не в статусе Active: ${employee.status}`);
    if (!employee.name || !employee.phone || !employee.registrationDate)
      throw new Error('У сотрудника поддержки не заполнены имя, телефон или дата регистрации');
    this.employee = employee;
    const index =
      await test.step(`Дождаться строки сотрудника [локатор=${this.employeeRows}]`, async () => {
        let found = -1;
        await expect
          .poll(
            async () => {
              const emails = await this.employeeRows
                .locator('.email')
                .evaluateAll((cells) => cells.map((cell) => cell.textContent?.trim() ?? ''));
              found = emails.indexOf(email);
              return found;
            },
            { timeout: data.loginTimeoutMs },
          )
          .toBeGreaterThanOrEqual(0);
        return found;
      });
    return this.employeeRows.nth(index);
  }

  /**
   * Находит ячейку строки по заголовку столбца.
   * @param row Строка сотрудника.
   * @param header Заголовок столбца.
   * @returns Локатор ячейки.
   */
  async findCell(row: Locator, header: string): Promise<Locator> {
    const headers =
      await test.step(`Прочитать заголовки столбцов [локатор=${this.headerCells}]`, () =>
        this.headerCells.allInnerTexts());
    const index = headers.map((text) => text.trim()).indexOf(header);
    if (index < 0) throw new Error(`Нет столбца "${header}": ${headers.join(', ')}`);
    return row.locator('app-table-body-cell').nth(index);
  }

  /**
   * Форматирует дату регистрации (UTC из ответа стенда) так, как её показывает столбец
   * "Registered" в часовом поясе браузера.
   * @param registrationDate Дата регистрации из ответа списка.
   * @returns Текст вида "11/5/26 9:39 AM".
   */
  formatRegistered(registrationDate: string): Promise<string> {
    return this.page.evaluate(
      ({ iso, locale, options }) =>
        new Date(`${iso.replace(/Z$/u, '')}Z`).toLocaleString(locale, options).replace(',', ''),
      { iso: registrationDate, ...data.registeredFormat },
    );
  }

  /**
   * Сценарий AA-901199-001: в строке сотрудника поддержки видны имя, телефон, Email,
   * дата регистрации и статус (1.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeRowColumns({
    supportEmployeeRowColumnsPage: page,
    expectedResult,
  }: SupportEmployeeRowColumnsFixtures): Promise<void> {
    // Шаг 1: найти строку сотрудника и просмотреть её столбцы.
    const row = await page.findEmployeeRow();
    const employee = page.employee!;
    const nameCell = await page.findCell(row, data.columns.name);
    const phoneCell = await page.findCell(row, data.columns.phone);
    const emailCell = await page.findCell(row, data.columns.email);
    const registeredCell = await page.findCell(row, data.columns.registered);
    const statusCell = await page.findCell(row, data.columns.status);
    // 1.1: "Employee's Name".
    await page.checkText(nameCell, employee.name!, data.expected.name);
    // 1.1: "Phone" — те же цифры номера, что сохранены у сотрудника.
    const phoneText = await test.step(`Прочитать телефон строки [локатор=${phoneCell}]`, () =>
      phoneCell.innerText());
    await page.checkEqual(
      phoneText.replace(/\D/gu, ''),
      employee.phone!.replace(/\D/gu, ''),
      'Цифры телефона в строке',
      data.expected.phone,
    );
    // 1.1: "Email" (значение из окружения в отчёт не выводится).
    const emailText = await test.step(`Прочитать Email строки [локатор=${emailCell}]`, () =>
      emailCell.innerText());
    await page.checkEqual(
      emailText.trim() === data.supportCredentials.email,
      true,
      'Email в строке совпадает с SUPPORT_EMAIL',
      data.expected.email,
    );
    // 1.1: "Registered".
    await page.checkText(
      registeredCell,
      await page.formatRegistered(employee.registrationDate),
      data.expected.registered,
    );
    // 1.1: "Status".
    await page.checkText(
      statusCell.locator('app-dropdown-match .content').first(),
      employee.status,
      expectedResult,
    );
  }
}
