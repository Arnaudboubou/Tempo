import { Component, OnDestroy, computed, signal, ChangeDetectionStrategy } from '@angular/core';

type SessionStatus = 'ready' | 'running' | 'paused' | 'completed';
type TimerPhase = 'work' | 'rest';

@Component({
  selector: 'app-root',
  imports: [],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  protected readonly workDurationSeconds = signal(30);
  protected readonly restDurationSeconds = signal(15);
  protected readonly totalCycles = signal(8);
  protected readonly currentCycle = signal(1);
  protected readonly remainingSeconds = signal(30);
  protected readonly phase = signal<TimerPhase>('work');
  protected readonly status = signal<SessionStatus>('ready');
  protected readonly soundEnabled = signal(true);
  protected readonly audioError = signal('');

  protected readonly completedCycles = computed(() => {
    if (this.status() === 'completed') {
      return this.totalCycles();
    }

    return this.currentCycle() - 1;
  });

  protected readonly remainingTotalSeconds = computed(() => {
    if (this.status() === 'completed') {
      return 0;
    }

    if (this.status() === 'ready') {
      return this.totalCycles() * (this.workDurationSeconds() + this.restDurationSeconds());
    }

    const laterCycles = this.totalCycles() - this.currentCycle();
    const currentPeriod = this.remainingSeconds();

    return this.phase() === 'work'
      ? currentPeriod +
          this.restDurationSeconds() +
          laterCycles * (this.workDurationSeconds() + this.restDurationSeconds())
      : currentPeriod + laterCycles * (this.workDurationSeconds() + this.restDurationSeconds());
  });

  protected readonly phaseProgress = computed(() => {
    const duration =
      this.phase() === 'work' ? this.workDurationSeconds() : this.restDurationSeconds();

    return duration > 0 ? 1 - this.remainingSeconds() / duration : 0;
  });

  private intervalId: ReturnType<typeof setInterval> | null = null;
  private deadline = 0;
  private audioContext: AudioContext | null = null;

  ngOnDestroy(): void {
    this.clearInterval();
    void this.audioContext?.close();
  }

  protected setWorkDuration(event: Event): void {
    const value = this.readNumber(event);
    if (value === null) {
      (event.target as HTMLInputElement).value = String(this.workDurationSeconds());
      return;
    }

    const duration = this.clamp(value, 1, 3600);
    this.workDurationSeconds.set(duration);
    this.refreshConfiguration();
  }

  protected setRestDuration(event: Event): void {
    const value = this.readNumber(event);
    if (value === null) {
      (event.target as HTMLInputElement).value = String(this.restDurationSeconds());
      return;
    }

    this.restDurationSeconds.set(this.clamp(value, 1, 3600));
    this.refreshConfiguration();
  }

  protected setTotalCycles(event: Event): void {
    const value = this.readNumber(event);
    if (value === null) {
      (event.target as HTMLInputElement).value = String(this.totalCycles());
      return;
    }

    this.totalCycles.set(this.clamp(value, 1, 99));
    this.refreshConfiguration();
  }

  protected setSoundEnabled(event: Event): void {
    const enabled = (event.target as HTMLInputElement).checked;
    this.soundEnabled.set(enabled);

    if (enabled) {
      void this.prepareAudio();
    } else {
      this.audioError.set('');
    }
  }

  protected testSound(): void {
    if (this.soundEnabled()) {
      void this.prepareAudio().then(() => this.playBeep());
    }
  }

  protected applyPreset(work: number, rest: number): void {
    if (this.isSessionActive()) {
      return;
    }

    this.workDurationSeconds.set(work);
    this.restDurationSeconds.set(rest);
    this.resetSession();
  }

  protected isSessionActive(): boolean {
    return this.status() === 'running' || this.status() === 'paused';
  }

  protected startSession(): void {
    if (this.status() === 'paused') {
      this.status.set('running');
      this.deadline = Date.now() + this.remainingSeconds() * 1000;
      this.startInterval();
      return;
    }

    this.clearInterval();
    this.phase.set('work');
    this.currentCycle.set(1);
    this.remainingSeconds.set(this.workDurationSeconds());
    this.status.set('running');
    this.deadline = Date.now() + this.remainingSeconds() * 1000;
    this.startInterval();
    void this.prepareAudio();
  }

  protected pauseSession(): void {
    if (this.status() !== 'running') {
      return;
    }

    this.tick();
    if (this.status() !== 'running') {
      return;
    }

    this.status.set('paused');
    this.clearInterval();
  }

  protected resetSession(): void {
    this.clearInterval();
    this.status.set('ready');
    this.phase.set('work');
    this.currentCycle.set(1);
    this.remainingSeconds.set(this.workDurationSeconds());
    this.deadline = 0;
  }

  protected formatTime(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  private readNumber(event: Event): number | null {
    const rawValue = (event.target as HTMLInputElement).value.trim();
    if (rawValue === '') {
      return null;
    }

    const value = Number(rawValue);
    return Number.isFinite(value) ? Math.floor(value) : null;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  private refreshConfiguration(): void {
    if (this.status() === 'completed') {
      this.resetSession();
    } else if (this.status() === 'ready') {
      this.remainingSeconds.set(this.workDurationSeconds());
    }
  }

  private startInterval(): void {
    this.clearInterval();
    this.intervalId = setInterval(() => this.tick(), 200);
  }

  private clearInterval(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private tick(): void {
    if (this.status() !== 'running') {
      return;
    }

    const remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
    this.remainingSeconds.set(remaining);

    if (remaining === 0) {
      this.advancePhase();
    }
  }

  private advancePhase(): void {
    this.playBeep();

    if (this.phase() === 'work') {
      this.phase.set('rest');
      this.remainingSeconds.set(this.restDurationSeconds());
    } else if (this.currentCycle() < this.totalCycles()) {
      this.currentCycle.update((cycle) => cycle + 1);
      this.phase.set('work');
      this.remainingSeconds.set(this.workDurationSeconds());
    } else {
      this.status.set('completed');
      this.remainingSeconds.set(0);
      this.clearInterval();
      return;
    }

    this.deadline = Date.now() + this.remainingSeconds() * 1000;
  }

  private async prepareAudio(): Promise<void> {
    if (!this.soundEnabled()) {
      return;
    }

    try {
      if (typeof AudioContext === 'undefined') {
        this.audioError.set('Le signal sonore n’est pas disponible dans ce navigateur.');
        return;
      }

      this.audioContext ??= new AudioContext();
      await this.audioContext.resume();
      this.audioError.set('');
    } catch {
      this.audioError.set('Le signal sonore n’a pas pu être activé.');
    }
  }

  private playBeep(): void {
    const audioContext = this.audioContext;
    if (!this.soundEnabled() || !audioContext || audioContext.state !== 'running') {
      return;
    }

    try {
      const frequencies = [1600, 2200, 1600, 2200];
      const pulseDuration = 0.1;
      const pulseSpacing = 0.2;
      const now = audioContext.currentTime;

      frequencies.forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const pulseStart = now + index * pulseSpacing;

        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(frequency, pulseStart);
        gain.gain.setValueAtTime(0.0001, pulseStart);
        gain.gain.exponentialRampToValueAtTime(1, pulseStart + 0.01);
        gain.gain.setValueAtTime(1, pulseStart + pulseDuration - 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, pulseStart + pulseDuration);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(pulseStart);
        oscillator.stop(pulseStart + pulseDuration);
      });
    } catch {
      this.audioError.set('Le signal sonore n’a pas pu être émis.');
    }
  }
}
