import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_EDITABLE_COPY as data } from '../testdata/ecuProfileEditableCopy.w5.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileEditorAccessPage } from './EcuProfileEditorAccessPage.w5.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type EditableCopyFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEditableCopyFixtures.w5.js').test>[2]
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
 * ECU Editor публичного профиля в режиме Read-only, окно "CREATE EDITABLE COPY" и список DRAFT;
 * подготовка и уборка кейса AA-900675-001.
 */
export class EcuProfileEditableCopyPage extends EcuProfileEditorAccessPage {
  /** Идентификатор профиля-источника. */
  private sourceId: number | undefined;

  /** Идентификатор копии, созданной этим прогоном. */
  private copyId: number | undefined;

  /** Кнопка "Create" окна копии нажата этим прогоном. */
  private createClicked = false;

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
   * Находит имя профиля в шапке ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.page.locator('.ecu-editor-navbar-menu span.ecu-profile-name');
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
   * Выполняет Preconditions: вход техником A, поиск источника по имени, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
    const matches = [findSeededProfile(data.sourceProfileName)].filter(
      (profile) => profile !== undefined,
    );
    // Одноимённые профили сделали бы выбор источника случайным.
    if (matches.length !== 1)
      throw new Error(`Профилей "${data.sourceProfileName}" в PUBLIC: ${matches.length}`);
    this.sourceId = matches[0]?.id;
  }

  /**
   * Открывает профиль-источник в ECU Editor по его адресу и дожидается шапки редактора.
   */
  async openSourceInEditor(): Promise<void> {
    const path = `${data.routes.editor}${this.sourceId}`;
    // Список PUBLIC подгружается порциями: строка источника может быть не загружена, поэтому — адрес редактора.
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
   * @returns Тело запроса создания копии.
   */
  async submitEditableCopy(): Promise<{ name?: string; parentECUProfileId?: number }> {
    const created = this.startApiWait('POST', data.api.copyProfile);
    this.createClicked = true;
    await this.click(this.getModalButton(data.modalHost, data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание копии принято стендом');
    const sourcePath = `${data.routes.editor}${this.sourceId}`;
    // Тело ответа недоступно: редактор сразу переходит на копию. Id копии берётся из её адреса.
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
   * Находит id копии кейса: созданной этим прогоном или найденной в DRAFT по имени с меткой прогона.
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findCopyId(): Promise<number | undefined> {
    if (this.copyId !== undefined) return this.copyId;
    // Копию ищут по имени, только если "Create" уже нажата, а id прочитать не удалось.
    if (!this.createClicked) return undefined;
    const drafts = await this.readProfileList('draft');
    return drafts.find((profile) => profile.name === data.profileName && isRunName(profile.name))
      ?.id;
  }

  /**
   * Выполняет Cleanup: удаляет копию кейса из DRAFT через 3dot → "Delete" → "Delete".
   */
  override async cleanUpCase(): Promise<void> {
    const id = await this.findCopyId();
    if (id === undefined) return;
    await this.openFolder('draft');
    // Список DRAFT подгружается порциями: строку копии сначала подгружают прокруткой.
    const row = this.getProfileRowById(id);
    await this.scrollToProfileRow(row);
    await this.deleteProfileRow(row);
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
    await page.openFolder('draft');
    await page.scrollToProfileRow(page.getProfileRowById(page.readCopyId()));
    await page.checkText(page.copyRowName, formatExactText(data.profileName), expectedResult);
  }
}
