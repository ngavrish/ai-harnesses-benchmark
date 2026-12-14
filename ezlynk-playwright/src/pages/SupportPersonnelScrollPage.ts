import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  SUPPORT_PERSONNEL_SCROLL as data,
  type ScrollInvitee,
} from '../testdata/supportPersonnelScroll.js';
import { expect } from '../ui/failureEvidence.js';
import { AdminEmployeeFirmwareStartPage } from './AdminEmployeeFirmwareStartPage.w5.js';

type SupportPersonnelScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/supportPersonnelScrollFixtures.js').test>[2]
>[0];

/** Положение окна, Email строк списка по порядку и Email строк, целиком видимых в окне. */
type ScrollState = { scrollY: number; atBottom: boolean; emails: string[]; inViewport: string[] };

/** Один сотрудник поддержки кейса: приглашение, строка в списке администратора и письмо-приглашение. */
class CaseSupportEmployee extends AdminEmployeeFirmwareStartPage {
  /** Email сотрудника поддержки кейса с меткой прогона. */
  override readonly employeeEmail: string;

  /**
   * Связывает сотрудника кейса со страницей администратора.
   * @param page Браузерная страница администратора.
   * @param baseUrl Адрес AA web стенда.
   * @param invitee Данные сотрудника кейса.
   */
  constructor(
    page: Page,
    baseUrl: string,
    readonly invitee: ScrollInvitee,
  ) {
    super(page, baseUrl);
    this.employeeEmail = invitee.email;
  }

