import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_EDITABLE_COPY as data } from '../testdata/ecuProfileEditableCopy.w5-1.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type EditableCopyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEditableCopyFixtures.w5-1.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor публичного профиля в режиме Read-only, окно "CREATE EDITABLE COPY" и список DRAFT;
 * подготовка и уборка кейса AA-900675-001. Только UI: строки списков ищутся прокруткой с догрузкой
 * порций, копия удаляется по id через 3dot вкладки INFO.
 */
export class EcuProfileEditableCopyPage extends EcuProfileBinaryDownloadPage {
  /** Идентификатор профиля-источника (из test-id его строки в PUBLIC). */
  sourceId: number | undefined;

  /** Идентификатор копии, созданной этим прогоном. */
  private copyId: number | undefined;

  /** Кнопка "Create" окна копии нажата этим прогоном. */
  private createClicked = false;

  /**
   * Находит кнопку "READ-ONLY MODE" редактора публичного профиля.
   * @returns Локатор кнопки.
   */
  get readOnlyButton(): Locator {
    return this.page.locator('.readonly-container');
  }

  /**
   * Находит видимую надпись "READ-ONLY MODE" в шапке редактора.
   * @returns Локатор надписи.
   */
  get readOnlyLabel(): Locator {
    return this.readOnlyButton.getByText(data.readOnlyText, { exact: true });
  }

  /**
   * Находит признак режима редактирования в шапке редактора текущей вкладки.
   * @returns Локатор контейнера статуса.
   */
  get editModeStatus(): Locator {
    return this.page.locator('.ecu-editor-status .status-container');
  }

  /**
   * Находит окно "CREATE EDITABLE COPY".
   * @returns Локатор окна.
   */
  get copyModal(): Locator {
    return this.page.locator(data.modalHost);
  }

  /**
   * Находит заголовок окна "CREATE EDITABLE COPY".
   * @returns Локатор заголовка.
   */
  get copyModalTitle(): Locator {
    return this.copyModal.locator('app-modal-title .title');
  }

  /**
   * Находит подпись поля "PROFILE NAME" окна копии.
   * @returns Локатор подписи.
   */
  get copyNameLabel(): Locator {
    return this.copyModal.locator('app-pair-key').filter({ hasText: data.nameLabel });
  }

  /**
   * Находит поле "PROFILE NAME" окна копии.
   * @returns Локатор поля имени.
   */
  get editableCopyNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку "Create" окна копии.
   * @returns Локатор кнопки.
   */
  get copyCreateButton(): Locator {
    return this.copyModal
      .locator('app-button')
      .filter({ hasText: formatExactText(data.createButton) });
  }

