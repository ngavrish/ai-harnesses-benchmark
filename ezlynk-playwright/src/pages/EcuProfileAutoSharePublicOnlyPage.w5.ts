import { expect, test, type Locator, type Response } from '@playwright/test';
import {
  ECU_PROFILE_AUTO_SHARE_PUBLIC_ONLY as data,
  type AutoShareFolder,
} from '../testdata/ecuProfileAutoSharePublicOnly.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type AutoSharePublicOnlyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoSharePublicOnlyFixtures.w5.js').test>[2]
>[0];

/** Собственная копия кейса: id и вкладка, на которой она сейчас лежит. */
type CaseCopy = { id: number; folder: AutoShareFolder };

/**
 * Вкладка "INFO" ECU-профилей Cal ID F_SUPERDUTY_1112_67LCA: контрол "Auto Share with vehicles" есть у public-профилей
 * (выключенный у "AAT-REAL ECMTCM public", включённый у собственной public-копии "AAT-REAL pub 5") и отсутствует
 * у draft-профиля "AAT-REAL AA-900675 copy" (AA-900333-001). Данные читаются только с экрана.
 */
export class EcuProfileAutoSharePublicOnlyPage extends EcuProfileBinaryDownloadPage {
  /** Id профилей кейса по имени; подготовка читает их из test-id строк списка. */
  private readonly caseProfileIds = new Map<string, number>();

  /** Собственная копия "AAT-REAL pub 5" текущего прогона. */
  private caseCopy?: CaseCopy;

  /**
   * Находит контрол "Auto Share with vehicles" на вкладке "INFO".
   * @returns Локатор компонента переключателя.
   */
  get autoShareSwitch(): Locator {
    return this.page.locator('app-autoshare-switch');
  }

  /**
   * Находит подпись состояния контрола "Auto Share with vehicles".
   * @returns Локатор подписи переключателя.
   */
  get autoShareLabel(): Locator {
    return this.autoShareSwitch.locator('app-text-switch label');
  }

  /**
   * Находит поле "Rate" карточки вкладки "INFO" (признак, что карточка дорисована).
   * @returns Локатор пары "ключ — значение".
   */
  get infoReadyField(): Locator {
    return this.page.locator('app-pair-key').filter({ hasText: data.infoReadyLabel }).first();
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит заголовок окна удаления ECU-профиля.
   * @returns Локатор заголовка окна "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит поле "ECU Profile name" окна "Copy".
   * @returns Локатор поля имени копии.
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
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит шаги визарда "Publish" (для ожидания его закрытия).
   * @returns Локатор шагов визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step');
  }

