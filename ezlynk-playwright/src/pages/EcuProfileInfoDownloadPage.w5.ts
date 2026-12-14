import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_INFO_DOWNLOAD as data } from '../testdata/ecuProfileInfoDownload.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type InfoDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileInfoDownloadFixtures.w5.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type InfoSection = keyof typeof data.sections;

/** Сигнатура записи центрального каталога ZIP-архива. */
const ZIP_CENTRAL_ENTRY = 0x02014b50;

/** Сигнатура записи конца центрального каталога ZIP-архива (EOCD). */
const ZIP_END_OF_CENTRAL_DIRECTORY = 0x06054b50;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Читает имена файлов из записей центрального каталога ZIP-архива.
 * @param buffer Содержимое архива.
 * @returns Имена файлов архива в порядке записей.
 */
function parseZipEntryNames(buffer: Buffer): string[] {
  // EOCD ищется с конца: сигнатура центрального каталога может встретиться и в сжатых данных.
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== ZIP_END_OF_CENTRAL_DIRECTORY) end -= 1;
  if (end < 0) throw new Error('Скачанный файл не является ZIP-архивом: нет записи EOCD');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const names: string[] = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== ZIP_CENTRAL_ENTRY)
      throw new Error(`Повреждён центральный каталог ZIP-архива: запись ${index}`);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (!name.endsWith('/')) names.push(name.split('/').at(-1) ?? name);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

/**
 * Черновая копия ECM+TCM профиля и панель "Profile info" ECU Editor (отдельная вкладка браузера):
 * переключатели "Perform file corrections", блоки калибровочных файлов и ссылки "Download".
 */
export class EcuProfileInfoDownloadPage extends EcuProfileBinaryDownloadPage {
  /** Вкладка ECU Editor; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор черновой копии кейса. */
  private caseProfileId: number | undefined;

  /** Кнопка "Create" окна копии нажата этим прогоном: в Cleanup нужно найти и удалить копию. */
  private copyRequested = false;

  /** Файлы, скачанные во вкладке редактора; удаляются в Cleanup. */
  private readonly editorDownloads: Download[] = [];

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Возвращает идентификатор черновой копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит поле имени окна "Copy".
   * @returns Локатор поля.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Copy".
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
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
   * Находит пункт открытого контекстного меню.
   * @param text Текст пункта.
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
   * Находит корень дерева мап редактора: признак загруженного ECU Editor.
   * @returns Локатор заголовка корня дерева.
   */
  get editorTreeRoot(): Locator {
    return this.editorPage.locator('.root-catalog .nav-menu-header-container').first();
  }

  /**
   * Находит индикатор режима редактирования в шапке ECU Editor.
   * @returns Локатор контейнера статуса.
   */
  get editStatus(): Locator {
    return this.editorPage.locator('.ecu-editor-status .status-container');
  }

