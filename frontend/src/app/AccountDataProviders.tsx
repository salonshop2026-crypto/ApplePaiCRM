import type { ReactNode } from "react";
import { AppointmentsProvider } from "@/contexts/AppointmentsContext";
import { CustomersProvider } from "@/contexts/CustomersContext";
import { StaffProvider } from "@/contexts/StaffContext";

export default function AccountDataProviders({ children }: { children: ReactNode }) {
  return (
    <CustomersProvider>
      <AppointmentsProvider>
        <StaffProvider>{children}</StaffProvider>
      </AppointmentsProvider>
    </CustomersProvider>
  );
}
