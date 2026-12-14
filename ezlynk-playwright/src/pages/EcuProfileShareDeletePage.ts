import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_SHARE_DELETE as data } from '../testdata/ecuProfileShareDelete.js';
import { expect } from '../uiFixtures.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.js';
import type { ShareDeleteRecipientTechnician } from './ShareDeleteRecipientTechnician.js';

type ShareDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileShareDeleteFixtures.js').test>[2]
>[0];

/** Ответ списка вкладки "SHARED BY ME". */
type SharedByMeList = { records?: { companyEmail?: string }[] };

/** Ответ списка корневой папки Cal ID: число записей и профили загруженной порции. */
type RootList = { countTotal?: number; profiles?: { id: number; name: string }[] };

/**
 * Вкладка "SHARED BY ME" страницы "Sharing To Techs" техника A (кейс AA-900875-001): "Delete shares"
 * в записи техника B; для Preconditions — шара профиля "AAT-REAL ECMTCM public" технику B
 * через меню 3dot → "Share with technician".
 */
export class EcuProfileShareDeletePage extends EcuProfileShareUsesPage {
  /**
   * Находит отмеченные профили дерева шага "3. SELECT PROFILES".
   * @returns Локатор отмеченных строк профилей.
   */
  get checkedTreeProfiles(): Locator {
    return this.shareStep.locator('li.ecu-profiles-and-folders-tree__row._ecu-profile._checked');
  }

  /**
   * Находит ссылку "Delete shares" в записи техника B.
   * @returns Локатор ссылки.
   */
  get deleteSharesLink(): Locator {
    return this.recipientShareRow.locator('.delete-shares-link');
  }

