import { FileDown } from 'lucide-react';
import { DownloadDataTab } from '@/components/DownloadDataTab';
import { useAuth } from '@/contexts/AuthContext-Loginpage';

export default function Reports() {
  const { user } = useAuth();

  return (
    <div className="min-w-0 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Review performance and export all branch business records from one place.
        </p>
      </div>

      <section aria-label="Export Center" className="space-y-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <FileDown className="h-5 w-5" /> Export Center
        </h2>
        <DownloadDataTab enableStoreReport={user?.role === 'ADMIN'} showSalonToggle />
      </section>
    </div>
  );
}
