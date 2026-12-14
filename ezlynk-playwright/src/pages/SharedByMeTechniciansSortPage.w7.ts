import { test, type Locator, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import {
  SHARED_BY_ME_TECHNICIANS_SORT as data,
  type TechniciansSortColumn,
  type TechniciansSortDirection,
} from '../testdata/sharedByMeTechniciansSort.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type SharedByMeTechniciansSortFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedByMeTechniciansSortFixtures.w7.js').test>[2]
>[0];

/** Сортировка списка: ключ столбца и направление. */
type SortState = { sortBy: string; sortDir: string };

/** Запись техника-получателя в ответе списка "SHARED BY ME". */
type ShareGroupRecord = {
  companyId: number;
  companyName: string;
  companyEmail: string;
  calIdsCount: number;
};

/** Ответ списка "SHARED BY ME". */
type ShareGroupList = { countTotal: number; records: ShareGroupRecord[] };

/** Видимые значения строки списка "SHARED BY ME". */
type ShareGroupRow = { technician: string; email: string; calIds: number };

/** Значение строки, по которому сравнивается порядок. */
type SortValue = number | string;

/** Подписи собственных строк кейса в отчёте (без имён и адресов). */
const TECH_B_LABEL = 'Tech B';
const TECH_C_LABEL = 'Tech C';

/** Селектор строк списка "SHARED BY ME" — для ожидания отрисовки внутри браузера. */
const ROW_SELECTOR = 'app-sharing-list app-table-body-row';

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Сравнивает два значения сортировки по возрастанию: строки — коллатором, счётчики — численно.
 * @param left Первое значение.
 * @param right Второе значение.
 * @returns Отрицательное, ноль или положительное число.
 */
function compareSortValues(left: SortValue, right: SortValue): number {
  if (typeof left === 'string' && typeof right === 'string') return collator.compare(left, right);
  return Number(left) - Number(right);
}

/**
 * Вычисляет порядок позиций строк после устойчивой сортировки значений в заданном направлении.
 * Если строки уже упорядочены, результат — позиции 0..n-1 по порядку (равные значения не переставляются).
 * @param values Значения строк в порядке списка.
 * @param direction Направление сортировки.
 * @returns Позиции строк в упорядоченном виде.
 */
function sortPositions(values: SortValue[], direction: TechniciansSortDirection): number[] {
  const sign = direction === 'asc' ? 1 : -1;
  return values
    .map((value, index) => ({ value, index }))
    .sort((left, right) => sign * compareSortValues(left.value, right.value))
    .map((item) => item.index);
}

/**
 * Выбирает из строки значение столбца сортировки.
 * @param row Видимые значения строки.
 * @param column Столбец списка.
 * @returns Значение для сравнения.
 */
function selectSortValue(row: ShareGroupRow, column: TechniciansSortColumn): SortValue {
  if (column.sortBy === 'email') return row.email;
  if (column.sortBy === 'technician') return row.technician;
  return row.calIds;
}

/**
 * Вкладка "SHARED BY ME" страницы "Sharing To Techs" техника A: шара технику C (Preconditions) и
 * сортировка списка техников-получателей по заголовкам "Email", "Technician" и "Shared Cal IDs".
 * Все данные читаются с экрана и из ответов стенда на действия в UI.
 */
