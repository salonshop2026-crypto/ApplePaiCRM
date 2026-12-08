/**
 * YouTube Utility Module for ApplePai CRM
 *
 * Safely parses, validates, and extracts YouTube video IDs from various
 * YouTube URL formats including YouTube Shorts, youtu.be shortlinks, standard
 * watch URLs, mobile URLs, and embed URLs.
 *
 * Prevents malicious input from being passed into iframe sources by strictly
 * validating YouTube's 11-character video ID specification.
 */

// Official YouTube Video ID regex: exactly 11 base64-like characters [a-zA-Z0-9_-]
const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts the 11-character YouTube video ID from a URL or raw ID string.
 * Returns null if the URL is invalid or not from a recognized YouTube domain.
 */
export function extractYouTubeVideoId(input: string | null | undefined): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Direct 11-character video ID match
  if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    // Ensure protocol exists for standard URL constructor
    const urlString = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;

    const parsed = new URL(urlString);
    const hostname = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');

    // 1. youtu.be/VIDEO_ID
    if (hostname === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0]?.split('?')[0];
      if (id && YOUTUBE_VIDEO_ID_REGEX.test(id)) {
        return id;
      }
    }

    // 2. youtube.com or youtube-nocookie.com
    if (hostname === 'youtube.com' || hostname === 'youtube-nocookie.com') {
      // /shorts/VIDEO_ID
      const shortsMatch = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})(?:\/|\?|#|$)/);
      if (shortsMatch && shortsMatch[1] && YOUTUBE_VIDEO_ID_REGEX.test(shortsMatch[1])) {
        return shortsMatch[1];
      }

      // /embed/VIDEO_ID
      const embedMatch = parsed.pathname.match(/^\/embed\/([a-zA-Z0-9_-]{11})(?:\/|\?|#|$)/);
      if (embedMatch && embedMatch[1] && YOUTUBE_VIDEO_ID_REGEX.test(embedMatch[1])) {
        return embedMatch[1];
      }

      // /v/VIDEO_ID
      const vMatch = parsed.pathname.match(/^\/v\/([a-zA-Z0-9_-]{11})(?:\/|\?|#|$)/);
      if (vMatch && vMatch[1] && YOUTUBE_VIDEO_ID_REGEX.test(vMatch[1])) {
        return vMatch[1];
      }

      // /watch?v=VIDEO_ID
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_VIDEO_ID_REGEX.test(vParam)) {
        return vParam;
      }
    }
  } catch {
    // Fallback regex matching in case of atypical URL string
    const fallbackMatch = trimmed.match(
      /(?:youtu\.be\/|youtube\.com\/(?:shorts\/|watch\?(?:.*&)?v=|embed\/|v\/))([a-zA-Z0-9_-]{11})(?:\/|\?|#|\s|$)/
    );
    if (fallbackMatch && fallbackMatch[1] && YOUTUBE_VIDEO_ID_REGEX.test(fallbackMatch[1])) {
      return fallbackMatch[1];
    }
  }

  return null;
}

/**
 * Checks whether an input string is a valid YouTube URL or video ID.
 */
export function isValidYouTubeUrl(input: string | null | undefined): boolean {
  return extractYouTubeVideoId(input) !== null;
}

/**
 * Generates a high-quality video thumbnail URL from a valid video ID.
 */
export function getYouTubeThumbnailUrl(videoIdOrUrl: string): string | null {
  const videoId = extractYouTubeVideoId(videoIdOrUrl);
  if (!videoId) return null;
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Detects whether an input YouTube URL is specifically a YouTube Shorts video (typically 9:16 portrait).
 */
export function isYouTubeShorts(input: string | null | undefined): boolean {
  if (!input || typeof input !== 'string') return false;
  return /\/shorts\/[a-zA-Z0-9_-]{11}/.test(input.trim());
}

/**
 * Generates a privacy-enhanced YouTube embed URL suitable for responsive iframes.
 * Enforces playsinline and autoplay options safely.
 */
export function getYouTubeEmbedUrl(videoIdOrUrl: string, autoplay = true, mute = false): string | null {
  const videoId = extractYouTubeVideoId(videoIdOrUrl);
  if (!videoId) return null;
  const muteParam = mute ? '&mute=1' : '';
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=${autoplay ? 1 : 0}${muteParam}&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`;
}

/**
 * Formats a canonical YouTube Shorts external link for direct app/browser fallback.
 */
export function getYouTubeShortsUrl(videoIdOrUrl: string): string | null {
  const videoId = extractYouTubeVideoId(videoIdOrUrl);
  if (!videoId) return null;
  return `https://www.youtube.com/shorts/${videoId}`;
}
