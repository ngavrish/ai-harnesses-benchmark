import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_NEW_SHARED as data } from '../testdata/ecuProfileReplaceNewShared.w7.js';
import { EcuProfileReplaceUploadRequiredPage } from './EcuProfileReplaceUploadRequiredPage.w7.js';

type ReplaceNewSharedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceNewSharedFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Визард "Replace profile" с "Create a new profile" для расшаренного технику B профиля кейса
 * AA-900532-001. Всё через UI: строки ищутся прокруткой таблицы с догрузкой порций, id — из test-id
 * строк и адреса страницы. Preconditions: папка кейса, исходный public-профиль в ней
 * (Copy → Publish → Move), шара технику B, ECM-файл и визард замены до шага "5. Confirm replacement".
 * Cleanup: "Unshare" технику B, удаление своих профилей по id и своей папки через UI, удаление файла.
 */
export class EcuProfileReplaceNewSharedPage extends EcuProfileReplaceUploadRequiredPage {
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private newCaseLoggedIn = false;

  private newCaseFolderId: number | undefined;

  private newCaseSourceId: number | undefined;

  /** Шара исходного профиля технику B создана этим прогоном. */
  private newCaseShared = false;

  /** Имя нового профиля из поля "PROFILE NAME" шага "3. Adjust profile info". */
  private newProfileName: string | undefined;

  /** Время performance.now() последнего нажатия "Next" визарда замены. */
  private lastNextAt: number | undefined;

  /**
   * Возвращает идентификаторы исходного профиля и папки кейса, созданных в Preconditions.
   * @returns Идентификаторы исходного профиля и папки.
   */
  get newCaseIds(): { sourceId: number; folderId: number } {
    const sourceId = this.newCaseSourceId;
    const folderId = this.newCaseFolderId;
    if (sourceId === undefined || folderId === undefined)
      throw new Error('Исходный профиль и папка кейса не созданы');
    return { sourceId, folderId };
  }

  /**
   * Находит видимый шаг любого открытого визарда (публикация, замена).
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит все шаги визарда замены.
   * @returns Локатор шагов визарда.
   */
  get replaceWizardSteps(): Locator {
    return this.page.locator('app-replace-ecu-profile-wizard app-modal-wizard-step');
  }

  /**
   * Находит заголовок информационного окна.
   * @returns Локатор заголовка окна "Profile is replaced".
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит содержимое информационного окна ("PROFILE CREATED", "Profile is replaced").
   * @returns Локатор содержимого окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит поле "PROFILE NAME" шага "3. Adjust profile info".
   * @returns Локатор поля имени нового профиля.
   */
  get newProfileNameInput(): Locator {
    return this.activeStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Remove old profile after replacement" шага подтверждения.
   * @returns Локатор поля чекбокса.
   */
  get removeOldCheckbox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_remove_old"] input[type="checkbox"]');
  }

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока "ECM BINARY FILE".
   * @returns Локатор переключателя.
   */
  get ecmOemYesRadio(): Locator {
    return this.getUploadBlock('ecm')
      .locator('.oem app-radio')
      .filter({ hasText: /^\s*Yes\s*$/i });
  }

