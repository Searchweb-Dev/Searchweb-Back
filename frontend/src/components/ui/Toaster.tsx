'use client';

import { useToastStore } from '@/lib/store/toastStore';

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  // 위치: 창의 버튼은 아래쪽이나 옆에 있어 위쪽 가운데에 띄운다. 창 위에서도 누를 수 있고, 눌러도 창이 닫히지 않는다(DialogContent).
  // 최대 폭: 375px에서도 화면 안쪽 16px 여백 유지(명세 5.2절, 두 언어 공통)
  return (
    <div data-toaster="" className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-toast flex flex-col gap-2 w-max max-w-[min(420px,calc(100vw-32px))]">
      {/* No container aria-live: each toast's role (alert / status) sets its own urgency. */}
      {toasts.map((t) => (
        <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} data-testid="toast"
          className={`pointer-events-auto flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm shadow-lg text-white ${t.kind === 'error' ? 'bg-rose-600' : 'bg-gray-800'}`}>
          <span>{t.message}</span>
          <button type="button" aria-label="Close notification" onClick={() => dismiss(t.id)} className="material-symbols-outlined !text-[16px]">close</button>
        </div>
      ))}
    </div>
  );
}