  /**
   * Находит кнопку "READ-ONLY MODE" шапки ECU Editor.
   * @returns Локатор контейнера режима только для чтения.
   */
  get readOnlyStatus(): Locator {
    return this.editorPage.locator('.readonly-container');
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get editorMenuButton(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .dropdown-toggle');
  }

  /**
   * Находит пункт "Profile info" меню профиля ECU Editor.
   * @returns Локатор пункта меню.
   */
  get profileInfoOption(): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(data.profileInfoOption) });
  }

  /**
   * Находит панель "ECU PROFILE INFO".
   * @returns Локатор компонента панели.
   */
  get infoPanel(): Locator {
    return this.editorPage.locator('app-ecu-profile-info-modal');
  }

  /**
   * Находит заголовок панели "ECU PROFILE INFO".
   * @returns Локатор заголовка панели.
   */
  get infoPanelTitle(): Locator {
    return this.infoPanel.locator('app-modal-title .title').first();
  }

  /**
   * Находит секцию панели "ECU PROFILE INFO" по заголовку.
   * @param section Секция из данных кейса.
   * @returns Локатор секции.
   */
  getSection(section: InfoSection): Locator {
    return this.infoPanel.locator('app-modal-body-section').filter({
      has: this.editorPage.locator('app-modal-body-title', {
        hasText: formatExactText(data.sections[section], 'i'),
      }),
    });
  }

  /**
   * Находит переключатель "Perform file corrections" в блоке калибровочного файла модуля.
   * @param module Модуль ECM или TCM.
   * @returns Локатор компонента переключателя рядом с подписью "Perform file corrections".
   */
  getCorrectionSwitch(module: keyof typeof data.switches): Locator {
    return this.getSection(module)
      .locator('app-pair')
      .filter({
        has: this.editorPage.locator('app-pair-key', {
          hasText: formatExactText(data.correctionsLabel),
        }),
      })
      .locator(`app-round-switch[formcontrolname="${data.switches[module]}"]`);
  }

  /**
   * Находит модальное окно подтверждения скачивания во вкладке редактора.
   * @returns Локатор компонента окна.
   */
  get editorConfirmationModal(): Locator {
    return this.editorPage.locator('app-download-confirmation-modal');
  }

  /**
   * Находит заголовок окна подтверждения скачивания во вкладке редактора.
   * @returns Локатор заголовка окна.
   */
  get editorModalTitle(): Locator {
    return this.editorConfirmationModal.locator('app-modal-title .title');
  }

  /**
   * Находит поле пароля окна подтверждения скачивания во вкладке редактора.
   * @returns Локатор поля Password.
   */
  get editorPasswordInput(): Locator {
    return this.editorConfirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Confirm" окна подтверждения скачивания во вкладке редактора.
   * @returns Локатор кнопки подтверждения.
   */
  get editorConfirmButton(): Locator {
    return this.editorConfirmationModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: /^\s*Confirm\s*$/ });
  }

  /**
   * Ставит ожидание ответа API портала заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string | RegExp): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        return (
          response.request().method() === method &&
          (typeof path === 'string' ? pathname === path : path.test(pathname))
        );
      },
      { timeout: data.apiTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Открывает страницу стенда; стенд под нагрузкой отдаёт страницу дольше минуты.
   * @param path Путь внутри веб-приложения.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.baseUrl).href, { timeout: data.pageTimeoutMs });
    });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN с тайм-аутами медленного стенда.
   */
  override async logIn(): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(data.baseUrl, { timeout: data.pageTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.techEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), data.techPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.pageTimeoutMs, waitUntil: 'commit' });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    const storeLink = this.page.locator('a[href*="play.google.com"]').first();
    await test.step(`Дождаться загрузки пользователя [локатор=${storeLink}]`, () =>
      storeLink.waitFor({ state: 'visible', timeout: data.pageTimeoutMs }));
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    // Под нагрузкой карточка профиля загружается дольше тайм-аута метода по умолчанию.
    await test.step(`Дождаться меню профиля [локатор=${this.profileMenuButton}]`, () =>
      this.profileMenuButton.waitFor({ state: 'visible', timeout: data.pageTimeoutMs }));
  }

  /**
   * Выбирает пункт меню 3dot вкладки INFO профиля.
   * @param option Текст пункта меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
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
      const listed = this.startApiWait('GET', data.api.listPortion);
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
   * Находит id копии этого прогона: из ответа на "Create" или, если ответ не дошёл, — из строки DRAFT
   * с именем этого прогона (метка прогона делает имя уникальным).
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findCopyId(): Promise<number | undefined> {
    if (this.caseProfileId !== undefined) return this.caseProfileId;
    if (!this.copyRequested) return undefined;
    const rows = this.getProfileRowsByName(data.profileName);
    if (!(await this.openFolderAtRow('draft', rows))) return undefined;
    return this.readRowProfileId(rows.first());
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * Профиль ищется на вкладках DRAFT и PUBLIC; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.profileMenuButton.first();
    for (const folder of ['draft', 'public'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      await this.openRoute(`${route}/profile/${id}/info`);
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.pageTimeoutMs }).then(() => true),
        this.page
          .waitForURL(data.routes.notFound, { timeout: data.pageTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getMenuItem(data.options.delete));
      const deleted = this.startApiWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.options.delete));
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет копию этого прогона по id, если кнопка "Create" была нажата.
   */
  async deleteOwnCopy(): Promise<void> {
    if (this.page.isClosed() || !this.page.url().startsWith('http')) return;
    const id = await this.findCopyId();
    if (id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.caseProfileId = undefined;
    this.copyRequested = false;
  }

  /**
   * Создаёт черновую копию шаблона "AAT-REAL ECMTCM 1" через 3dot → "Copy" без открытия редактора;
   * строка шаблона ищется по имени в папке Cal ID на вкладке PUBLIC, его id читается из строки.
   */
  async copyTemplateProfile(): Promise<void> {
    const rows = this.getProfileRowsByName(data.templateProfileName);
    await this.openFolderAtRow('public', rows);
    await this.checkElementCount(rows, 1);
    const templateId = await this.readRowProfileId(rows);
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    this.copyRequested = true;
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает профиль кейса в ECU Editor пунктом "Open in Editor" меню 3dot вкладки INFO на DRAFT;
   * редактор открывается в новой вкладке браузера.
   */
  async openCaseProfileInEditor(): Promise<void> {
    await this.openProfileInfo('draft', this.caseId);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.selectProfileOption(data.options.openInEditor);
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseId}]`, () =>
      opened);
    this.editor = editor;
    await test.step(`Дождаться адреса ECU Editor [путь=${data.routes.editor + this.caseId}]`, () =>
      editor.waitForURL((url) => url.pathname === `${data.routes.editor}${this.caseId}`, {
        timeout: data.editorTimeoutMs,
      }));
    await test.step(`Дождаться элемента редактора [локатор=${this.editorTreeRoot}]`, () =>
      this.editorTreeRoot.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает имя калибровочного файла секции панели (без текста ссылки "Download").
   * @param section Секция ECM или TCM.
   * @returns Имя файла.
   */
  async readSectionFileName(section: InfoSection): Promise<string> {
    const fileName = this.getSection(section).locator('.file-name').first();
    await this.waitFor(fileName);
    // Только текстовые узлы: ссылка "Download" — отдельный дочерний элемент.
    const name = await test.step(`Прочитать имя файла [локатор=${fileName}]`, () =>
      fileName.evaluate((element) =>
        [...element.childNodes]
          .filter((node) => node.nodeType === 3)
          .map((node) => node.textContent ?? '')
          .join('')
          .trim(),
      ));
    await this.checkPattern(name, /\S\.\w+$/, `имя файла блока ${data.sections[section]}`);
    return name;
  }

  /**
   * Нажимает "Confirm" окна во вкладке редактора и дожидается проверки пароля и скачивания файла.
   * @param description Описание ожидаемого файла для названия шага.
   * @returns Скачивание, начатое после подтверждения.
   */
  async confirmEditorDownload(description: string): Promise<Download> {
    const editor = this.editorPage;
    // Скачивание попадает в список уборки сразу, даже если ожидание ответа API упадёт.
    const pendingDownload = editor
      .waitForEvent('download', { timeout: data.downloadTimeoutMs })
      .then((download) => {
        this.editorDownloads.push(download);
        return download;
      });
    pendingDownload.catch(() => undefined);
    const confirmed = editor.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.passwordSecret,
      { timeout: data.apiTimeoutMs },
    );
    confirmed.catch(() => undefined);
    await this.click(this.editorConfirmButton);
    const response =
      await test.step(`Дождаться HTTP-ответа редактора [путь=${data.api.passwordSecret}]`, () =>
        confirmed);
    await this.checkEqual(response.ok(), true, 'пароль подтверждения принят стендом');
    const download = await test.step(`Дождаться скачивания файла [файл=${description}]`, () =>
      pendingDownload);
    // Следующий Download не должен застать закрывающееся окно этого подтверждения.
    await this.waitFor(this.editorPasswordInput, 'detached');
    return download;
  }

  /**
   * Открывает окно подтверждения ссылкой "Download" секции, вводит пароль и подтверждает скачивание.
   * @param section Секция панели "ECU PROFILE INFO".
   * @param modalExpected Пункт Expected results об открытии окна.
   * @returns Скачивание, начатое после подтверждения.
   */
  async saveSectionFile(section: InfoSection, modalExpected: string): Promise<Download> {
    await this.click(this.getSection(section).locator('.download-link').first());
    await this.checkText(this.editorModalTitle, data.modalTitle, modalExpected);
    await this.fill(this.editorPasswordInput, data.testPassword, { sensitive: true });
    return this.confirmEditorDownload(data.sections[section]);
  }

  /**
   * Читает имена файлов ZIP-архива из его центрального каталога.
   * @param download Скачанный архив.
   * @returns Имена файлов архива по алфавиту.
   */
  async readZipEntries(download: Download): Promise<string[]> {
    return test.step(`Прочитать содержимое архива [файл=${download.suggestedFilename()}]`, async () =>
      parseZipEntryNames(await readFile(await download.path())).sort());
  }

  /**
   * Удаляет файлы, скачанные во вкладке редактора.
   */
  async deleteEditorDownloads(): Promise<void> {
    for (const download of this.editorDownloads.splice(0)) await download.delete();
  }

  /**
   * Закрывает все вкладки ECU Editor, оставшиеся открытыми.
   */
  async closeEditorTabs(): Promise<void> {
    const editor = this.editor;
    this.editor = undefined;
    if (editor && !editor.isClosed())
      await test.step(`Закрыть вкладку ECU Editor [id=${this.caseProfileId}]`, () =>
        editor.close());
    for (const tab of this.page.context().pages()) {
      if (tab === this.page || !tab.url().includes(data.routes.editor)) continue;
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(tab.url()).pathname}]`, () =>
        tab.close());
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, подтверждение скачивания паролем аккаунта,
   * черновая копия профиля кейса, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.restoreAccountPasswordMethod();
    await this.copyTemplateProfile();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Выполняет Cleanup: удаляет скачанные файлы, закрывает редактор и удаляет черновую копию кейса.
   */
  async cleanUpCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.deleteEditorDownloads(),
      () => this.closeEditorTabs(),
      () => this.deleteOwnCopy(),
    ]);
  }

  /**
   * Сценарий AA-900690-001: панель "Profile info" ECU Editor и три скачивания с подтверждением паролем.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkProfileInfoDownloads({
    infoDownloadPage: page,
    expectedResult,
  }: InfoDownloadFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openCaseProfileInEditor();
    // Контейнер статуса правок пуст (нулевой размер) и есть в DOM только вне режима READ-ONLY.
    await page.checkElementCount(page.editStatus, 1, expected.editMode);
    await page.checkElementCount(page.readOnlyStatus, 0, expected.editMode);

    // Шаг 2: кнопка с именем профиля в шапке редактора.
    await page.checkTextContains(page.editorMenuButton, data.profileName);
    await page.click(page.editorMenuButton);
    await page.checkVisibility(page.profileInfoOption, expected.menuOpened);

    // Шаг 3: "Profile info".
    await page.click(page.profileInfoOption);
    await page.checkText(page.infoPanelTitle, data.panelTitle, expected.panelOpened);
    for (const module of ['ecm', 'tcm'] as const) {
      // Хост Angular-компонента может иметь нулевой размер: видимость проверяется по ползунку.
      await page.checkVisibility(
        page.getCorrectionSwitch(module).locator('.slider'),
        expected.switchesShown,
      );
      await page.checkEditable(
        page.getCorrectionSwitch(module).locator('input[type="checkbox"]'),
        {},
        expected.switchesShown,
      );
    }
    await page.checkVisibility(page.getSection('ecm'), expected.blocksShown);
    await page.checkVisibility(page.getSection('tcm'), expected.blocksShown);
    const ecmFileName = await page.readSectionFileName('ecm');
    const tcmFileName = await page.readSectionFileName('tcm');

    // Шаги 4–6: Download в "ECU PROFILE NAME", пароль, Confirm.
    const archive = await page.saveSectionFile('profileName', expected.profileModal);
    await page.checkDeepEqual(
      await page.readZipEntries(archive),
      [ecmFileName, tcmFileName].sort(),
      'файлы скачанного архива',
      expected.archiveDownloaded,
    );

    // Шаги 7–9: Download в "ECM CALIBRATION FILE", пароль, Confirm.
    const ecmFile = await page.saveSectionFile('ecm', expected.ecmModal);
    await page.checkEqual(
      ecmFile.suggestedFilename().endsWith(ecmFileName),
      true,
      `имя скачанного файла ${ecmFile.suggestedFilename()} оканчивается на ${ecmFileName}`,
      expected.ecmDownloaded,
    );
    await page.checkMinimum(
      await page.readDownloadSize(ecmFile),
      1,
      'размер скачанного ECM-файла',
      expected.ecmDownloaded,
    );

    // Шаги 10–12: Download в "TCM CALIBRATION FILE", пароль, Confirm.
    const tcmFile = await page.saveSectionFile('tcm', expected.tcmModal);
    await page.checkMinimum(
      await page.readDownloadSize(tcmFile),
      1,
      'размер скачанного TCM-файла',
      expected.tcmDownloaded,
    );
    await page.checkEqual(
      tcmFile.suggestedFilename().endsWith(tcmFileName),
      true,
      `имя скачанного файла ${tcmFile.suggestedFilename()} оканчивается на ${tcmFileName}`,
      expectedResult,
    );
  }
}
