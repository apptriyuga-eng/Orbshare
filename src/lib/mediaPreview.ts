export type PreviewKind = 'video' | 'audio' | 'image' | 'pdf' | 'text' | 'binary';

const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'm4v', 'mkv', 'ogv']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus']);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif', 'bmp']);
const PDF_EXTS = new Set(['pdf']);
const TEXT_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'html',
  'htm',
  'css',
  'scss',
  'xml',
  'yml',
  'yaml',
  'log',
  'sh',
  'sql',
  'toml',
  'ini',
  'env',
  'rs',
  'go',
  'java',
  'kt',
  'swift',
  'c',
  'cpp',
  'h',
]);

export function getFileExtension(name: string): string {
  const trimmed = name.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return '';
  return trimmed.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function classifyPreviewKind(name: string, mimeType = ''): PreviewKind {
  const mime = mimeType.toLowerCase().split(';')[0].trim();
  const ext = getFileExtension(name);

  if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) return 'audio';
  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) return 'image';
  if (mime === 'application/pdf' || PDF_EXTS.has(ext)) return 'pdf';
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/javascript' ||
    mime === 'application/xml' ||
    mime === 'application/x-yaml' ||
    TEXT_EXTS.has(ext)
  ) {
    return 'text';
  }
  return 'binary';
}

export function formatExtensionBadge(name: string, mimeType = ''): string {
  const ext = getFileExtension(name);
  if (ext) return ext.slice(0, 6).toUpperCase();
  const mime = mimeType.toLowerCase().split('/')[1]?.split(';')[0]?.trim();
  if (mime && mime !== 'octet-stream') return mime.slice(0, 6).toUpperCase();
  return 'FILE';
}

export function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function extractFirstHttpUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const cleaned = match[0].replace(/[.,;:!?)\]>]+$/, '');
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface TextToken {
  type: 'text' | 'url';
  value: string;
}

export function tokenizeLinks(text: string): TextToken[] {
  const urlRegex = /https?:\/\/[^\s<>"']+/gi;
  const tokens: TextToken[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === 'text') prev.value += value;
    else tokens.push({ type: 'text', value });
  };

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushText(text.slice(lastIndex, match.index));
    }
    const rawUrl = match[0];
    const trimmedUrl = rawUrl.replace(/[.,;:!?)\]>]+$/, '');
    const trailing = rawUrl.slice(trimmedUrl.length);
    let safeHref: string | null = null;
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeHref = parsed.toString();
      }
    } catch {
      safeHref = null;
    }

    if (safeHref) {
      tokens.push({ type: 'url', value: safeHref });
    } else {
      pushText(trimmedUrl);
    }
    if (trailing) {
      pushText(trailing);
    }
    lastIndex = match.index + rawUrl.length;
  }

  if (lastIndex < text.length) {
    pushText(text.slice(lastIndex));
  }
  return tokens;
}

export function clampBatteryPercent(level: number): number {
  if (!Number.isFinite(level)) return 0;
  const pct = level <= 1 ? level * 100 : level;
  return Math.max(0, Math.min(100, Math.round(pct)));
}