  /**
   * Находит имя профиля в шапке ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.page.locator('.ecu-editor-navbar-menu span.ecu-profile-name');
  }

  /**
   * Находит отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице текущей папки по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="${data.profileRowIdPrefix}${id}"]`);
  }

  /**
   * Находит строки профилей в таблице текущей папки по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строк.
   */
  getProfileRowsByName(name: string): Locator {
    return this.page.locator(`app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`).filter({
      has: this.page.locator('.profile-name-link').filter({ hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит ссылку с именем копии кейса в строке списка DRAFT.
   * @returns Локатор имени профиля в строке.
   */
  get copyRowName(): Locator {
    return this.getProfileRowById(this.readCopyId()).locator('.profile-name-link');
  }

  /**
   * Возвращает id копии, созданной этим прогоном.
   * @returns Идентификатор копии.
   */
  readCopyId(): number {
    if (this.copyId === undefined) throw new Error('Копия кейса не создана');
    return this.copyId;
  }

  /**
   * Читает id профиля из test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.slice(data.profileRowIdPrefix.length));
    if (!testId.startsWith(data.profileRowIdPrefix) || !Number.isInteger(id)) {
      throw new Error(`Строка профиля без id: test-id=${testId}`);
    }
    return id;
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса или его шаблон.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    method: string,
    path: string | RegExp,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        return (
          response.request().method() === method &&
          (typeof path === 'string' ? pathname === path : path.test(pathname))
        );
      },
      { timeout },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в папке Cal ID могут вытеснить её из первой порции.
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
          await this.listRows.last().hover();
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
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля.
   * Если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   * @returns true, если строка отрисована.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<boolean> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.startAppResponseWait('GET', data.api.listPortion, data.editorTimeoutMs);
      await this.openRoute(`${route}${data.routes.folderQuery}`);
      const response = await listed().catch(() => undefined);
      if (!response?.ok()) continue;
      await this.listRows
        .first()
        .waitFor({ timeout: data.listPortionTimeoutMs })
        .catch(() => undefined);
      await this.scrollToListRow(row.first());
      if ((await row.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "ECU Profiles"; источник находится
   * по имени в папке Cal ID на вкладке PUBLIC, его id читается из строки.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
    const rows = this.getProfileRowsByName(data.sourceProfileName);
    await this.openFolderAtRow('public', rows);
    // Одноимённые профили сделали бы выбор источника случайным; при сортировке по имени они стоят рядом.
    await this.checkElementCount(rows, 1);
    this.sourceId = await this.readRowProfileId(rows);
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Открывает профиль-источник в ECU Editor по его адресу и дожидается шапки редактора.
   */
  async openSourceInEditor(): Promise<void> {
    const path = `${data.routes.editor}${this.sourceId}`;
    await test.step(`Открыть ECU Editor профиля [путь=${path}]`, () =>
      this.page.goto(new URL(path, this.page.url()).href, {
        timeout: data.editorTimeoutMs,
        waitUntil: 'commit',
      }));
    await this.waitForEditorHeader(
      this.editorProfileName.filter({ hasText: data.sourceProfileName }),
    );
    await this.waitForEditorHeader(this.readOnlyLabel);
  }

  /**
   * Дожидается элемента шапки редактора с тайм-аутом загрузки профиля.
   * @param locator Локатор элемента.
   */
  async waitForEditorHeader(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента ECU Editor [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Нажимает "Create" окна копии и дожидается перехода редактора на созданную копию.
   * @returns Тело запроса создания копии, отправленного приложением.
   */
  async submitEditableCopy(): Promise<{ name?: string; parentECUProfileId?: number }> {
    const created = this.startAppResponseWait('POST', data.api.copyProfile, data.editorTimeoutMs);
    this.createClicked = true;
    await this.click(this.copyCreateButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание копии принято стендом');
    const sourcePath = `${data.routes.editor}${this.sourceId}`;
    // Редактор сразу переходит на копию: id копии берётся из её адреса.
    await test.step(`Дождаться редактора копии [источник=${sourcePath}]`, () =>
      this.page.waitForURL(
        (url) => url.pathname.startsWith(data.routes.editor) && url.pathname !== sourcePath,
        { timeout: data.editorTimeoutMs },
      ));
    this.copyId = Number(new URL(this.page.url()).pathname.slice(data.routes.editor.length));
    await this.checkEqual(Number.isInteger(this.copyId), true, 'id копии в адресе редактора');
    await this.waitForEditorHeader(
      this.editorProfileName.filter({ hasText: formatExactText(data.profileName) }),
    );
    return response.request().postDataJSON() as { name?: string; parentECUProfileId?: number };
  }

  /**
   * Находит id копии этого прогона: из адреса редактора или, если "Create" нажата, а адрес прочитать
   * не удалось, — из строки DRAFT с именем этого прогона (метка прогона делает имя уникальным).
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findCopyId(): Promise<number | undefined> {
    if (this.copyId !== undefined) return this.copyId;
    if (!this.createClicked) return undefined;
    const rows = this.getProfileRowsByName(data.profileName);
    if (!(await this.openFolderAtRow('draft', rows))) return undefined;
    return this.readRowProfileId(rows.first());
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * DRAFT и PUBLIC; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['draft', 'public'] as const) {
      const path = `/wp/ecuProfile/list/${folder}/${data.calId}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        this.page.goto(new URL(path, this.page.url()).href, { timeout: data.editorTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.editorTimeoutMs }).then(() => true),
        this.page
          .waitForURL(data.routes.notFound, { timeout: data.editorTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(
        this.page
          .locator('app-context-menu-item')
          .filter({ hasText: formatExactText(data.deleteOption) }),
      );
      const deleted = this.startAppResponseWait(
        'DELETE',
        data.api.deleteItems,
        data.editorTimeoutMs,
      );
      await this.click(
        this.page
          .locator('app-delete-ecu-item-modal app-button')
          .filter({ hasText: formatExactText(data.deleteOption) }),
      );
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Выполняет Cleanup: удаляет по id копию, созданную этим прогоном.
   */
  async cleanUpCase(): Promise<void> {
    if (this.page.isClosed()) return;
    const id = await this.findCopyId();
    if (id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.copyId = undefined;
    this.createClicked = false;
  }

  /**
   * Сценарий AA-900675-001: редактируемая копия из режима Read-only создаётся с выбранным именем.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkEditableCopyName({
    editableCopyPage: page,
    expectedResult,
  }: EditableCopyFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть public-профиль в ECU Editor; 1.1 — режим Read-only.
    await page.openSourceInEditor();
    await page.checkVisibility(page.readOnlyLabel, expected.readOnly);
    await page.checkElementCount(page.editModeStatus, 0, expected.readOnly);

    // Шаг 2: "READ-ONLY MODE" (надпись перекрыта "MAKE EDITABLE" — клик по контейнеру кнопки);
    // 2.1 — окно "CREATE EDITABLE COPY" с полем "PROFILE NAME".
    await page.click(page.readOnlyButton);
    await page.checkText(page.copyModalTitle, data.modalTitle, expected.modal);
    await page.checkVisibility([page.copyNameLabel, page.editableCopyNameInput], expected.modal);

    // Шаг 3: заменить значение "PROFILE NAME"; 3.1 — поле содержит новое имя.
    await page.fill(page.editableCopyNameInput, data.profileName);
    await page.checkValue(page.editableCopyNameInput, data.profileName, expected.nameValue);

    // Шаг 4: "Create"; 4.1 — копия создана с выбранным именем.
    const request = await page.submitEditableCopy();
    await page.checkEqual(request.parentECUProfileId, page.sourceId, 'копия создана из источника');
    await page.checkEqual(
      request.name,
      data.profileName,
      'имя в запросе создания',
      expected.created,
    );
    await page.checkText(
      page.editorProfileName,
      formatExactText(data.profileName),
      expected.created,
    );

    // Шаг 5: список профилей вкладки DRAFT; 5.1 — копия в списке.
    await page.openFolderAtRow('draft', page.getProfileRowById(page.readCopyId()));
    await page.checkText(page.copyRowName, formatExactText(data.profileName), expectedResult);
  }
}
