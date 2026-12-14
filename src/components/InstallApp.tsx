import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import type { Dict } from '../lib/i18n';
import { useInstall } from '../lib/install';
import { Btn, Card, Modal } from './ui';

/**
 * Permanent Install App button. Uses the captured native prompt when the
 * browser offers one; otherwise opens step-by-step instructions, so it is
 * never a dead button. Hidden entirely when running as the installed app.
 */
export function InstallAppButton({ t, variant }: { t: Dict; variant: 'header' | 'card' }) {
  const { installed, promptInstall } = useInstall();
  const [showHelp, setShowHelp] = useState(false);

  if (installed) return null;

  const onClick = async () => {
    const outcome = await promptInstall();
    if (outcome === 'unavailable') setShowHelp(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button onClick={onClick} aria-label={t.installApp}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-green-700 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-green-800">
          <Download size={14} />
          <span>{t.installApp}</span>
        </button>
      ) : (
        <Btn onClick={onClick} className="w-full sm:w-auto">
          <Download size={16} />{t.installApp}
        </Btn>
      )}

      {showHelp && (
        <Modal title={t.installHowTitle} onClose={() => setShowHelp(false)}>
          <div className="space-y-4 text-sm text-slate-700">
            <div>
              <h4 className="mb-1.5 font-bold text-green-900">{t.installAndroid}</h4>
              <ol className="list-decimal space-y-1 ps-5">
                <li>{t.installAndroidStep1}</li>
                <li>{t.installAndroidStep2}</li>
              </ol>
            </div>
            <div>
              <h4 className="mb-1.5 font-bold text-green-900">{t.installIphone}</h4>
              <ol className="list-decimal space-y-1 ps-5">
                <li>{t.installIphoneStep1}</li>
                <li>{t.installIphoneStep2}</li>
              </ol>
            </div>
            <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-green-800">
              {t.installAlreadyNote}
            </p>
            <div className="flex justify-end">
              <Btn variant="ghost" onClick={() => setShowHelp(false)}>{t.close}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Settings-page card with a clear Install App button. Hidden when installed. */
export function InstallAppCard({ t }: { t: Dict }) {
  const { installed } = useInstall();
  if (installed) return null;
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-100 text-green-800">
          <Smartphone size={20} />
        </span>
        <div className="min-w-0">
          <h3 className="font-bold">{t.installApp}</h3>
          <p className="mt-0.5 text-sm text-slate-500">{t.installAppDesc}</p>
        </div>
      </div>
      <div className="mt-4">
        <InstallAppButton t={t} variant="card" />
      </div>
    </Card>
  );
}
