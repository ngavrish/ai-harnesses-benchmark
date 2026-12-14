import { test, type Locator, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OWN_SHARES_BLOCK as data } from '../testdata/ecuProfileOwnSharesBlock.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileSharedRateChangeInfoPage } from './EcuProfileSharedRateChangeInfoPage.js';
import { formatExactText } from './EcuProfileReplacePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type OwnSharesBlockFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOwnSharesBlockFixtures.js').test>[2]
>[0];

/** Запись Cal ID в шарах техника на странице "SHARED BY ME". */
type CalIdShare = { id: number; type: number };

/** Получатель шары кейса: имя плашки, email и uses из Preconditions. */
type CaseRecipient = { name: string; email: string; uses: number };

/** Состояние uses техника B по рейт-тегу кейса, записанное в Preconditions. */
type TechBUses = { companyId: number; original: number };

/**
 * Вкладка "TECH-TO-TECH SHARING" собственной public-копии "AAT-REAL ECMTCM public" техника A
 * (кейс AA-900358-001): блок "This profile is in N shares" с рейт-тегом, описанием и плашками
 * получателей. Preconditions: копия с рейт-тегом "Rate A" и его описанием, шары технику B
 * (3 uses) и второму получателю (5 uses); Cleanup — "Unshare" → "Stop sharing", исходное
 * описание "Rate A", исходные uses техника B, удаление копии и писем о шаре.
 */
export class EcuProfileOwnSharesBlockPage extends EcuProfileSharedRateChangeInfoPage {
  /** Идентификатор собственной копии кейса. */
  private ownProfileId: number | undefined;
  /** Техник A вошёл: Cleanup имеет смысл. */
  private ownerLoggedIn = false;
  /** Исходное описание рейт-тега кейса; undefined — описание тестом не менялось. */
  private originalDescription: string | null | undefined;
  /** Исходные uses техника B по рейт-тегу кейса; undefined — uses тестом не менялись. */
  private techBUses: TechBUses | undefined;
  /** Получатели кейса в порядке шаров. */
  private recipients: CaseRecipient[] = [];
  /** Время начала теста: письма о шаре ищутся начиная с него. */
  private readonly startedAt = new Date();
  /** Почтовый ящик IMAP, куда приходят письма о шаре получателям. */
  private readonly inbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Находит блок шар вкладки "TECH-TO-TECH SHARING".
   * @returns Локатор блока.
   */
  get sharesBlock(): Locator {
    return this.page.locator('app-ecu-profile-sharing');
  }

  /**
   * Находит заголовок блока "This profile is in N shares:".
   * @returns Локатор заголовка.
   */
  get sharesHeader(): Locator {
    return this.sharesBlock.locator('app-panel-header .title').first();
  }

  /**
   * Находит плашку рейт-тега блока шар.
   * @returns Локатор названия рейт-тега.
   */
  get blockRateTag(): Locator {
    return this.sharesBlock.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит описание рейт-тега блока шар.
   * @returns Локатор текста описания.
   */
  get blockRateDescription(): Locator {
    return this.sharesBlock.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-description .truncated-text-inner',
    );
  }

  /**
   * Находит все плашки техников-получателей блока шар.
   * @returns Локатор плашек.
   */
  get recipientPlates(): Locator {
    return this.sharesBlock.locator('app-list-item.share-row');
  }

