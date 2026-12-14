import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_COPIES_DRAFT_ROOT as data } from '../testdata/ecuProfileCopiesDraftRoot.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededFolderId, findSeededProfile } from '../testdata/seededProfiles.js';

type CopiesDraftRootFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopiesDraftRootFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

/** Тексты Expected results одного копирования: дропдаун, окно копии, чекбокс, "PROFILE CREATED". */
type CopyExpectations = { menu: string; copyModal: string; unchecked: string; created: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в RegExp.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Папки Cal ID F_SUPERDUTY_1112_67LCA на вкладках PUBLIC и DRAFT, меню 3dot строк профилей,
 * окно "Create a copy" и информационное окно "PROFILE CREATED"; подготовка и уборка кейса AA-900480-001.
 */
export class EcuProfileCopiesDraftRootPage extends EcuProfileCreationPage {
  private sessionReady = false;

  /** Идентификатор "AAT-REAL pub 5" в корне PUBLIC. */
  private publicRootProfileId: number | undefined;

  /** Идентификатор подпапки "AAT-REAL Folder with content". */
  private caseSubfolderId: number | undefined;

  /** Идентификатор "AAT-REAL pub 3" в подпапке. */
  private subfolderProfileId: number | undefined;

  /** Идентификатор draft-профиля кейса, созданного в Preconditions. */
  private draftSourceId: number | undefined;

  /** Идентификаторы профилей, созданных этим прогоном: draft-источник и копии. */
  private readonly createdProfileIds: number[] = [];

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
   * Находит заголовок "Create a copy" окна копирования: хост окна имеет нулевой размер.
   * @returns Локатор заголовка окна.
   */
  get copyModalTitle(): Locator {
    return this.page
      .locator(`${data.copyModal} app-modal-title .title`)
      .filter({ hasText: data.copyModalTitle });
  }

  /**
   * Находит поле "ECU Profile name" окна "Create a copy".
   * @returns Локатор поля имени копии.
   */
  get copyModalNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Create a copy".
   * @returns Локатор чекбокса.
   */
  get copyModalCheckbox(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит иконку включённого чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор отмеченной иконки.
   */
  get checkedOpenInEditorIcon(): Locator {
    return this.copyModalCheckbox.locator('.icon.checked');
  }

  /**
   * Находит отрисованную, но не отмеченную иконку чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор иконки выключенного чекбокса.
   */
  get uncheckedOpenInEditorIcon(): Locator {
    return this.copyModalCheckbox.locator('.icon:not(.checked)');
  }

  /**
   * Находит заголовок информационного окна "PROFILE CREATED".
   * @returns Локатор заголовка.
   */
  get createdModalTitle(): Locator {
    return this.infoModalContent
      .locator('app-modal-title .title')
      .filter({ hasText: data.createdModalTitle });
  }

  /**
   * Находит кнопку "OK" информационного окна "PROFILE CREATED".
   * @returns Локатор кнопки.
   */
  get createdOkButton(): Locator {
    return this.getModalButton(data.infoModal, data.okButton);
  }

  /**
   * Находит пункт "Copy" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get copyMenuItem(): Locator {
    return this.getMenuItem(data.copyOption);
  }

  /**
   * Возвращает идентификатор подпапки "AAT-REAL Folder with content".
   * @returns Идентификатор подпапки.
   */
  get subfolderId(): number {
    if (this.caseSubfolderId === undefined) throw new Error(`Нет подпапки ${data.subfolderName}`);
    return this.caseSubfolderId;
  }

  /**
   * Находит ссылку с именем профиля в строке таблицы по id профиля.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор ссылки имени профиля.
   */
  getProfileNameLink(id: number): Locator {
    return this.getProfileRowById(id).locator('.profile-name-link');
  }

  /**
   * Возвращает известный идентификатор профиля или сообщает, что профиль не найден.
   * @param id Идентификатор профиля, если он найден.
   * @param name Имя профиля для текста ошибки.
   * @returns Идентификатор профиля.
   */
  getKnownProfileId(id: number | undefined, name: string): number {
    if (id === undefined) throw new Error(`Профиль "${name}" не найден на стенде`);
    return id;
  }

  /**
   * Открывает меню 3dot строки профиля: наводит курсор на строку и нажимает иконку.
   * @param id Идентификатор ECU-профиля строки.
   */
  async openRowMenu(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    await this.waitFor(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Выбирает "Copy" и дожидается ответа стенда с предложенным именем копии.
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
   * Снимает чекбокс "Open in editor", включённый по умолчанию в окне "Create a copy".
   */
  async toggleOpenInEditorOff(): Promise<void> {
    await this.waitFor(this.checkedOpenInEditorIcon);
    await this.click(this.copyModalCheckbox);
  }

  /**
   * Вводит имя копии, нажимает "Create" и запоминает id созданной копии.
   * @param name Имя копии с меткой варианта.
   * @param sourceId Идентификатор копируемого профиля.
   * @returns Идентификатор созданной копии.
   */
  async createCopy(name: string, sourceId: number): Promise<number> {
    await this.fill(this.copyModalNameInput, name);
    await this.checkValue(this.copyModalNameInput, name);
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
    this.createdProfileIds.push(id);
    const body = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(body.parentECUProfileId, sourceId, 'копия создана из исходного профиля');
    return id;
  }

  /**
   * Выполняет копирование без редактора до окна "PROFILE CREATED" включительно: 3dot → "Copy" →
   * снять "Open in editor" → "Create", проверяя пункты Expected results каждого действия.
   * @param source Копируемый профиль: id и имя.
   * @param copyName Имя копии с меткой варианта.
   * @param expected Тексты Expected results этих шагов.
   * @returns Идентификатор созданной копии.
   */
  async copyProfileWithoutEditor(
    source: ListedProfile,
    copyName: string,
    expected: CopyExpectations,
  ): Promise<number> {
    await this.openRowMenu(source.id);
    await this.checkVisibility(this.copyMenuItem, expected.menu);

    await this.selectCopyOption();
    await this.checkVisibility(this.copyModalTitle, expected.copyModal);
    // Стенд предлагает имя "<исходный профиль>-copy" (при занятом имени — с номером "(N)"):
    // окно открыто для выбранного профиля.
    await this.checkValue(
      this.copyModalNameInput,
      new RegExp(`^${formatRegExpLiteral(source.name)}${data.copySuffix}(\\(\\d+\\))?$`),
      expected.copyModal,
    );

    await this.toggleOpenInEditorOff();
    await this.checkVisibility(this.uncheckedOpenInEditorIcon, expected.unchecked);
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0, expected.unchecked);

    const copyId = await this.createCopy(copyName, source.id);
    await this.checkVisibility(this.createdModalTitle, expected.created);
    return copyId;
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и прокручивает список до строки копии.
   * @param copyId Идентификатор копии.
   */
  async openDraftRoot(copyId: number): Promise<void> {
    await this.openFolderAtRow('draft', this.getProfileRowById(copyId));
  }

  /**
   * Открывает корень Cal ID на вкладке PUBLIC и запоминает id профиля "AAT-REAL pub 5".
   */
  async openPublicRoot(): Promise<void> {
    const source = findSeededProfile(data.publicRootProfileName);
    this.publicRootProfileId = source?.id;
    const sourceId = this.getKnownProfileId(source?.id, data.publicRootProfileName);
    const row = this.getProfileRowById(sourceId);
    await this.openFolderAtRow('public', row);
    await this.waitFor(row);
  }

  /**
   * Открывает PUBLIC-подпапку "AAT-REAL Folder with content" и запоминает id профиля "AAT-REAL pub 3".
   */
  async openPublicSubfolder(): Promise<void> {
    const folderId = String(this.subfolderId);
    const listed = this.startSlowResponseWait(
      data.api.publicList,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === folderId
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(data.routes.buildPublicSubfolder(this.subfolderId));
    const response: Response = await listed();
    await this.checkEqual(response.ok(), true, 'список подпапки получен');
    const { profiles = [] } = (await response.json()) as { profiles?: ListedProfile[] };
    const source = profiles.find((profile) => profile.name === data.publicSubfolderProfileName);
    this.subfolderProfileId = source?.id;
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
   * Находит id засеянной PUBLIC-подпапки кейса по точному имени (id постоянен).
   */
  findSubfolderId(): void {
    this.caseSubfolderId = findSeededFolderId(data.subfolderName);
  }

  /**
   * Удаляет профили, созданные этим прогоном (копии кейса и draft-источник), по id с их вкладки INFO.
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.sessionReady) return;
    for (const id of [...this.createdProfileIds].reverse())
      await this.deleteOwnProfileById(this.page, id);
    this.createdProfileIds.length = 0;
    this.draftSourceId = undefined;
  }

  /**
   * Создаёт draft-источник кейса в корне DRAFT копированием "AAT-REAL pub 5" без редактора.
   */
  async createDraftSource(): Promise<void> {
    await this.openPublicRoot();
    const sourceId = this.getKnownProfileId(this.publicRootProfileId, data.publicRootProfileName);
    await this.openRowMenu(sourceId);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    this.draftSourceId = await this.createCopy(data.draftSourceName, sourceId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, удаление остатков кейса из DRAFT, поиск подпапки,
   * создание draft-источника и открытие корня Cal ID на вкладке PUBLIC.
   */
  async prepareCopiesDraftRootCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteCaseProfiles();
    this.findSubfolderId();
    await this.createDraftSource();
    await this.openPublicRoot();
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и проверяет строку копии в нём.
   * @param copyId Идентификатор копии.
   * @param copyName Имя копии.
   * @param expectedResult Пункт Expected results.
   */
  async checkCopyInDraftRoot(
    copyId: number,
    copyName: string,
    expectedResult: string,
  ): Promise<void> {
    await this.openDraftRoot(copyId);
    await this.checkDraftRootRow(copyId, copyName, expectedResult);
  }

  /**
   * Проверяет на открытой странице корень Cal ID вкладки DRAFT и строку копии в его таблице.
   * @param copyId Идентификатор копии.
   * @param copyName Имя копии.
   * @param expectedResult Пункт Expected results.
   */
  async checkDraftRootRow(copyId: number, copyName: string, expectedResult: string): Promise<void> {
    await this.checkUrl(this.page, data.routes.draftRootUrl, {}, expectedResult);
    await this.checkText(this.breadcrumbItems.first(), data.draftBreadcrumb, expectedResult);
    await this.checkText(this.breadcrumbLast, formatExactText(data.calId), expectedResult);
    await this.checkText(
      this.getProfileNameLink(copyId),
      formatExactText(copyName),
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900480-001: копии "AAT-REAL pub 5" из корня PUBLIC, "AAT-REAL pub 3" из PUBLIC-подпапки
   * и draft-профиля из корня DRAFT с выключенным "Open in editor" появляются в корне DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCopiesLandInDraftRoot({
    copiesDraftRootPage: page,
    expectedResult,
  }: CopiesDraftRootFixtures): Promise<void> {
    const { expected } = data;
    const publicRootSource = {
      id: page.getKnownProfileId(page.publicRootProfileId, data.publicRootProfileName),
      name: data.publicRootProfileName,
    };
    const draftSource = {
      id: page.getKnownProfileId(page.draftSourceId, data.draftSourceName),
      name: data.draftSourceName,
    };

    // Шаги 1–4 (1.1–4.1): 3dot "AAT-REAL pub 5" → "Copy" → снять чекбокс → "Create".
    const publicRootCopyId = await page.copyProfileWithoutEditor(
      publicRootSource,
      data.publicRootCopyName,
      {
        menu: expected.publicRootMenu,
        copyModal: expected.publicRootCopyModal,
        unchecked: expected.publicRootUnchecked,
        created: expected.publicRootCreated,
      },
    );

    // Шаг 5: "OK"; 5.1: окно закрыто.
    await page.click(page.createdOkButton);
    await page.checkElementCount(page.infoModalContent, 0, expected.publicRootClosed);

    // Шаг 6: корень DRAFT; 6.1: копия "AAT-REAL pub 5" в нём.
    await page.checkCopyInDraftRoot(
      publicRootCopyId,
      data.publicRootCopyName,
      expected.publicRootCopyInDraft,
    );

    // Шаг 7: PUBLIC-подпапка; 7.1: открыта подпапка с "AAT-REAL pub 3".
    await page.openPublicSubfolder();
    const subfolderSource = {
      id: page.getKnownProfileId(page.subfolderProfileId, data.publicSubfolderProfileName),
      name: data.publicSubfolderProfileName,
    };
    await page.checkUrl(
      page.page,
      data.routes.buildPublicSubfolderUrl(page.subfolderId),
      {},
      expected.subfolderOpened,
    );
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.subfolderName),
      expected.subfolderOpened,
    );
    await page.checkText(
      page.getProfileNameLink(subfolderSource.id),
      formatExactText(data.publicSubfolderProfileName),
      expected.subfolderOpened,
    );

    // Шаги 8–11 (8.1–11.1): 3dot "AAT-REAL pub 3" → "Copy" → снять чекбокс → "Create".
    const subfolderCopyId = await page.copyProfileWithoutEditor(
      subfolderSource,
      data.publicSubfolderCopyName,
      {
        menu: expected.subfolderMenu,
        copyModal: expected.subfolderCopyModal,
        unchecked: expected.subfolderUnchecked,
        created: expected.subfolderCreated,
      },
    );

    // Шаг 12: "OK"; 12.1: окно закрыто.
    await page.click(page.createdOkButton);
    await page.checkElementCount(page.infoModalContent, 0, expected.subfolderClosed);

    // Шаг 13: корень DRAFT; 13.1: копия "AAT-REAL pub 3" в нём.
    await page.checkCopyInDraftRoot(
      subfolderCopyId,
      data.publicSubfolderCopyName,
      expected.subfolderCopyInDraft,
    );

    // Шаги 14–17 (14.1–17.1): 3dot draft-источника → "Copy" → снять чекбокс → "Create".
    const draftCopyId = await page.copyProfileWithoutEditor(draftSource, data.draftCopyName, {
      menu: expected.draftMenu,
      copyModal: expected.draftCopyModal,
      unchecked: expected.draftUnchecked,
      created: expected.draftCreated,
    });

    // Шаг 18: "OK"; 18.1: окно закрыто, копия draft-профиля в уже открытом корне DRAFT.
    await page.click(page.createdOkButton);
    await page.checkElementCount(page.infoModalContent, 0, expectedResult);
    // Строка проверяется на той же странице, без перезагрузки: таблица обновляется сама.
    await page.scrollToListRow(page.getProfileNameLink(draftCopyId));
    await page.checkDraftRootRow(draftCopyId, data.draftCopyName, expectedResult);
  }
}
