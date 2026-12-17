import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EQUIPMENT_CHOICES, parseEquipmentId } from "./formLogic";

const barcodeSupported = () => typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

export function ScanScreen({ onFound }: { onFound: (equipmentId: string) => void }) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState(false);
  const supported = barcodeSupported();

  useEffect(() => {
    if (!scanning || !window.BarcodeDetector) {
      return;
    }
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (media) => {
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        const video = videoRef.current;
        if (!video) {
          return;
        }
        video.srcObject = media;
        await video.play();
        timer = setInterval(async () => {
          if (video.readyState < 2) {
            return;
          }
          const codes = await detector.detect(video).catch(() => []);
          const found = codes.map((code) => parseEquipmentId(code.rawValue)).find((id): id is string => id !== null);
          if (found) {
            setScanning(false);
            onFound(found);
          }
        }, 300);
      })
      .catch((error: unknown) => {
        setCameraError(error instanceof Error ? error.message : String(error));
        setScanning(false);
      });
    return () => {
      cancelled = true;
      if (timer) {
        clearInterval(timer);
      }
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [scanning, onFound]);

  const submitManual = () => {
    const id = parseEquipmentId(manual);
    setManualError(id === null);
    if (id) {
      onFound(id);
    }
  };

  return (
    <div className="screen">
      <h1 className="screen__title">{t("scan.title")}</h1>
      {supported ? (
        <div className="scanner">
          <video ref={videoRef} className={scanning ? "scanner__video" : "scanner__video scanner__video--idle"} muted playsInline aria-hidden={!scanning} />
          {scanning && <div className="scanner__frame" aria-hidden="true" />}
          <button type="button" className="button button--primary button--block" onClick={() => setScanning((value) => !value)}>
            {scanning ? t("scan.stop") : t("scan.start")}
          </button>
        </div>
      ) : (
        <p className="banner banner--info">{t("scan.unsupported")}</p>
      )}
      {cameraError && (
        <p className="banner banner--error" role="alert">
          {t("scan.cameraError", { message: cameraError })}
        </p>
      )}
      <form
        className="form card"
        onSubmit={(event) => {
          event.preventDefault();
          submitManual();
        }}
      >
        <label>
          {t("scan.manual")}
          <input value={manual} onChange={(event) => setManual(event.target.value)} placeholder="P-101" autoCapitalize="characters" aria-invalid={manualError} />
        </label>
        {manualError && <p className="field-error">{t("scan.invalid")}</p>}
        <button type="submit" className="button button--primary button--block">
          {t("scan.lookup")}
        </button>
      </form>
      <h2 className="subtitle">{t("scan.quick")}</h2>
      <div className="chips chips--buttons">
        {EQUIPMENT_CHOICES.map((id) => (
          <button key={id} type="button" className="chip chip--button" onClick={() => onFound(id)}>
            {id}
          </button>
        ))}
      </div>
    </div>
  );
}
