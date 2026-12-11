import React, { useState } from 'react';
import { Download, ExternalLink, RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall, usePWAUpdate } from './usePWA';

function getInstallAppUrl(): string {
  if (typeof window === 'undefined') return '/?install=1';
  const origin = window.location.origin.replace('://ais-dev-', '://ais-pre-');
  return origin + window.location.pathname + '?install=1';
}

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, inIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const installUrl = getInstallAppUrl();

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass = compact
    ? 'flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-[#10221c]/95 px-2.5 py-1.5 text-xs font-extrabold text-emerald-200 shadow hover:bg-[#17332a]'
    : 'flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-emerald-400/65 bg-gradient-to-l from-[#132920] via-[#15202e] to-[#131824] px-3.5 py-2.5 text-xs font-extrabold text-[#f7e2a0] shadow-lg transition hover:border-emerald-300 hover:brightness-110';

  const buttonInner = (
    <>
      <span className="flex items-center gap-2.5">
        <img
          src="/pwa-192x192.png"
          alt="Throne of Vengeance: Vengeance"
          className={
            compact
              ? 'h-5 w-5 rounded-md border border-emerald-400/60 object-cover'
              : 'h-8 w-8 rounded-lg border border-emerald-400/60 object-cover shadow'
          }
        />
        <span className="text-right">
          {compact
            ? 'تثبيت اللعبة'
            : isInstallable
              ? 'تثبيت اللعبة على جهازك الآن (ضغطة واحدة)'
              : isIOS
                ? 'تثبيت اللعبة على الآيفون / الآيباد'
                : 'تثبيت اللعبة على جهازك (ويندوز / أندرويد)'}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-extrabold text-[#061810] shadow">
        <Download className="h-3.5 w-3.5" />
        <span>{compact ? 'تثبيت' : 'تثبيت الآن'}</span>
      </span>
    </>
  );

  return (
    <>
      {/* Inside iframe without native prompt: open standalone tab directly in 1 click so Chrome prompts install */}
      {!isInstallable && inIframe ? (
        <a
          href={installUrl}
          target="_blank"
          rel="noopener noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
          title="فتح صفحة التثبيت المستقلة لتثبيت اللعبة مباشرة"
          className={buttonClass}
        >
          {buttonInner}
        </a>
      ) : (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleClick}
          title="تثبيت اللعبة على جهازك"
          className={buttonClass}
        >
          {buttonInner}
        </button>
      )}

      {showGuide && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#e8c46a]/40 bg-[#121622] p-5 text-right shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Throne of Vengeance: Vengeance"
                  className="h-11 w-11 rounded-xl border border-[#e8c46a]/50 object-cover"
                />
                <div>
                  <h3 className="text-sm font-extrabold text-[#f7e2a0]">تثبيت اللعبة على جهازك</h3>
                  <p dir="ltr" className="text-[11px] text-[#b9b09a]">
                    Throne of Vengeance: Vengeance
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="cursor-pointer rounded-lg p-1 text-[#9b937f] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs leading-relaxed text-[#e6dec8]">
                <li>1. اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</li>
                <li>2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</li>
                <li>3. اضغط <strong>إضافة</strong> لتظهر الأيقونة وتُثبت اللعبة فوراً.</li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-xs leading-relaxed text-[#e6dec8]">
                <p>
                  <strong>على الأندرويد (Chrome):</strong> اضغط على القائمة <strong>⋮</strong> ثم اختر{' '}
                  <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.
                </p>
                <p>
                  <strong>على الويندوز (Chrome / Edge):</strong> اضغط على أيقونة التثبيت في شريط العنوان الفوق أو من القائمة واختر{' '}
                  <strong>تثبيت التطبيق</strong>.
                </p>
              </div>
            )}

            <div className="mt-4 space-y-2">
              {isInstallable ? (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await install();
                    if (ok) setShowGuide(false);
                  }}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-400 py-2.5 text-xs font-extrabold text-[#061810]"
                >
                  <Download className="h-4 w-4" />
                  <span>تثبيت اللعبة الآن</span>
                </button>
              ) : (
                <a
                  href={installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#e8c46a] py-2 text-xs font-extrabold text-[#161209]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>فتح صفحة التثبيت المباشر</span>
                </a>
              )}
              <a
                href="/pwa-512x512.png"
                download="Throne-of-Vengeance-Icon.png"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e8c46a]/35 bg-[#171c2b] py-2 text-xs font-bold text-[#f7e2a0]"
              >
                <Download className="h-3.5 w-3.5 text-[#e8c46a]" />
                <span>تحميل أيقونة اللعبة (PNG)</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineAndUpdateBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { updateReady, applyUpdate } = usePWAUpdate();
  const { isInstallable, isInstalled, installIntent, install } = usePWAInstall();
  const [dismissedPrompt, setDismissedPrompt] = useState(false);

  const showQuickInstallPrompt = installIntent && isInstallable && !isInstalled && !dismissedPrompt;

  if (isOnline && !updateReady && !showQuickInstallPrompt) return null;

  return (
    <>
      {showQuickInstallPrompt && (
        <div
          dir="rtl"
          className="pointer-events-auto fixed bottom-4 left-1/2 z-50 flex w-[92vw] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border-2 border-emerald-400 bg-[#0d1d17]/96 px-4 py-3 shadow-2xl"
        >
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="Throne of Vengeance: Vengeance"
              className="h-10 w-10 rounded-xl border border-emerald-400/60 object-cover"
            />
            <div>
              <div className="text-xs font-extrabold text-emerald-200">اللعبة جاهزة للتثبيت الآن!</div>
              <div className="text-[11px] text-[#c7d6ce]">اضغط على الزر لتثبيتها على جهازك</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => install()}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-[#061810] shadow hover:bg-emerald-300"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تثبيت الآن</span>
            </button>
            <button
              type="button"
              onClick={() => setDismissedPrompt(true)}
              className="cursor-pointer rounded-lg p-1 text-[#9fb3a9] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {(updateReady || !isOnline) && (
        <div className="pointer-events-none fixed bottom-3 left-3 z-40 flex flex-col gap-2">
          {updateReady && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#e8c46a]/60 bg-[#141926]/95 px-3 py-2 text-xs text-[#f7e2a0] shadow-xl">
              <RefreshCw className="h-3.5 w-3.5 text-[#e8c46a]" />
              <span>تحديث جديد متوفر</span>
              <button
                type="button"
                onClick={applyUpdate}
                className="cursor-pointer rounded-lg bg-[#e8c46a] px-2.5 py-1 text-[11px] font-extrabold text-[#161209]"
              >
                تحديث الآن
              </button>
            </div>
          )}

          {!isOnline && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-500/50 bg-[#1f160b]/95 px-3 py-1.5 text-xs font-bold text-amber-200 shadow-lg">
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              <span>وضع عدم الاتصال — اللعب الفردي بالنسخة المحفوظة</span>
            </div>
          )}
        </div>
      )}
    </>
  );
};
