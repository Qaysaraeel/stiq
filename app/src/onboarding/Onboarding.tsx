import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { motion, useReducedMotion } from "motion/react";
import type { Access, AccessState } from "../island/types";
import { TRY_TEXT, tryStatus } from "./status";
import appIcon from "../../src-tauri/icons/128x128@2x.png";

type Source = "shots" | "clip";
const OFF: AccessState = { shots: "off", clip: "off" };
const LAST = 2;

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [access, setAccess] = useState<AccessState>(OFF);
  const [busy, setBusy] = useState<Source | null>(null);
  const [captured, setCaptured] = useState(false);
  const [autostart, setAutostart] = useState(true);
  const reduce = useReducedMotion();

  useEffect(() => {
    invoke<AccessState>("get_access").then(setAccess);
    const changed = listen<AccessState>("access-changed", (e) => setAccess(e.payload));
    const added = listen("item-added", () => setCaptured(true));
    return () => {
      changed.then((f) => f());
      added.then((f) => f());
    };
  }, []);

  // Turning screenshots on can wait on macOS's permission prompt.
  const toggle = async (source: Source) => {
    setBusy(source);
    try {
      setAccess(await invoke<AccessState>("set_capture", { source, on: access[source] === "off" }));
    } finally {
      setBusy(null);
    }
  };

  const next = () => (step === LAST ? invoke("finish_onboarding", { autostart }) : setStep(step + 1));

  return (
    <main className="ob">
      <div className="ob-titlebar" data-tauri-drag-region />
      <motion.section
        key={step}
        className="ob-page"
        aria-label={`Langkah ${step + 1} dari 3`}
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18 }}
      >
        {step === 0 && <Welcome />}
        {step === 1 && (
          <>
            <ShieldGlyph />
            <h1>Pilih yang boleh ditangkap</h1>
            <p className="ob-sub">macOS meminta izin saat kamu menyalakannya.</p>
            <div className="ob-group">
              <Row
                label="Screenshot"
                hint="Screenshot baru dari folder simpanan screenshot."
                state={access.shots}
                busy={busy === "shots"}
                onToggle={() => toggle("shots")}
              />
              <Row
                label="Teks dan gambar yang disalin"
                hint="Isi dari pengelola kata sandi dilewati."
                state={access.clip}
                busy={busy === "clip"}
                onToggle={() => toggle("clip")}
                source="clip"
              />
            </div>
            <p className="ob-note">Bisa diubah kapan saja dari ikon Stiq di menu bar.</p>
          </>
        )}
        {step === 2 && (
          <>
            <ViewfinderGlyph />
            <h1>Coba sekarang</h1>
            <p className="ob-sub">
              Tekan <Keys k={["⇧", "⌘", "4"]} /> atau salin sesuatu.
            </p>
            <TryStatus access={access} captured={captured} />
            <div className="ob-group">
              <Row label="Jalankan Stiq saat login" state={autostart ? "on" : "off"} onToggle={() => setAutostart((v) => !v)} />
            </div>
          </>
        )}
      </motion.section>
      <footer className="ob-foot">
        {step > 0 && (
          <button className="ob-btn" onClick={() => setStep(step - 1)}>
            Kembali
          </button>
        )}
        {/* Default button: focused so Return activates it, as in native sheets. */}
        <button key={step} className="ob-btn ob-default" onClick={next} autoFocus>
          {step === LAST ? "Selesai" : "Lanjut"}
        </button>
      </footer>
    </main>
  );
}

function Welcome() {
  return (
    <>
      <img className="ob-appicon" src={appIcon} alt="" />
      <h1>Selamat datang di Stiq</h1>
      <p className="ob-sub">Yang kamu salin dan screenshot tergantung rapi di atas layar, siap dipakai lagi.</p>
      <ul className="ob-features">
        <Feature title="Tertangkap otomatis" icon={<CopyGlyph />}>
          Teks, gambar, dan screenshot masuk ke jemuran tanpa langkah tambahan.
        </Feature>
        <Feature title="Selalu di atas layar" icon={<RopeGlyph />}>
          Buka dengan <Keys k={["⌥", "Space"]} />, lalu seret kartu ke app lain.
        </Feature>
        <Feature title="Hanya di Mac ini" icon={<LockGlyph />}>
          Tidak ada yang dikirim ke internet.
        </Feature>
      </ul>
    </>
  );
}

function Feature({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li>
      {icon}
      <b>{title}</b>
      <span>{children}</span>
    </li>
  );
}

function TryStatus({ access, captured }: { access: AccessState; captured: boolean }) {
  const st = tryStatus(access, captured);
  return (
    <div className={`ob-status ${st}`} role="status" aria-live="polite">
      {st === "menunggu" && <span className="ob-spinner" aria-hidden />}
      {st === "berhasil" && (
        <svg className="ob-check" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.3 14.2-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7Z" />
        </svg>
      )}
      <span>{TRY_TEXT[st]}</span>
    </div>
  );
}

const Keys = ({ k }: { k: string[] }) => (
  <>
    {k.map((key, i) => (
      <span key={key}>
        {i > 0 && " "}
        <kbd>{key}</kbd>
      </span>
    ))}
  </>
);

type RowProps = { label: string; hint?: string; state: Access; busy?: boolean; onToggle: () => void; source?: Source };

/// One System Settings style row: text on the left, a small switch on the right.
function Row({ label, hint, state, busy, onToggle, source }: RowProps) {
  return (
    <div className="ob-row">
      <div className="ob-text">
        {label}
        {hint && <span>{hint}</span>}
        {busy && <span>Menunggu izin…</span>}
        {state === "denied" && (
          <span className="ob-denied">
            Akses ditolak.
            <button className="ob-link" onClick={() => invoke("open_privacy_settings", { source })}>
              Buka Pengaturan Sistem…
            </button>
          </span>
        )}
      </div>
      <button className="ob-switch" role="switch" aria-label={label} aria-checked={state !== "off"} aria-busy={busy} disabled={busy} onClick={onToggle} />
    </div>
  );
}

const glyph = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const CopyGlyph = () => (
  <svg {...glyph} strokeWidth={1.5}>
    <rect x="7" y="7" width="12" height="14" rx="2.5" />
    <path d="M15 7V5.5A2.5 2.5 0 0 0 12.5 3h-5A2.5 2.5 0 0 0 5 5.5v9A2.5 2.5 0 0 0 7.5 17" />
  </svg>
);
const RopeGlyph = () => (
  <svg {...glyph} strokeWidth={1.5}>
    <path d="M2 6c5 5 15 5 20 0" />
    <path d="M6.5 8.6V10.5M17.5 8.6V10.5" />
    <rect x="4" y="10.5" width="5" height="7" rx="1.2" transform="rotate(-6 6.5 10.5)" />
    <rect x="15" y="10.5" width="5" height="6" rx="1.2" transform="rotate(5 17.5 10.5)" />
  </svg>
);
const LockGlyph = () => (
  <svg {...glyph} strokeWidth={1.5}>
    <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);
const ShieldGlyph = () => (
  <svg {...glyph} className="ob-glyph" strokeWidth={1.3}>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.8 7 9.5 4.1-1.7 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </svg>
);
const ViewfinderGlyph = () => (
  <svg {...glyph} className="ob-glyph" strokeWidth={1.3}>
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