export class SharedByMeTechniciansSortPage extends EcuProfileBinaryDownloadPage {
  /** Сортировка списка до шагов кейса — её возвращает Cleanup. */
  private initialSort: SortState | undefined;
  /** Email техника C, подготовленного в отдельной сессии браузера. */
  recipientEmail = '';
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private loggedIn = false;
  /** Признак шары технику C, созданной этим прогоном; Cleanup удаляет её через "Delete shares". */
  private sharesCreated = false;

  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: data.newShareButtonText });
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Next\s*$/ });
  }

  /**
   * Находит кнопку "Share" шага "4. ADD USES".
   * @returns Локатор кнопки "Share".
   */
  get shareButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Share\s*$/ });
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${shareData.emailPlaceholder}"]`);
  }

  /**
   * Находит строку Cal ID шага "2. CHOOSE CAL ID" по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', { hasText: buildExactText(calId) }),
    });
  }

  /**
   * Находит строку профиля в дереве шага "3. SELECT PROFILES".
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfile(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`,
    );
  }

  /**
   * Находит чекбокс строки дерева шага "3. SELECT PROFILES".
   * @param row Строка профиля.
   * @returns Локатор метки чекбокса.
   */
  getTreeCheckbox(row: Locator): Locator {
    return row.locator('app-check-box label').first();
  }

  /**
   * Находит поле "Add uses:" шага "4. ADD USES" (один выбранный профиль — одна строка рейт-тега).
   * @returns Локатор поля ввода.
   */
  get usesInput(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Находит строку техника C на вкладке "SHARED BY ME" по полному Email (текст или title).
   * @returns Локатор строки таблицы.
   */
  get recipientShareRow(): Locator {
    const email = this.recipientEmail;
    const byTitle = this.page.locator(
      `.technician-email[title="${email}" i], .technician-email [title="${email}" i]`,
    );
    const byText = this.page.locator('.technician-email', {
      hasText: new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    });
    return this.listRows.filter({ has: byTitle.or(byText) });
  }

  /**
   * Находит окно подтверждения "DELETE SHARES".
   * @returns Локатор окна подтверждения.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param pathname Путь запроса (без учёта регистра); при prefix — начало пути.
   * @param prefix Сравнивать только начало пути.
   * @returns Ожидание ответа.
   */
  startApiWait(method: string, pathname: string, prefix = false): Promise<Response> {
    const expected = pathname.toLowerCase();
    const pending = this.page.waitForResponse(
      (response) => {
        const actual = new URL(response.url()).pathname.toLowerCase();
        return (
          response.request().method() === method &&
          (prefix ? actual.startsWith(expected) : actual === expected) &&
          response.ok()
        );
      },
      { timeout: shareData.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Нажимает "Next" и дожидается ответа стенда, который загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param pathname Путь запроса следующего шага.
   * @returns Ответ стенда.
   */
  async submitNextStep(method: string, pathname: string): Promise<Response> {
    const loaded = this.startApiWait(method, pathname);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.nextButton);
    return test.step(`Дождаться ответа шага визарда [путь=${pathname}]`, () => loaded);
  }

  /**
   * Вводит Email в поле "Enter technician email" и дожидается запроса autocomplete.
   * @param value Вводимое значение.
   */
  async fillTechnicianEmail(value: string): Promise<void> {
    const suggested = this.startApiWait('GET', shareData.api.technicianEmails);
    await this.fill(this.technicianEmailInput, value, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${shareData.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Прокручивает список визарда до строки.
   * @param row Строка списка.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await this.performAction(
      `Прокрутить список до строки [локатор=${row}]`,
      () => row.scrollIntoViewIfNeeded(),
      true,
    );
  }

  /**
   * Открывает вкладку "SHARED BY ME" и дожидается списка шар и ухода глобального спиннера.
   */
  async openSharedByMe(): Promise<void> {
    const listed = this.startApiWait('GET', shareData.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    await test.step(`Дождаться списка шар [путь=${shareData.api.sharedByMe}]`, () => listed);
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Нажимает "Share" и дожидается успешного ответа создания шары.
   */
  async submitShareWithUses(): Promise<void> {
    const shared = this.startApiWait('POST', shareData.api.share);
    await this.click(this.shareButton);
    await test.step(`Дождаться создания шары [путь=${shareData.api.share}]`, () => shared);
    this.sharesCreated = true;
  }

  /**
   * Cleanup: "Delete shares" в записи техника C, созданной прогоном, и "Delete" в окне "DELETE SHARES".
   */
  async cleanUpShares(): Promise<void> {
    if (!this.loggedIn || !this.sharesCreated || !this.recipientEmail) return;
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    await this.openSharedByMe();
    await this.hover(this.recipientShareRow);
    await this.click(this.recipientShareRow.locator('.delete-shares-link'));
    await this.waitFor(this.confirmModal);
    const deleted = this.startApiWait('DELETE', shareData.api.sharingPrefix, true);
    await this.click(
      this.confirmModal.locator('app-button').filter({ hasText: buildExactText('Delete') }),
    );
    await test.step(`Дождаться удаления шар [путь=${shareData.api.sharingPrefix}]`, () => deleted);
    await this.waitFor(this.recipientShareRow, 'detached');
    this.sharesCreated = false;
  }

  /**
   * Находит пункт "Sharing To Techs" бокового меню.
   * @returns Локатор ссылки на страницу.
   */
  get sharingToTechsMenuItem(): Locator {
    return this.page
      .locator(`a.sidebar-item[href="${data.routes.sharedByMe}"]:visible`)
      .filter({ hasText: data.menuItem });
  }

  /**
   * Находит строки списка "SHARED BY ME".
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит нажимаемую часть заголовка столбца по видимому названию.
   * @param name Название столбца.
   * @returns Локатор заголовка.
   */
  getHeaderCell(name: string): Locator {
    return this.page.locator('app-sharing-list app-table-header-cell .cell.cursor-pointer').filter({
      has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
    });
  }

  /**
   * Находит активный индикатор сортировки в заголовке столбца.
   * @param name Название столбца.
   * @returns Локатор индикатора.
   */
  getActiveIndicator(name: string): Locator {
    return this.getHeaderCell(name).locator('.sort-triangle span.active-sorting');
  }

  /**
   * Читает сортировку из адреса страницы.
   * @returns Ключ столбца и направление.
   */
  readSortFromUrl(): SortState {
    const params = new URL(this.page.url()).searchParams;
    return { sortBy: params.get('sortBy') ?? '', sortDir: params.get('sortDir') ?? '' };
  }

  /**
   * Preconditions на стороне техника A: вход, шара технику C кнопкой "New share" (Cal ID и профиль
   * из Test Data, uses 1), затем стартовая страница "Sharing To Techs" из бокового меню.
   * Техник C создаётся заново в каждом прогоне, поэтому шар ему до прогона нет.
   * @param recipientEmail Email подготовленного техника C.
   */
  async prepareTechniciansList(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    await this.openSharedByMe();
    await this.click(this.newShareButton);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.share.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.share.profileName);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fill(this.usesInput, String(data.share.uses));
    await this.submitShareWithUses();
    await this.waitFor(this.wizard, 'detached');
    // Уход со страницы: иначе пункт меню той же страницы не перезапросит список.
    await this.openRoute(data.routes.customers);
    await this.openTechniciansList();
  }

  /**
   * Открывает "Sharing To Techs" из бокового меню, проверяет данные кейса в списке и запоминает
   * исходную сортировку для Cleanup. Нет техника B или C, весь список не на одной странице или значения
   * техников B и C в каком-то столбце равны — невыполненное предусловие.
   */
  async openTechniciansList(): Promise<void> {
    const listLoaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.sharedByMeList,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([listLoaded, this.click(this.sharingToTechsMenuItem)]);
    const body =
      await test.step(`Дождаться списка SHARED BY ME [api=${data.api.sharedByMeList}]`, async () => {
        if (!response.ok())
          throw new Error(`Список SHARED BY ME не загрузился: HTTP ${response.status()}`);
        return (await response.json()) as ShareGroupList;
      });
    await this.waitForRenderedNames(body.records.map((record) => record.companyName.trim()));
    await test.step(`Запомнить исходную сортировку списка [путь=${data.routes.sharedByMe}]`, async () => {
      if (body.records.length !== body.countTotal)
        throw new Error(
          `Предусловие не выполнено: на странице ${body.records.length} строк из ${body.countTotal}`,
        );
      const ownRecords = this.findOwnRecords(body.records);
      if (ownRecords.techB.companyName !== data.technicianBName)
        throw new Error(
          `Предусловие не выполнено: имя техника B — ${ownRecords.techB.companyName}`,
        );
      const { techB, techC } = ownRecords;
      const sameEmail = collator.compare(techB.companyEmail, techC.companyEmail) === 0;
      const sameName = collator.compare(techB.companyName, techC.companyName) === 0;
      if (sameEmail || sameName || techB.calIdsCount === techC.calIdsCount)
        throw new Error('Предусловие не выполнено: значения техников B и C не различают порядок');
      await this.page.waitForURL((url) => url.searchParams.has('sortBy'), {
        timeout: data.loadTimeoutMs,
      });
      this.initialSort = this.readSortFromUrl();
    });
  }

  /**
   * Находит записи техников B и C в ответе списка по Email.
   * @param records Записи ответа списка "SHARED BY ME".
   * @returns Записи техника B и техника C.
   */
  findOwnRecords(records: ShareGroupRecord[]): {
    techB: ShareGroupRecord;
    techC: ShareGroupRecord;
  } {
    return {
      techB: this.findRecordByEmail(records, data.readEnv('TECH_B_EMAIL'), TECH_B_LABEL),
      techC: this.findRecordByEmail(records, this.recipientEmail, TECH_C_LABEL),
    };
  }

  /**
   * Находит единственную запись техника в ответе списка по Email.
   * @param records Записи ответа списка "SHARED BY ME".
   * @param email Email техника.
   * @param label Подпись техника для сообщения об ошибке (без адреса).
   * @returns Запись техника.
   */
  findRecordByEmail(records: ShareGroupRecord[], email: string, label: string): ShareGroupRecord {
    const matches = records.filter(
      (record) => record.companyEmail?.toLowerCase() === email.toLowerCase(),
    );
    const [record] = matches;
    if (!record || matches.length !== 1)
      throw new Error(
        `Предусловие не выполнено: строк ${label} в SHARED BY ME — ${matches.length}`,
      );
    return record;
  }

  /**
   * Ждёт, пока имена техников в строках списка совпадут с ответом (отрисовка отстаёт от ответа).
   * @param names Имена техников в порядке ответа.
   */
  async waitForRenderedNames(names: string[]): Promise<void> {
    await test.step(`Дождаться строк списка из ответа [строк=${names.length}, локатор=${this.listRows}]`, async () => {
      await this.page.waitForFunction(
        ({ selector, expected }) =>
          [...document.querySelectorAll(selector)]
            .map(
              (row) =>
                row
                  .querySelector('app-table-body-cell .truncated-text-inner')
                  ?.textContent?.trim() ?? '',
            )
            .join('\n') === expected.join('\n'),
        { selector: ROW_SELECTOR, expected: names },
        { timeout: data.loadTimeoutMs },
      );
    });
  }

  /**
   * Нажимает заголовок столбца и ждёт, пока адрес и строки списка покажут ответ на этот клик.
   * @param column Столбец списка.
   * @returns Тело ответа списка.
   */
  async clickHeader(column: TechniciansSortColumn): Promise<ShareGroupList> {
    // Слушатель запроса подключается до нажатия, чтобы не пропустить запрос списка.
    const listRequest = this.page.waitForRequest(
      (request) => {
        const url = new URL(request.url());
        return (
          request.method() === 'GET' &&
          url.pathname === data.api.sharedByMeList &&
          url.searchParams.get('sortBy') === column.sortBy
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    const [request] = await Promise.all([listRequest, this.click(this.getHeaderCell(column.name))]);
    return this.waitForSortedList(request, column);
  }

  /**
   * Ждёт ответ списка на запрос сортировки, адрес страницы с той же сортировкой и отрисовку строк.
   * @param request Запрос списка после нажатия заголовка.
   * @param column Столбец списка.
   * @returns Тело ответа списка.
   */
  async waitForSortedList(
    request: Request,
    column: TechniciansSortColumn,
  ): Promise<ShareGroupList> {
    const body =
      await test.step(`Дождаться списка SHARED BY ME [api=${data.api.sharedByMeList}, sortBy=${column.sortBy}]`, async () => {
        const response = await request.response();
        if (!response?.ok()) throw new Error(`Список не загрузился: HTTP ${response?.status()}`);
        const sortDir = new URL(request.url()).searchParams.get('sortDir') ?? '';
        await this.page.waitForURL(
          (url) =>
            url.searchParams.get('sortBy') === column.sortBy &&
            url.searchParams.get('sortDir') === sortDir,
          { timeout: data.loadTimeoutMs },
        );
        return (await response.json()) as ShareGroupList;
      });
    await this.waitForRenderedNames(body.records.map((record) => record.companyName.trim()));
    return body;
  }

  /**
   * Читает направление сортировки с индикатора заголовка.
   * @param column Столбец списка.
   * @returns asc, если стрелка направлена вверх, иначе desc.
   */
  async readDirection(column: TechniciansSortColumn): Promise<TechniciansSortDirection> {
    const indicator = this.getActiveIndicator(column.name);
    await this.waitFor(indicator);
    const classes = await this.getAttribute(indicator, 'class', { required: true });
    return classes.includes('icon-dropdown-icon-up-icon') ? 'asc' : 'desc';
  }

  /**
   * Читает имя техника, полный Email (из title, если текст обрезан) и счётчик Cal ID всех строк.
   * @returns Значения строк в порядке списка.
   */
  async readRows(): Promise<ShareGroupRow[]> {
    const rows =
      await test.step(`Прочитать строки списка SHARED BY ME [локатор=${this.listRows}]`, async () =>
        this.listRows.evaluateAll((elements) =>
          elements.map((row) => {
            const cells = row.querySelectorAll('app-table-body-cell');
            const email = row.querySelector('.technician-email');
            return {
              technician:
                cells[0]?.querySelector('.truncated-text-inner')?.textContent?.trim() ?? '',
              email:
                email?.querySelector('[title]')?.getAttribute('title')?.trim() ||
                email?.textContent?.trim() ||
                '',
              calIds: cells[2]?.textContent?.trim() ?? '',
            };
          }),
        ));
    return rows.map((row) => {
      const match = data.calIdsCountPattern.exec(row.calIds);
      if (!match?.[1])
        throw new Error(`Неожиданный счётчик Cal ID у ${row.technician}: "${row.calIds}"`);
      return { technician: row.technician, email: row.email, calIds: Number(match[1]) };
    });
  }

  /**
   * Нажимает заголовок столбца и проверяет порядок строк в направлении индикатора: все видимые строки и
   * взаимный порядок собственных строк кейса (техники B и C).
   * @param column Столбец списка (шаг кейса).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkColumnSorting(column: TechniciansSortColumn, expectedResult: string): Promise<void> {
    const body = await this.clickHeader(column);
    const direction = await this.readDirection(column);
    const rows = await this.readRows();
    const values = rows.map((row) => selectSortValue(row, column));
    const own = this.findOwnRecords(body.records);
    const ownRows = [
      { label: TECH_B_LABEL, name: own.techB.companyName },
      { label: TECH_C_LABEL, name: own.techC.companyName },
    ].map((item) => {
      const index = rows.findIndex((row) => row.technician === item.name.trim());
      return { label: item.label, index, value: values[index] ?? '' };
    });
    const sign = direction === 'asc' ? 1 : -1;
    const urlSort = this.readSortFromUrl();
    await this.checkDeepEqual(
      { sortBy: urlSort.sortBy, sortDir: urlSort.sortDir, rows: rows.length },
      { sortBy: column.sortBy, sortDir: direction, rows: body.records.length },
      `Сортировка в адресе и число строк списка по столбцу ${column.name}`,
      expectedResult,
    );
    // Позиции строк после устойчивой сортировки совпадают с исходными, только если список упорядочен.
    await this.checkDeepEqual(
      rows.map((_row, index) => index),
      sortPositions(values, direction),
      `Позиции строк списка по столбцу ${column.name} (${direction})`,
      expectedResult,
    );
    await this.checkDeepEqual(
      [...ownRows]
        .filter((item) => item.index >= 0)
        .sort((a, b) => a.index - b.index)
        .map((item) => item.label),
      [...ownRows]
        .sort((a, b) => sign * compareSortValues(a.value, b.value))
        .map((item) => item.label),
      `Порядок техников B и C по столбцу ${column.name} (${direction})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: нажимает исходный столбец, пока адрес не вернётся к исходной сортировке.
   */
  async restoreSort(): Promise<void> {
    const initial = this.initialSort;
    if (!initial) return;
    const column = [data.emailColumn, data.technicianColumn, data.calIdColumn].find(
      (item) => item.sortBy === initial.sortBy,
    );
    if (!column) throw new Error(`Неизвестный исходный столбец сортировки: ${initial.sortBy}`);
    for (let attempt = 0; attempt < data.restoreClicksLimit; attempt += 1) {
      const current = this.readSortFromUrl();
      if (current.sortBy === initial.sortBy && current.sortDir === initial.sortDir) return;
      await this.clickHeader(column);
    }
    await this.checkDeepEqual(this.readSortFromUrl(), initial, 'Исходная сортировка списка');
  }

  /**
   * Сценарий AA-900836-001: заголовки "Email", "Technician" и "Cal ID" списка "SHARED BY ME".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkTechniciansSorting({
    sharedByMeTechniciansSortPage: page,
    expectedResult,
  }: SharedByMeTechniciansSortFixtures): Promise<void> {
    // Шаг 1: Email (1.1).
    await page.checkColumnSorting(data.emailColumn, data.emailColumn.expected);
    // Шаг 2: Technician (2.1).
    await page.checkColumnSorting(data.technicianColumn, data.technicianColumn.expected);
    // Шаг 3: Cal ID (3.1).
    await page.checkColumnSorting(data.calIdColumn, expectedResult);
  }
}
