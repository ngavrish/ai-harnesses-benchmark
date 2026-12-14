import { EmployeeVehicleTabsPage } from '../../../src/pages/EmployeeVehicleTabsPage.js';
import { EMPLOYEE_VEHICLE_TABS } from '../../../src/testdata/employeeVehicleTabs.js';
import { test } from '../../../src/testdata/employeeVehicleTabsFixtures.js';

/**
 * AA-901117-001. Эмплои техника A открывает "Supported Vehicles" в боковом меню и по очереди
 * вкладки "GASOLINE VEHICLES", "OTHER VEHICLES", "DIESEL VEHICLES".
 * Expected results:
 * 2.1 открывается вкладка "GASOLINE VEHICLES", под ней таблица этого типа;
 * 3.1 открывается вкладка "OTHER VEHICLES", под ней таблица этого типа;
 * 4.1 открывается вкладка "DIESEL VEHICLES", под ней таблица этого типа.
 * Preconditions (фикстура): эмплои техника A (при отсутствии приглашается через "INVITE EMPLOYEE"
 * и принимает приглашение по письму), вход эмплои, стартовая страница "Customers".
 * Cleanup кейсом не требуется; фикстура удаляет письма-приглашения, если они отправлялись.
 */
test(
  EMPLOYEE_VEHICLE_TABS.title,
  EMPLOYEE_VEHICLE_TABS.metadata,
  EmployeeVehicleTabsPage.checkEmployeeVehicleTabs,
);
