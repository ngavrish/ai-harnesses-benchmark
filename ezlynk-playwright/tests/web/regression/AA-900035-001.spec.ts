import { PortalSwitchPage } from '../../../src/pages/PortalSwitchPage.js';
import { PORTAL_SWITCH } from '../../../src/testdata/portalSwitch.js';
import { test } from '../../../src/testdata/portalSwitchFixtures.js';

/**
 * AA-900035-001. Из "Customers" портала техника меню 9dot открывает свой аккаунт флит-менеджера,
 * текущий портал выделен синим; контрол своей компании открывает "Fleet Manager App Information";
 * "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Logs" компании-работодателя.
 * Expected results: 1.1, 1.2, 2.1, 2.2, 3.1, 5.1, 7.1, 7.2 — отдельные проверки в PortalSwitchPage.
 * Preconditions (подготовка пользователя и работодателя через веб и письма IMAP) и Cleanup (9dot → Technician,
 * своя компания) — в фикстуре portalSwitchFixtures. Адреса кейса строятся на домене ящика IMAP с меткой
 * варианта BENCH_VARIANT: письма стенда на MAIL_DOMAIN в ящик не приходят.
 */
test(PORTAL_SWITCH.title, PORTAL_SWITCH.metadata, PortalSwitchPage.checkPortalSwitch);
