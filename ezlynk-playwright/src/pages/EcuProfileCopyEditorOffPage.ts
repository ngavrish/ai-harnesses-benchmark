import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_COPY_EDITOR_OFF as data } from '../testdata/ecuProfileCopyEditorOff.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type CopyEditorOffFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyEditorOffFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

type HierarchyFolder = { id: number; name: string };

/**
 * PUBLIC-подпапка Cal ID F_SUPERDUTY_1112_67LCA с исходным профилем, меню 3dot, окно "Create a copy"
 * с чекбоксом "Open in editor" и информационное окно "PROFILE CREATED"; подготовка и уборка AA-900479-001.
 */
export class EcuProfileCopyEditorOffPage extends EcuProfileCreationPage {
  private caseSessionReady = false;

  /** Идентификатор PUBLIC-подпапки исходного профиля. */
  private sourceFolderId: number | undefined;

  /** Идентификатор исходного профиля. */
  private sourceProfileId: number | undefined;

  /** Идентификатор копии, созданной этим прогоном. */
  private createdCopyId: number | undefined;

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
   * Читает JSON ответа API стенда из браузера с куками сессии, минуя кэш.
   * @param path Путь API с параметрами запроса.
   * @returns Разобранное тело ответа.
   */
  async fetchStandJson(path: string): Promise<unknown> {
    return test.step(`Прочитать ответ API стенда [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный ответ.
        const separator = url.includes('?') ? '&' : '?';
        const response = await fetch(`${url}${separator}t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        return (await response.json()) as unknown;
      }, path));
  }

  /**
   * Находит id PUBLIC-подпапки исходного профиля по точному имени в дереве папок Cal ID.
   */
  async findSourceFolder(): Promise<void> {
    const folders = (await this.fetchStandJson(data.api.hierarchy)) as HierarchyFolder[];
    const matches = folders.filter((folder) => folder.name === data.sourceFolderName);
    // Одноимённые папки сделали бы выбор папки случайным.
    if (matches.length !== 1)
      throw new Error(`Папок "${data.sourceFolderName}" в PUBLIC ${data.calId}: ${matches.length}`);
    this.sourceFolderId = matches[0]?.id;
  }

  /**
   * Открывает PUBLIC-подпапку исходного профиля и запоминает id профиля по уникальному имени.
   */
  async openSourceFolder(): Promise<void> {
    const folderId = this.sourceFolderId;
    if (folderId === undefined) throw new Error(`Нет папки "${data.sourceFolderName}"`);
    const listed = this.startSlowResponseWait(
      data.api.publicList,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === String(folderId)
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(data.routes.buildPublicFolder(folderId));
    const response: Response = await listed();
    await this.checkEqual(response.ok(), true, 'список папки получен');
    const { profiles = [] } = (await response.json()) as { profiles?: ListedProfile[] };
    const matches = profiles.filter((profile) => profile.name === data.sourceProfileName);
    // Одноимённые профили сделали бы выбор исходного профиля случайным.
    if (matches.length !== 1)
      throw new Error(`Профилей "${data.sourceProfileName}" в папке: ${matches.length}`);
    this.sourceProfileId = matches[0]?.id;
    await this.waitFor(this.getProfileRowById(this.knownSourceId));
  }

  /**
   * Находит копии этого прогона в DRAFT Cal ID: по id созданной копии или по имени с меткой прогона.
   * @returns Копии прогона.
   */
  async findRunCopies(): Promise<ListedProfile[]> {
    const { profiles = [] } = (await this.fetchStandJson(data.api.draftListQuery)) as {
      profiles?: ListedProfile[];
    };
    return profiles.filter(
      (profile) =>
        profile.id === this.createdCopyId ||
        (profile.name === data.copyName && isRunName(profile.name)),
    );
  }

  /**
   * Удаляет копию через вкладку INFO копии: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param id Идентификатор копии.
   */
  async deleteCopy(id: number): Promise<void> {
    await this.openRoute(data.routes.buildDraftInfo(id));
    await this.click(this.page.locator('app-context-menu .dropdown-icon').first());
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton(data.deleteModal, 'Delete'));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление копии принято стендом');
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие папки исходного профиля.
   */
  async prepareCopyEditorOffCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.findSourceFolder();
    await this.openSourceFolder();
  }

  /**
   * Выполняет Cleanup: удаляет копию этого прогона через 3dot → "Delete".
   */
  async cleanUpCopyEditorOffCase(): Promise<void> {
    if (!this.caseSessionReady) return;
    for (const copy of await this.findRunCopies()) await this.deleteCopy(copy.id);
    await this.checkEqual((await this.findRunCopies()).length, 0, 'копии прогона удалены');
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
    const copyName = this.startSlowResponseWait(
      data.api.copyName,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
      data.apiTimeoutMs,
    );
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
   * Вводит имя копии с меткой прогона, нажимает "Create" и запоминает id копии.
   */
  async createCopy(): Promise<void> {
    await this.fill(this.copyModalNameInput, data.copyName);
    await this.checkValue(this.copyModalNameInput, data.copyName);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      data.apiTimeoutMs,
    );
    await this.click(this.getModalButton(data.copyModal, data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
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
