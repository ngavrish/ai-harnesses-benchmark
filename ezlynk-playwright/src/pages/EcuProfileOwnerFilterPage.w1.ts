import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_OWNER_FILTER as data } from '../testdata/ecuProfileOwnerFilter.w1.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w1.js';

type OwnerFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOwnerFilterFixtures.w1.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles. */
type OwnerTab = 'public' | 'draft';

/** Пункт контрола "Owner". */
type OwnerOption = keyof typeof data.ownerOptions;

/** Ответ списка папки Cal ID, который приложение получило само при открытии или фильтрации. */
type OwnerListBody = {
  countTotal?: number;
  folders?: Array<{ id: number }>;
  profiles?: Array<{ id: number }>;
};

/** Таблица открытой папки Cal ID: число записей из ответа приложения и строки с экрана. */
type OwnerTable = {
  tab: OwnerTab;
  calId: string;
  owner: string;
  countTotal: number;
  /** Подписи строк в формате readShownLabels. */
  shownRows: string[];
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Фильтр "Owner" таблицы папки Cal ID (PUBLIC и DRAFT): фильтруются профили, папки остаются. */
export class EcuProfileOwnerFilterPage extends EcuProfileBinaryDownloadPage {
  /** Последняя загруженная таблица: повторный выбор активного пункта запроса не отправляет. */
  private current: OwnerTable | undefined;

  /** Строки таблиц без фильтра "Owner", прочитанные с экрана: эталон проверок. */
  private readonly unfiltered = new Map<string, string[]>();

  /** id папок, созданных этим прогоном: уборка удаляет только их. */
  private readonly createdFolderIds: number[] = [];

  /**
   * Находит строки вложенных папок и ECU-профилей таблицы открытой папки Cal ID.
   * @returns Локатор строк с test-id ecu_folder_id_* и ecu_profile_id_*.
   */
  get contentRows(): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id^="${data.rowTestIdPrefix.folder}"], ` +
        `app-table-body app-table-body-row[test-id^="${data.rowTestIdPrefix.profile}"]`,
    );
  }

  /**
   * Находит видимый индикатор загрузки списка.
   * @returns Локатор первого видимого спиннера.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newItemButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.createFolderOption) });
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
   * Находит открытое модальное окно создания или удаления папки.
   * @returns Локатор содержимого модального окна.
   */
  get folderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameField(): Locator {
    return this.folderModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна папки по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFolderModalButton(text: string): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder app-modal-footer app-button')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Идентификатор папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.rowTestIdPrefix.folder}${id}"]`,
    );
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, пока строка не появится.
   * @param row Строка таблицы.
   * @returns Есть ли строка в таблице.
   */
  async scrollToOwnRow(row: Locator): Promise<boolean> {
    const rows = this.page.locator('app-table-body app-table-body-row');
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      if (shown === 0) return false;
      await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}]`, async () => {
        await rows.last().hover();
        await this.page.mouse.wheel(0, 2000);
      });
      const grown = await expect(rows)
        .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
        .then(
          () => true,
          () => false,
        );
      if (!grown) return (await row.count()) > 0;
    }
    return (await row.count()) > 0;
  }

  /**
   * Удаляет свою папку текущей таблицы по id через 3dot → "Delete" → "Delete" в окне предупреждения.
   * @param id Идентификатор папки, созданной этим прогоном.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    const row = this.getFolderRowById(id);
    if (!(await this.scrollToOwnRow(row))) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.deleteItemsApi &&
        response.ok(),
    );
    await this.click(this.getFolderModalButton(data.deleteOption));
    await deleted;
    await this.checkElementCount(row, 0);
  }

  /**
   * Создаёт папку в корне Cal ID кейса на вкладке DRAFT через "+ New" → "Create folder" и
   * запоминает её id из test-id новой строки.
   * @param name Имя папки.
   */
  async createDraftFolder(name: string): Promise<void> {
    await this.click(this.newItemButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameField, name);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.createFolderApi &&
        response.ok(),
    );
    const listed = this.trackOwnerList('draft', data.calId);
    await this.click(this.getFolderModalButton(data.createButton));
    await created;
    const path = EcuProfileOwnerFilterPage.formatApiPath('draft', data.calId);
    await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    await this.waitFor(this.folderModal, 'detached');
    const row = this.getFolderRow(name);
    await this.scrollToOwnRow(row);
    await this.waitFor(row);
    const testId = await test.step(`Прочитать id новой папки [локатор=${row}]`, () =>
      row.getAttribute('test-id'));
    const id = Number((testId ?? '').replace(data.rowTestIdPrefix.folder, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Нет id у строки папки "${name}"`);
    this.createdFolderIds.push(id);
  }

  /**
   * Находит контрол "Owner" панели фильтров по его пунктам (подпись меняется на выбранный пункт).
   * @returns Локатор компонента app-dropdown фильтра.
   */
  get ownerDropdown(): Locator {
    return this.page.locator('.filters-bar > app-dropdown').filter({
      has: this.page.locator('app-dropdown-item', { hasText: data.ownerOptions.shared.label }),
    });
  }

  /**
   * Находит кликабельную подпись контрола "Owner".
   * @returns Локатор app-dropdown-match-filter.
   */
  get ownerControl(): Locator {
    return this.ownerDropdown.locator('app-dropdown-match-filter');
  }

  /**
   * Находит пункт открытого дропдауна "Owner".
   * @param option Пункт фильтра.
   * @returns Локатор пункта.
   */
  getOwnerItem(option: OwnerOption): Locator {
    const label = data.ownerOptions[option].label;
    return this.ownerDropdown
      .locator('app-dropdown-items-container.open app-dropdown-item')
      .filter({ hasText: formatExactText(label) });
  }

  /**
   * Находит значок сброса заполненного фильтра "Owner".
   * @returns Локатор значка очистки.
   */
  get ownerClearIcon(): Locator {
    return this.ownerDropdown.locator('app-dropdown-match-filter.filled img.clear-icon');
  }

  /**
   * Находит заголовок плейсхолдера пустой таблицы.
   * @returns Локатор заголовка h4.
   */
  get placeholderTitle(): Locator {
    return this.page.locator('.message-container h4');
  }

  /**
   * Формирует путь запроса списка папки Cal ID, который отправляет приложение.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @returns Путь запроса без параметров.
   */
  static formatApiPath(tab: OwnerTab, calId: string): string {
    return `${data.apiPrefix}${tab}/${calId}`;
  }

  /**
   * Подключает ожидание первой порции списка, которую запросит приложение, до действия в UI.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param owner Ожидаемое значение owner; без него подходит любое.
   * @returns Ответ на запрос приложения со списком папки.
   */
  trackOwnerList(tab: OwnerTab, calId: string, owner?: string): Promise<Response> {
    const path = EcuProfileOwnerFilterPage.formatApiPath(tab, calId);
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        const skip = url.searchParams.get('skip');
        return (
          response.request().method() === 'GET' &&
          url.pathname === path &&
          (skip === null || skip === '0') &&
          (owner === undefined || url.searchParams.get('owner') === owner) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Формирует test-id строк папок и профилей из ответа приложения.
   * @param body Ответ на запрос приложения со списком папки.
   * @returns test-id папок, затем профилей.
   */
  static listRowIds(body: OwnerListBody): string[] {
    return [
      ...(body.folders ?? []).map((folder) => `${data.rowTestIdPrefix.folder}${folder.id}`),
      ...(body.profiles ?? []).map((profile) => `${data.rowTestIdPrefix.profile}${profile.id}`),
    ];
  }

  /**
   * Дожидается, пока строки таблицы совпадут с ответом приложения и исчезнет спиннер, и читает их.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param body Ответ на запрос приложения со списком папки.
   * @returns Подписи строк таблицы в порядке отображения.
   */
  async readShownRows(tab: OwnerTab, calId: string, body: OwnerListBody): Promise<string[]> {
    const served = EcuProfileOwnerFilterPage.listRowIds(body).sort();
    return test.step(`Дождаться строк таблицы из ответа списка [вкладка=${tab}, calId=${calId}, строк=${served.length}]`, async () => {
      await this.loadingSpinner.waitFor({ state: 'detached', timeout: data.listTimeoutMs });
      let labels: string[] = [];
      // Таблица, отрисованная не по ответу, — не повод для тайм-аута: расхождение покажет мягкая
      // проверка строк под номером пункта Expected results.
      await expect(async () => {
        labels = await this.readShownLabels();
        const ids = labels.map((label) => label.split(' ')[0]).sort();
        expect(ids).toEqual(served);
      })
        .toPass({ timeout: data.listTimeoutMs })
        .catch(() => undefined);
      return labels;
    });
  }

  /**
   * Читает строки таблицы одним запросом к DOM: test-id папки или test-id профиля с признаком
   * расшаренности — значком "Uses left" в столбце "Owner".
   * @returns Подписи строк в порядке отображения.
   */
  async readShownLabels(): Promise<string[]> {
    const { folder, profile } = data.rowTestIdPrefix;
    const marks = data.ownerMarks;
    return this.contentRows.evaluateAll(
      (elements, args) =>
        elements.map((row) => {
          const testId = row.getAttribute('test-id') ?? '';
          if (testId.startsWith(args.folder) || !testId.startsWith(args.profile)) return testId;
          const shared = row.querySelector('app-ecu-profile-owner .uses-left') !== null;
          return `${testId} ${shared ? args.shared : args.own}`;
        }),
      { folder, profile, shared: marks.shared, own: marks.own },
    );
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком, как пользователь, пока на экране не окажутся все
   * записи папки (число из ответа приложения), и читает строки.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param countTotal Число записей папки из ответа приложения на первую порцию.
   * @returns Подписи строк таблицы в порядке отображения.
   */
  async loadAllRows(tab: OwnerTab, calId: string, countTotal: number): Promise<string[]> {
    return test.step(`Прокрутить таблицу до всех строк таблицы [вкладка=${tab}, calId=${calId}, записей=${countTotal}]`, async () => {
      for (let portion = 0; portion < data.maxListPortions; portion += 1) {
        const shown = await this.contentRows.count();
        if (shown === 0 || shown >= countTotal) break;
        let grown = false;
        for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
          await this.contentRows.last().scrollIntoViewIfNeeded();
          await this.contentRows.last().hover();
          await this.page.mouse.wheel(0, data.wheelPx);
          grown = await expect(this.contentRows)
            .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
            .then(
              () => true,
              () => false,
            );
        }
        if (!grown) break;
      }
      await this.loadingSpinner.waitFor({ state: 'detached', timeout: data.listTimeoutMs });
      return this.readShownLabels();
    });
  }

  /**
   * Дожидается ответа списка, который запросило приложение, и строк таблицы, и запоминает таблицу.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @param listed Ожидание ответа на запрос приложения со списком папки.
   * @returns Загруженная таблица папки.
   */
  async readOwnerTable(
    tab: OwnerTab,
    calId: string,
    listed: Promise<Response>,
  ): Promise<OwnerTable> {
    const path = EcuProfileOwnerFilterPage.formatApiPath(tab, calId);
    const response = await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    const owner = new URL(response.url()).searchParams.get('owner') ?? data.ownerAllParam;
    const body = (await response.json()) as OwnerListBody;
    const firstRows = await this.readShownRows(tab, calId, body);
    const countTotal = body.countTotal ?? firstRows.length;
    const shownRows =
      firstRows.length < countTotal ? await this.loadAllRows(tab, calId, countTotal) : firstRows;
    this.current = { tab, calId, owner, countTotal, shownRows };
    return this.current;
  }

  /**
   * Открывает папку Cal ID на вкладке и дожидается её таблицы с сохранённым фильтром.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @returns Таблица папки.
   */
  async openOwnerFolder(tab: OwnerTab, calId: string): Promise<OwnerTable> {
    const listed = this.trackOwnerList(tab, calId);
    await this.openRoute(`${data.routePrefix}${tab}/${calId}`);
    const table = await this.readOwnerTable(tab, calId, listed);
    await this.waitFor(this.newItemButton);
    await this.waitFor(this.ownerControl);
    return table;
  }

  /**
   * Сбрасывает фильтр "Owner" открытой папки значком очистки, если он заполнен.
   * @param table Таблица открытой папки.
   * @returns Таблица папки без фильтра.
   */
  async clearOwnerFilter(table: OwnerTable): Promise<OwnerTable> {
    let shown = table;
    if ((await this.ownerClearIcon.count()) > 0) {
      const listed = this.trackOwnerList(table.tab, table.calId, data.ownerAllParam);
      await this.click(this.ownerClearIcon);
      shown = await this.readOwnerTable(table.tab, table.calId, listed);
    }
    await this.checkText(this.ownerControl, formatExactText(data.ownerControlText));
    return shown;
  }

  /**
   * Открывает папку Cal ID, сбрасывает фильтр "Owner" и запоминает строки таблицы без фильтра —
   * эталон для проверок выбранного фильтра.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param calId Cal ID папки.
   * @returns Таблица папки без фильтра.
   */
  async readUnfilteredTable(tab: OwnerTab, calId: string): Promise<OwnerTable> {
    const table = await this.clearOwnerFilter(await this.openOwnerFolder(tab, calId));
    this.unfiltered.set(`${tab}/${calId}`, table.shownRows);
    return table;
  }

  /**
   * Нажимает контрол "Owner" и выбирает пункт; если пункт уже активен, запроса нет и остаётся
   * таблица, загруженная последней.
   * @param tab Вкладка PUBLIC или DRAFT открытой папки.
   * @param calId Cal ID открытой папки.
   * @param option Пункт фильтра.
   * @returns Таблица папки с выбранным фильтром.
   */
  async selectOwnerOption(tab: OwnerTab, calId: string, option: OwnerOption): Promise<OwnerTable> {
    const { label, param } = data.ownerOptions[option];
    const shown =
      await test.step(`Прочитать подпись контрола Owner [локатор=${this.ownerControl}]`, async () =>
        (await this.ownerControl.innerText()).trim());
    const active = shown === label;
    const listed = active ? undefined : this.trackOwnerList(tab, calId, param);
    await this.click(this.ownerControl);
    await this.click(this.getOwnerItem(option));
    await this.waitFor(this.ownerDropdown.locator('app-dropdown-items-container.open'), 'detached');
    await this.checkText(this.ownerControl, formatExactText(label));
    if (listed) return this.readOwnerTable(tab, calId, listed);
    const previous = this.current;
    if (!previous || previous.tab !== tab || previous.calId !== calId || previous.owner !== param)
      throw new Error(
        `Пункт "${label}" уже активен, но загруженной таблицы ${tab}/${calId} с owner=${param} нет`,
      );
    return previous;
  }

  /**
   * Отбирает из строк таблицы без фильтра то, что должен оставить фильтр: все папки и профили
   * выбранного владельца (расшаренный профиль показывает "Uses left" в столбце "Owner").
   * @param labels Подписи строк таблицы без фильтра.
   * @param option Пункт фильтра.
   * @returns Подписи строк, которые должны остаться.
   */
  static filterByOwner(labels: string[], option: OwnerOption): string[] {
    const mark = option === 'shared' ? data.ownerMarks.shared : data.ownerMarks.own;
    return labels.filter(
      (label) => label.startsWith(data.rowTestIdPrefix.folder) || label.endsWith(` ${mark}`),
    );
  }

  /**
   * Мягко сравнивает строки таблицы с фильтром со строками той же папки без фильтра, прочитанными
   * с экрана перед выбором фильтра: все папки и только профили выбранного владельца.
   * @param table Таблица папки с фильтром.
   * @param option Пункт фильтра.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkOwnerRows(
    table: OwnerTable,
    option: OwnerOption,
    expectedResult: string,
  ): Promise<void> {
    const reference = this.unfiltered.get(`${table.tab}/${table.calId}`);
    if (!reference)
      throw new Error(`Нет таблицы ${table.tab}/${table.calId} без фильтра для сравнения`);
    const expected = EcuProfileOwnerFilterPage.filterByOwner(reference, option).sort();
    const actual = [...table.shownRows].sort();
    await this.recordCheck(
      `Проверить строки таблицы с фильтром Owner [вкладка=${table.tab}, calId=${table.calId}, фильтр=${option}]`,
      async () => {
        expect
          .soft(
            actual,
            `Строки ${table.tab}/${table.calId} с фильтром "${data.ownerOptions[option].label}"`,
          )
          .toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Мягко проверяет плейсхолдер пустой таблицы и отсутствие строк.
   * @param table Таблица папки с фильтром.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkEmptyPlaceholder(table: OwnerTable, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить плейсхолдер пустой таблицы [вкладка=${table.tab}, calId=${table.calId}, ожидается=${data.placeholderText}]`,
      async () => {
        const where = `${table.tab}/${table.calId}`;
        await expect
          .soft(this.placeholderTitle, `Плейсхолдер ${where}`)
          .toHaveText(formatExactText(data.placeholderText));
        await expect.soft(this.contentRows, `Строки таблицы ${where}`).toHaveCount(0);
      },
      expectedResult,
    );
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и удаляет по id только папки, созданные этим прогоном.
   */
  async deleteOwnerCaseFolders(): Promise<void> {
    if (this.createdFolderIds.length === 0) return;
    await this.openOwnerFolder('draft', data.calId);
    for (const id of [...this.createdFolderIds]) {
      await this.deleteOwnFolderById(id);
      this.createdFolderIds.splice(this.createdFolderIds.indexOf(id), 1);
    }
  }

  /**
   * Сбрасывает фильтр "Owner" значком очистки на вкладках PUBLIC и DRAFT папки Cal ID кейса.
   */
  async clearOwnerFilters(): Promise<void> {
    for (const tab of ['public', 'draft'] as const)
      await this.clearOwnerFilter(await this.openOwnerFolder(tab, data.calId));
  }

  /**
   * Определяет, что подпись строки таблицы относится к папке.
   * @param label Подпись строки в формате readShownLabels.
   * @returns Строка папки или нет.
   */
  static isFolder(label: string): boolean {
    return label.startsWith(data.rowTestIdPrefix.folder);
  }

  /**
   * Считает профили выбранного владельца среди строк таблицы.
   * @param labels Подписи строк в формате readShownLabels.
   * @param option Пункт фильтра.
   * @returns Число профилей.
   */
  static countProfiles(labels: string[], option: OwnerOption): number {
    return EcuProfileOwnerFilterPage.filterByOwner(labels, option).filter(
      (label) => !EcuProfileOwnerFilterPage.isFolder(label),
    ).length;
  }

  /**
   * Проверяет по таблицам без фильтра на экране данные кейса: в папке кейса на PUBLIC есть папки,
   * свои и расшаренные профили, на DRAFT — папки и свои профили; оба списка помещаются в первую
   * порцию; во второй папке Cal ID нет папок и расшаренных профилей ни на одной вкладке.
   */
  async assertOwnerCaseData(): Promise<void> {
    const problems: string[] = [];
    const { isFolder, countProfiles } = EcuProfileOwnerFilterPage;
    for (const tab of ['public', 'draft'] as const) {
      const { shownRows } = await this.readUnfilteredTable(tab, data.calId);
      const folders = shownRows.filter(isFolder).length;
      const shared = countProfiles(shownRows, 'shared');
      const own = countProfiles(shownRows, 'created');
      if (folders < 1) problems.push(`${tab}/${data.calId}: нет вложенных папок`);
      if (tab === 'public' && (shared < 1 || own < 1))
        problems.push(`${tab}/${data.calId}: расшаренных профилей ${shared}, своих ${own}`);
      // Расшаренных черновиков через веб не создать (шаринг только публичных профилей), но свои
      // нужны, чтобы "Shared with me" на DRAFT было что скрыть.
      if (tab === 'draft' && own < 1) problems.push(`${tab}/${data.calId}: нет своих профилей`);
      const empty = (await this.readUnfilteredTable(tab, data.emptyCalId)).shownRows;
      const emptyFolders = empty.filter(isFolder).length;
      const emptyShared = countProfiles(empty, 'shared');
      if (emptyFolders || emptyShared)
        problems.push(
          `${tab}/${data.emptyCalId}: папок ${emptyFolders}, расшаренных профилей ${emptyShared}`,
        );
    }
    if (problems.length) throw new Error(`Данные кейса ${data.caseId}: ${problems.join('; ')}`);
  }

  /**
   * Выполняет Preconditions: вход техником A, 2 папки этого прогона в корне DRAFT, проверка данных
   * кейса и открытая папка Cal ID на вкладке PUBLIC без фильтра "Owner".
   */
  async prepareOwnerCase(): Promise<void> {
    await this.logIn();
    await this.readUnfilteredTable('draft', data.calId);
    for (const name of data.draftFolderNames) await this.createDraftFolder(name);
    await this.assertOwnerCaseData();
    await this.readUnfilteredTable('public', data.calId);
  }

  /**
   * Сценарий AA-900281-001: "Shared with me" и "Created by me" фильтруют только ECU-профили,
   * папки остаются; во второй папке Cal ID без расшаренных профилей — плейсхолдер; то же на DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnerFilter({
    ownerFilterPage: page,
    expectedResult,
  }: OwnerFilterFixtures): Promise<void> {
    const { calId, emptyCalId, expected } = data;
    // Шаги 1–2 на PUBLIC: "Owner" → "Shared with me" — проверка 2.1.
    await page.checkOwnerRows(
      await page.selectOwnerOption('public', calId, 'shared'),
      'shared',
      expected.shared,
    );
    // Шаг 3: "Created by me" — проверка 3.1.
    await page.checkOwnerRows(
      await page.selectOwnerOption('public', calId, 'created'),
      'created',
      expected.created,
    );
    // Шаг 4: вторая папка Cal ID, "Shared with me" — проверка 4.1.
    await page.openOwnerFolder('public', emptyCalId);
    await page.checkEmptyPlaceholder(
      await page.selectOwnerOption('public', emptyCalId, 'shared'),
      expected.empty,
    );

    // Шаг 5: шаги 1–4 на DRAFT — проверка 5.1 после каждого выбора. Фильтр общий для вкладок
    // (localStorage): DRAFT открывается с ним, поэтому перед повтором шагов он сбрасывается, как
    // на PUBLIC перед шагом 1, и строки без фильтра становятся эталоном.
    await page.readUnfilteredTable('draft', calId);
    await page.checkOwnerRows(
      await page.selectOwnerOption('draft', calId, 'shared'),
      'shared',
      expected.draft,
    );
    await page.checkOwnerRows(
      await page.selectOwnerOption('draft', calId, 'created'),
      'created',
      expected.draft,
    );
    await page.openOwnerFolder('draft', emptyCalId);
    await page.checkEmptyPlaceholder(
      await page.selectOwnerOption('draft', emptyCalId, 'shared'),
      expectedResult,
    );
  }
}
