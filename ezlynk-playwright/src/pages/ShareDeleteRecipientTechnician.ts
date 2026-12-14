import { test, type Locator, type Page, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_SHARE_DELETE as data } from '../testdata/ecuProfileShareDelete.js';
import { expect } from '../uiFixtures.js';
import { ShareRecipientTechnician } from './ShareRecipientTechnician.js';

type FolderKind = 'public' | 'draft';

/** Страница "не найдено", на которую стенд иногда уводит после создания копии. */
const NOT_FOUND_ROUTE = /\/wp\/notFound(?:[?#]|$)/;
/** Пути корневой папки Cal ID кейса: страницы PUBLIC/DRAFT, вкладка "INFO" профиля и API списка. */
export type CasePaths = {
  buildRoot: (kind: FolderKind) => string;
  buildInfo: (kind: FolderKind, id: number) => string;
  buildList: (kind: FolderKind) => string;
};

/** Имена расшаренного профиля и копий техника B; paths — пути Cal ID кейса (по умолчанию AA-900875). */
export type CaseNames = {
  sharedProfile: { name: string };
  copyNames: { public: string; draft: string };
  paths?: CasePaths;
};

/** Ответ списка корневой папки Cal ID: профили папки. */
type RootList = { profiles?: { id: number; name: string }[] };

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник B кейса AA-900875-001 в отдельной сессии браузера: подтверждённый логин с аккаунтом
 * техника "AA-900875 tech B", копии расшаренного ему профиля и корневая папка Cal ID F_SUPERDUTY_1112_67LCA.
 */
export class ShareDeleteRecipientTechnician extends ShareRecipientTechnician {
  /**
   * Связывает техника B с его страницей и именами профиля и копий кейса.
   * @param page Браузерная страница отдельного контекста браузера.
   * @param caseNames Имя расшаренного профиля и имена копий кейса, по умолчанию AA-900875-001.
   */
  constructor(
    page: Page,
    protected readonly caseNames: CaseNames = data,
  ) {
    super(page);
  }

  /**
   * Построитель адресов техника B по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника B из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Находит видимую ссылку Customers: в портале нового техника первой в DOM идёт скрытая ссылка
   * старой боковой панели, поэтому первая ссылка из всех может так и не стать видимой.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN, если вход привёл на выбор портала, и дожидается
   * портала техника B. После входа стенд открывает портал через "/" и последний маршрут дольше
   * обычного тайм-аута ожидания элемента, поэтому портал ждётся с тайм-аутом долгих операций.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала техника B [ссылка=${this.customersLink}]`, () =>
      this.customersLink.waitFor({ timeout: data.operationTimeoutMs }));
  }

  /**
   * Возвращает пути корневой папки Cal ID кейса: из данных кейса или Cal ID AA-900875.
   * @returns Пути страниц и API списка.
   */
  get casePaths(): CasePaths {
    return (
      this.caseNames.paths ?? {
        buildRoot: data.routes.buildRoot,
        buildInfo: data.routes.buildInfo,
        buildList: data.api.buildList,
      }
    );
  }

  /**
   * Находит пункт открытого меню 3dot по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: buildExactText(text) });
  }

  /**
   * Находит кнопку 3dot в строке профиля таблицы.
   * @param name Имя профиля.
   * @returns Локатор кнопки контекстного меню строки.
   */
  getRowMenuButton(name: string): Locator {
    return this.getProfileRow(name).locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит окно "Create a copy" профиля.
   * @returns Локатор компонента окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator('app-copy-ecu-profile-modal');
  }

  /**
   * Находит поле имени копии в окне "Create a copy".
   * @returns Локатор поля имени.
   */
  get copyNameInput(): Locator {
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
   * Находит значок отметки чекбокса "Open in editor".
   * @returns Локатор значка; класс checked означает установленный чекбокс.
   */
  get openInEditorIcon(): Locator {
    return this.openInEditorCheckbox.locator('.icon');
  }

  /**
   * Находит кнопку "Create" окна "Create a copy".
   * @returns Локатор кнопки.
   */
  get copyCreateButton(): Locator {
    return this.copyModal.locator('app-button').filter({ hasText: /^\s*Create\s*$/ });
  }

  /**
   * Находит заголовок информационного окна ("PROFILE CREATED" или "REQUEST NOT COMPLETED").
   * @returns Локатор заголовка; хост app-info-modal стенд считает скрытым.
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит кнопку "OK" информационного окна.
   * @returns Локатор кнопки.
   */
  get infoModalOkButton(): Locator {
    return this.page
      .locator('app-info-modal .app-modal__content app-button')
      .filter({ hasText: /^\s*OK\s*$/i });
  }

  /**
   * Находит кнопку 3dot на странице ECU-профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит последний элемент хлебных крошек страницы профиля.
   * @returns Локатор имени открытого профиля.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит активный шаг визарда публикации.
   * @returns Локатор шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку подвала активного шага визарда по тексту.
   * @param text Текст кнопки: Next или Publish.
   * @returns Локатор кнопки.
   */
  findWizardButton(text: string): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`, 'i') });
  }

  /**
   * Находит содержимое окна "DELETE 1 ITEM".
   * @returns Локатор содержимого окна удаления профиля.
   */
  get deleteItemModal(): Locator {
    return this.page.locator('app-delete-ecu-item-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит видимые спиннеры загрузки списка.
   * @returns Локатор спиннеров.
   */
  get listSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible');
  }

  /**
   * Подключает ожидание ответа стенда с собственным тайм-аутом для долгих операций.
   * @param predicate Условие нужного ответа.
   * @returns Ожидание ответа.
   */
  trackResponse(predicate: (response: Response) => boolean): Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout: data.operationTimeoutMs });
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC или DRAFT и читает ответ её списка.
   * Пустая папка допустима: строки таблицы не ожидаются.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Профили корневой папки Cal ID техника B.
   */
  async openCaseRoot(kind: FolderKind): Promise<RootList> {
    const path = this.casePaths.buildList(kind);
    const listed = this.trackResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === path &&
        !url.searchParams.has('folderId') &&
        response.ok()
      );
    });
    await this.openRoute(this.casePaths.buildRoot(kind));
    const body = await test.step(`Дождаться списка папки [путь=${path}]`, async () =>
      (await (await listed).json()) as RootList);
    await this.waitFor(this.listSpinner.first(), 'detached');
    return body;
  }

  /**
   * Удаляет профиль из открытой корневой папки Cal ID: меню 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param name Имя профиля.
   */
  async deleteProfileWithMenu(name: string): Promise<void> {
    await this.hover(this.getProfileRow(name));
    await this.click(this.getRowMenuButton(name));
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(
      this.deleteItemModal.locator('app-modal-title'),
      data.deleteItemModalTitle,
    );
    const deleted = this.trackResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteProfile,
    );
    await this.click(
      this.deleteItemModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }),
    );
    const response = await test.step(`Дождаться удаления профиля [профиль=${name}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'успешный ответ удаления профиля');
    await this.waitFor(this.deleteItemModal, 'detached');
  }

  /**
   * Удаляет копии кейса этого варианта, оставшиеся от прервавшегося прогона.
   */
  async deleteLeftoverCopies(): Promise<void> {
    const names = Object.values(this.caseNames.copyNames);
    for (const kind of ['draft', 'public'] as const) {
      let body = await this.openCaseRoot(kind);
      let left = (body.profiles ?? []).find((profile) => names.includes(profile.name));
      while (left) {
        await this.deleteProfileWithMenu(left.name);
        body = await this.openCaseRoot(kind);
        left = (body.profiles ?? []).find((profile) => names.includes(profile.name));
      }
    }
  }

  /**
   * Дожидается копии в корневой папке Cal ID на вкладке PUBLIC или DRAFT.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  async waitForCopy(kind: FolderKind, name: string): Promise<number> {
    let id: number | undefined;
    await test.step(`Дождаться копии на вкладке [вкладка=${kind}, профиль=${name}]`, () =>
      expect(async () => {
        const body = await this.openCaseRoot(kind);
        id = (body.profiles ?? []).find((profile) => profile.name === name)?.id;
        expect(id, `копия "${name}" на вкладке ${kind}`).toBeDefined();
      }).toPass({ timeout: data.copyTimeoutMs, intervals: data.copyPollIntervalsMs }));
    if (id === undefined) throw new Error(`Копия "${name}" не найдена на вкладке ${kind}`);
    return id;
  }

  /**
   * Создаёт копию расшаренного профиля: меню 3dot строки → "Copy" → имя копии → "Create".
   * Стенд сохраняет копию на вкладке DRAFT; долгий ответ копирования стенд показывает окном
   * "REQUEST NOT COMPLETED", но копия всё равно создаётся, поэтому она ищется в списке DRAFT.
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  async copySharedProfile(name: string): Promise<number> {
    await this.openCaseRoot('public');
    const sharedName = this.caseNames.sharedProfile.name;
    await this.hover(this.getProfileRow(sharedName));
    await this.click(this.getRowMenuButton(sharedName));
    // Окно копирования само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.copyName,
    );
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkAttribute(this.openInEditorIcon, 'class', /^\s*icon\s*$/);
    await this.click(this.copyCreateButton);
    // После "Create" стенд показывает окно результата, но иногда сразу уводит на /wp/notFound
    // (копия при этом создана): в обоих случаях копия ищется в списке DRAFT.
    const resultShown =
      await test.step(`Дождаться окна результата копирования [профиль=${name}]`, async () => {
        await expect(async () => {
          const shown = await this.infoModalTitle.first().isVisible();
          expect(
            shown || NOT_FOUND_ROUTE.test(this.page.url()),
            'окно результата копирования',
          ).toBe(true);
        }).toPass({ timeout: data.copyTimeoutMs });
        return this.infoModalTitle.first().isVisible();
      });
    if (resultShown) {
      await this.click(this.infoModalOkButton.first());
      await this.waitFor(this.infoModalTitle.first(), 'detached');
    }
    return this.waitForCopy('draft', name);
  }

  /**
   * Публикует draft-копию в корень Cal ID со страницы профиля: меню 3dot → "Publish" → "Next" →
   * "Publish". После публикации стенд сам открывает вкладку "INFO" public-профиля.
   * @param id Идентификатор draft-копии.
   * @param name Имя копии.
   * @param attempt Номер попытки публикации, начиная с 1.
   */
  async publishDraftCopy(id: number, name: string, attempt = 1): Promise<void> {
    await this.openRoute(this.casePaths.buildInfo('draft', id));
    await this.checkText(this.breadcrumbLast, buildExactText(name));
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.publish));
    await this.click(this.findWizardButton('Next'));
    await this.checkText(
      this.wizardStep.locator('app-modal-title .title'),
      data.publishConfirmStepTitle,
    );
    const path = `/api/ECUProfile/${id}${data.api.publishSuffix}`;
    /**
     * Проверяет, что запрос — публикация этой копии.
     * @param request Запрос стенда.
     * @returns Признак запроса POST /api/ECUProfile/<id>/Publish.
     */
    const isPublish = (request: Request): boolean =>
      request.method() === 'POST' && new URL(request.url()).pathname === path;
    const published = this.page.waitForResponse((response) => isPublish(response.request()), {
      timeout: data.copyTimeoutMs,
    });
    published.catch(() => undefined);
    const sent = this.page.waitForRequest(isPublish, { timeout: data.publishRequestWaitMs }).then(
      () => true,
      () => false,
    );
    await this.click(this.findWizardButton('Publish'));
    // Стенд иногда теряет нажатие "Publish": если запрос не ушёл, кнопка нажимается ещё раз.
    if (!(await test.step(`Дождаться запроса публикации [путь=${path}]`, () => sent)))
      await this.click(this.findWizardButton('Publish'));
    const finished = await test.step(`Дождаться публикации копии [профиль=${name}]`, () =>
      Promise.race([
        published.then(
          (response) => response.ok(),
          () => false,
        ),
        this.infoModalTitle
          .first()
          .waitFor({ timeout: data.copyTimeoutMs })
          .then(
            () => false,
            () => false,
          ),
      ]));
    if (!finished) {
      // Стенд ответил ошибкой или "REQUEST NOT COMPLETED", но публикация может завершиться позже,
      // как и копирование: копия ищется на вкладке PUBLIC. Если стенд публикацию потерял и копия
      // осталась на вкладке DRAFT, публикация повторяется.
      const appeared = await this.waitForCopy('public', name).then(
        () => true,
        () => false,
      );
      if (appeared) return;
      if (attempt >= data.publishAttempts)
        throw new Error(`Копия "${name}" не опубликована за ${attempt} попытки`);
      const draftId = await this.waitForCopy('draft', name);
      await this.publishDraftCopy(draftId, name, attempt + 1);
      return;
    }
    await this.checkUrl(
      this.page,
      new RegExp(`${this.casePaths.buildInfo('public', id)}(?:[?#].*)?$`),
    );
  }

  /**
   * Preconditions техника B: public- и draft-копии расшаренного профиля кейса
   * (для AA-900875-001 — "AA-900875 public copy" и "AA-900875 draft copy" профиля "AAT-REAL ECMTCM public").
   */
  async prepareCaseCopies(): Promise<void> {
    const { sharedProfile, copyNames } = this.caseNames;
    await this.deleteLeftoverCopies();
    const publicCopyId = await this.copySharedProfile(copyNames.public);
    await this.publishDraftCopy(publicCopyId, copyNames.public);
    await this.copySharedProfile(copyNames.draft);
    const publicRoot = await this.openCaseRoot('public');
    await this.checkDeepEqual(
      this.findCaseProfiles(publicRoot),
      [sharedProfile.name, copyNames.public].sort(),
      'профили кейса на вкладке PUBLIC техника B до удаления шар',
    );
  }

  /**
   * Cleanup техника B: копии кейса, оставшиеся после падения (после удаления шар их уже нет).
   */
  async cleanUpCopies(): Promise<void> {
    if (!this.email) return;
    await this.deleteLeftoverCopies();
  }

  /**
   * Отбирает из списка папки профили кейса: расшаренный профиль и обе копии.
   * @param body Ответ списка корневой папки Cal ID.
   * @returns Отсортированные имена найденных профилей кейса.
   */
  findCaseProfiles(body: RootList): string[] {
    const { sharedProfile, copyNames } = this.caseNames;
    const names: string[] = [sharedProfile.name, ...Object.values(copyNames)];
    return (body.profiles ?? [])
      .map((profile) => profile.name)
      .filter((name) => names.includes(name))
      .sort();
  }
}
