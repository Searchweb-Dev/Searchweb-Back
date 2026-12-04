'use client';

import { DashboardCalendar } from '@/components/dashboard/calendar/DashboardCalendar';

export default function DashboardPage() {
  return (
    <div className="@container/dash h-full overflow-y-auto bg-[#fafafa] dark:bg-white/[0.04]">
      <DashboardCalendar />
    </div>
  );
}