  /**
   * Находит заголовок окна "DELETE SHARES".
   * @returns Локатор заголовка окна подтверждения.
   */
  get deleteSharesModalTitle(): Locator {
    return this.confirmModal.locator('app-modal-title');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE SHARES".
   * @returns Локатор кнопки.
   */
  get deleteSharesConfirmButton(): Locator {
    return this.confirmModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ });
  }

  /**
   * Находит заголовок информационного окна ("PROFILE CREATED" или "REQUEST NOT COMPLETED").
   * @returns Локатор заголовка окна.
   */
  get infoModalTitle(): Locator {
    return this.infoModalContent.locator('app-modal-title .title');
  }

  /**
   * Находит активный шаг визарда публикации.
   * @returns Локатор шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку подвала активного шага визарда публикации по тексту.
   * @param text Текст кнопки: Next или Publish.
   * @returns Локатор кнопки.
   */
  findPublishButton(text: string): Locator {
    return this.publishStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`, 'i') });
  }

  /**
   * Подключает ожидание ответа стенда с собственным тайм-аутом для долгих операций.
   * @param method HTTP-метод запроса.
   * @param isPath Проверка пути запроса.
   * @param timeout Тайм-аут ожидания ответа.
   * @returns Ожидание ответа.
   */
  trackSlowResponse(
    method: string,
    isPath: (path: string) => boolean,
    timeout: number = data.operationTimeoutMs,
  ): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && isPath(new URL(response.url()).pathname),
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Ищет профиль по имени в корневой папке Cal ID на вкладке PUBLIC или DRAFT техника A.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param name Имя профиля.
   * @returns Идентификатор профиля или undefined, если его нет.
   */
  async findRootProfileId(kind: 'public' | 'draft', name: string): Promise<number | undefined> {
    const { countTotal = 0, profiles = [] } = (await this.openFolder(kind)) as RootList;
    const listed = profiles.find((profile) => profile.name === name)?.id;
    if (listed !== undefined || profiles.length >= countTotal) return listed;
    // Страница подгружает корень порциями по 15 записей: остальные профили читаются тем же API целиком.
    const url = new URL(data.api.buildList(kind), data.readEnv('WEB_BASE_URL'));
    for (const [key, value] of Object.entries({ ...data.listQuery, skip: 0, take: countTotal }))
      url.searchParams.set(key, String(value));
    const response = await test.step(`Прочитать весь список папки [путь=${url.pathname}]`, () =>
      this.page.request.get(url.href, { timeout: data.operationTimeoutMs }));
    await this.checkEqual(response.ok(), true, `успешный ответ списка папки ${url.pathname}`);
    const body = (await response.json()) as RootList;
    return (body.profiles ?? []).find((profile) => profile.name === name)?.id;
  }

  /**
   * Копирует шаблон "AAT-REAL ECMTCM 1" под именем расшариваемого профиля: меню 3dot → "Copy" →
   * "Create". Копия попадает в DRAFT; долгий ответ стенд показывает окном "REQUEST NOT COMPLETED",
   * но копия создаётся, поэтому она ищется в списке DRAFT.
   * @returns Идентификатор draft-копии.
   */
  async copySharedProfileTemplate(): Promise<number> {
    const { name, templateName } = data.sharedProfile;
    await this.openFolder('public');
    const row = this.getProfileRow(templateName);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    // Окно Copy само подставляет имя ответом CopyName; имя вводится только после него.
    const named = this.trackSlowResponse('PUT', (path) => path === data.api.copyName);
    await this.click(this.getMenuItem(data.menu.copy));
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    await test.step(`Дождаться окна результата копирования [профиль=${name}]`, () =>
      this.infoModalTitle.first().waitFor({ timeout: data.copyTimeoutMs }));
    await this.click(this.getModalButton('app-info-modal', 'OK').first());
    await this.waitFor(this.infoModalContent.first(), 'detached');
    let id: number | undefined;
    await test.step(`Дождаться копии на вкладке DRAFT [профиль=${name}]`, () =>
      expect(async () => {
        id = await this.findRootProfileId('draft', name);
        expect(id, `копия "${name}" на вкладке DRAFT`).toBeDefined();
      }).toPass({ timeout: data.copyTimeoutMs, intervals: data.copyPollIntervalsMs }));
    if (id === undefined) throw new Error(`Копия "${name}" не найдена на вкладке DRAFT`);
    return id;
  }

  /**
   * Публикует draft-профиль в корень Cal ID: меню 3dot → "Publish" → "Next" → "Publish";
   * после публикации стенд сам открывает вкладку "INFO" public-профиля.
   * @param id Идентификатор draft-профиля.
   */
  async publishDraftProfile(id: number): Promise<void> {
    await this.openRoute(data.routes.buildInfo('draft', id));
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.publish));
    await this.click(this.findPublishButton('Next'));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.publishConfirmStepTitle,
    );
    const suffix = `/${id}${data.api.publishSuffix}`;
    const published = this.trackSlowResponse('POST', (path) => path.endsWith(suffix));
    await this.click(this.findPublishButton('Publish'));
    const response = await test.step(`Дождаться публикации профиля [путь=${suffix}]`, () =>
      published);
    await this.checkEqual(response.ok(), true, 'успешный ответ публикации профиля');
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.buildInfo('public', id)}(?:[?#].*)?$`),
    );
  }

  /**
   * Preconditions: находит в корне Cal ID профиль "AAT-REAL ECMTCM public"; если его на стенде нет,
   * создаёт его копией шаблона и публикацией (draft с этим именем, оставшийся от прервавшейся
   * подготовки, только публикуется).
   * @returns Идентификатор public-профиля.
   */
  async ensureSharedProfile(): Promise<number> {
    const { name } = data.sharedProfile;
    const existing = await this.findRootProfileId('public', name);
    if (existing !== undefined) return existing;
    const draftId =
      (await this.findRootProfileId('draft', name)) ?? (await this.copySharedProfileTemplate());
    await this.publishDraftProfile(draftId);
    return draftId;
  }

  /**
   * Preconditions: техник A расшаривает технику B профиль "AAT-REAL ECMTCM public" (Cal ID
   * F_SUPERDUTY_1112_67LCA) через меню 3dot → "Share with technician" с "Add uses:" 2.
   */
  async submitCaseShare(): Promise<void> {
    await this.openProfileInfo(await this.ensureSharedProfile());
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.waitFor(this.getCalIdItem(data.calId).locator('.wizard-row__checkmark img'));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    await this.checkClass(this.getTreeProfile(data.sharedProfile.name), /(^|\s)_checked(\s|$)/);
    await this.checkElementCount(this.checkedTreeProfiles, 1);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fill(this.getAddUsesInput(data.rateTag), String(data.uses));
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Открывает вкладку "SHARED BY ME" и читает ответ списка шар.
   * @returns Ответ списка шар.
   */
  async readSharedByMe(): Promise<SharedByMeList> {
    const listed = this.startApiWait('GET', shareData.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    const body =
      await test.step(`Дождаться списка шар [путь=${shareData.api.sharedByMe}]`, async () =>
        (await (await listed).json()) as SharedByMeList);
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    return body;
  }

  /**
   * Проверяет по ответу списка "SHARED BY ME", есть ли запись техника B.
   * @returns Признак записи техника B в списке.
   */
  async readRecipientListed(): Promise<boolean> {
    const body = await this.readSharedByMe();
    const email = this.recipientEmail.toLowerCase();
    return (body.records ?? []).some((item) => item.companyEmail?.toLowerCase() === email);
  }

  /**
   * Preconditions кейса: шар техника A для техника B нет, техник A расшаривает профиль, техник B
   * создаёт public- и draft-копии; стартовая страница техника A — вкладка "SHARED BY ME".
   * @param recipient Подготовленный техник B в отдельной сессии браузера.
   */
  async prepareShareDeleteCase(recipient: ShareDeleteRecipientTechnician): Promise<void> {
    await this.prepareSharedByMe(recipient.email);
    await this.submitCaseShare();
    await recipient.prepareCaseCopies();
    await this.readSharedByMe();
    await this.waitFor(this.deleteSharesLink);
  }

  /**
   * Шаги 1–3 кейса AA-900875-001: "Delete shares" в записи техника B, "Delete" в окне
   * "DELETE SHARES" и поиск профилей и копий в корневой папке Cal ID техника B.
   * @param fixtures Фикстуры кейса: вкладка "SHARED BY ME" техника A и сессия техника B.
   */
  static async checkSharesDeleted({
    shareDeletePage: page,
    shareDeleteRecipient: recipient,
    expectedResult,
  }: ShareDeleteFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Delete shares" в записи техника B.
    await page.hover(page.recipientShareRow);
    await page.click(page.deleteSharesLink);
    await page.checkText(page.deleteSharesModalTitle, data.deleteSharesModalTitle, expected.modal);

    // Шаг 2: "Delete" в окне "DELETE SHARES".
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(shareData.api.sharingPrefix) &&
        response.ok(),
    );
    await page.click(page.deleteSharesConfirmButton);
    await deleted;
    await page.checkElementCount(page.confirmModal, 0, expected.deleted);
    await page.checkElementCount(page.recipientShareRow, 0, expected.deleted);
    await page.checkEqual(
      await page.readRecipientListed(),
      false,
      'запись техника B в списке SHARED BY ME после перезагрузки',
      expected.deleted,
    );

    // Шаг 3: корневая папка Cal ID F_SUPERDUTY_1112_67LCA в сессии техника B.
    const publicRoot = await recipient.openCaseRoot('public');
    for (const name of [data.sharedProfile.name, ...Object.values(data.copyNames)])
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(publicRoot),
      [],
      'расшаренный профиль и копии на вкладке PUBLIC техника B',
      expected.revoked,
    );
    const draftRoot = await recipient.openCaseRoot('draft');
    await recipient.checkElementCount(
      recipient.getProfileRow(data.copyNames.draft),
      0,
      expected.revoked,
    );
    await recipient.checkDeepEqual(
      recipient.findCaseProfiles(draftRoot),
      [],
      'копии расшаренного профиля на вкладке DRAFT техника B',
      expectedResult,
    );
  }
}
