/**
 * Synthesized Web Audio sonar chime used by "Ring Device"
 * Requires zero bundled audio files and stops cleanly on demand.
 */
class DeviceRingChime {
  private ctx: AudioContext | null = null;
  private intervalId: number | null = null;
  private autoStopId: number | null = null;
  private ringing = false;

  public start(onAutoStop?: () => void): void {
    if (this.ringing) return;
    this.ringing = true;

    const playPulse = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!this.ctx || this.ctx.state === 'closed') {
          this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => undefined);
        }

        const now = this.ctx.currentTime;
        const notes = [880, 1174.66, 1567.98]; // A5 -> D6 -> G6 crisp sonar chime
        notes.forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.11);

          gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.11 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.55);

          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now + idx * 0.11);
          osc.stop(now + idx * 0.11 + 0.58);
        });

        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([120, 80, 120]);
        }
      } catch {
        // Ignore audio autoplay or unsupported API errors
      }
    };

    playPulse();
    this.intervalId = window.setInterval(playPulse, 1350);
    this.autoStopId = window.setTimeout(() => {
      this.stop();
      onAutoStop?.();
    }, 25000);
  }

  public stop(): void {
    this.ringing = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.autoStopId !== null) {
      window.clearTimeout(this.autoStopId);
      this.autoStopId = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => undefined);
    }
    this.ctx = null;
  }

  public isRinging(): boolean {
    return this.ringing;
  }
}

export const ringChime = new DeviceRingChime();

/**
 * Gentle two-note Web Audio chime played when an alert arrives in background.
 */
export function playSoftNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    const notes = [783.99, 1046.5]; // G5 -> C6 soft crystal chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.1, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.38);
    });
    window.setTimeout(() => {
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => undefined);
      }
    }, 650);
  } catch {
    // Ignore autoplay restrictions
  }
}
