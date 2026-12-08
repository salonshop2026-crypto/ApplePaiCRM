import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart } from 'lucide-react';

interface BusinessSummaryWidgetProps {
  reportMode: 'daily' | 'monthly' | 'yearly';
  periodLabel: string;
  newCustomers: number;
  appointments: number;
  revenue: number;
  receipts: number;
}

export const BusinessSummaryWidget: React.FC<BusinessSummaryWidgetProps> = ({
  reportMode,
  periodLabel,
  newCustomers,
  appointments,
  revenue,
  receipts,
}) => {
  const averageBill = receipts > 0 ? revenue / receipts : 0;
  const summary = [
    { id: 'customers', label: 'New Customers', value: newCustomers.toLocaleString('en-IN') },
    { id: 'appointments', label: 'Appointments', value: appointments.toLocaleString('en-IN') },
    { id: 'revenue', label: 'Revenue', value: `₹${revenue.toLocaleString('en-IN')}` },
    { id: 'average', label: 'Average Receipt Value', value: `₹${averageBill.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` },
  ];

  return (
    <Card className="border-2 border-slate-300 dark:border-slate-700 shadow-md">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <BarChart className="h-4 w-4 text-indigo-500" />
          <span>Business Summary ({reportMode.charAt(0).toUpperCase() + reportMode.slice(1)} · {periodLabel})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-2">
        <div className="space-y-3">
          {summary.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between py-2 border-b-2 border-slate-200 dark:border-slate-700 last:border-0 text-xs"
            >
              <span className="text-muted-foreground font-medium">{item.label}</span>
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground">{item.value}</span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
