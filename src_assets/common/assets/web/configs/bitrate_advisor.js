/**
 * Stream bitrate and network bandwidth advisor for Sunshine.
 * Estimates recommended video bitrate, audio/FEC overhead, total bandwidth,
 * and flags potential network or codec bottlenecks before streaming.
 */

const CODEC_EFFICIENCY = {
  h264: 1.0,
  hevc: 0.72,
  av1: 0.56,
};

const MOTION_BPP = {
  low: 0.06,
  medium: 0.1,
  high: 0.14,
};

const AUDIO_KBPS = {
  stereo: 128,
  surround51: 384,
  surround71: 512,
};

/**
 * Estimate recommended streaming bitrate and network headroom.
 *
 * @param {object} options
 * @param {number} options.width Video width in pixels.
 * @param {number} options.height Video height in pixels.
 * @param {number} options.fps Target frame rate.
 * @param {'h264'|'hevc'|'av1'} [options.codec='hevc'] Video codec.
 * @param {'low'|'medium'|'high'} [options.motion='medium'] Scene motion profile.
 * @param {'stereo'|'surround51'|'surround71'} [options.audio='stereo'] Audio layout.
 * @param {boolean} [options.hdr=false] Whether 10-bit HDR is enabled.
 * @param {number} [options.fecPercent=20] Forward error correction percentage (0..100).
 * @param {number|null} [options.availableMbps=null] Available link bandwidth in Mbps.
 */
export function estimateStreamBandwidth({
  width,
  height,
  fps,
  codec = 'hevc',
  motion = 'medium',
  audio = 'stereo',
  hdr = false,
  fecPercent = 20,
  availableMbps = null,
}) {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new RangeError('width and height must be positive finite numbers');
  }
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('fps must be a positive finite number');
  }
  if (!Object.hasOwn(CODEC_EFFICIENCY, codec)) {
    throw new RangeError(`unsupported codec: ${codec}`);
  }
  if (!Object.hasOwn(MOTION_BPP, motion)) {
    throw new RangeError(`unsupported motion profile: ${motion}`);
  }
  if (!Object.hasOwn(AUDIO_KBPS, audio)) {
    throw new RangeError(`unsupported audio layout: ${audio}`);
  }
  if (!Number.isFinite(fecPercent) || fecPercent < 0 || fecPercent > 100) {
    throw new RangeError('fecPercent must be between 0 and 100');
  }

  const pixelsPerSecond = width * height * fps;
  // Sub-linear frame-rate scaling reflects inter-frame temporal compression gains above 30 fps.
  const temporalFactor = fps > 30 ? Math.pow(30 / fps, 0.25) : 1.0;
  const hdrFactor = hdr ? 1.15 : 1.0;
  const codecFactor = CODEC_EFFICIENCY[codec];
  const baseBpp = MOTION_BPP[motion];

  const rawVideoKbps = (pixelsPerSecond * baseBpp * temporalFactor * hdrFactor * codecFactor) / 1000;
  const videoMbps = Math.round((rawVideoKbps / 1000) * 10) / 10;
  const audioMbps = Math.round((AUDIO_KBPS[audio] / 1000) * 100) / 100;
  const mediaMbps = videoMbps + audioMbps;
  const fecMbps = Math.round(mediaMbps * (fecPercent / 100) * 100) / 100;
  // ~5% UDP/IP/RTP header overhead
  const transportMbps = Math.round((mediaMbps + fecMbps) * 0.05 * 100) / 100;
  const totalMbps = Math.round((mediaMbps + fecMbps + transportMbps) * 100) / 100;
  const recommendedMinLinkMbps = Math.ceil(totalMbps * 1.25);

  const warnings = [];
  if (codec === 'h264' && width >= 3840 && fps >= 60) {
    warnings.push('H.264 at 4K60+ requires high bitrate; HEVC or AV1 is recommended.');
  }
  if (hdr && codec === 'h264') {
    warnings.push('HDR streaming is generally not supported with H.264; use HEVC or AV1.');
  }
  if (availableMbps !== null) {
    if (!Number.isFinite(availableMbps) || availableMbps <= 0) {
      throw new RangeError('availableMbps must be a positive finite number when provided');
    }
    if (totalMbps > availableMbps) {
      warnings.push(
        `Required bandwidth (${totalMbps} Mbps) exceeds available link (${availableMbps} Mbps).`,
      );
    } else if (recommendedMinLinkMbps > availableMbps) {
      warnings.push(
        `Headroom is tight: link is ${availableMbps} Mbps, recommended >= ${recommendedMinLinkMbps} Mbps.`,
      );
    }
  }

  return {
    videoMbps,
    audioMbps,
    fecMbps,
    transportMbps,
    totalMbps,
    recommendedMinLinkMbps,
    estimatedPacketsPerSecond: Math.ceil((totalMbps * 1_000_000) / (8 * 1024)),
    fitsLink: availableMbps === null ? null : totalMbps <= availableMbps,
    warnings,
  };
}

/**
 * Format bandwidth estimate into a concise human-readable report.
 * @param {ReturnType<typeof estimateStreamBandwidth>} estimate
 * @returns {string}
 */
export function formatBandwidthReport(estimate) {
  const lines = [
    `Video: ${estimate.videoMbps} Mbps`,
    `Audio: ${estimate.audioMbps} Mbps`,
    `FEC + Transport: ${(estimate.fecMbps + estimate.transportMbps).toFixed(2)} Mbps`,
    `Total: ${estimate.totalMbps} Mbps (min recommended link: ${estimate.recommendedMinLinkMbps} Mbps)`,
    `Packets/s (~1 KiB payload): ${estimate.estimatedPacketsPerSecond}`,
  ];
  for (const warning of estimate.warnings) {
    lines.push(`Warning: ${warning}`);
  }
  return lines.join('\n');
}
