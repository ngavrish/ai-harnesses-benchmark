import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_COPY_EDITOR_OFF as data } from '../testdata/ecuProfileCopyEditorOff.w6.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type CopyEditorOffFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyEditorOffFixtures.w6.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Читает числовой id из test-id строки таблицы ("ecu_folder_id_N" или "ecu_profile_id_N").
 * @param testId Значение атрибута test-id.
 * @param prefix Префикс test-id.
 * @returns Идентификатор записи.
 */
function parseRowId(testId: string | null, prefix: string): number {
  const id = Number((testId ?? '').replace(prefix, ''));
  if (!testId?.startsWith(prefix) || !Number.isInteger(id) || id <= 0)
    throw new Error(`Неожиданный test-id строки: ${testId}`);
  return id;
}

/**
 * PUBLIC-подпапка Cal ID F_SUPERDUTY_1112_67LCA с исходным профилем, меню 3dot, окно "Create a copy"
 * с чекбоксом "Open in editor" и информационное окно "PROFILE CREATED"; подготовка и уборка AA-900479-001.
 * Все данные читаются с экрана: строки списка, их test-id и ответы на действия самого приложения.
 */
export class EcuProfileCopyEditorOffPage extends EcuProfileBinaryDownloadPage {
  private caseSessionReady = false;

  /** Идентификатор исходного профиля (из test-id его строки). */
  private sourceProfileId: number | undefined;

  /** Идентификатор копии, созданной этим прогоном. */
  private createdCopyId: number | undefined;

  /**
   * Находит отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_folder_id_"]').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку PUBLIC-подпапки исходного профиля по точному имени.
   * @returns Локатор строки папки.
   */
  get sourceFolderRow(): Locator {
    return this.getFolderRow(data.sourceFolderName);
  }

