import { test, type Locator, type Page } from '@playwright/test';
import {
  TECHNICIAN_APP_IMAGE_REPLACE as data,
  type CaseImage,
} from '../testdata/technicianAppImageReplace.w8.js';
import { WebPageObject } from './WebPageObject.w8-1.js';

type ImageReplaceFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAppImageReplaceFixtures.w8.js').test>[2]
>[0];

/** Изображение техника на стенде: имя файла, тип и содержимое. */
type StoredLogo = { name: string; mimeType: string; body: Buffer };

/** Какое изображение показано: A, B, другое или никакого. */
type ShownImage = 'A' | 'B' | 'other' | 'none';

/** Страница "Technician App Information" и её страница "Edit information": изображение техника. */
export class TechnicianAppImageReplacePage extends WebPageObject {
  /** Изображение техника до Preconditions: undefined — не прочитано, null — изображения не было. */
  private originalLogo: StoredLogo | null | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит блок "OVERVIEW" страницы Technician App Information.
   * @returns Локатор панели OVERVIEW.
   */
  get overviewPanel(): Locator {
    return this.page
      .locator('app-information app-panel')
      .filter({ has: this.page.locator('app-panel-header', { hasText: data.overviewTitle }) });
  }

  /**
   * Находит кнопку 3dot в блоке OVERVIEW.
   * @returns Локатор контекстного меню блока OVERVIEW.
   */
  get overviewMenuButton(): Locator {
    return this.overviewPanel.locator('app-panel-action-bar app-context-menu');
  }

