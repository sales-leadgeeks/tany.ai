"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { UploadCloud, RotateCcw } from "lucide-react";

import { useToast } from "@/components/admin/ToastProvider";
import { translateApiMessage } from "@/lib/api-messages";
import { useI18n } from "@/lib/i18n/client";
import type { Translate } from "@/lib/i18n/translator";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { STATUS_TONES } from "./ui/status-message";

// SVG is off by default in the API (ALLOW_SVG), so it is not offered here.
const ACCEPTED_TYPES = "image/png,image/jpeg,image/webp";

type UploadResponse = {
  url: string;
  key: string;
  contentType: string;
  size: number;
};

type ImageUploaderProps = {
  value?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  id?: string;
  name?: string;
  accept?: string;
  disabled?: boolean;
  /** Shown in place of the preview when there is no image or it fails to load. */
  fallback?: ReactNode;
  /** Previews the image as a circle, for avatars. */
  round?: boolean;
};

type UploadState = {
  isUploading: boolean;
  progress: number | null;
  error: string | null;
};

const initialState: UploadState = {
  isUploading: false,
  progress: null,
  error: null,
};

function extractErrorMessage(t: Translate, xhr: XMLHttpRequest): string {
  if (xhr.responseType === "json" && xhr.response) {
    const errorBody = xhr.response.error;
    if (errorBody && typeof errorBody.message === "string") {
      return translateApiMessage(t, errorBody.message);
    }
  }
  try {
    const raw = typeof xhr.response === "string" && xhr.response ? xhr.response : typeof xhr.responseText === "string" ? xhr.responseText : "";
    if (raw) {
      const payload = JSON.parse(raw);
      if (payload?.error?.message) {
        return translateApiMessage(t, String(payload.error.message));
      }
    }
  } catch {
    /* ignore */
  }
  if (xhr.status === 0) {
    return t("content.upload.offline");
  }
  return t("content.upload.failed", { status: xhr.status });
}

export function ImageUploader({
  value,
  onChange,
  onBlur,
  id,
  name,
  accept = ACCEPTED_TYPES,
  disabled = false,
  fallback,
  round = false,
}: ImageUploaderProps) {
  const { t } = useI18n();
  const pushToast = useToast();
  const [state, setState] = useState<UploadState>(initialState);
  const [objectURL, setObjectURL] = useState<string | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (objectURL && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectURL);
      }
    };
  }, [objectURL]);

  const updateObjectURL = useCallback((next: string | null) => {
    setObjectURL((current) => {
      if (current && current !== next && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(current);
      }
      return next;
    });
  }, []);

  const handleManualChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    updateObjectURL(null);
    onChange(next);
  };

  const resetInput = () => {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const handleUpload = useCallback(
    (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      updateObjectURL(objectUrl);
      setLastFile(file);
      setState({ isUploading: true, progress: 0, error: null });

      const formData = new FormData();
      formData.append("file", file);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/admin/uploads");
      xhr.withCredentials = true;
      xhr.responseType = "json";

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          setState((prev) => ({ ...prev, progress: percent }));
        } else {
          setState((prev) => ({ ...prev, progress: null }));
        }
      };

      xhr.onerror = () => {
        const message = extractErrorMessage(t, xhr);
        setState({ isUploading: false, progress: null, error: message });
        pushToast({ type: "error", message });
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const payload = xhr.response ?? {};
          const data: UploadResponse | undefined = payload?.data ?? payload;
          if (data && typeof data.url === "string") {
            updateObjectURL(null);
            onChange(data.url);
            pushToast({ type: "success", message: t("content.upload.done") });
            setState({ isUploading: false, progress: null, error: null });
            resetInput();
            return;
          }
          const message = t("content.upload.badResponse");
          setState({ isUploading: false, progress: null, error: message });
          pushToast({ type: "error", message });
        } else {
          const message = extractErrorMessage(t, xhr);
          setState({ isUploading: false, progress: null, error: message });
          pushToast({ type: "error", message });
        }
      };

      xhr.send(formData);
    },
    [onChange, pushToast, updateObjectURL, t],
  );

  const onFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    handleUpload(file);
    resetInput();
  };

  const triggerFilePicker = () => {
    inputRef.current?.click();
  };

  const retryUpload = () => {
    if (lastFile) {
      handleUpload(lastFile);
    }
  };

  const preview = objectURL ?? value ?? "";
  const previewFailed = Boolean(preview) && failedSrc === preview;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          id={id}
          name={name}
          value={preview}
          onChange={handleManualChange}
          onBlur={onBlur}
          placeholder="https://"
          disabled={state.isUploading || disabled}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={triggerFilePicker}
          disabled={state.isUploading || disabled}
        >
          <UploadCloud aria-hidden="true" className="h-4 w-4" /> {t("content.upload.button")}
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={onFileSelect}
        data-testid="image-uploader-input"
      />
      <p className="text-xs text-muted-foreground">{t("content.upload.hint")}</p>
      {state.isUploading ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("content.upload.uploading")}</span>
            {typeof state.progress === "number" ? <span>{state.progress}%</span> : null}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${state.progress ?? 100}%` }}
            />
          </div>
        </div>
      ) : null}
      {state.error ? (
        <div role="alert" className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs ${STATUS_TONES.error}`}>
          <span>{state.error}</span>
          {lastFile ? (
            <button type="button" className="inline-flex shrink-0 items-center gap-1 font-semibold underline" onClick={retryUpload}>
              <RotateCcw aria-hidden="true" className="h-3 w-3" /> {t("common.retry")}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center justify-center rounded-lg border border-dashed border-border bg-muted/50 p-3 text-xs text-muted-foreground">
        {preview && !previewFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={(img) => {
              // Catch failures that happened before hydration attached onError.
              if (img && img.complete && img.naturalWidth === 0) setFailedSrc(preview);
            }}
            src={preview}
            onError={() => setFailedSrc(preview)}
            alt={t("content.upload.preview")}
            className={round ? "h-32 w-32 rounded-full object-cover" : "max-h-40 w-full rounded-md object-cover"}
          />
        ) : round ? (
          <span
            role="img"
            aria-label={t("content.upload.initials")}
            className="flex h-32 w-32 items-center justify-center rounded-full bg-muted text-2xl font-semibold text-foreground"
          >
            {fallback}
          </span>
        ) : (
          <span>{previewFailed ? (fallback ?? t("content.upload.broken")) : t("content.upload.none")}</span>
        )}
      </div>
    </div>
  );
}
