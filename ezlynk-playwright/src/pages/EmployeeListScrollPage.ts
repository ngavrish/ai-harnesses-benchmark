import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  EMPLOYEE_LIST_SCROLL as data,
  type ScrollInvitee,
} from '../testdata/employeeListScroll.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w5.js';

type EmployeeListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeListScrollFixtures.js').test>[2]
>[0];

/** Положение окна и строк кейса в нём. */
type ScrollState = { scrollY: number; atBottom: boolean; rows: number; inViewport: string[] };

/** Один эмплои кейса в "Manage Employees" техника A: приглашение, удаление и письма. */
class CaseEmployee extends EmployeeInvitePage {
  /**
   * Связывает эмплои кейса со страницей техника A.
   * @param page Браузерная страница техника A.
   * @param invitee Данные эмплои кейса.
   */
  constructor(
    page: Page,
    readonly invitee: ScrollInvitee,
  ) {
    super(page);
    this.employeeEmail = invitee.email;
  }

  /** Email эмплои кейса с меткой прогона. */
  override readonly employeeEmail: string;

  /**
   * Находит пункт "Delete invite" (или "Delete employee") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: data.texts.deleteEmployee })
      .first();
  }

  /**
   * Находит видимую кнопку модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопок.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Нажимает "Send invitation" и ждёт ответа POST приглашения с запасом (он бывает дольше 30 с),
   * затем закрывает оставшиеся окна.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения [эмплои=${this.invitee.number}]`, () =>
        invited);
    if (!response.ok())
      throw new Error(`Подготовка: приглашение эмплои отклонено: HTTP ${response.status()}`);
    await this.closeInviteModals();
  }

  /** Закрывает окно ошибки долгого запроса ("OK") и окно приглашения ("Cancel"), если они остались открыты. */
  async closeInviteModals(): Promise<void> {
    for (const text of [data.texts.modalOk, data.texts.modalCancel]) {
      if (!(await this.firstNameInput.isVisible())) return;
      const button = this.getModalButton(text).first();
      if (await button.isVisible()) {
        await this.waitForRenderedClickDelay(button);
        await this.click(button);
      }
    }
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /** Приглашает эмплои кейса: "Invite employee" → имя, фамилия, Email → "Send invitation". */
  async createInvitation(): Promise<void> {
    await this.openInviteModal();
    await this.fillInvitee();
    await this.sendInvitation();
  }

  /** Удаляет строку эмплои кейса (наведение → 3dot → "Delete invite" → "Delete"), если она есть в списке. */
  async deleteOwnRow(): Promise<void> {
    if ((await this.employeeRow.count()) === 0) return;
    // Кнопка 3dot строки скрыта (visibility: hidden), пока курсор не над строкой.
    await this.closeSwitchAppsHint();
    await this.hover(this.employeeRow);
    await this.deleteInvite();
    await this.waitFor(this.employeeRow, 'detached');
  }
}

/**
 * Страница "Manage Employees" техника A для кейса AA-900798-001.
 * Preconditions: окно 1366×768, вход техником A, 20 Pending эмплои кейса, список отфильтрован поиском по своей метке.
 * Сценарий прокручивает список вниз колесом мыши. Cleanup возвращает прокрутку к началу,
 * удаляет приглашения эмплои кейса и письма-приглашения.
 */
export class EmployeeListScrollPage extends EmployeeInvitePage {
  /** Эмплои кейса 1–20. */
  readonly employees: CaseEmployee[];

