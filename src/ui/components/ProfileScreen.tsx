import { useEffect, useState } from "react";
import type { ProfileDto, SourceDto } from "../../shared/types";

interface ProfileScreenProps {
  profile: ProfileDto | null;
  sources: SourceDto[];
  collecting: boolean;
  collectMessage: string | null;
  onSaveProfile: (interestText: string) => Promise<void>;
  onToggleSource: (id: string, enabled: boolean) => Promise<void>;
  onCollectNow: () => Promise<void>;
}

export function ProfileScreen({
  profile,
  sources,
  collecting,
  collectMessage,
  onSaveProfile,
  onToggleSource,
  onCollectNow,
}: ProfileScreenProps) {
  const [draft, setDraft] = useState(profile?.interestText ?? "");
  const [saveLabel, setSaveLabel] = useState<"保存" | "保存中…" | "保存済み">(
    "保存",
  );

  useEffect(() => {
    if (profile?.interestText !== undefined) {
      setDraft(profile.interestText);
    }
  }, [profile?.interestText]);

  const handleSave = async () => {
    if (!draft.trim()) return;
    setSaveLabel("保存中…");
    try {
      await onSaveProfile(draft);
      setSaveLabel("保存済み");
      window.setTimeout(() => setSaveLabel("保存"), 1400);
    } catch {
      setSaveLabel("保存");
    }
  };

  return (
    <div className="screen">
      <div className="scroll-area">
        <div className="section">
          <div className="section-head">
            <span className="section-title">Interest Profile</span>
            <button
              type="button"
              className="section-action"
              onClick={handleSave}
              disabled={saveLabel === "保存中…"}
            >
              {saveLabel}
            </button>
          </div>
          <textarea
            className="profile-box"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="興味プロファイル"
          />
        </div>

        <div className="section">
          <div className="section-head">
            <span className="section-title">Sources</span>
            <button
              type="button"
              className="section-action"
              onClick={onCollectNow}
              disabled={collecting}
            >
              {collecting ? "取得中…" : "今すぐ取得"}
            </button>
          </div>

          <div className="source-list">
            {sources.map((src) => (
              <button
                type="button"
                role="switch"
                aria-checked={src.enabled}
                aria-label={src.name}
                className="source-row"
                key={src.id}
                onClick={() => onToggleSource(src.id, !src.enabled)}
              >
                <span className="source-row-label">
                  <span className="source-name">{src.name}</span>
                  <span className="source-kind">{src.kind}</span>
                </span>
                <span
                  className={`toggle${src.enabled ? " on" : ""}`}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          {collectMessage && <p className="subtle-note">{collectMessage}</p>}
        </div>
      </div>
    </div>
  );
}