  /**
   * Находит корневую папку Cal ID в дереве видимого шага визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishRootItem(): Locator {
    return this.publishStep
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: data.buildExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: data.buildExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: data.buildExactText(text) });
  }

  /**
   * Находит строку профиля в таблице текущей папки по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    // В корне Cal ID бывают папки с тем же именем: берутся только строки профилей.
    const profileRows = this.page.locator(
      `app-table-body app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`,
    );
    return profileRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: data.buildExactText(name) }),
    });
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса или его шаблон.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string | RegExp): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        return (
          response.request().method() === method &&
          (typeof path === 'string' ? pathname === path : path.test(pathname))
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Возвращает id профиля кейса, прочитанный подготовкой со строки списка.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  readCaseProfileId(name: string): number {
    const id = this.caseProfileIds.get(name);
    if (id === undefined)
      throw new Error(`Данные кейса: нет профиля "${name}" в Cal ID ${data.calId}`);
    return id;
  }

  /**
   * Возвращает собственную копию кейса.
   * @returns Id и вкладка копии.
   */
  readCaseCopy(): CaseCopy {
    if (!this.caseCopy) throw new Error(`Копия "${data.copyName}" не создана подготовкой`);
    return this.caseCopy;
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.tableRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.tableRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.tableRows)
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
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля:
   * засеянные "AAT-REAL …" по убыванию стоят сразу за папками. Если строки нет, папка открывается заново.
   * @param folder PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: AutoShareFolder, row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${data.routes.buildFolder(folder)}?sortBy=name&sortDir=desc`);
      await test.step(`Дождаться строк таблицы [локатор=${this.tableRows}]`, () =>
        this.tableRows.first().waitFor({ timeout: data.listTimeoutMs }));
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
    await this.waitFor(row.first());
  }

  /**
   * Находит строку профиля стенда в папке и запоминает его id из test-id строки.
   * @param folder PUBLIC или DRAFT.
   * @param name Точное имя профиля.
   */
  async saveStandProfileId(folder: AutoShareFolder, name: string): Promise<void> {
    const row = this.getProfileRow(name).first();
    if ((await row.count()) === 0) await this.openFolderAtRow(folder, row);
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.replace(data.profileRowIdPrefix, ''));
    if (!testId.startsWith(data.profileRowIdPrefix) || !Number.isInteger(id))
      throw new Error(`Строка профиля "${name}" без id: test-id=${testId}`);
    this.caseProfileIds.set(name, id);
  }

  /**
   * Открывает вкладку "INFO" профиля по маршруту и дожидается поля "Rate" карточки.
   * @param folder PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfoTab(folder: AutoShareFolder, id: number): Promise<void> {
    const route = data.routes.buildInfo(folder, id);
    await this.openRoute(route);
    await this.checkUrl(this.page, new RegExp(`${route}(?:[?#].*)?$`));
    await test.step(`Дождаться карточки INFO [локатор=${this.infoReadyField}]`, () =>
      this.infoReadyField.waitFor({ timeout: data.infoTimeoutMs }));
  }

  /**
   * Копирует public-профиль в DRAFT: вкладка "INFO" → 3dot → "Copy" без открытия редактора → "Create" → "OK".
   * Id копии берётся из ответа стенда на запрос, который отправило окно "Copy".
   * @param sourceId Идентификатор копируемого профиля.
   * @param name Имя копии.
   * @returns Идентификатор созданной черновой копии.
   */
  async copyProfileToDraft(sourceId: number, name: string): Promise<number> {
    await this.openProfileInfoTab('public', sourceId);
    const copyName = this.startAppResponseWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(this.copyNameInput, name);
    await this.checkValue(this.copyNameInput, name);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startAppResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, `копирование профиля ${sourceId} принято стендом`);
    const id = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Дожидается задержки app-button после предыдущего клика: Next и Publish визарда — одна кнопка,
   * и клик раньше clickDelay стенд молча отбрасывает.
   * @param since Время performance.now() страницы сразу после предыдущего клика.
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.slowResponseTimeoutMs },
      );
    });
  }

  /**
   * Нажимает "Publish" на шаге подтверждения и убеждается, что запрос публикации ушёл; клик, который
   * стенд молча отбросил, повторяется после задержки кнопки.
   * @param publishPath Путь запроса публикации профиля.
   */
  async submitPublish(publishPath: string): Promise<void> {
    for (let attempt = 1; attempt <= data.publishClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' && new URL(request.url()).pathname === publishPath,
          { timeout: data.publishRequestTimeoutMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getPublishButton(data.buttons.publish));
      const isSent = await test.step(`Дождаться запроса публикации [попытка=${attempt}]`, () =>
        sent);
      if (isSent) return;
    }
    throw new Error(
      `Запрос ${publishPath} не отправлен после ${data.publishClickAttempts} нажатий`,
    );
  }

  /**
   * Публикует draft-копию в корень PUBLIC Cal ID с её вкладки "INFO": 3dot → "Publish" → корень Cal ID
   * (выбран по умолчанию) → "Next" → "Publish" (файлы ECM и TCM отмечены по умолчанию).
   */
  async publishCopyFromInfo(): Promise<void> {
    const { id } = this.readCaseCopy();
    await this.openProfileInfoTab('draft', id);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.publish));
    const title = this.publishStep.locator('app-modal-title .title');
    await this.checkText(title, data.publishTitles.selectFolder);
    await this.checkClass(this.publishRootItem, data.selectedClass);
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(title, data.publishTitles.confirm);
    // Чекбоксы файлов шага подтверждения рисуются позже заголовка; до них "Publish" не реагирует.
    await this.waitFor(this.publishStep.locator('app-check-box input').first(), 'attached');
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(id);
    const published = this.startAppResponseWait('POST', publishPath);
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, `публикация профиля ${id} принята стендом`);
    this.caseCopy = { id, folder: 'public' };
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Включает автошару public-копии на её вкладке "INFO": нажатие "OFF" ("NO" в кейсе) и ответ PUT .../Generic.
   */
  async enableCopyAutoShare(): Promise<void> {
    const { id, folder } = this.readCaseCopy();
    await this.openProfileInfoTab(folder, id);
    await this.checkText(this.autoShareLabel, data.autoShareOff);
    const switched = this.startAppResponseWait('PUT', data.api.generic);
    await this.click(this.autoShareLabel);
    const response = await switched();
    await this.checkEqual(response.ok(), true, `включение автошары профиля ${id} принято стендом`);
    await this.checkText(this.autoShareLabel, data.autoShareOn);
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT (публикация могла не дойти до конца); если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      await this.openRoute(data.routes.buildInfo(folder, id));
      const isFound = await Promise.race([
        this.profileMenuButton.waitFor({ timeout: data.infoTimeoutMs }).then(() => true),
        this.page.waitForURL(/\/wp\/notFound/, { timeout: data.infoTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(this.profileMenuButton);
      await this.click(this.getMenuItem(data.menu.delete));
      await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
      const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
      return;
    }
  }

  /**
   * Выполняет Preconditions: вход техником A; id профилей кейса со строк списков PUBLIC и DRAFT; собственная
   * public-копия "AAT-REAL pub 5" с включённой автошарой; стартовая страница — папка Cal ID на вкладке PUBLIC.
   */
  async prepareAutoSharePublicOnly(): Promise<void> {
    await this.logIn();
    await this.saveStandProfileId('public', data.templateProfileName);
    await this.saveStandProfileId('public', data.publicOffProfileName);
    await this.saveStandProfileId('draft', data.draftProfileName);
    const copyId = await this.copyProfileToDraft(
      this.readCaseProfileId(data.templateProfileName),
      data.copyName,
    );
    this.caseCopy = { id: copyId, folder: 'draft' };
    await this.publishCopyFromInfo();
    await this.enableCopyAutoShare();
    await this.openRoute(data.routes.buildFolder('public'));
  }

  /**
   * Выполняет Cleanup: удаляет собственную копию "AAT-REAL pub 5" текущего прогона по id.
   */
  async cleanUpAutoSharePublicOnly(): Promise<void> {
    if (this.page.isClosed() || !this.caseCopy) return;
    await this.deleteOwnProfileById(this.caseCopy.id);
    this.caseCopy = undefined;
  }

  /**
   * Сценарий AA-900333-001: вкладки "INFO" public-профиля с выключенной автошарой, public-профиля с включённой
   * автошарой и draft-профиля; контрол "Auto Share with vehicles" есть только у public-профилей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoSharePublicOnly({
    autoSharePublicOnlyPage: page,
    expectedResult,
  }: AutoSharePublicOnlyFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "INFO" public-профиля "AAT-REAL ECMTCM public" с выключенной автошарой.
    await page.openProfileInfoTab('public', page.readCaseProfileId(data.publicOffProfileName));

    // Проверка 1.1: контрол отображает выключенное состояние ("NO" в кейсе, "OFF" на стенде).
    await page.checkText(page.autoShareLabel, data.autoShareOff, data.expected.publicOff);

    // Шаг 2: открыть вкладку "INFO" public-профиля с включённой автошарой (копия "AAT-REAL pub 5").
    const copy = page.readCaseCopy();
    await page.openProfileInfoTab(copy.folder, copy.id);

    // Проверка 2.1: контрол отображает включённое состояние ("YES" в кейсе, "ON" на стенде).
    await page.checkText(page.autoShareLabel, data.autoShareOn, data.expected.publicOn);

    // Шаг 3: открыть вкладку "INFO" draft-профиля "AAT-REAL AA-900675 copy".
    await page.openProfileInfoTab('draft', page.readCaseProfileId(data.draftProfileName));

    // Проверка 3.1: контрол "Auto Share with vehicles" не отображается.
    await page.checkElementCount(page.autoShareSwitch, 0, expectedResult);
  }
}