  /**
   * Находит плашку техника-получателя по названию компании.
   * @param name Название компании техника.
   * @returns Локатор плашки.
   */
  getRecipientPlate(name: string): Locator {
    return this.recipientPlates.filter({
      has: this.page.locator('.company-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит ссылку "Unshare" плашки техника.
   * @param name Название компании техника.
   * @returns Локатор ссылки.
   */
  getUnshareLink(name: string): Locator {
    return this.getRecipientPlate(name).locator('.unshare-button .g-button-link');
  }

  /**
   * Находит содержимое окна "STOP SHARING ECU PROFILE" (хост app-confirm-modal не имеет размеров).
   * @returns Локатор окна.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку "Stop sharing" окна подтверждения.
   * @returns Локатор кнопки.
   */
  get stopSharingButton(): Locator {
    return this.stopSharingModal
      .locator('app-button')
      .filter({ hasText: formatExactText(data.texts.stopSharing) });
  }

  /**
   * Находит кнопку с иконкой карандаша рейт-тега в открытом дропдауне поля "Rate".
   * @param tag Название рейт-тега.
   * @returns Локатор кнопки.
   */
  getRatePencil(tag: string): Locator {
    return this.openedRatesDropdown
      .locator('.rate-item')
      .filter({ has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }) })
      .locator('app-button-icon.rate-item__button');
  }

  /**
   * Находит содержимое окна "RATE SETTINGS".
   * @returns Локатор окна.
   */
  get rateSettingsModal(): Locator {
    return this.page.locator('app-rate-settings-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит содержимое визарда "NEW SHARE".
   * @returns Локатор визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит активный шаг визарда "NEW SHARE".
   * @returns Локатор шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getShareWizardButton(text: string): Locator {
    return this.shareWizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит строку рейт-тега на экране Cal ID записи техника страницы "SHARED BY ME".
   * @param tag Название рейт-тега.
   * @returns Локатор строки.
   */
  getUsesGroupRow(tag: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }),
    });
  }

  /**
   * Находит поле "Uses to add" окна "Add uses".
   * @returns Локатор поля.
   */
  get usesToAddInput(): Locator {
    return this.page.locator('app-ecu-profile-add-uses-modal input[name="usesToAdd"]');
  }

  /**
   * Возвращает идентификатор собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.ownProfileId === undefined) throw new Error('Копия кейса не создана');
    return this.ownProfileId;
  }

  /**
   * Подписывается на ответ стенда до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param isPath Проверка пути запроса.
   * @returns Ожидание ответа.
   */
  trackResponse(method: string, isPath: (path: string) => boolean): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && isPath(new URL(response.url()).pathname),
      { timeout: data.responseTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Ставит ожидание ответа стенда для шагов базовых классов (копирование, публикация): стенд
   * публикует копию дольше минуты, поэтому ожидание не короче data.responseTimeoutMs.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа по мнению базового класса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  override startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    return super.startSlowResponseWait(
      description,
      predicate,
      Math.max(timeout, data.responseTimeoutMs),
    );
  }

  /**
   * Читает JSON-ответ API стенда в сессии техника A.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  async readApi<T>(path: string): Promise<T> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, data.readBaseUrl()).href, {
        timeout: data.responseTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as T;
    });
  }

  /**
   * Находит компанию техника B в списке "SHARED BY ME" техника A.
   * @returns Идентификатор компании или undefined, если шар технику B нет.
   */
  async findTechBCompanyId(): Promise<number | undefined> {
    const body = await this.readApi<{
      records?: { companyId?: number; companyEmail?: string }[];
    }>(data.api.sharedByMe);
    const email = data.readTechBEmail().toLowerCase();
    return body.records?.find((item) => item.companyEmail?.toLowerCase() === email)?.companyId;
  }

  /**
   * Находит запись Cal ID кейса в шарах техника.
   * @param companyId Компания техника.
   * @returns Запись Cal ID или undefined.
   */
  async findCalIdShare(companyId: number): Promise<CalIdShare | undefined> {
    const body = await this.readApi<{ records?: (CalIdShare & { name: string })[] }>(
      data.api.buildCompanyCalIds(companyId),
    );
    return body.records?.find((item) => item.name === data.calId);
  }

  /**
   * Читает uses техника по рейт-тегу кейса в Cal ID кейса.
   * @param companyId Компания техника.
   * @returns Остаток uses (0, если записи Cal ID нет).
   */
  async readRateUses(companyId: number): Promise<number> {
    const share = await this.findCalIdShare(companyId);
    if (!share) return 0;
    const body = await this.readApi<{
      records?: { rate: { name: string }; usesLeft: number }[];
    }>(data.api.buildCalIdGroups(companyId, share));
    return body.records?.find((item) => item.rate.name === data.rateTag)?.usesLeft ?? 0;
  }

  /**
   * Меняет uses техника по рейт-тегу кейса окном "Add uses" экрана Cal ID страницы "SHARED BY ME"
   * (отрицательное значение убирает uses).
   * @param companyId Компания техника.
   * @param delta Сколько uses добавить.
   */
  async updateRateUses(companyId: number, delta: number): Promise<void> {
    if (delta === 0) return;
    const share = await this.findCalIdShare(companyId);
    if (!share) throw new Error(`Нет записи ${data.calId} в шарах компании ${companyId}`);
    await this.openRoute(data.routes.buildCalIdShare(companyId, share));
    const row = this.getUsesGroupRow(data.rateTag);
    await this.waitForSlowElement(row);
    await this.hover(row);
    await this.click(row.locator('.action-link').filter({ hasText: data.texts.addUses }));
    await this.waitFor(this.usesToAddInput);
    await this.fill(this.usesToAddInput, String(delta));
    const changed = this.trackResponse('POST', (path) => path === data.api.changeUses);
    await this.click(
      this.page
        .locator('app-ecu-profile-add-uses-modal app-button')
        .filter({ hasText: formatExactText(data.texts.submit) }),
    );
    const response = await test.step(`Дождаться изменения uses [delta=${delta}]`, () => changed);
    await this.checkEqual(response.ok(), true, 'изменение uses принято стендом');
    await this.waitFor(this.usesToAddInput, 'detached');
  }

  /**
   * Preconditions: записывает uses техника B по рейт-тегу кейса и обнуляет их, чтобы шара
   * с "Add uses:" 3 дала ровно 3 uses.
   */
  async resetTechBUses(): Promise<void> {
    const companyId = await this.findTechBCompanyId();
    if (companyId === undefined) return;
    const original = await this.readRateUses(companyId);
    this.techBUses = { companyId, original };
    await this.updateRateUses(companyId, -original);
  }

  /** Cleanup: возвращает технику B записанные uses по рейт-тегу кейса. */
  async restoreTechBUses(): Promise<void> {
    if (!this.techBUses) return;
    const { companyId, original } = this.techBUses;
    const current = await this.readRateUses(companyId);
    await this.updateRateUses(companyId, original - current);
    await this.checkEqual(
      await this.readRateUses(companyId),
      original,
      'uses техника B восстановлены',
    );
  }

  /** Открывает вкладку "INFO" копии кейса и дожидается плашки рейт-тега. */
  async openOwnProfileInfo(): Promise<void> {
    await this.openRoute(data.routes.buildInfo(this.caseId));
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Задаёт описание рейт-тега кейса на открытой вкладке "INFO": плашка рейт-тега → карандаш →
   * поле "Description" окна "RATE SETTINGS" → "Save".
   * @param description Описание; пустая строка удаляет описание.
   */
  async saveRateDescription(description: string): Promise<void> {
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    await this.hover(this.getRateToggle(data.rateTag));
    await this.click(this.getRatePencil(data.rateTag));
    const input = this.rateSettingsModal.locator('input[name="description"]');
    await this.waitFor(input);
    await this.fill(input, description);
    const saved = this.trackResponse('PUT', (path) => data.api.rateDescription.test(path));
    await this.click(
      this.rateSettingsModal
        .locator('app-button.save-button')
        .filter({ hasText: formatExactText(data.texts.save) }),
    );
    const response =
      await test.step(`Дождаться сохранения описания [описание=${description}]`, () => saved);
    await this.checkEqual(response.ok(), true, 'описание рейт-тега сохранено стендом');
    await this.waitFor(this.rateSettingsModal, 'detached');
  }

  /**
   * Читает описание рейт-тега кейса через API списка рейт-тегов.
   * @returns Описание или null.
   */
  async readCaseRateDescription(): Promise<string | null> {
    const tag = (await this.readRateTags()).find((item) => item.name === data.rateTag);
    if (!tag) throw new Error(`Нет рейт-тега ${data.rateTag}`);
    return tag.description;
  }

  /**
   * Шарит копию кейса технику со вкладки "INFO": 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" → "Share".
   * @param recipient Получатель и его uses.
   */
  async submitTechnicianShare(recipient: CaseRecipient): Promise<void> {
    await this.openOwnProfileInfo();
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.texts.share));
    const emailInput = this.shareWizard.locator(
      `input[placeholder="${data.texts.emailPlaceholder}"]`,
    );
    await this.waitFor(emailInput);
    const suggested = this.trackResponse('GET', (path) => path === data.api.technicianEmails);
    await this.fill(emailInput, recipient.email, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${data.api.technicianEmails}]`, () =>
      suggested);
    await this.submitWizardStep(data.api.availableCalIds);
    const calId = this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', {
        hasText: formatExactText(data.calId),
      }),
    });
    await this.click(calId);
    await this.waitFor(calId.locator('.wizard-row__checkmark img'));
    await this.submitWizardStep(data.api.availableProfiles);
    const profile = this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${data.profileName}"]`,
    );
    await this.checkClass(profile, /(^|\s)_checked(\s|$)/);
    await this.submitWizardStep(data.api.uses);
    const usesInput = this.shareStep
      .locator('li.state-add-uses-item')
      .filter({
        has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.rateTag) }),
      })
      .locator('input[formcontrolname="usesToAdd"]');
    await this.fill(usesInput, String(recipient.uses));
    const shared = this.trackResponse('POST', (path) => path === data.api.share);
    await this.click(this.getShareWizardButton('Share'));
    const response = await test.step(`Дождаться создания шары [uses=${recipient.uses}]`, () =>
      shared);
    await this.checkEqual(response.ok(), true, 'шара принята стендом');
    await this.waitFor(this.shareWizard, 'detached');
  }

  /**
   * Нажимает "Next" визарда "NEW SHARE" и дожидается ответа, загружающего следующий шаг.
   * @param path Путь запроса следующего шага.
   */
  async submitWizardStep(path: string): Promise<void> {
    const loaded = this.trackResponse(path === data.api.availableCalIds ? 'GET' : 'POST', (p) =>
      p.startsWith(path),
    );
    const next = this.getShareWizardButton(data.texts.next);
    await this.waitFor(next.and(this.page.locator(':not(.disabled)')));
    await this.click(next);
    await test.step(`Дождаться ответа шага визарда [путь=${path}]`, () => loaded);
  }

  /** Открывает вкладку "TECH-TO-TECH SHARING" копии кейса и дожидается блока шар. */
  async openOwnSharingTab(): Promise<void> {
    await this.openRoute(data.routes.buildSharing(this.caseId));
    await this.waitForSlowElement(this.sharesHeader);
  }

  /**
   * Выполняет Preconditions: вход техником A, обнуление uses техника B по "Rate A", собственная
   * public-копия "AAT-REAL ECMTCM public", рейт-тег "Rate A" и описание "AA-900358 description",
   * шары технику B (3) и второму получателю (5); стартовая страница — "TECH-TO-TECH SHARING (2)".
   * @param recipientEmail Email второго получателя, подготовленного в отдельной сессии.
   */
  async prepareOwnSharesBlockCase(recipientEmail: string): Promise<void> {
    await this.logInTechnician('TECH_A');
    this.ownerLoggedIn = true;
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.resetTechBUses();
    this.ownProfileId = await this.createPublicProfile(source.id, data.profileName);
    await this.openOwnProfileInfo();
    await this.applyRateTag(data.rateTag);
    this.originalDescription = await this.readCaseRateDescription();
    await this.openOwnProfileInfo();
    await this.saveRateDescription(data.rateDescription);
    this.recipients = [
      { name: data.techBName, email: data.readTechBEmail(), uses: data.techBUses },
      { name: data.recipientForm.name, email: recipientEmail, uses: data.recipientUses },
    ];
    for (const recipient of this.recipients) await this.submitTechnicianShare(recipient);
    if (!this.techBUses) {
      const companyId = await this.findTechBCompanyId();
      if (companyId !== undefined) this.techBUses = { companyId, original: 0 };
    }
    await this.openOwnSharingTab();
    await this.waitForSlowElement(this.getRecipientPlate(data.recipientForm.name));
  }

  /**
   * Cleanup: "Unshare" → "Stop sharing" для каждой плашки получателя кейса.
   */
  async stopRecipientShares(): Promise<void> {
    if (this.ownProfileId === undefined) return;
    await this.openOwnSharingTab();
    for (const { name } of this.recipients) {
      const plate = this.getRecipientPlate(name);
      if (!(await plate.count())) continue;
      await this.hover(plate);
      await this.click(this.getUnshareLink(name));
      await this.waitFor(this.stopSharingModal);
      const prefix = data.api.buildProfileShares(this.caseId);
      const deleted = this.trackResponse('DELETE', (path) => path === prefix);
      await this.click(this.stopSharingButton);
      const response = await test.step(`Дождаться отмены шары [техник=${name}]`, () => deleted);
      await this.checkEqual(response.ok(), true, 'отмена шары принята стендом');
      await this.waitFor(plate, 'detached');
    }
  }

  /** Cleanup: возвращает рейт-тегу кейса записанное исходное описание. */
  async restoreRateDescription(): Promise<void> {
    if (this.originalDescription === undefined || this.ownProfileId === undefined) return;
    const original = this.originalDescription ?? '';
    if (((await this.readCaseRateDescription()) ?? '') === original) return;
    await this.openOwnProfileInfo();
    await this.saveRateDescription(original);
    await this.checkEqual(
      (await this.readCaseRateDescription()) ?? '',
      original,
      'описание рейт-тега восстановлено',
    );
  }

  /**
   * Cleanup: удаляет копию кейса этого прогона. Если подготовка упала до получения id (например,
   * на публикации), копия ищется по имени с меткой прогона в PUBLIC и DRAFT папки Cal ID.
   */
  async deleteOwnProfile(): Promise<void> {
    if (this.ownProfileId !== undefined) {
      await this.deleteProfileById(this.ownProfileId);
      this.ownProfileId = undefined;
    }
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.openFolder(folder);
      const leftovers = profiles.filter(
        (item) => item.name === data.profileName && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteFolderProfile(folder, leftover.id);
    }
  }

  /**
   * Удаляет профиль кейса через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteFolderProfile(folder: 'public' | 'draft', id: number): Promise<void> {
    if (folder === 'public') return this.deleteProfileById(id);
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.texts.delete);
    const deleted = this.trackResponse('DELETE', (path) => path === data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.texts.delete));
    const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Находит письма о шаре копии кейса получателю.
   * @param email Адрес получателя.
   * @returns Письма, где упомянута копия кейса.
   */
  async findCaseShareMails(email: string): Promise<MailMessage[]> {
    const mails = await this.inbox.findMails({
      recipient: email,
      subject: data.shareMailSubject,
      since: new Date(this.startedAt.getTime() - data.mailLookbackMs),
    });
    return mails.filter((mail) => `${mail.html} ${mail.text}`.includes(data.profileName));
  }

  /** Cleanup: удаляет письма о шаре копии кейса из ящика. */
  async deleteShareMails(): Promise<void> {
    for (const { email } of this.recipients)
      await test.step(`Очистить ящик от писем о шаре [тема=${data.shareMailSubject}]`, async () => {
        // Удаление писем — уборка ящика: сбой IMAP не должен скрывать результат теста.
        try {
          await this.inbox.deleteMails(await this.findCaseShareMails(email));
        } catch (error) {
          test.info().annotations.push({
            type: 'cleanup-warning',
            description: `Письма о шаре не удалены: ${String(error)}`,
          });
        }
      });
  }

  /**
   * Выполняет Cleanup: шары получателей, описание рейт-тега "Rate A", копия кейса (её рейт-тег
   * уходит вместе с ней), uses техника B по "Rate A" и письма о шаре.
   */
  async cleanUpOwnSharesBlockCase(): Promise<void> {
    if (this.page.isClosed() || !this.ownerLoggedIn) return;
    await cleanUpAll([
      () => this.stopRecipientShares(),
      () => this.restoreRateDescription(),
      () => this.deleteOwnProfile(),
      () => this.restoreTechBUses(),
      () => this.deleteShareMails(),
    ]);
  }

  /**
   * Проверяет плашку получателя: название компании, "Y uses left" и ссылку "Add uses".
   * @param recipient Получатель и его uses.
   */
  async checkRecipientPlate(recipient: CaseRecipient): Promise<void> {
    const plate = this.getRecipientPlate(recipient.name);
    await this.checkText(
      plate.locator('.company-name'),
      formatExactText(recipient.name),
      data.expected.plateContent,
    );
    await this.checkText(
      plate.locator('.uses-left'),
      data.buildUsesLeftText(recipient.uses),
      data.expected.plateContent,
    );
    const addUses = plate.locator('.add-uses .g-button-link');
    await this.checkVisibility(addUses, data.expected.plateContent);
    await this.checkText(addUses, formatExactText(data.texts.addUses), data.expected.plateContent);
  }

  /**
   * Сценарий AA-900358-001: блок "This profile is in 2 shares" собственного профиля показывает
   * рейт-тег, его описание и плашки получателей с uses и "Add uses"; наведение на плашку техника B
   * показывает "Unshare".
   * @param fixtures Подготовленная вкладка кейса и текст пункта 2.1.
   */
  static async checkOwnSharesBlock({
    ownSharesBlockPage: page,
    expectedResult,
  }: OwnSharesBlockFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: блок "This profile is in 2 shares".
    // 1.1: заголовок содержит "This profile is in 2 shares", 2 — число получателей профиля.
    await page.checkTextContains(page.sharesHeader, data.headerPattern, expected.header);
    await page.checkTextContains(
      page.sharesHeader,
      `This profile is in ${page.recipients.length} shares`,
      expected.header,
    );
    const headerText =
      await test.step(`Прочитать заголовок блока [локатор=${page.sharesHeader}]`, () =>
        // innerText отдаёт CSS-верхний регистр; textContent — исходный текст заголовка.
        page.sharesHeader.textContent());
    await page.checkEqual(
      Number(data.headerPattern.exec(headerText ?? '')?.[1]),
      await page.recipientPlates.count(),
      'число в заголовке и число плашек получателей',
      expected.header,
    );

    // 1.2: плашка "Rate A", описание "AA-900358 description" и по одной плашке на получателя.
    await page.checkText(page.blockRateTag, formatExactText(data.rateTag), expected.plates);
    await page.checkText(
      page.blockRateDescription,
      formatExactText(data.rateDescription),
      expected.plates,
    );
    await page.checkElementCount(page.recipientPlates, page.recipients.length, expected.plates);
    for (const { name } of page.recipients)
      await page.checkElementCount(page.getRecipientPlate(name), 1, expected.plates);

    // 1.3: название компании, "Y uses left" и "Add uses" на каждой плашке.
    for (const recipient of page.recipients) await page.checkRecipientPlate(recipient);

    // Шаг 2: курсор на плашке техника "AAT-ECU Tech B".
    await page.hover(page.getRecipientPlate(data.techBName));

    // 2.1: на плашке ссылка "Unshare".
    await page.checkVisibility(page.getUnshareLink(data.techBName), expectedResult);
    await page.checkText(
      page.getUnshareLink(data.techBName),
      formatExactText(data.texts.unshare),
      expectedResult,
    );
  }
}