  /**
   * Находит кнопку "Delete" открытого окна "Delete this employee?" (окно — не app-modal).
   * @returns Локатор кнопки.
   */
  override get deleteConfirmButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.deleteConfirm });
  }

  /**
   * Фильтрует список по Email сотрудника кейса и наводит курсор на его строку:
   * кнопка 3dot строки скрыта (visibility: hidden), пока курсор над другой строкой списка.
   */
  override async fillEmployeeSearch(): Promise<void> {
    await super.fillEmployeeSearch();
    await this.hover(this.employeeRow);
  }

  /** Администратор приглашает сотрудника кейса кнопкой "Invite support personnel" с доступом "Full". */
  async sendSupportInvite(): Promise<void> {
    await this.waitForRenderedClickDelay(this.inviteButton);
    await this.click(this.inviteButton);
    await this.fill(this.inviteEmailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
    await this.click(this.fullAccessRadio);
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    // Ответ приглашения бывает дольше лимита метода waitForResponse (15 с): ожидание — с отдельным таймаутом.
    const response = this.page.waitForResponse((r) => this.isRequest(r, data.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const invited =
      await test.step(`Дождаться ответа приглашения [сотрудник=${this.invitee.number}]`, () =>
        response);
    if (!invited.ok())
      throw new Error(
        `Подготовка: приглашение сотрудника ${this.invitee.number} отклонено: HTTP ${invited.status()}`,
      );
    await this.waitFor(this.inviteEmailInput, 'hidden');
  }

  /**
   * Проверяет запросом списка, есть ли сотрудник кейса в "Manage Support Personnel".
   * @returns true, если строка сотрудника есть.
   */
  async hasOwnRow(): Promise<boolean> {
    return test.step(`Прочитать строку сотрудника кейса [сотрудник=${this.invitee.number}]`, async () => {
      const url = new URL(data.employeeListRequest.path, this.baseUrl);
      url.searchParams.set('skip', '0');
      url.searchParams.set('take', '15');
      url.searchParams.set(data.params.query, this.employeeEmail);
      const response = await this.page.request.get(url.href);
      if (!response.ok())
        throw new Error(`GET ${data.employeeListRequest.path}: HTTP ${response.status()}`);
      return this.collectEmployeeRows(await response.json()).some(
        (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
      );
    });
  }

  /** Удаляет строку сотрудника кейса (3dot → "Delete employee" → "Delete"), если она есть в списке. */
  async deleteOwnRow(): Promise<void> {
    if (!(await this.hasOwnRow())) return;
    await this.deleteEmployee();
    await this.waitFor(this.employeeRow, 'detached');
  }

  /**
   * Опрашивает ящик IMAP, пока не придёт письмо-приглашение сотруднику кейса.
   * @returns true, если письмо пришло за отведённое время.
   */
  async pollInviteMail(): Promise<boolean> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.cleanupMailWaitMs}]`, async () => {
      try {
        await expect
          .poll(
            async () => {
              try {
                return (await this.findInviteMails()).length;
              } catch {
                return 0;
              }
            },
            { timeout: data.cleanupMailWaitMs, intervals: [data.cleanupMailPollMs] },
          )
          .toBeGreaterThan(0);
        return true;
      } catch {
        return false;
      }
    });
  }
}

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901196-001.
 * Preconditions: окно 1366×768, вход администратора, 18 Pending сотрудников поддержки кейса;
 * список отсортирован по Email и отфильтрован поиском по своей метке, порядок строк зафиксирован.
 * Сценарий прокручивает список вниз до конца колесом мыши. Cleanup удаляет своих сотрудников и письма.
 */
export class SupportPersonnelScrollPage extends AdminEmployeeFirmwareStartPage {
  /** Сотрудники поддержки кейса 1–18. */
  readonly employees: CaseSupportEmployee[];

  /** Текст поиска, находящий только сотрудников кейса. */
  readonly searchQuery: string;

  /** Выполнен ли вход администратором (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /**
   * Связывает страницу кейса со страницей администратора и номером повтора.
   * @param page Браузерная страница администратора.
   * @param attempt Номер повтора теста.
   */
  constructor(page: Page, attempt: number) {
    super(page, data.readEnv('WEB_BASE_URL'));
    this.employees = data
      .buildInvitees(attempt)
      .map((invitee) => new CaseSupportEmployee(page, this.baseUrl, invitee));
    this.searchQuery = data.buildSearchQuery(attempt);
  }

  /**
   * Находит строки списка сотрудников.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Проверяет, что ответ — список сотрудников кейса (поиск по метке, сортировка по Email).
   * @param response Ответ стенда.
   * @returns true для GET /api/admin/adminEmployee/list с поиском и сортировкой кейса.
   */
  isCaseList(response: Response): boolean {
    if (!this.isRequest(response, data.employeeListRequest)) return false;
    const params = new URL(response.url()).searchParams;
    return (
      params.get(data.params.query) === this.searchQuery &&
      params.get(data.params.sortBy) === data.listSort.sortBy &&
      params.get(data.params.sortDir) === data.listSort.sortDir
    );
  }

  /**
   * Preconditions: окно 1366×768, администратор на "Manage Support Personnel"; 18 сотрудников кейса
   * приглашены; список отсортирован по Email, отфильтрован по метке кейса и прокручен к началу.
   */
  async prepareCase(): Promise<void> {
    await this.page.setViewportSize(data.viewport);
    const code = await this.submitLogin(
      data.readEnv('ADMIN_EMAIL'),
      data.readEnv('ADMIN_PASSWORD'),
    );
    if (code !== 'OK') throw new Error(`Подготовка: вход администратора, код ${code}`);
    this.loggedIn = true;
    await this.openSupportPersonnel();
    for (const employee of this.employees) await employee.sendSupportInvite();
    await this.openCaseList();
  }

  /** Открывает "Manage Support Personnel" с сортировкой по Email и дожидается списка. */
  async openSupportPersonnel(): Promise<void> {
    const route = `${data.routes.employeeList}?${data.params.sortBy}=${data.listSort.sortBy}&${data.params.sortDir}=${data.listSort.sortDir}`;
    const listLoaded = this.page.waitForResponse(
      (r) => this.isRequest(r, data.employeeListRequest),
      { timeout: data.pageLoadTimeoutMs },
    );
    await test.step(`Дождаться списка сотрудников [путь=${data.employeeListRequest.path}]`, () =>
      Promise.all([listLoaded, this.openRoute(route)]));
    await this.waitFor(this.globalLoading, 'detached');
  }

  /**
   * Открывает список заново, фильтрует его поиском по метке кейса и дожидается отрисовки
   * первой порции строк в порядке ответа.
   */
  async openCaseList(): Promise<void> {
    await this.openSupportPersonnel();
    await this.waitFor(this.employeeSearchInput);
    const list = this.page.waitForResponse((r) => this.isCaseList(r), {
      timeout: data.pageLoadTimeoutMs,
    });
    await this.fill(this.employeeSearchInput, this.searchQuery);
    const response = await test.step(`Дождаться списка кейса [поиск=${this.searchQuery}]`, () =>
      list);
    const expectedEmails = this.collectEmployeeRows(await response.json()).map((row) =>
      (row.email ?? '').toLowerCase(),
    );
    await test.step(`Дождаться отрисовки строк кейса [строк=${expectedEmails.length}]`, async () => {
      await this.page.waitForFunction(
        (emails) =>
          [...document.querySelectorAll('app-table-body-row')]
            .map((row) => (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase())
            .join('|') === emails,
        expectedEmails.join('|'),
        { timeout: data.pageLoadTimeoutMs },
      );
    });
    await this.checkMinimum(
      expectedEmails.length,
      1,
      'Строки сотрудников кейса после поиска по метке',
    );
  }

  /**
   * Читает положение окна, Email строк списка по порядку и Email строк, целиком видимых в окне.
   * @returns Состояние прокрутки.
   */
  readScrollState(): Promise<ScrollState> {
    return this.page.evaluate(() => {
      const rows = [...document.querySelectorAll('app-table-body-row')];
      /**
       * Читает Email строки списка.
       * @param row Строка списка.
       * @returns Email в нижнем регистре.
       */
      const readEmail = (row: Element): string =>
        (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase();
      const scroller = document.scrollingElement ?? document.documentElement;
      return {
        scrollY: window.scrollY,
        atBottom: window.scrollY + window.innerHeight >= scroller.scrollHeight - 1,
        emails: rows.map(readEmail),
        inViewport: rows
          .filter((row) => {
            const rect = row.getBoundingClientRect();
            return rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
          })
          .map(readEmail),
      };
    });
  }

  /**
   * Шаг 1: прокручивает список вниз колесом мыши, пока не подгрузятся все строки кейса
   * и окно не дойдёт до низа.
   * @returns Состояние после прокрутки.
   */
  async scrollListDown(): Promise<ScrollState> {
    const box = await this.employeeRows.first().boundingBox();
    await this.page.mouse.move(
      data.viewport.width / 2,
      box ? box.y + box.height / 2 : data.viewport.height / 2,
    );
    let state = await this.readScrollState();
    for (let step = 0; step < data.maxWheelSteps; step++) {
      if (state.atBottom && state.emails.length >= data.employeeCount) break;
      const before = state;
      await test.step(`Прокрутить список колесом мыши [пиксели=${data.wheelStepPx}, шаг=${step + 1}]`, async () => {
        await this.page.mouse.wheel(0, data.wheelStepPx);
        // Прокрутка либо сдвигает окно, либо (внизу) подгружает следующую порцию строк.
        await this.page.waitForFunction(
          ({ y, rows }) =>
            window.scrollY !== y || document.querySelectorAll('app-table-body-row').length > rows,
          { y: before.scrollY, rows: before.emails.length },
          { timeout: data.pageLoadTimeoutMs },
        );
      });
      state = await this.readScrollState();
    }
    return state;
  }

  /** Cleanup: удаляет сотрудников кейса (поиск по Email каждого) и письма-приглашения из ящика. */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    // Стенд временно перестаёт отвечать: удаление повторяется, уже удалённые строки пропускаются.
    for (let attempt = 1; attempt <= data.cleanupOpenAttempts; attempt++) {
      try {
        await this.openSupportPersonnel();
        for (const employee of this.employees) await employee.deleteOwnRow();
        break;
      } catch (error) {
        if (attempt === data.cleanupOpenAttempts) throw error;
        test.info().annotations.push({
          type: 'cleanup-retry',
          description: `Удаление сотрудников кейса повторяется после сбоя: ${String(error)}`,
        });
      }
    }
    const last = this.employees.at(-1);
    if (last && !(await last.pollInviteMail()))
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: 'Письма-приглашения не пришли за время ожидания Cleanup',
      });
    for (const employee of this.employees) await employee.deleteInviteMails();
  }

  /**
   * Сценарий AA-901196-001: прокрутка списка "Manage Support Personnel" вниз до конца.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkSupportPersonnelScroll({
    supportPersonnelScrollPage: personnel,
    expectedResult,
  }: SupportPersonnelScrollFixtures): Promise<void> {
    // Порядок записей до прокрутки фиксируется.
    const before = await personnel.readScrollState();
    test.info().annotations.push({
      type: 'scroll-before',
      description: `scrollY=${before.scrollY}, строк=${before.emails.length}, в окне=${before.inViewport.length}`,
    });
    // Шаг 1: прокрутка списка вниз до конца.
    const after = await personnel.scrollListDown();
    test.info().annotations.push({
      type: 'scroll-after',
      description: `scrollY=${after.scrollY}, строк=${after.emails.length}, в окне=${after.inViewport.length}`,
    });
    const shownAfter = after.inViewport.filter((email) => !before.inViewport.includes(email));
    await personnel.checkMinimum(
      shownAfter.length,
      1,
      'Записи в окне после прокрутки, которых не было видно до неё',
      expectedResult,
    );
    await personnel.checkDeepEqual(
      after.emails.slice(0, before.emails.length),
      before.emails,
      'Записи, бывшие в списке до прокрутки, на прежних местах',
      expectedResult,
    );
    await personnel.checkDeepEqual(
      after.emails.filter((email, index) => after.emails.indexOf(email) !== index),
      [],
      'Повторяющиеся записи после прокрутки',
      expectedResult,
    );
    const expectedEmails = personnel.employees
      .map((employee) => employee.employeeEmail.toLowerCase())
      .sort();
    await personnel.checkDeepEqual(
      after.emails,
      expectedEmails,
      'Все записи кейса после прокрутки по возрастанию Email',
      expectedResult,
    );
  }
}
