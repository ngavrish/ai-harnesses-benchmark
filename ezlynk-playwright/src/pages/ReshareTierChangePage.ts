import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { RESHARE_TIER_CHANGE as data } from '../testdata/reshareTierChange.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w4.js';
import { waitForStableTree } from './ReshareTierRecipientTechnician.js';

type ReshareTierFixtures = Parameters<
  Parameters<typeof import('../testdata/reshareTierChangeFixtures.js').test>[2]
>[0];

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Класс кнопки app-button в активном состоянии. */
const ENABLED_CLASS = /^(?!.*(^|\s)disabled(\s|$)).*$/;

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpText(text)}\\s*$`);
}

/**
 * Вкладка "INFO" профиля "AAT-REAL ECMTCM public" техника A и визард "NEW SHARE" для повторной
 * шары технику B со сменой тира; Preconditions и Cleanup — шара с нужным тиром и "Add uses:" 0.
 */
export class ReshareTierChangePage extends EcuProfileNewSharePage {
  /** Тир профиля у техника B, отмеченный галочкой до Preconditions; его возвращает Cleanup. */
  originalTier: string | undefined;

  /** Идентификатор профиля "AAT-REAL ECMTCM public", найденный по имени. */
  caseProfileId: number | undefined;

  /**
   * Находит строку исходного профиля в дереве шага "3. SELECT PROFILES".
   * @returns Локатор строки профиля.
   */
  get profileTreeRow(): Locator {
    return this.getTreeProfile(data.profileName);
  }

  /**
   * Находит контрол тира исходного профиля.
   * @returns Локатор контрола тира.
   */
  get tierControl(): Locator {
    return this.getTierControl(data.profileName);
  }

  /**
   * Находит видимые пункты открытого дропдауна тира исходного профиля.
   * @returns Локатор пунктов дропдауна.
   */
  get tierOptions(): Locator {
    return this.getTierOptions(data.profileName);
  }

  /**
   * Находит текущее значение контрола тира исходного профиля.
   * @returns Локатор отображаемого тира.
   */
  get tierMatch(): Locator {
    return this.tierControl.locator('app-dropdown-match .content');
  }

  /**
   * Находит иконки галочки в пунктах открытого дропдауна тира.
   * @returns Локатор иконок галочки.
   */
  get tierCheckmarks(): Locator {
    return this.tierOptions.locator('.icon-column img');
  }

  /**
   * Находит название тира, отмеченного галочкой в открытом дропдауне.
   * @returns Локатор названия отмеченного тира.
   */
  get checkedTierName(): Locator {
    return this.tierOptions
      .filter({ has: this.page.locator('.icon-column img') })
      .locator('.text-column');
  }

  /**
   * Находит значение "Uses left:" шага "4. ADD USES" (один выбранный профиль — одна строка).
   * @returns Локатор значения.
   */
  get stepUsesLeft(): Locator {
    return this.shareStep
      .locator(
        'li.state-add-uses-item .state-add-uses-item__uses-left .state-add-uses-item__uses-count',
      )
      .first();
  }

  /**
   * Находит поле "Add uses:" шага "4. ADD USES".
   * @returns Локатор поля ввода.
   */
  get usesInput(): Locator {
    return this.shareStep
      .locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]')
      .first();
  }

  /**
   * Находит пункт открытого дропдауна тира по названию.
   * @param tier Название тира.
   * @returns Локатор пункта дропдауна.
   */
  getTierOption(tier: string): Locator {
    return this.tierOptions.filter({
      has: this.page.locator('.text-column', { hasText: buildExactText(tier) }),
    });
  }

  /**
   * Читает значение "Uses left:" шага "4. ADD USES".
   * @returns Текст значения.
   */
  async readStepUsesLeft(): Promise<string> {
    const locator = this.stepUsesLeft;
    return test.step(`Прочитать значение Uses left шага визарда [локатор=${locator}]`, async () =>
      (await locator.innerText()).trim());
  }

  /**
   * Открывает дропдаун тира исходного профиля и дожидается его пунктов (они рендерятся асинхронно).
   */
  async openTierDropdown(): Promise<void> {
    await this.scrollToRow(this.tierControl);
    await this.click(this.tierControl);
    await this.waitFor(this.tierOptions.first());
  }

  /**
   * Читает название тира, отмеченного галочкой в открытом дропдауне.
   * @returns Название тира.
   */
  async readCheckedTier(): Promise<string> {
    const locator = this.checkedTierName.first();
    return test.step(`Прочитать отмеченный тир [профиль=${data.profileName}]`, async () =>
      (await locator.innerText()).trim());
  }

  /**
   * Открывает дропдаун тира, запоминает отмеченный тир и выбирает нужный.
   * @param tier Выбираемый тир.
   * @returns Тир, отмеченный галочкой до выбора.
   */
  async selectShareTier(tier: string): Promise<string> {
    await this.openTierDropdown();
    const current = await this.readCheckedTier();
    this.originalTier ??= current;
    // Клик по уже отмеченному тиру снимает выбор, и шара уходит без тира (= "Full access").
    if (current === tier) await this.click(this.tierControl);
    else await this.click(this.getTierOption(tier));
    await this.checkText(this.tierMatch, buildExactText(tier));
    return current;
  }

  /**
   * Шарит профиль технику B через вкладку "INFO" → 3dot → "Share with technician" с выбранным тиром
   * и "Add uses:" 0 (Preconditions и Cleanup).
   * @param tier Тир профиля для техника B.
   */
  async submitShareWithTier(tier: string): Promise<void> {
    const id = await this.resolveFolderProfileId();
    await this.openProfileInfo(id);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    const calId = this.getCalIdItem(data.calId);
    await this.waitFor(calId);
    // Cal ID профиля выбран заранее; клик нужен, только если галочки нет.
    if (!(await calId.locator('.wizard-row__checkmark img:visible').count()))
      await this.click(calId);
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const row = this.profileTreeRow;
    await this.scrollToRow(row);
    if (!CHECKED_CLASS.test((await this.getAttribute(row, 'class')) ?? ''))
      await this.click(this.getTreeCheckbox(row));
    await this.checkClass(row, CHECKED_CLASS);
    await this.selectShareTier(tier);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fill(this.usesInput, String(data.addUses));
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Preconditions на стороне техника A: вход, поиск профиля по имени и шара технику B с "Basic access"
   * с записью отмеченного до этого тира.
   * @param recipientEmail Адрес своего техника B кейса.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM public".
   */
  async prepareBasicShare(recipientEmail: string): Promise<number> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    this.caseProfileId = await this.resolveFolderProfileId();
    await this.submitShareWithTier(data.basicTier);
    return this.caseProfileId;
  }

  /**
   * Открывает ECU Editor профиля техника A в новой вкладке и читает идентификаторы всех пунктов дерева.
   * @param id Идентификатор профиля.
   * @returns Отсортированные id вида main_menu_<id>_title.
   */
  async readOwnerTreeIds(id: number): Promise<string[]> {
    const path = data.routes.buildEditor(id);
    const editor = await this.page.context().newPage();
    try {
      await test.step(`Открыть ECU Editor владельца [путь=${path}]`, () =>
        editor.goto(new URL(path, data.readEnv('WEB_BASE_URL')).href, {
          timeout: data.pageLoadTimeoutMs,
        }));
      const titles = editor.locator('[id^="main_menu_"][id$="_title"]');
      await test.step(`Дождаться дерева мап ECU Editor владельца [путь=${path}]`, () =>
        titles.first().waitFor({ state: 'attached', timeout: data.pageLoadTimeoutMs }));
      await waitForStableTree(editor, 0);
      return await test.step(`Прочитать пункты дерева ECU Editor владельца [путь=${path}]`, async () =>
        (await titles.evaluateAll((elements) => elements.map((element) => element.id))).sort());
    } finally {
      await editor.close();
    }
  }

  /**
   * Сценарий AA-900490-001: у техника B с "Basic access" плейсхолдер вместо мап; техник A повторно
   * шарит профиль с "Full access" и "Add uses:" 0; у техника B не меняются uses и количество профилей,
   * а в ECU Editor отображаются все мапы профиля.
   * @param fixtures Сессия техника A после Preconditions, сессия техника B и текст пункта 12.1.
   */
  static async checkReshareChangesTier({
    reshareTierPage: page,
    reshareTierRecipient: recipient,
    expectedResult,
  }: ReshareTierFixtures): Promise<void> {
    const { expected } = data;
    const id = page.caseProfileId ?? (await page.resolveFolderProfileId());

    // Шаг 1: техник B открывает профиль в ECU Editor.
    await recipient.openProfileInEditor();
    await recipient.waitForPlaceholder();
    await recipient.checkText(
      recipient.editorPlaceholder,
      buildExactText(data.placeholderText),
      expected.placeholder,
    );
    await recipient.checkElementCount(recipient.editorTreeTitles, 0, expected.placeholder);
    await recipient.closeEditor();

    // Шаг 2: техник A открывает вкладку "INFO" профиля.
    await page.openProfileInfo(id);
    await page.checkUrl(
      page.page,
      new RegExp(`${formatRegExpText(shareData.routes.buildInfo(id))}$`),
      {},
      expected.info,
    );
    await page.checkText(page.activeProfileTab, /^\s*INFO\s*$/i, expected.info);
    await page.checkTitle(
      page.page,
      new RegExp(formatRegExpText(data.profileName)),
      'заголовок вкладки INFO',
      expected.info,
    );

    // Шаг 3: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getMenuItem(shareData.menu.share), expected.menu);

    // Шаг 4: "Share with technician".
    await page.click(page.getMenuItem(shareData.menu.share));
    await page.checkText(page.wizardTitle, buildExactText(shareData.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.technician),
      expected.wizard,
    );

    // Шаг 5: Email техника B.
    await page.fillTechnicianEmail(page.recipientEmail);
    await page.checkValue(page.technicianEmailInput, page.recipientEmail, expected.email);
    await page.checkClass(page.nextButton, ENABLED_CLASS, expected.email);

    // Шаг 6: "Next".
    await page.submitNextStep('GET', shareData.api.availableCalIds);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.calId),
      expected.calIdStep,
    );

    // Шаг 7: "Next" при выбранном Cal ID F_SUPERDUTY_1112_67LCA.
    await page.checkVisibility(page.getCalIdItem(data.calId).locator('.wizard-row__checkmark img'));
    await page.submitNextStep('POST', shareData.api.availableProfiles);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.profiles),
      expected.profilesStep,
    );
    await page.checkVisibility(page.profileTreeRow, expected.profilesStep);
    await page.checkClass(page.profileTreeRow, CHECKED_CLASS, expected.profilesStep);

    // Шаг 8: контрол тира профиля.
    await page.openTierDropdown();
    for (const tier of [data.basicTier, data.fullTier])
      await page.checkElementCount(page.getTierOption(tier), 1, expected.tierOptions);
    await page.checkElementCount(page.tierCheckmarks, 1, expected.tierOptions);
    await page.checkVisibility(
      page.getTierOption(data.basicTier).locator('.icon-column img'),
      expected.tierOptions,
    );

    // Шаг 9: "Full access".
    await page.click(page.getTierOption(data.fullTier));
    await page.checkText(page.tierMatch, buildExactText(data.fullTier), expected.tierSelected);

    // Шаг 10: "Next".
    await page.submitNextStep('POST', shareData.api.uses);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.uses),
      expected.usesStep,
    );

    // Шаг 11: "Share" при "Add uses:" 0; остаток uses техника B читается до нажатия.
    await recipient.openCalIdRoot();
    const recipientUsesLeft = await recipient.readUsesLeft();
    const stepUsesLeft = await page.readStepUsesLeft();
    await page.fill(page.usesInput, String(data.addUses));
    await page.checkText(page.stepUsesLeft, buildExactText(stepUsesLeft), expected.shared);
    await page.submitShareCreation();
    await page.checkElementCount(page.wizard, 0, expected.shared);
    await recipient.openCalIdRoot();
    await recipient.checkText(
      recipient.profileUsesLeft,
      buildExactText(recipientUsesLeft),
      expected.shared,
    );
    // "Не увеличивается": записанное в Preconditions число не меньше текущего (общие профили техника B
    // другие варианты могут временно отзывать, но не добавлять с теми же именами).
    await recipient.checkMinimum(
      recipient.rootProfileCount ?? 0,
      await recipient.readRootProfileCount(),
      'количество профилей в корневой папке Cal ID получателя до шаринга (не меньше текущего)',
      expected.shared,
    );
    await recipient.checkEqual(
      await recipient.readNamedProfileCount(),
      1,
      `количество профилей "${data.profileName}" у получателя (без дубликата)`,
      expected.shared,
    );

    // Шаг 12: техник B повторно открывает профиль в ECU Editor; эталон — дерево ECU Editor владельца.
    const ownerTreeIds = await page.readOwnerTreeIds(id);
    await recipient.openProfileInEditor();
    const recipientTreeIds = await recipient.readEditorTreeIds(ownerTreeIds.length);
    await recipient.checkMinimum(
      recipientTreeIds.length,
      1,
      'пункты левого дерева ECU Editor получателя',
      expected.fullMaps,
    );
    await recipient.checkDeepEqual(
      recipientTreeIds,
      ownerTreeIds,
      'пункты левого дерева ECU Editor получателя и владельца',
      expected.fullMaps,
    );
    await recipient.checkElementCount(recipient.editorPlaceholder, 0, expectedResult);
  }
}
