import { useCallback, useEffect, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, Film, Loader2 } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Filesystem } from "@capacitor/filesystem";
import { FilePicker } from "@capawesome/capacitor-file-picker";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { extractAudioFromVideo } from "@/lib/audioProcessor";
import { Track } from "@/pages/Index";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Link2 } from "lucide-react";
import { downloadTikTok, extractTikTokLink, resolveTikTok } from "@/lib/tiktokImport";
import { normalizeNativeFilePath, reportImportDiagnostic, runImportStage, subscribeImportDiagnostics } from '@/lib/importDiagnostics';

const isNative = Capacitor.isNativePlatform();

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === 'object' && error !== null) {
    const detail = error as { message?: unknown; code?: unknown };
    return `${String(detail.message ?? JSON.stringify(error))}${detail.code ? ` (code: ${String(detail.code)})` : ''}`;
  }
  return String(error);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not convert video data'));
    reader.readAsDataURL(blob);
  });
}

interface FileUploadProps {
  onTrackExtracted: (track: Track) => void;
  isProcessing: boolean;
  setIsProcessing: (processing: boolean) => void;
}

export const FileUpload = ({ onTrackExtracted, isProcessing, setIsProcessing }: FileUploadProps) => {
  const [progress, setProgress] = useState(0);
  const [currentFileName, setCurrentFileName] = useState("");
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueIndex, setQueueIndex] = useState(0);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  useEffect(() => subscribeImportDiagnostics(message => {
    setDiagnostics(previous => [...previous.slice(-4), message]);
  }), []);

  const processQueue = async (files: File[], nativeSourcePath?: string, identity?: { title?: string; artist?: string }) => {
    if (files.length === 0) return;
    setIsProcessing(true);
    setQueueTotal(files.length);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setQueueIndex(i + 1);
      setCurrentFileName(file.name);
      setProgress(0);
      try {
        const track = await extractAudioFromVideo(file, (p) => setProgress(p), nativeSourcePath);
        onTrackExtracted(identity ? { ...track, title: identity.title || track.title, artist: identity.artist || track.artist } : track);
      } catch (error) {
        console.error('Error processing video:', file.name, error);
        toast.error(reportImportDiagnostic(error), { duration: 15000 });
      }
      // Give the WebView a beat to release memory between videos (iOS)
      await new Promise((r) => setTimeout(r, 300));
    }

    setIsProcessing(false);
    setProgress(0);
    setCurrentFileName("");
    setQueueTotal(0);
    setQueueIndex(0);
  };

  // Native (iOS/Android): use the system video picker (gallery only, no camera)
  const pickNativeVideo = async () => {
    if (isProcessing) return;
    setDiagnostics([]);
    setIsProcessing(true);
    try {
      const result = await runImportStage('File selection', () => FilePicker.pickVideos({ readData: false, limit: 1 }));
      const picked = result.files?.[0];
      if (!picked) return;

      const file = await runImportStage('Reading video for audio extraction', async () => {
        if (!picked.path) throw new Error('No file path returned by the video picker');
        const nativePath = normalizeNativeFilePath(picked.path);
        try {
          // iOS WKWebView rejects fetch() on convertFileSrc URLs (HTTP 0): read via the native bridge instead.
          const { data } = await Filesystem.readFile({ path: nativePath });
          const base64 = typeof data === 'string' ? data : await blobToBase64(data);
          const blob = base64ToBlob(base64, picked.mimeType || 'video/mp4');
          return new File([blob], picked.name || 'video.mp4', {
            type: picked.mimeType || 'video/mp4',
          });
        } catch (error) {
          const size = picked.size != null ? `${picked.size} bytes` : 'unknown size';
          throw new Error(`Could not read "${nativePath}" (${size}): ${describeError(error)}`);
        }
      });

      await processQueue([file], picked.path);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.toLowerCase().includes('cancel')) return;
      console.error('Native video picker error:', error);
      toast.error(reportImportDiagnostic(error), { duration: 15000 });
    } finally {
      setIsProcessing(false);
    }
  };

  const [link, setLink] = useState("");
  const importFromLink = async () => {
    if (isProcessing) return;
    const tiktokLink = extractTikTokLink(link);
    if (!tiktokLink) { toast.error("Paste a TikTok video link"); return; }
    setDiagnostics([]);
    setIsProcessing(true);
    setCurrentFileName("TikTok link");
    try {
      const video = await runImportStage('TikTok lookup', () => resolveTikTok(tiktokLink));
      const downloaded = await runImportStage('TikTok download', () => downloadTikTok(video));
      let file = downloaded.file;
      if (!file && downloaded.nativePath) {
        const nativePath = normalizeNativeFilePath(downloaded.nativePath);
        file = await runImportStage('Reading video for audio extraction', async () => {
          const { data } = await Filesystem.readFile({ path: nativePath });
          const base64 = typeof data === 'string' ? data : await blobToBase64(data);
          return new File([base64ToBlob(base64, 'video/mp4')], 'tiktok.mp4', { type: 'video/mp4' });
        });
      }
      if (!file) throw new Error('No video was downloaded');
      await processQueue([file], downloaded.nativePath, { title: video.title, artist: video.artist });
      setLink("");
    } catch (error) {
      console.error('TikTok link import error:', error);
      toast.error(reportImportDiagnostic(error), { duration: 15000 });
    } finally {
      setIsProcessing(false);
    }
  };

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles && acceptedFiles.length > 0) {
      setDiagnostics([]);
      processQueue(acceptedFiles);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'video/*': ['.mp4', '.avi', '.mov', '.mkv', '.webm', '.m4v']
    },
    multiple: true,
    disabled: isProcessing || isNative
  });

  const rootProps = isNative
    ? { onClick: pickNativeVideo }
    : getRootProps();

  return (
    <div className="w-full">
      {diagnostics.length > 0 && (
        <div role="alert" className="mb-4 space-y-2 rounded-md border border-destructive/50 bg-card p-3 text-sm text-foreground select-text">
          <p className="font-semibold">Import diagnostics (temporary)</p>
          {diagnostics.map((message, index) => <p key={index} className="whitespace-pre-wrap break-words">{message}</p>)}
        </div>
      )}
      <div className="space-y-3">
        <section
          className="import-option"
          aria-labelledby="import-link-heading"
          style={{ scrollMarginTop: 'calc(env(safe-area-inset-top) + 6rem)' }}
        >
          <div className="import-option-head">
            <span className="import-option-icon" aria-hidden="true"><Link2 className="h-4 w-4" /></span>
            <div className="min-w-0">
              <h3 id="import-link-heading" className="text-sm font-semibold leading-tight">From a TikTok link</h3>
              <p className="truncate text-xs text-muted-foreground">Paste the link of a public video</p>
            </div>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); importFromLink(); }}
          >
            <Input
              aria-label="TikTok link"
              placeholder="Paste a TikTok link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              disabled={isProcessing}
              className="import-option-field"
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' })}
            />
            <Button type="submit" disabled={isProcessing || !link.trim()} className="import-option-action">
              Import
            </Button>
          </form>
        </section>

        <section
          {...rootProps}
          aria-labelledby="import-file-heading"
          className={`import-option cursor-pointer ${isDragActive ? 'is-drag-active' : ''} ${isProcessing ? 'cursor-not-allowed' : ''}`}
        >
          {!isNative && <input {...getInputProps()} />}
          <div className="import-option-head">
            <span className="import-option-icon" aria-hidden="true"><Film className="h-4 w-4" /></span>
            <div className="min-w-0">
              <h3 id="import-file-heading" className="text-sm font-semibold leading-tight">
                {isDragActive ? 'Drop your video here' : 'From your gallery'}
              </h3>
              <p className="truncate text-xs text-muted-foreground">MP4 · MOV · MKV · WEBM · AVI · M4V</p>
            </div>
          </div>
          {isProcessing ? (
            <div className="flex items-center gap-3" role="status">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="truncate text-sm font-medium">Processing {currentFileName}</p>
                <Progress value={progress} className="h-1.5 w-full" />
              </div>
              <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {Math.round(progress)}%{queueTotal > 1 ? ` · ${queueIndex}/${queueTotal}` : ''}
              </p>
            </div>
          ) : (
            <div className="flex gap-2">
              <span className="import-option-field import-option-field--static">Choose a video</span>
              <Button type="button" className="import-option-action">
                <Upload className="mr-1.5 h-4 w-4" />
                Browse
              </Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};