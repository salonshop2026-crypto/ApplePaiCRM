import type { ReactNode } from "react";
import { AppointmentsProvider } from "@/contexts/AppointmentsContext";
import { AttendanceProvider } from "@/contexts/AttendanceContext";
import { CustomersProvider } from "@/contexts/CustomersContext";
import { InventoryProvider } from "@/contexts/InventoryContext";
import { NotificationsProvider } from "@/contexts/NotificationsContext";
import { PurchasesProvider } from "@/contexts/PurchasesContext";
import { StaffProvider } from "@/contexts/StaffContext";
import { TallyProvider } from "@/contexts/TallyContext";

export default function OperationalDataProviders({ children }: { children: ReactNode }) {
  return (
    <CustomersProvider>
      <AppointmentsProvider>
        <TallyProvider>
          <StaffProvider>
            <AttendanceProvider>
              <InventoryProvider>
                <PurchasesProvider>
                  <NotificationsProvider>{children}</NotificationsProvider>
                </PurchasesProvider>
              </InventoryProvider>
            </AttendanceProvider>
          </StaffProvider>
        </TallyProvider>
      </AppointmentsProvider>
    </CustomersProvider>
  );
}