  /**
   * Находит поле имени окна Copy.
   * @returns Локатор поля "ECU Profile name".
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна Copy.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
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
      has: this.page.locator('app-modal-title', { hasText: data.folders.createModalTitle }),
    });
  }

  /**
   * Находит окно "MOVE 1 ITEM TO".
   * @returns Локатор окна.
   */
  get moveModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.folders.moveModalTitle }),
    });
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит отображаемый шаг визарда "NEW SHARE".
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит доступную кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки ("Next", "Share").
   * @returns Локатор кнопки.
   */
  getShareButton(text: string): Locator {
    return this.shareWizard
      .locator('app-modal-footer app-button:visible:not(.disabled)')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит запись техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строки шары.
   */
  get recipientSharingRow(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row').filter({
      has: this.page.locator('.company-name', {
        hasText: formatExactText(data.recipientCompanyName),
      }),
    });
  }

  /**
   * Находит окно подтверждения ("STOP SHARING ECU PROFILE").
   * @returns Локатор окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит строку профиля таблицы папки по точному имени (полное имя — в атрибуте title).
   * @param name Имя профиля.
   * @returns Локатор строки.
   */
  getNamedProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Находит строку профиля таблицы папки по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит строку папки кейса в таблице корня Cal ID по имени.
   * @returns Локатор строки папки.
   */
  get caseFolderRow(): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_folder_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${data.folderName}"]`) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   * @param prefix Сравнивать только начало пути.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startResponseWait(method: string, path: string, prefix = false): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const pathname = new URL(response.url()).pathname.toLowerCase();
        const expected = path.toLowerCase();
        return (
          response.request().method() === method &&
          (prefix ? pathname.startsWith(expected) : pathname === expected)
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Дожидается успешного ответа стенда.
   * @param pending Функция ожидания ответа.
   * @param action Описание действия для сообщения об ошибке.
   * @returns Ответ стенда.
   */
  async waitForOkResponse(pending: () => Promise<Response>, action: string): Promise<Response> {
    const response = await pending();
    await this.checkEqual(
      response.ok(),
      true,
      `${action} принято стендом [статус=${response.status()}]`,
    );
    return response;
  }

  /**
   * Читает id строки таблицы из атрибута test-id.
   * @param row Строка таблицы (профиль или папка).
   * @returns Идентификатор записи.
   */
  async readRowId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(/^ecu_(?:profile|folder)_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id: test-id=${testId}`);
    return id;
  }

  /**
   * Открывает корень Cal ID на PUBLIC с сортировкой по имени по возрастанию (имена кейса
   * "AA-900532 …" стоят в начале) и догружает порции до строки.
   * @param row Строка профиля или папки.
   * @returns true, если строка найдена.
   */
  async openSortedRootAtRow(row: Locator): Promise<boolean> {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}${data.routes.ascSort}`);
      if (await this.scrollToListRow(row)) return true;
    }
    return false;
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileTab(folder, id, 'info'));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выбирает пункт меню 3dot открытой вкладки INFO профиля.
   * @param option Текст пункта меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Читает время performance.now() страницы.
   * @returns Время в миллисекундах от загрузки документа.
   */
  async readPageTime(): Promise<number> {
    return test.step(`Прочитать время страницы [адрес=${this.page.url()}]`, () =>
      this.page.evaluate(() => performance.now()));
  }

  /**
   * Нажимает "Next" визарда замены не раньше задержки app-button после прошлого "Next":
   * более раннее нажатие стенд игнорирует.
   */
  async submitReplaceNext(): Promise<void> {
    const since = this.lastNextAt;
    if (since !== undefined)
      await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
        await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        });
      });
    await this.click(this.getActiveButton(data.buttons.next));
    this.lastNextAt = await this.readPageTime();
  }

  /**
   * Находит id шаблона "AAT-REAL ECMTCM public" по test-id его строки в таблице PUBLIC.
   * @returns Идентификатор шаблона.
   */
  async readTemplateId(): Promise<number> {
    const row = this.getNamedProfileRow(data.templateProfileName).first();
    await this.openFolderAtRow(row);
    return this.readRowId(row);
  }

  /**
   * Создаёт папку кейса в корне Cal ID через "+ New" → "Create folder" и читает её id со строки.
   * @returns Идентификатор созданной папки.
   */
  async createNewReplaceFolder(): Promise<number> {
    await this.openRoute(`${data.routes.publicFolder}${data.routes.ascSort}`);
    await this.waitFor(this.newButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newButton);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: formatExactText(data.folders.createOption) }),
    );
    await this.fill(
      this.createFolderModal.locator(`input[placeholder="${data.folders.namePlaceholder}"]`),
      data.folderName,
    );
    const created = this.startResponseWait('POST', data.api.createFolder);
    await this.click(
      this.createFolderModal
        .locator('app-modal-footer app-button')
        .filter({ hasText: formatExactText(data.folders.createButton) }),
    );
    await this.waitForOkResponse(created, 'создание папки');
    await this.waitFor(this.createFolderModal, 'detached');
    if (!(await this.openSortedRootAtRow(this.caseFolderRow)))
      throw new Error(`Папка "${data.folderName}" не найдена в корне Cal ID`);
    return this.readRowId(this.caseFolderRow);
  }

  /**
   * Создаёт public-профиль кейса: Copy шаблона (копия попадает в DRAFT) и Publish в корень PUBLIC.
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @returns Идентификатор созданного профиля.
   */
  async createSourceProfile(templateId: number): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startResponseWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.menu.copy);
    await copyName();
    await this.fill(this.copyNameInput, data.sourceName);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const copied = this.startResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await this.waitForOkResponse(copied, 'копирование профиля');
    const { id } = (await response.json()) as { id: number };
    this.newCaseSourceId = id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');

    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.menu.publish);
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    await this.click(this.wizardStep.locator('app-button').filter({ hasText: /^\s*Next\s*$/ }));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.startResponseWait('POST', data.api.buildPublish(id));
    await this.click(
      this.wizardStep
        .locator('app-button')
        .filter({ hasText: formatExactText(data.buttons.publish) }),
    );
    await this.waitForOkResponse(published, 'публикация профиля');
    // После Publish приложение само переходит на INFO public-профиля.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
    return id;
  }

  /**
   * Перемещает профиль в папку кейса: INFO → 3dot → "Move" → папка → "Move".
   * @param id Идентификатор профиля.
   */
  async submitProfileMove(id: number): Promise<void> {
    await this.openProfileInfo('public', id);
    await this.selectProfileOption(data.menu.move);
    const item = this.moveModal
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${data.folderName}"]`) });
    await this.click(item.locator('.item-name').first());
    await this.checkClass(item, /\bselected\b/);
    const moved = this.startResponseWait('POST', data.api.buildMoveToFolder(id), true);
    await this.click(
      this.moveModal
        .locator('app-modal-footer app-button:not(.disabled)')
        .filter({ hasText: formatExactText(data.folders.moveButton) }),
    );
    await this.waitForOkResponse(moved, 'перемещение профиля');
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Нажимает кнопку подвала визарда "NEW SHARE" и дожидается ответа стенда на следующий шаг.
   * @param text Текст кнопки.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   */
  async submitShareStep(text: string, method: string, path: string): Promise<void> {
    const loaded = this.startResponseWait(method, path);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.getShareButton(text));
    await this.waitForOkResponse(loaded, `шаг визарда NEW SHARE [${path}]`);
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → исходный профиль отмечен → "Next" → "Add uses:" 2 → "Share".
   * @param id Идентификатор исходного профиля.
   */
  async submitNewReplaceShare(id: number): Promise<void> {
    await this.openProfileInfo('public', id);
    await this.selectProfileOption(data.menu.share);
    const emailInput = this.shareWizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
    const suggested = this.startResponseWait('GET', data.api.technicianEmails);
    await this.fill(emailInput, data.recipientCredentials.email, { sensitive: true });
    await suggested();
    await this.submitShareStep(data.buttons.next, 'GET', data.api.availableCalIds);
    await this.click(
      this.shareStep.locator('li.state-choose-calId-item').filter({
        has: this.page.locator('.state-choose-calId-item__name', {
          hasText: formatExactText(data.calId),
        }),
      }),
    );
    await this.submitShareStep(data.buttons.next, 'POST', data.api.availableProfiles);
    // Визард открыт с INFO исходного профиля: профиль отмечен по умолчанию.
    const row = this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${data.sourceName}"]`,
    );
    await this.performAction(`Прокрутить список до строки [локатор=${row}]`, () =>
      row.scrollIntoViewIfNeeded(),
    );
    await this.checkClass(row, data.checkedClass);
    await this.submitShareStep(data.buttons.next, 'POST', data.api.uses);
    await this.fill(
      this.shareStep
        .locator('li.state-add-uses-item')
        .filter({
          has: this.page.locator('app-rate-label-name', {
            hasText: formatExactText(data.rateTag),
          }),
        })
        .locator('input[formcontrolname="usesToAdd"]'),
      data.addUses,
    );
    await this.submitShareStep('Share', 'POST', data.api.share);
    this.newCaseShared = true;
    await this.waitFor(this.shareWizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, папка кейса, исходный профиль в ней, шара технику B
   * и скачанный ECM-файл "AAT-REAL ECMTCM 1".
   */
  async prepareNewReplaceCase(): Promise<void> {
    await this.logIn();
    this.newCaseLoggedIn = true;
    // Имена кейса уникальны для прогона (createRunName): остатков с ними до теста нет.
    const templateId = await this.readTemplateId();
    this.newCaseFolderId = await this.createNewReplaceFolder();
    const sourceId = await this.createSourceProfile(templateId);
    // BIN-файлов кейса нет: public-копия переносится в папку кейса через INFO → Move.
    await this.submitProfileMove(sourceId);
    await this.submitNewReplaceShare(sourceId);
    await this.restoreAccountPasswordMethod();
    const fileSourceId = await this.readSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${fileSourceId}/files`);
    await this.saveSourceFile('ecm');
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "5. Confirm replacement":
   * 3dot → "Replace profile" → "Next" при "Create a new profile" → ECM-файл с OEM "Yes" → "Next" →
   * "Next" на шаге 3 → "Next" на шаге 4.
   */
  async openNewReplaceConfirmStep(): Promise<void> {
    const { sourceId } = this.newCaseIds;
    await this.openProfileInfo('public', sourceId);
    await this.selectProfileOption(data.menu.replace);
    await this.checkText(this.activeTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    this.lastNextAt = undefined;
    await this.submitReplaceNext();
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    const chooser = await this.openFileChooser('ecm');
    await this.selectChooserFile(chooser, 'ecm');
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.activeTitle, data.stepTitles.info);
    await this.waitFor(this.newProfileNameInput);
    this.newProfileName = (await this.getInputValue(this.newProfileNameInput)).trim();
    await this.submitReplaceNext();
    await this.checkText(this.activeTitle, data.stepTitles.notes);
    await this.submitReplaceNext();
    await this.checkText(this.activeTitle, data.stepTitles.confirm);
    await this.checkCheckbox(this.removeOldCheckbox, { not: true });
  }

  /**
   * Открывает папку кейса, как пользователь: строка папки в корне Cal ID → ссылка с именем папки.
   * @returns Идентификатор папки из адреса открытой страницы.
   */
  async openCaseFolder(): Promise<number> {
    if (!(await this.openSortedRootAtRow(this.caseFolderRow)))
      throw new Error(`Папка "${data.folderName}" не найдена в корне Cal ID`);
    await this.click(this.caseFolderRow.locator('.profile-name-link').first());
    await this.checkUrl(this.page, data.routes.folderPattern);
    return Number(data.routes.folderPattern.exec(this.page.url())?.[1]);
  }

  /**
   * Находит id нового профиля, созданного заменой, по его имени в корне PUBLIC.
   * @returns Идентификатор нового профиля или undefined, если замены не было.
   */
  async findNewProfileId(): Promise<number | undefined> {
    const name = this.newProfileName;
    // Только имя нового профиля этого прогона: оно начинается с имени исходного профиля прогона.
    if (!name?.startsWith(data.sourceName)) return undefined;
    const row = this.getNamedProfileRow(name);
    if (!(await this.openSortedRootAtRow(row))) return undefined;
    return this.readRowId(row);
  }

  /**
   * Cleanup: "Unshare" в записи техника B на вкладке "TECH-TO-TECH SHARING" и "Stop sharing"
   * в окне "STOP SHARING ECU PROFILE"; без записи техника B ничего не делает.
   * @param id Идентификатор public-профиля этого прогона.
   */
  async stopRecipientSharing(id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileTab('public', id, 'sharing'));
    // Число шар — в названии вкладки "TECH-TO-TECH SHARING (N)"; строки рендерятся позже вкладки.
    const tab = this.page.locator('a.tab.active', { hasText: data.sharingTab });
    await this.waitFor(tab);
    const shares = Number(data.sharingTab.exec(await tab.innerText())?.[1] ?? '0');
    if (!shares) return;
    await this.waitFor(
      this.page.locator('app-ecu-profile-sharing app-list-item.share-row').first(),
    );
    await this.waitFor(this.globalSpinner, 'hidden');
    if (!(await this.recipientSharingRow.count())) return;
    await this.click(
      this.recipientSharingRow
        .locator('.unshare-button .g-button-link')
        .filter({ hasText: formatExactText(data.stopSharing.unshareLink) }),
    );
    await this.checkText(
      this.confirmModal.locator('app-modal-title .title'),
      data.stopSharing.modalTitle,
    );
    const stopped = this.startResponseWait('DELETE', data.api.buildShares(id));
    await this.click(
      this.confirmModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.stopSharing.button) }),
    );
    await this.waitForOkResponse(stopped, 'отмена шары технику B');
    await this.waitFor(this.recipientSharingRow, 'detached');
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на
   * вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      await this.openRoute(data.routes.buildProfileTab(folder, id, 'info'));
      const isFound = await Promise.race([
        this.profileMenuButton
          .first()
          .waitFor({ timeout: data.slowResponseTimeoutMs })
          .then(() => true),
        this.page
          .waitForURL(/\/wp\/notFound/, { timeout: data.slowResponseTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.selectProfileOption(data.menu.delete);
      await this.checkText(
        this.page.locator('app-delete-ecu-item-modal app-modal-title'),
        data.deleteModalTitle,
      );
      const deleted = this.startResponseWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
      await this.waitForOkResponse(deleted, `удаление профиля ${id}`);
      return;
    }
  }

  /**
   * Удаляет свою папку кейса по id из корня Cal ID через 3dot → "Delete" → "Delete".
   * @param id Идентификатор папки, созданной этим прогоном.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    const row = this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${id}"]`);
    if (!(await this.openSortedRootAtRow(row))) return;
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title'),
      data.deleteModalTitle,
    );
    const deleted = this.startResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    await this.waitForOkResponse(deleted, `удаление папки ${id}`);
  }

  /**
   * Cleanup кейса: "Unshare" технику B, удаление своих профилей и папки по id, удаление файла.
   */
  async cleanUpNewReplaceCase(): Promise<void> {
    if (!this.newCaseLoggedIn) return;
    const sourceId = this.newCaseSourceId;
    const folderId = this.newCaseFolderId;
    let newId: number | undefined;
    await cleanUpAll([
      async () => {
        newId = await this.findNewProfileId();
        // После замены шара технику B лежит на новом профиле.
        if (newId !== undefined) await this.stopRecipientSharing(newId);
      },
      async () => {
        if (sourceId !== undefined && this.newCaseShared) await this.stopRecipientSharing(sourceId);
      },
      async () => {
        if (newId !== undefined) await this.deleteOwnProfileById(newId);
      },
      async () => {
        if (sourceId !== undefined) await this.deleteOwnProfileById(sourceId);
      },
      async () => {
        if (folderId !== undefined) await this.deleteOwnFolderById(folderId);
      },
      () => this.deleteDownloadedFiles(),
    ]);
    this.newCaseSourceId = undefined;
    this.newCaseFolderId = undefined;
  }

  /**
   * Сценарий AA-900532-001: техник A подтверждает замену расшаренного профиля на вновь созданный;
   * исходный профиль остаётся в папке владельца и пропадает у техника B.
   * @param fixtures Визард замены на шаге "5. Confirm replacement", сессия техника B и пункт 4.1.
   */
  static async checkReplacedWithNewProfile({
    replaceNewSharedPage: page,
    replaceNewSharedRecipient: recipient,
    expectedResult,
  }: ReplaceNewSharedFixtures): Promise<void> {
    const { expected } = data;
    const { sourceId, folderId } = page.newCaseIds;

    // Шаг 1: "Confirm".
    const replaced = page.startResponseWait('POST', data.api.buildReplacement(sourceId));
    await page.click(page.getActiveButton(data.buttons.confirm));
    await page.checkEqual(
      (await replaced()).ok(),
      true,
      'замена на новый профиль принята стендом',
      expected.replaced,
    );
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replaced);
    await page.checkElementCount(page.replaceWizardSteps, 0, expected.replaced);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', data.buttons.ok));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 3: папка кейса в корне Cal ID техника A.
    const openedFolderId = await page.openCaseFolder();
    await page.checkEqual(openedFolderId, folderId, 'открыта папка кейса', expected.ownerFolder);
    const sourceRow = page.getProfileRowById(sourceId);
    await page.scrollToListRow(sourceRow);
    await page.checkVisibility(sourceRow, expected.ownerFolder);
    await page.checkAttribute(
      sourceRow.locator('.profile-name-link'),
      'title',
      formatExactText(data.sourceName),
      {},
      expected.ownerFolder,
    );

    // Шаг 4: корневая Public-папка Cal ID в сессии техника B.
    const sharedRow = recipient.getProfileRow(data.sourceName);
    const isListed = await recipient.openRootAtRow(sharedRow);
    await recipient.checkEqual(
      isListed,
      false,
      'исходный профиль найден прокруткой корня Cal ID получателя',
      expected.recipientRemoved,
    );
    await recipient.checkElementCount(sharedRow, 0, expectedResult);
  }
}
