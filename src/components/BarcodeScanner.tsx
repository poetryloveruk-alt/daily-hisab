import { useEffect, useRef, useState } from 'react';
import { CameraOff, X } from 'lucide-react';
import type { Dict } from '../lib/i18n';
import { normalizeBarcode } from '../lib/barcode';
import { Btn, Modal } from './ui';

export interface ScanResult { ok: boolean; message: string }

/**
 * Camera barcode scanner. Uses the native BarcodeDetector where available
 * (Android Chrome); otherwise lazy-loads @zxing/browser only when scanning
 * starts (iOS Safari / desktop), so the main bundle stays lean.
 * Continuous mode keeps the camera open for the next item; the same code is
 * ignored for 1.5s so one label held in view does not add many times.
 */
export default function BarcodeScanner({ t, title, continuous, onCode, onClose }: {
  t: Dict;
  title: string;
  continuous: boolean;
  onCode: (code: string) => ScanResult;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<ScanResult | null>(null);
  const [fatal, setFatal] = useState('');
  const lastRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let zxingControls: { stop: () => void } | null = null;

    const beep = () => {
      try {
        const Ctx = window.AudioContext
          || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 1568;
        gain.gain.value = 0.08;
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
        osc.onended = () => void ctx.close();
      } catch { /* sound is a bonus, never block scanning */ }
      navigator.vibrate?.(60);
    };

    const handle = (raw: string) => {
      const code = normalizeBarcode(raw);
      if (!code || stopped) return;
      const now = Date.now();
      if (lastRef.current.code === code && now - lastRef.current.at < 1500) return;
      lastRef.current = { code, at: now };
      const result = onCodeRef.current(code);
      if (result.ok) beep();
      setStatus(result);
      if (!continuous && result.ok) closeRef.current();
    };

    const start = async () => {
      const video = videoRef.current;
      if (!video) return;
      if (!navigator.mediaDevices?.getUserMedia) {
        setFatal(t.cameraUnsupported);
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }, audio: false,
        });
      } catch {
        if (!stopped) setFatal(t.cameraDenied);
        return;
      }
      if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const Detector = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
        };
      }).BarcodeDetector;

      if (Detector) {
        let detector: InstanceType<typeof Detector>;
        try {
          detector = new Detector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'],
          });
        } catch {
          detector = new Detector();
        }
        const tick = async () => {
          if (stopped) return;
          try {
            const found = await detector.detect(video);
            if (found.length) handle(found[0].rawValue);
          } catch { /* frame not ready yet */ }
          raf = requestAnimationFrame(() => void tick());
        };
        void tick();
      } else {
        // Lazy chunk: only phones/browsers without BarcodeDetector pay for it.
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (stopped) return;
        const reader = new BrowserMultiFormatReader();
        zxingControls = await reader.decodeFromVideoElement(video, (result) => {
          if (result) handle(result.getText());
        });
      }
    };

    void start();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      zxingControls?.stop();
      stream?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        {fatal ? (
          <p className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-3 text-sm font-semibold text-red-700">
            <CameraOff size={18} className="mt-0.5 shrink-0" />{fatal}
          </p>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
              <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
              <div className="pointer-events-none absolute inset-x-8 top-1/4 bottom-1/4 rounded-lg border-2 border-white/70" />
            </div>
            <p className="text-center text-xs text-slate-500">{t.pointCamera}</p>
          </>
        )}
        {status && (
          <p aria-live="polite"
            className={`rounded-xl px-3 py-2 text-center text-sm font-bold ${status.ok
              ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
            {status.message}
          </p>
        )}
        <div className="flex justify-center">
          <Btn variant="soft" onClick={onClose}><X size={16} />{continuous ? t.stopScanning : t.close}</Btn>
        </div>
      </div>
    </Modal>
  );
}