  /** Текст поиска, находящий только эмплои кейса. */
  readonly searchQuery: string;

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /**
   * Связывает страницу кейса со страницей техника A и номером повтора.
   * @param page Браузерная страница техника A.
   * @param attempt Номер повтора теста.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.employees = data.buildInvitees(attempt).map((invitee) => new CaseEmployee(page, invitee));
    this.searchQuery = data.buildSearchQuery(attempt);
  }

  /**
   * Находит поле поиска "Search by name, email".
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит строки списка эмплои.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Preconditions: окно 1366×768, техник A на "Manage Employees", 20 эмплои кейса приглашены
   * кнопкой "Invite employee"; список отфильтрован поиском по метке кейса и прокручен к началу.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    await this.logIn();
    this.loggedIn = true;
    await this.openManageEmployees();
    for (const employee of this.employees) await employee.createInvitation();
    await this.openManageEmployees();
    await this.filterList(this.searchQuery);
    await this.checkMinimum(
      await this.employeeRows.count(),
      1,
      'Строки эмплои кейса после поиска по метке',
    );
  }

  /**
   * Вводит текст в поиск "Search by name, email" и дожидается списка с этим запросом.
   * @param query Текст поиска.
   */
  async filterList(query: string): Promise<void> {
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === query) return;
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, data.employeeListRequest) &&
        (new URL(r.url()).searchParams.get(data.params.query) ?? '') === query,
    );
    await this.fill(this.searchInput, query);
    await list;
  }

  /**
   * Читает положение окна, число строк и Email строк эмплои кейса, видимых в окне.
   * @returns Состояние прокрутки.
   */
  readScrollState(): Promise<ScrollState> {
    const emails = this.employees.map((e) => e.employeeEmail.toLowerCase());
    return this.page.evaluate((caseEmails) => {
      const rows = [...document.querySelectorAll('app-table-body-row')];
      const inViewport = rows
        .filter((row) => {
          const rect = row.getBoundingClientRect();
          return rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
        })
        .map((row) => (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase())
        .filter((email) => caseEmails.includes(email));
      const scroller = document.scrollingElement ?? document.documentElement;
      return {
        scrollY: window.scrollY,
        atBottom: window.scrollY + window.innerHeight >= scroller.scrollHeight - 1,
        rows: rows.length,
        inViewport,
      };
    }, emails);
  }

  /**
   * Шаг 1: прокручивает список вниз колесом мыши, пока не подгрузятся все строки кейса и окно не дойдёт до низа.
   * @returns Состояние после прокрутки.
   */
  async scrollListDown(): Promise<ScrollState> {
    const box = await this.employeeRows.first().boundingBox();
    const viewport = this.page.viewportSize() ?? data.viewport;
    await this.page.mouse.move(
      viewport.width / 2,
      box ? box.y + box.height / 2 : viewport.height / 2,
    );
    let state = await this.readScrollState();
    for (let step = 0; step < data.maxWheelSteps; step++) {
      if (state.atBottom && state.rows >= data.employeeCount) break;
      const before = state;
      await test.step(`Прокрутить список колесом мыши [пиксели=${data.wheelStepPx}, шаг=${step + 1}]`, async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        // Прокрутка либо сдвигает окно, либо (внизу) подгружает следующую порцию строк.
        await this.page.waitForFunction(
          ({ y, rows }) =>
            window.scrollY !== y || document.querySelectorAll('app-table-body-row').length > rows,
          { y: before.scrollY, rows: before.rows },
          { timeout: data.pageLoadTimeoutMs },
        );
      });
      state = await this.readScrollState();
    }
    return state;
  }

  /** Возвращает прокрутку к началу списка. */
  async scrollListToTop(): Promise<void> {
    await test.step(`Прокрутить список к началу [scrollY=${0}]`, async () => {
      await this.page.evaluate(() => window.scrollTo(0, 0));
      await this.page.waitForFunction(() => window.scrollY === 0, undefined, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Cleanup: возвращает прокрутку к началу, удаляет приглашения эмплои кейса (поиск по Email каждого)
   * и письма-приглашения из ящика.
   */
  async cleanUpCase(): Promise<void> {
    if (this.loggedIn) {
      await this.scrollListToTop();
      await this.openManageEmployees();
      for (const employee of this.employees) {
        await this.filterList(employee.employeeEmail);
        await employee.deleteOwnRow();
      }
      await this.filterList('');
    }
    for (const employee of this.employees) await employee.deleteInviteMails();
  }

  /**
   * Сценарий AA-900798-001: список эмплои прокручивается вниз и показывает эмплои ниже видимой области.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeListScroll({
    employeeListScrollPage: employees,
    expectedResult,
  }: EmployeeListScrollFixtures): Promise<void> {
    const before = await employees.readScrollState();
    test.info().annotations.push({
      type: 'scroll-before',
      description: `scrollY=${before.scrollY}, строк=${before.rows}, эмплои кейса в окне=${before.inViewport.length}`,
    });
    // Шаг 1: прокрутка списка вниз.
    const after = await employees.scrollListDown();
    const shownBelow = after.inViewport.filter((email) => !before.inViewport.includes(email));
    test.info().annotations.push({
      type: 'scroll-after',
      description: `scrollY=${after.scrollY}, строк=${after.rows}, ранее скрытых эмплои кейса в окне=${shownBelow.length}`,
    });
    await employees.checkMinimum(
      shownBelow.length,
      1,
      'Эмплои кейса в окне после прокрутки, которых до прокрутки не было видно',
      expectedResult,
    );
  }
}