  /**
   * Находит строку исходного профиля по точному имени.
   * @returns Локатор строки профиля.
   */
  get sourceProfileRow(): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.sourceProfileName),
      }),
    });
  }

  /**
   * Находит окно "Create a copy" с его заголовком.
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator(data.copyModal).filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.copyModalTitle }),
    });
  }

  /**
   * Находит заголовок "Create a copy": хост окна имеет нулевой размер.
   * @returns Локатор заголовка окна.
   */
  get copyModalTitle(): Locator {
    return this.page
      .locator(`${data.copyModal} app-modal-title .title`)
      .filter({ hasText: data.copyModalTitle });
  }

  /**
   * Находит поле имени копии окна "Create a copy".
   * @returns Локатор поля имени.
   */
  get copyModalNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Create a copy".
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит значок чекбокса "Open in editor" (класс checked, когда включён).
   * @returns Локатор значка.
   */
  get openInEditorIcon(): Locator {
    return this.openInEditorCheckbox.locator('.icon');
  }

  /**
   * Находит заголовок информационного окна "PROFILE CREATED".
   * @returns Локатор заголовка.
   */
  get createdModalTitle(): Locator {
    return this.page
      .locator(`${data.infoModal} app-modal-title .title`)
      .filter({ hasText: data.createdModalTitle });
  }

  /**
   * Находит пункт "Copy" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get copyMenuItem(): Locator {
    return this.getMenuItem(data.copyOption);
  }

  /**
   * Возвращает идентификатор исходного профиля.
   * @returns Идентификатор "AAT-REAL pub 3".
   */
  get knownSourceId(): number {
    if (this.sourceProfileId === undefined)
      throw new Error(`Профиль "${data.sourceProfileName}" не найден на стенде`);
    return this.sourceProfileId;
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
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит строку профиля в таблице текущей папки по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(
    method: string,
    path: string,
    timeout: number = data.apiTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции списка папки прокруткой колёсиком, как пользователь, пока строка не появится
   * в DOM или пока не показаны все записи папки.
   * @param row Строка списка.
   * @param readTotal Число записей папки из ответа порции, который запросило приложение.
   */
  async scrollToListRow(
    row: Locator,
    readTotal: () => number | undefined = () => undefined,
  ): Promise<void> {
    const rows = this.tableRows;
    await rows
      .first()
      .waitFor({ timeout: data.listPortionTimeoutMs })
      .catch(() => undefined);
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      const total = readTotal();
      if (shown === 0 || (total !== undefined && shown >= total)) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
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
   * Открывает корень Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до нужной строки; если строки нет (оборванная порция), открывает корень заново.
   * @param row Строка списка.
   * @returns true, если строка отрисована.
   */
  async openPublicRootAtRow(row: Locator): Promise<boolean> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      let total: number | undefined;
      /**
       * Запоминает число записей папки из ответа порции, который запросило приложение.
       * @param response Ответ страницы.
       */
      const collectTotal = (response: Response) => {
        if (!data.api.listPattern.test(new URL(response.url()).pathname) || !response.ok()) return;
        response.json().then(
          (body: { countTotal?: unknown }) => {
            if (typeof body.countTotal === 'number') total = body.countTotal;
          },
          () => undefined,
        );
      };
      this.page.on('response', collectTotal);
      try {
        await this.openRoute(`${data.routes.publicRoot}${data.folderSortQuery}`);
        await this.scrollToListRow(row, () => total);
      } finally {
        this.page.off('response', collectTotal);
      }
      if ((await row.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Открывает папку по id из test-id её единственной отрисованной строки.
   * @param row Строка папки.
   * @param name Имя папки для сообщения об ошибке.
   */
  async openFolderFromRow(row: Locator, name: string): Promise<void> {
    // Одноимённые папки сделали бы выбор папки случайным.
    await this.checkElementCount(row, 1);
    const folderId = parseRowId(await row.getAttribute('test-id'), 'ecu_folder_id_');
    await this.openRoute(data.routes.buildPublicFolder(folderId));
    await test.step(`Дождаться открытия папки [имя=${name}]`, () =>
      this.page
        .locator('app-breadcrumbs .breadcrumb-item-last')
        .filter({ hasText: formatExactText(name) })
        .waitFor({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Находит в корне PUBLIC родительскую папку, в ней — подпапку исходного профиля и открывает её
   * по id из test-id строк, как пользователь, переходящий по папкам.
   */
  async openSourceFolder(): Promise<void> {
    const parentRow = this.getFolderRow(data.sourceParentFolderName);
    const isFound = await this.openPublicRootAtRow(parentRow);
    if (!isFound)
      throw new Error(`Папка "${data.sourceParentFolderName}" не найдена в PUBLIC ${data.calId}`);
    await this.openFolderFromRow(parentRow, data.sourceParentFolderName);
    await test.step(`Дождаться строки папки [имя=${data.sourceFolderName}]`, () =>
      this.sourceFolderRow.first().waitFor({ timeout: data.apiTimeoutMs }));
    await this.openFolderFromRow(this.sourceFolderRow, data.sourceFolderName);
    await test.step(`Дождаться строки профиля [имя=${data.sourceProfileName}]`, () =>
      this.sourceProfileRow.first().waitFor({ timeout: data.apiTimeoutMs }));
    // Одноимённые профили сделали бы выбор исходного профиля случайным.
    await this.checkElementCount(this.sourceProfileRow, 1);
    this.sourceProfileId = parseRowId(
      await this.sourceProfileRow.getAttribute('test-id'),
      'ecu_profile_id_',
    );
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Профиль ищется на вкладках DRAFT и PUBLIC; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const root of [data.routes.draftRoot, data.routes.publicRoot]) {
      await this.openRoute(`${root}/profile/${id}/info`);
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.apiTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.apiTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-ecu-profile-context-menu app-context-menu-item')
          .filter({ hasText: formatExactText(data.deleteOption) }),
      );
      await this.checkText(
        this.page.locator(`${data.deleteModal} app-modal-title .title`),
        data.deleteModalTitle,
      );
      const deleted = this.startApiWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
      await this.click(this.getModalButton(data.deleteModal, data.deleteOption));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, 'удаление копии принято стендом');
      return;
    }
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие папки исходного профиля.
   */
  async prepareCopyEditorOffCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.openSourceFolder();
  }

  /**
   * Выполняет Cleanup: удаляет копию, созданную этим прогоном, по её id через 3dot → "Delete".
   */
  async cleanUpCopyEditorOffCase(): Promise<void> {
    if (!this.caseSessionReady || this.createdCopyId === undefined) return;
    await this.deleteOwnProfileById(this.createdCopyId);
    this.createdCopyId = undefined;
  }

  /**
   * Открывает меню 3dot строки исходного профиля.
   */
  async openSourceRowMenu(): Promise<void> {
    const row = this.getProfileRowById(this.knownSourceId);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Выбирает "Copy" и дожидается предложенного стендом имени копии.
   */
  async selectCopyOption(): Promise<void> {
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.copyMenuItem);
    await this.checkEqual((await copyName()).ok(), true, 'имя копии предложено стендом');
  }

  /**
   * Переключает чекбокс "Open in editor" окна "Create a copy".
   */
  async toggleOpenInEditor(): Promise<void> {
    await this.click(this.openInEditorCheckbox);
  }

  /**
   * Проверяет, что чекбокс "Open in editor" включён.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkOpenInEditorOn(expectedResult: string): Promise<void> {
    await this.checkClass(this.openInEditorIcon, data.checkedClass, expectedResult);
  }

  /**
   * Проверяет, что чекбокс "Open in editor" выключен.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkOpenInEditorOff(expectedResult: string): Promise<void> {
    await this.checkAttribute(
      this.openInEditorIcon,
      'class',
      data.checkedClass,
      { not: true },
      expectedResult,
    );
  }

  /**
   * Вводит имя копии с меткой прогона, нажимает "Create" и запоминает id копии из ответа на запрос
   * приложения.
   */
  async createCopy(): Promise<void> {
    await this.fill(this.copyModalNameInput, data.copyName);
    await this.checkValue(this.copyModalNameInput, data.copyName);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton(data.copyModal, data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id?: number };
    if (typeof id !== 'number') throw new Error(`Ответ ${data.api.copyProfile} без id копии`);
    this.createdCopyId = id;
    const body = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(
      body.parentECUProfileId,
      this.knownSourceId,
      'копия из исходного профиля',
    );
  }

  /**
   * Нажимает "OK" в окне "PROFILE CREATED".
   */
  async confirmProfileCreated(): Promise<void> {
    await this.click(this.getModalButton(data.infoModal, data.okButton));
  }

  /**
   * Сценарий AA-900479-001: выключенный (после выкл/вкл/выкл) чекбокс "Open in editor" завершает
   * копирование окном "PROFILE CREATED", которое закрывается кнопкой "OK".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyEditorOffCreated({
    copyEditorOffPage: page,
    expectedResult,
  }: CopyEditorOffFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с "Copy".
    await page.openSourceRowMenu();
    await page.checkVisibility(page.copyMenuItem, expected.menu);

    // Шаг 2: "Copy"; 2.1: окно "Create a copy", "Open in editor" включён.
    await page.selectCopyOption();
    await page.checkVisibility(page.copyModalTitle, expected.copyModal);
    await page.checkOpenInEditorOn(expected.copyModal);

    // Шаг 3: снять чекбокс; 3.1: выключен.
    await page.toggleOpenInEditor();
    await page.checkOpenInEditorOff(expected.uncheckedFirst);

    // Шаг 4: установить чекбокс; 4.1: включён.
    await page.toggleOpenInEditor();
    await page.checkOpenInEditorOn(expected.checkedAgain);

    // Шаг 5: снова снять чекбокс; 5.1: снова выключен.
    await page.toggleOpenInEditor();
    await page.checkOpenInEditorOff(expected.uncheckedAgain);

    // Шаг 6: "Create"; 6.1: "Create a copy" закрыто, открыто "PROFILE CREATED".
    await page.createCopy();
    await page.checkElementCount(page.copyModalTitle, 0, expected.created);
    await page.checkVisibility(page.createdModalTitle, expected.created);

    // Шаг 7: "OK"; 7.1: "PROFILE CREATED" закрыто.
    await page.confirmProfileCreated();
    await page.checkElementCount(page.createdModalTitle, 0, expectedResult);
  }
}
