'use client';

import AppLayout from '@/components/Layout/AppLayout';
import PaymentCalendar from '@/components/Pagamentos/PaymentCalendar';

export default function ContasAPagarPage() {
  return (
    <AppLayout>
      <div className="flex flex-col gap-6 p-5 lg:p-8 w-full">
        <PaymentCalendar />
      </div>
    </AppLayout>
  );
}
