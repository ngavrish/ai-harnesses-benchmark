import { expect, test, type Locator, type Response } from '@playwright/test';
import { REPLACE_RECIPIENT_FOLDER as data } from '../testdata/replaceRecipientFolder.w8.js';
import { isRunName } from '../testdata/runData.w5.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вид строки списка папки Cal ID. */
type RowKind = 'profile' | 'folder';

/**
 * Общие действия техников A и B кейса AA-900516-001 только через UI: своя папка в корне Cal ID
 * ("+ New" → "Create folder"), перемещение профиля через INFO → 3dot → "Move", поиск своей строки
 * в списке прокруткой с догрузкой порций, чтение содержимого папки с экрана и удаление своей папки по id.
 */
export class ReplaceRecipientFolderBasePage extends EcuProfileCanCommandBasePage {
  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит строки таблицы открытой папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит окно "Create folder".
   * @returns Локатор окна.
   */
  get createFolderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.createFolderTitle }),
    });
  }

  /**
   * Находит окно "MOVE 1 ITEM TO".
   * @returns Локатор окна.
   */
  get moveModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.moveModalTitle }),
    });
  }

  /**
   * Находит строку списка папки Cal ID по виду и точному имени.
   * @param kind Вид строки: профиль или папка.
   * @param name Имя профиля или папки.
   * @returns Локатор строки таблицы.
   */
  getNamedRow(kind: RowKind, name: string): Locator {
    return this.page
      .locator(`app-table-body-row[test-id^="ecu_${kind}_id_"]`)
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Находит строку профиля таблицы по идентификатору.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит строку папки таблицы по идентификатору.
   * @param id Идентификатор папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${id}"]`);
  }

  /**
   * Дожидается элемента с увеличенным тайм-аутом: страницы стенда под нагрузкой грузятся дольше.
   * @param locator Локатор элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента [локатор=${locator}, мс=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит приложение после действия.
   * @param name Название ответа для отчёта.
   * @param predicate Условие выбора ответа.
   * @param timeout Тайм-аут ожидания в миллисекундах.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    name: string,
    predicate: (response: Response) => boolean,
    timeout: number = data.slowResponseTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [запрос=${name}, мс=${timeout}]`, () => pending);
  }

  /**
   * Подключает ожидание ответа на запрос приложения с заданным методом и путём.
   * @param method HTTP-метод.
   * @param path Путь запроса.
   * @param prefix Сравнивать только начало пути (без учёта регистра).
   * @returns Функция ожидания ответа.
   */
  startApiWait(method: string, path: string, prefix = false): () => Promise<Response> {
    return this.startSlowResponseWait(`${method} ${path}`, (response) => {
      const { pathname } = new URL(response.url());
      return (
        response.request().method() === method &&
        (prefix ? pathname.toLowerCase().startsWith(path.toLowerCase()) : pathname === path)
      );
    });
  }

  /**
   * Читает идентификатор записи из атрибута test-id строки списка ("ecu_profile_id_<id>").
   * @param row Строка списка.
   * @returns Идентификатор профиля или папки.
   */
  async readRowId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(/_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Нет id в test-id строки: ${testId}`);
    return id;
  }

  /**
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции прокруткой,
   * пока строка не появится; если список перестал расти, а строки нет, открывает корень заново.
   * @param row Строка профиля или папки.
   * @returns true, если строка найдена.
   */
  async openRootAtRow(row: Locator): Promise<boolean> {
    await this.openFolderAtRow('public', row);
    // Записей в корне бывает больше, чем помещается в одну пачку порций: догружаем дальше, пока список растёт.
    for (let round = 1; round < data.rowSearchRounds && (await row.count()) === 0; round += 1) {
      const shown = await this.tableRows.count();
      await this.scrollToListRow(row);
      if ((await this.tableRows.count()) === shown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Находит свою строку в корне Cal ID и читает её id из test-id.
   * @param kind Вид строки: профиль или папка.
   * @param name Точное имя.
   * @returns Идентификатор записи или undefined, если строки нет.
   */
  async findRootRowId(kind: RowKind, name: string): Promise<number | undefined> {
    const row = this.getNamedRow(kind, name);
    if (!(await this.openRootAtRow(row))) return undefined;
    return this.readRowId(row);
  }

  /**
   * Открывает вкладку профиля Cal ID и дожидается меню 3dot.
   * @param id Идентификатор профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   */
  async openProfileInfo(id: number, folder: 'public' | 'draft' = 'public'): Promise<void> {
    await this.openRoute(data.routes.buildProfile(folder, id, 'info'));
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /**
   * Выбирает пункт меню 3dot страницы профиля.
   * @param option Текст пункта меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder" и читает её id из строки списка.
   * @param name Имя папки.
   * @returns Идентификатор созданной папки.
   */
  async createRootFolder(name: string): Promise<number> {
    await this.openRoute(data.routes.calIdRoot);
    await this.waitForSlowElement(this.newButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newButton);
    await this.click(this.getMenuItem(data.menu.createFolder));
    await this.fill(
      this.createFolderModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`),
      name,
    );
    const created = this.startApiWait('POST', data.api.createFolder);
    await this.click(
      this.createFolderModal
        .locator('app-modal-footer app-button')
        .filter({ hasText: formatExactText(data.menu.create) }),
    );
    await this.checkEqual((await created()).ok(), true, `создание папки "${name}" принято стендом`);
    await this.waitFor(this.createFolderModal, 'detached');
    const id = await this.findRootRowId('folder', name);
    if (id === undefined) throw new Error(`Нет строки папки "${name}" в корне Cal ID`);
    return id;
  }

  /**
   * Перемещает профиль через INFO → 3dot → "Move" в папку окна "MOVE 1 ITEM TO".
   * @param id Идентификатор профиля.
   * @param folderName Имя папки назначения.
   */
  async submitProfileMove(id: number, folderName: string): Promise<void> {
    await this.openProfileInfo(id);
    await this.selectProfileOption(data.menu.move);
    const item = this.moveModal
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${folderName}"]`) });
    await this.waitForSlowElement(item);
    await this.click(item.locator('.item-name').first());
    await this.checkClass(item, /\bselected\b/);
    const moved = this.startApiWait('POST', data.api.buildMoveToFolder(id), true);
    await this.click(
      this.moveModal
        .locator('app-modal-footer app-button:not(.disabled)')
        .filter({ hasText: formatExactText(data.menu.move) }),
    );
    await this.checkEqual((await moved()).ok(), true, 'перемещение профиля принято стендом');
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Открывает папку Cal ID и читает с экрана имена её записей. Число записей берётся из ответа
   * на запрос списка, который отправило само приложение при открытии папки.
   * @param folderId Идентификатор папки.
   * @returns Имена профилей и папок, показанных в таблице.
   */
  async readFolderNames(folderId: number): Promise<string[]> {
    const listed = this.startSlowResponseWait(`GET ${data.api.list}`, (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === data.api.list &&
        url.searchParams.get('folderId') === String(folderId)
      );
    });
    await this.openRoute(data.routes.buildFolder(folderId));
    const response = await listed();
    await this.checkEqual(response.ok(), true, `список папки ${folderId} загружен`);
    const body = (await response.json()) as {
      countTotal?: number;
      profiles?: unknown[];
      folders?: unknown[];
    };
    const total = body.countTotal ?? (body.profiles?.length ?? 0) + (body.folders?.length ?? 0);
    const rows = this.page.locator(
      'app-table-body-row[test-id^="ecu_profile_id_"], app-table-body-row[test-id^="ecu_folder_id_"]',
    );
    await test.step(`Дождаться строк папки на экране [папка=${folderId}, строк=${total}]`, () =>
      expect(rows).toHaveCount(total, { timeout: data.slowResponseTimeoutMs }));
    const names = await test.step(`Прочитать имена строк папки [папка=${folderId}]`, () =>
      rows
        .locator('.profile-name-link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('title') ?? '')));
    return names;
  }

  /**
   * Удаляет свою папку по id через 3dot строки в корне Cal ID → "Delete" → "Delete". В папке не должно
   * быть чужих записей (без метки прогона); если папки уже нет, ничего не делает.
   * @param id Идентификатор папки, созданной этим прогоном.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    const row = this.getFolderRowById(id);
    if (!(await this.openRootAtRow(row))) return;
    const foreign = (await this.readFolderNames(id)).filter((name) => !isRunName(name));
    if (foreign.length)
      throw new Error(`В папке ${id} лежат чужие записи — не удаляю: ${foreign.join(', ')}`);
    if (!(await this.openRootAtRow(row))) return;
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title'),
      data.deleteModalTitle,
    );
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    await this.checkEqual((await deleted()).ok(), true, `удаление папки ${id} принято стендом`);
    await this.waitFor(this.page.locator('app-delete-ecu-item-modal'), 'detached');
  }
}
