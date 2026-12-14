import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_REPLACE as data } from '../testdata/ecuProfileReplace.w3.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Попытки открыть визард публикации с шагом выбора папки. */
const PUBLISH_OPEN_ATTEMPTS = 3;
/** Ожидание шага выбора папки визарда публикации. */
const PUBLISH_STEP_TIMEOUT_MS = 20000;

/** Ожидание ответа или обрыва запроса копирования профиля (под нагрузкой — до двух минут). */
const COPY_RESPONSE_TIMEOUT_MS = 150000;

type ReplaceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceFixtures.w3.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Визард "Replace profile" на вкладке INFO ECU-профиля и подготовка кейса AA-900511-001. */
export class EcuProfileReplacePage extends EcuProfileCreationPage {
  private sourceId: number | undefined;

  private replacementId: number | undefined;

  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит открытый дропдаун меню профиля с опцией "Replace profile".
   * @returns Локатор дропдауна.
   */
  get replaceMenuDropdown(): Locator {
    return this.page.locator('.dropdown-container').filter({
      has: this.page.locator('app-context-menu-item', {
        hasText: formatExactText(data.options.replace),
      }),
    });
  }

  /**
   * Находит видимый шаг открытого визарда.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги открытого визарда.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит отметку тоггла "Choose from existing profiles".
   * @returns Локатор точки переключателя.
   */
  get existingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-existing"] .dot');
  }

  /**
   * Находит скрытый шаг назначения тиров визарда замены.
   * @returns Локатор шага "Assign tiers to technicians".
   */
  get assignTiersStep(): Locator {
    return this.page.locator('app-modal-wizard-step.assign-tiers-step');
  }

  /**
   * Находит поле "Release notes for customers and technicians." визарда.
   * @returns Локатор текстового поля.
   */
  get wizardNotesInput(): Locator {
    return this.wizardStep.locator('textarea[formcontrolname="releaseNotes"]');
  }

  /**
   * Находит чекбоксы шага "4. Confirm replacement".
   * @returns Локатор полей чекбоксов.
   */
  get confirmCheckboxes(): Locator {
    return this.wizardStep.locator('app-check-box input[type="checkbox"]');
  }

  /**
   * Находит заголовок информационного окна.
   * @returns Локатор заголовка окна "Profile is replaced".
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит строку профиля в списке "Replace with".
   * @param name Имя профиля.
   * @returns Локатор строки списка.
   */
  getPickerRow(name: string): Locator {
    return this.wizardStep.locator('app-ecu-profile-picker .list-item').filter({
      has: this.page.locator('.ecu-profile-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит имя профиля в секции шага подтверждения по её заголовку.
   * @param title Заголовок секции ("Please confirm replacing" или "with").
   * @returns Локатор имени профиля.
   */
  getConfirmName(title: RegExp): Locator {
    return this.wizardStep
      .locator('app-modal-body-section')
      .filter({ has: this.page.locator('app-modal-body-title .title', { hasText: title }) })
      .locator('.ecu-profile-name');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Confirm", "Publish").
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит переключатель "Auto Share with vehicles" вкладки INFO.
   * @param page Браузерная страница с вкладкой INFO.
   * @returns Локатор текста переключателя.
   */
  getAutoShareLabel(page: Page): Locator {
    return page.locator('app-autoshare-switch app-text-switch label');
  }

  /**
   * Находит текст "RELEASE NOTES" вкладки INFO.
   * @returns Локатор текста release notes.
   */
  get infoNotesText(): Locator {
    return this.page.locator('p[test-id$="_ecuProfile_releaseNotes"]');
  }

  /**
   * Находит блок "RELEASE NOTES" вкладки INFO.
   * @returns Локатор блока редактирования.
   */
  get infoNotesBlock(): Locator {
    return this.page.locator('.textarea__content[test-id$="_ecuProfile_releaseNotes"]');
  }

  /**
   * Ставит ожидание ответа API заданного метода и пути.
   * @param method HTTP-метод запроса.
   * @param path Путь API или его начало.
   * @param prefix Сравнивать только начало пути.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string, prefix = false): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) => {
        const pathname = new URL(response.url()).pathname;
        return (
          response.request().method() === method &&
          (prefix ? pathname.startsWith(path) : pathname === path)
        );
      },
      data.apiTimeoutMs,
    );
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выбирает опцию меню 3dot страницы профиля.
   * @param option Текст опции меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Создаёт public-профиль кейса: Copy шаблона (копия попадает в DRAFT) и Publish в корень PUBLIC.
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createPublicProfile(templateId: number, name: string): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startRequestOutcomeWait(
      this.page,
      'POST',
      data.api.copyProfile,
      COPY_RESPONSE_TIMEOUT_MS,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created().catch(() => undefined);
    let id: number;
    if (response) {
      await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
      ({ id } = (await response.json()) as { id: number });
      await this.click(this.getModalButton('app-info-modal', 'OK'));
      await this.waitFor(this.infoModalContent, 'detached');
    } else {
      // Шлюз стенда оборвал ответ, хотя копия создаётся: id читается из строки копии в DRAFT.
      const draft = await this.openFolder('draft');
      const found = (draft.profiles ?? []).find((profile) => profile.name === name);
      if (!found) throw new Error(`Копия ${name} не создана`);
      ({ id } = found);
    }

    // Оборванная загрузка профиля открывает визард без шага выбора папки: профиль открывается заново.
    for (let attempt = 1; attempt <= PUBLISH_OPEN_ATTEMPTS; attempt += 1) {
      await this.openProfileInfo('draft', id);
      await this.selectProfileOption(data.options.publish);
      const ready = await this.wizardTitle
        .filter({ hasText: data.stepTitles.publishFolder })
        .waitFor({ timeout: PUBLISH_STEP_TIMEOUT_MS })
        .then(
          () => true,
          () => false,
        );
      if (ready) break;
    }
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getWizardButton('Publish'));
    const publishResponse = await published();
    await this.checkEqual(publishResponse.ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
    return id;
  }

  /**
   * Заполняет "RELEASE NOTES" и включает "Auto Share with vehicles" на открытой вкладке INFO исходного профиля.
   */
  async setSourceNotesAndAutoShare(): Promise<void> {
    await this.click(this.infoNotesBlock.locator('.textarea__content__controls img'));
    await this.fill(this.infoNotesBlock.locator('textarea'), data.sourceNotes);
    const saved = this.startApiWait('PUT', `/api/ECUProfile/${this.sourceId}/ReleaseNotes`);
    await this.click(this.infoNotesBlock.locator('.textarea__content__field__actions__button-ok'));
    await this.checkEqual((await saved()).ok(), true, 'release notes сохранены стендом');
    await this.checkText(this.infoNotesText, formatExactText(data.sourceNotes));
    const shared = this.startApiWait('PUT', `/api/ECUProfile/${this.sourceId}/Generic`);
    await this.click(this.getAutoShareLabel(this.page));
    await this.checkEqual((await shared()).ok(), true, 'Auto Share включён стендом');
    await this.checkText(this.getAutoShareLabel(this.page), data.autoShare.on);
  }

  /**
   * Удаляет профили, созданные тестом, по их id с вкладки INFO.
   */
  async deleteCaseProfiles(): Promise<void> {
    for (const id of [this.sourceId, this.replacementId])
      if (id !== undefined) await this.deleteOwnProfileById(this.page, id);
    this.sourceId = undefined;
    this.replacementId = undefined;
  }

  /**
   * Выполняет Preconditions: вход, два свежих public-профиля, notes и Auto Share у исходного, его вкладка INFO.
   */
  async prepareReplaceCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseProfiles();
    const template = findSeededProfile(data.templateProfileName);
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.replacementId = await this.createPublicProfile(template.id, data.replacementName);
    this.sourceId = await this.createPublicProfile(template.id, data.sourceName);
    await this.setSourceNotesAndAutoShare();
    await this.openProfileInfo('public', this.sourceId);
    await this.checkText(this.activeProfileTab, data.infoTab);
  }

  /**
   * Сценарий AA-900511-001: замена исходного профиля существующим профилем с переносом Auto Share.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceWithExisting({
    replacePage: page,
    expectedResult,
  }: ReplaceFixtures): Promise<void> {
    // Шаг 1: 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.replaceMenuDropdown, data.expected.menu);
    await page.checkVisibility(page.getMenuItem(data.options.replace), data.expected.menu);

    // Шаг 2: "Replace profile".
    await page.click(page.getMenuItem(data.options.replace));
    await page.checkText(page.wizardTitle, data.stepTitles.option, data.expected.optionStep);

    // Шаг 3: тоггл "Choose from existing profiles".
    await page.click(page.existingToggleDot);
    await page.checkClass(page.existingToggleDot, /\bchecked\b/, data.expected.existingToggle);

    // Шаг 4: "Next".
    await page.click(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.selectProfile, data.expected.selectStep);

    // Шаг 5: профиль замены в списке "Replace with".
    const row = page.getPickerRow(data.replacementName);
    await page.click(row);
    await page.checkClass(row, /\bcheck\b/, data.expected.tick);
    const tickOpacity =
      await test.step(`Прочитать прозрачность галочки [профиль=${data.replacementName}]`, () =>
        row.locator('.check-icon').evaluate((icon) => getComputedStyle(icon).opacity));
    await page.checkEqual(tickOpacity, '1', 'галочка выбранного профиля видна', data.expected.tick);

    // Шаг 6: "Next".
    await page.click(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.releaseNotes, data.expected.notesStep);
    await page.checkClass(page.assignTiersStep, /\bhidden-step\b/, data.expected.notesStep);
    await page.checkValue(
      page.wizardNotesInput,
      formatExactText(data.sourceNotes),
      data.expected.notesStep,
    );

    // Шаг 7: новое значение release notes.
    await page.fill(page.wizardNotesInput, data.newNotes);
    await page.checkValue(page.wizardNotesInput, data.newNotes, data.expected.notesValue);

    // Шаг 8: "Next".
    await page.click(page.getWizardButton('Next'));
    await page.checkText(page.wizardTitle, data.stepTitles.confirm, data.expected.confirmStep);
    await page.checkText(
      page.getConfirmName(data.confirmSections.replacing),
      formatExactText(data.sourceName),
      data.expected.confirmStep,
    );
    await page.checkText(
      page.getConfirmName(data.confirmSections.with),
      formatExactText(data.replacementName),
      data.expected.confirmStep,
    );
    await page.checkElementCount(page.confirmCheckboxes, 2, data.expected.confirmStep);
    await page.checkCheckbox(
      page.confirmCheckboxes.first(),
      { not: true },
      data.expected.confirmStep,
    );
    await page.checkCheckbox(
      page.confirmCheckboxes.last(),
      { not: true },
      data.expected.confirmStep,
    );

    // Шаг 9: "Confirm" без чекбоксов.
    const replaced = page.startApiWait(
      'POST',
      `/api/ECUProfile/${page.sourceId}/Replacement/${page.replacementId}`,
    );
    await page.click(page.getWizardButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, data.expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, data.expected.replacedModal);

    // Шаг 10: "OK".
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, data.expected.modalClosed);

    // Шаг 11: вкладка INFO профиля замены.
    await page.openProfileInfo('public', page.replacementId ?? 0);
    await page.checkText(page.activeProfileTab, data.infoTab);
    await page.checkText(
      page.getAutoShareLabel(page.page),
      data.autoShare.on,
      data.expected.autoShare,
    );
    // Открытая ранее страница исходного профиля не обновляет Auto Share: статус читается в новой вкладке.
    const sourcePage =
      await test.step(`Открыть INFO исходного профиля [id=${page.sourceId}]`, async () => {
        const tab = await page.page.context().newPage();
        const route = `${data.routes.publicFolder}/profile/${page.sourceId}/info`;
        await tab.goto(new URL(route, page.page.url()).href, { timeout: data.apiTimeoutMs });
        return tab;
      });
    await page.checkText(
      page.getAutoShareLabel(sourcePage),
      data.autoShare.off,
      data.expected.autoShare,
    );
    await page.checkText(page.infoNotesText, formatExactText(data.newNotes), expectedResult);
  }
}
