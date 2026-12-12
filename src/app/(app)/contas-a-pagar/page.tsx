'use client';

import PaymentCalendar from '@/components/Pagamentos/PaymentCalendar';

export default function ContasAPagarPage() {
  return (
    <div className="flex flex-col gap-6 p-5 lg:p-8 w-full">
      <PaymentCalendar />
    </div>
  );
}