  /**
   * Находит пункт "Edit information" открытого дропдауна.
   * @returns Локатор пункта меню.
   */
  get editInformationOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.editInformationOption });
  }

  /**
   * Находит страницу редактирования информации приложения техника.
   * @returns Локатор компонента app-company-edit.
   */
  get editForm(): Locator {
    return this.page.locator('app-company-edit');
  }

  /**
   * Находит поле "Name displayed" страницы редактирования (появляется после загрузки данных).
   * @returns Локатор поля ввода имени.
   */
  get nameInput(): Locator {
    return this.editForm.locator('input[name="name"]');
  }

  /**
   * Находит блок "Display image" страницы редактирования.
   * @returns Локатор блока app-avatar-upload.
   */
  get avatarUpload(): Locator {
    return this.editForm.locator('app-avatar-upload');
  }

  /**
   * Находит изображение техника на странице редактирования (без изображения элемента нет).
   * @returns Локатор контейнера изображения.
   */
  get imageContainer(): Locator {
    return this.avatarUpload.locator('.image-container');
  }

  /**
   * Находит показанное изображение техника на странице редактирования.
   * @returns Локатор изображения.
   */
  get displayedImage(): Locator {
    return this.imageContainer.locator('img.fullSize');
  }

  /**
   * Находит изображение, выбранное в окне "EDIT YOUR AVATAR" (хранится в форме как data URL).
   * @returns Локатор изображения из выбранного файла.
   */
  get selectedImage(): Locator {
    return this.imageContainer.locator('img.fullSize[src^="data:image"]');
  }

  /**
   * Находит крестик в углу изображения (виден только при наведении курсора).
   * @returns Локатор крестика.
   */
  get deleteImageIcon(): Locator {
    return this.imageContainer.locator('.delete-icon-container');
  }

  /**
   * Находит кнопку "Upload image" блока "Display image".
   * @returns Локатор кнопки.
   */
  get uploadImageButton(): Locator {
    return this.avatarUpload.locator('.upload').filter({ hasText: data.uploadButton });
  }

  /**
   * Находит заголовок окна "EDIT YOUR AVATAR".
   * @returns Локатор заголовка окна.
   */
  get editAvatarModalTitle(): Locator {
    return this.page
      .locator('app-edit-image-modal app-modal-title')
      .filter({ hasText: data.modalTitle });
  }

  /**
   * Находит кнопку "Save" окна "EDIT YOUR AVATAR".
   * @returns Локатор кнопки.
   */
  get editAvatarSaveButton(): Locator {
    return this.page
      .locator('app-edit-image-modal app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.saveButton}\\s*$`, 'u') });
  }

  /**
   * Находит кнопку "Save" страницы редактирования.
   * @returns Локатор кнопки сохранения.
   */
  get saveButton(): Locator {
    return this.editForm.locator('app-button.save-button');
  }

  /**
   * Находит ссылку "Technician App Information" в навигации страницы редактирования.
   * @returns Локатор ссылки хлебных крошек.
   */
  get breadcrumbLink(): Locator {
    return this.editForm.locator('app-breadcrumbs a').filter({ hasText: data.breadcrumbLink });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // После "Access now" страница перезагружается на "/" и только потом уходит в /wp/…;
      // событие load у промежуточной "/" может не наступить, поэтому ждём лишь смену адреса.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает страницу Technician App Information и дожидается блока OVERVIEW.
   */
  async openAppInformation(): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${data.routes.settings}]`, async () => {
      await this.page.goto(new URL(data.routes.settings, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.overviewMenuButton);
  }

  /**
   * Через 3dot блока OVERVIEW открывает страницу "Edit information" и дожидается её данных.
   */
  async openEditPage(): Promise<void> {
    await this.click(this.overviewMenuButton);
    await this.click(this.editInformationOption);
    await this.waitForEditPage();
  }

  /**
   * Дожидается загруженной страницы редактирования с блоком "Display image".
   */
  async waitForEditPage(): Promise<void> {
    await test.step(`Дождаться страницы редактирования [путь=${data.routes.settingsEdit}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settingsEdit}$`), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.nameInput);
    await this.waitFor(this.uploadImageButton);
  }

  /**
   * Находит блок изображения техника в OVERVIEW страницы Technician App Information.
   * @returns Локатор аватара блока OVERVIEW.
   */
  get overviewAvatar(): Locator {
    return this.page.locator('app-information .overview-content__logo app-avatar');
  }

  /**
   * Находит изображение техника, загруженное приложением в блоке OVERVIEW.
   * @returns Локатор изображения (без изображения техника элемента нет).
   */
  get overviewLogo(): Locator {
    return this.overviewAvatar.locator(`img.fullSize[src*="${data.api.logo}"]`);
  }

  /**
   * Дожидается, пока в блоке OVERVIEW загрузится изображение техника или заглушка без изображения
   * (изображение техника скрыто, пока не загрузится).
   */
  async waitForOverviewImage(): Promise<void> {
    await this.waitFor(this.overviewAvatar.locator('img:visible').first());
  }

  /**
   * Открывает Technician App Information и читает изображение техника из ответа на запрос, который
   * отправляет само приложение, показывая изображение в блоке OVERVIEW (имя файла и содержимое).
   * @returns Изображение или null, если на экране изображения техника нет.
   */
  async openAppInformationReadingLogo(): Promise<StoredLogo | null> {
    const logoPath = data.api.logo.toLowerCase();
    const loaded = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.toLowerCase() === logoPath,
      { timeout: data.loginTimeoutMs },
    );
    loaded.catch(() => undefined);
    await this.openAppInformation();
    await this.waitForOverviewImage();
    if ((await this.overviewLogo.count()) === 0) return null;
    return test.step(`Прочитать изображение техника [ответ=${data.api.logo}]`, async () => {
      const response = await loaded;
      // Изображение на экране есть: без его содержимого нельзя вернуть исходное в Cleanup.
      const body = response.ok() ? await response.body() : Buffer.alloc(0);
      if (body.length === 0) {
        throw new Error(`Изображение техника не прочитано: HTTP ${response.status()}`);
      }
      const headers = response.headers();
      const disposition = headers['content-disposition'] ?? '';
      const encoded = /filename\*=UTF-8''([^;]+)/iu.exec(disposition)?.[1];
      const plain = /filename="?([^";]+)"?/iu.exec(disposition)?.[1];
      const name = encoded ? decodeURIComponent(encoded) : (plain ?? '').trim();
      return { name, mimeType: headers['content-type'] ?? 'image/png', body };
    });
  }

  /**
   * Строит однотонное PNG-изображение кейса в браузере (canvas), без файлов в репозитории.
   * @param image Изображение кейса: имя файла и цвет.
   * @returns Содержимое PNG-файла.
   */
  async buildImage(image: CaseImage): Promise<Buffer> {
    const base64 = await test.step(`Выполнить отрисовку изображения [файл=${image.name}]`, () =>
      this.page.evaluate(
        ({ rgb, size }) => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas 2D недоступен');
          context.fillStyle = `rgb(${rgb.join(',')})`;
          context.fillRect(0, 0, size, size);
          return canvas.toDataURL('image/png').split(',')[1] ?? '';
        },
        { rgb: image.rgb, size: data.imageSizePx },
      ));
    return Buffer.from(base64, 'base64');
  }

  /**
   * Нажимает "Upload image", выбирает файл и дожидается окна "EDIT YOUR AVATAR".
   * @param file Имя, тип и содержимое выбираемого файла.
   */
  async selectImageFile(file: StoredLogo): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loginTimeoutMs });
    await this.click(this.uploadImageButton);
    await test.step(`Выбрать файл изображения [файл=${file.name}]`, async () => {
      const fileChooser = await chooser;
      await fileChooser.setFiles({ name: file.name, mimeType: file.mimeType, buffer: file.body });
    });
    await this.waitFor(this.editAvatarModalTitle);
  }

  /**
   * Выбирает однотонное изображение кейса через "Upload image".
   * @param image Изображение кейса: имя файла и цвет.
   */
  async selectCaseImage(image: CaseImage): Promise<void> {
    const body = await this.buildImage(image);
    await this.selectImageFile({ name: image.name, mimeType: 'image/png', body });
  }

  /**
   * Нажимает "Save" окна "EDIT YOUR AVATAR" и дожидается выбранного изображения на странице.
   */
  async saveAvatarModal(): Promise<void> {
    await this.click(this.editAvatarSaveButton);
    await this.waitFor(this.editAvatarModalTitle, 'detached');
    await this.waitFor(this.selectedImage);
  }

  /**
   * Нажимает "Save" страницы редактирования и дожидается сохранения и возврата на OVERVIEW.
   */
  async saveEditPage(): Promise<void> {
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === data.api.saveSettings,
    );
    await this.click(this.saveButton);
    const response = await saved;
    if (!response.ok()) throw new Error(`Сохранение вернуло HTTP ${response.status()}`);
    await test.step(`Дождаться страницы OVERVIEW [путь=${data.routes.settings}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settings}$`), {
        timeout: data.saveTimeoutMs,
      });
    });
  }

  /**
   * Наводит курсор на изображение и нажимает крестик в его углу.
   */
  async removeDisplayedImage(): Promise<void> {
    await this.hover(this.imageContainer);
    await this.waitFor(this.deleteImageIcon);
    await this.click(this.deleteImageIcon);
  }

  /**
   * Определяет, какое изображение показано, по цвету его центра.
   * @param image Изображение на экране (по умолчанию — на странице редактирования).
   * @returns A, B, other или none (изображения нет или оно скрыто).
   */
  async readShownImage(image: Locator = this.displayedImage): Promise<ShownImage> {
    if ((await image.count()) === 0) return 'none';
    const rgb = await test.step(`Прочитать цвет изображения [локатор=${'img.fullSize'}]`, () =>
      image.evaluate(async (element) => {
        const img = element as HTMLImageElement;
        if (img.hidden) return null;
        await img.decode().catch(() => undefined);
        if (img.naturalWidth === 0) return null;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas 2D недоступен');
        context.drawImage(img, 0, 0);
        const pixel = context.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
        return [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0];
      }));
    if (!rgb) return 'none';
    if (this.isColorClose(rgb, data.imageA.rgb)) return 'A';
    if (this.isColorClose(rgb, data.imageB.rgb)) return 'B';
    return 'other';
  }

  /**
   * Сравнивает цвет пикселя с цветом изображения кейса с допуском на сжатие.
   * @param rgb Цвет пикселя (RGB).
   * @param target Цвет заливки изображения кейса (RGB).
   * @returns true, если каждый канал отличается не больше допуска.
   */
  isColorClose(rgb: number[], target: CaseImage['rgb']): boolean {
    return target.every(
      (value, index) => Math.abs(value - (rgb[index] ?? 0)) <= data.colorTolerance,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, запоминает исходное изображение техника, задаёт
   * изображение A ("AA-900780-A.png") и открывает "Technician App Information".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.originalLogo = await this.openAppInformationReadingLogo();
    await this.openEditPage();
    await this.selectCaseImage(data.imageA);
    await this.saveAvatarModal();
    await this.saveEditPage();
    await this.openAppInformation();
    const shown = await this.readOverviewImage();
    if (shown !== 'A') throw new Error(`Изображение A не задано: в OVERVIEW показано ${shown}`);
  }

  /**
   * Дожидается изображения в блоке OVERVIEW и определяет, какое изображение показано.
   * @returns A, B, other или none (изображения техника нет).
   */
  async readOverviewImage(): Promise<ShownImage> {
    await this.waitForOverviewImage();
    return this.readShownImage(this.overviewLogo);
  }

  /**
   * Cleanup: покидает страницу редактирования без "Save" по ссылке "Technician App Information".
   */
  async goBackWithoutSave(): Promise<void> {
    if (!new URL(this.page.url()).pathname.endsWith(data.routes.settingsEdit)) return;
    await this.click(this.breadcrumbLink);
    await test.step(`Дождаться страницы OVERVIEW [путь=${data.routes.settings}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.settings}$`), {
        timeout: data.saveTimeoutMs,
      });
    });
  }

  /**
   * Cleanup: убеждается, что без "Save" у техника осталось изображение A.
   */
  async verifyImageARemains(): Promise<void> {
    if (this.originalLogo === undefined) return;
    await this.openAppInformation();
    const shown = await this.readOverviewImage();
    if (shown !== 'A') throw new Error(`После выхода без Save изображение не A: ${shown}`);
  }

  /**
   * Cleanup: возвращает изображение техника, которое было до Preconditions (общая учётка TECH_A).
   * Меняет изображение, только если сейчас показано изображение этого прогона (A или B).
   */
  async restoreOriginalLogo(): Promise<void> {
    const original = this.originalLogo;
    if (original === undefined) return;
    await this.openAppInformation();
    const current = await this.readOverviewImage();
    if (current !== 'A' && current !== 'B') return;
    await this.openEditPage();
    if (original) {
      await this.selectImageFile(original);
      await this.saveAvatarModal();
    } else {
      await this.removeDisplayedImage();
      await this.waitFor(this.imageContainer, 'detached');
    }
    await this.saveEditPage();
    this.originalLogo = undefined;
  }

  /**
   * Сценарий AA-900780-001: на странице "Edit information" новое изображение заменяет текущее,
   * а крестик в углу изображения удаляет его.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkImageReplacedAndRemoved({
    imageReplacePage: page,
    expectedResult,
  }: ImageReplaceFixtures): Promise<void> {
    // Шаг 1: 3dot в блоке OVERVIEW.
    await page.click(page.overviewMenuButton);
    await page.checkVisibility(page.editInformationOption, data.expected.dropdownOpened);
    // Шаг 2: Edit information.
    await page.click(page.editInformationOption);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.settingsEdit}$`),
      {},
      data.expected.editPageOpened,
    );
    await page.waitForEditPage();
    await page.waitFor(page.displayedImage);
    const shownBefore = await page.readShownImage();
    // Шаги 3–4: "Upload image", файл "AA-900780-B.png".
    await page.selectCaseImage(data.imageB);
    // Шаг 5: "Save" в окне "EDIT YOUR AVATAR".
    await page.saveAvatarModal();
    const shownAfter = await page.readShownImage();
    await page.checkDeepEqual(
      { shownBefore, shownAfter },
      { shownBefore: 'A', shownAfter: 'B' },
      '5.1 Изображение на странице редактирования до и после загрузки B',
      data.expected.imageReplaced,
    );
    // Шаг 6: навести курсор на изображение.
    await page.hover(page.imageContainer);
    await page.waitFor(page.deleteImageIcon);
    // Шаг 7: крестик в его углу.
    await page.click(page.deleteImageIcon);
    await page.checkElementCount(page.imageContainer, 0, expectedResult);
  }
}
