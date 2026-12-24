import { useEffect, useId, useRef } from "react";
import { Copy, ExternalLink, X } from "lucide-react";
import type { LightboxPayload } from "../types/studio";
import { copyText } from "../api/client";

interface LightboxDialogProps {
  item: LightboxPayload | null;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function LightboxDialog({ item, onClose, onNotify }: LightboxDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pointerDownOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (item) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [item]);

  // Safari fallback when closedBy is not yet natively supported on HTMLDialogElement
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    if (supportsClosedBy) return;

    const isOutside = (ev: PointerEvent): boolean => {
      const rect = dialog.getBoundingClientRect();
      return (
        ev.clientX < rect.left ||
        ev.clientX > rect.right ||
        ev.clientY < rect.top ||
        ev.clientY > rect.bottom
      );
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownOutsideRef.current = isOutside(ev);
    };

    const handlePointerUp = (ev: PointerEvent) => {
      if (pointerDownOutsideRef.current && isOutside(ev) && dialog.open) {
        dialog.close();
      }
      pointerDownOutsideRef.current = false;
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const handleCopyText = async () => {
    if (!item?.textContent) return;
    const ok = await copyText(item.textContent);
    onNotify(ok ? "已复制文本内容" : "复制失败", !ok);
  };

  return (
    <dialog
      ref={dialogRef}
      className="cf-lightbox"
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      {item && (
        <div className="lightbox-shell">
          <div className="lightbox-header">
            <div style={{ minWidth: 0 }}>
              <h3 id={titleId} className="lightbox-title">
                {item.title}
              </h3>
              {item.subtitle && <div className="lightbox-sub mono">{item.subtitle}</div>}
            </div>
            <div className="pill-group">
              {item.kind === "text" && item.textContent && (
                <button type="button" className="btn btn-sm" onClick={handleCopyText}>
                  <Copy size={14} /> 复制
                </button>
              )}
              {item.url && (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                  style={{ textDecoration: "none" }}
                >
                  <ExternalLink size={14} /> 新窗口打开
                </a>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => dialogRef.current?.close()}
                aria-label="关闭预览"
              >
                <X size={15} /> 关闭
              </button>
            </div>
          </div>

          <div className="lightbox-body">
            {item.kind === "image" && item.url && (
              <img src={item.url} alt={item.title} />
            )}
            {item.kind === "video" && item.url && (
              <video src={item.url} controls autoPlay playsInline />
            )}
            {item.kind === "audio" && item.url && (
              <div style={{ width: "100%", maxWidth: 540, padding: "24px 8px" }}>
                <audio src={item.url} controls autoPlay style={{ width: "100%" }} />
              </div>
            )}
            {item.kind === "text" && (
              <div style={{ width: "100%" }}>
                {item.truncated && (
                  <div className="badge badge-amber" style={{ marginBottom: 10 }}>
                    文件较大，仅展示前 512KB 内容
                  </div>
                )}
                <pre>{item.textContent ?? ""}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
