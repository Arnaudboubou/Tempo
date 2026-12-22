import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('App', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the HIIT timer and its default settings', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('Tempo');
    expect(compiled.querySelector('h1')?.textContent).toContain('À votre rythme.');
    expect(compiled.querySelector('.timer-digits')?.textContent).toContain('00:30');
    expect(compiled.querySelector('.phase-name')?.textContent).toContain('Temps de travail');
    expect(compiled.querySelector('[aria-label="Temps de travail en secondes"]')).toBeTruthy();
    expect(compiled.querySelector('[aria-label="Temps de repos en secondes"]')).toBeTruthy();
    expect(
      compiled.querySelector<HTMLInputElement>('[aria-label="Activer le signal sonore"]')?.checked,
    ).toBe(true);
  });

  it('should advance through work, rest, and each cycle until the session ends', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    vi.useFakeTimers();
    const element = fixture.nativeElement as HTMLElement;

    const workInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Temps de travail en secondes"]',
    )!;
    const restInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Temps de repos en secondes"]',
    )!;
    const cyclesInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Nombre total de cycles"]',
    )!;
    workInput.value = '1';
    workInput.dispatchEvent(new Event('change'));
    restInput.value = '1';
    restInput.dispatchEvent(new Event('change'));
    cyclesInput.value = '2';
    cyclesInput.dispatchEvent(new Event('change'));
    element.querySelector<HTMLInputElement>('[aria-label="Activer le signal sonore"]')!.click();
    element.querySelector<HTMLButtonElement>('.primary-action')!.click();
    fixture.detectChanges();

    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(element.querySelector('.phase-name')?.textContent).toContain('Temps de repos');

    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(element.querySelector('.phase-name')?.textContent).toContain('Temps de travail');
    expect(element.querySelector('.cycle-stat strong')?.textContent).toContain('2/2');

    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    expect(element.querySelector('.phase-name')?.textContent).toContain('Séance terminée');
    expect(element.querySelectorAll('.cycle-stat strong')[1]?.textContent).toContain('2/2');
  });

  it('should pause the countdown and resume from the remaining time', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    vi.useFakeTimers();
    const element = fixture.nativeElement as HTMLElement;
    const workInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Temps de travail en secondes"]',
    )!;
    workInput.value = '3';
    workInput.dispatchEvent(new Event('change'));
    element.querySelector<HTMLInputElement>('[aria-label="Activer le signal sonore"]')!.click();
    element.querySelector<HTMLButtonElement>('.primary-action')!.click();

    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(element.querySelector('.timer-digits')?.textContent).toContain('00:02');

    element.querySelector<HTMLButtonElement>('.primary-action')!.click();
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(5000);
    fixture.detectChanges();
    expect(element.querySelector('.timer-digits')?.textContent).toContain('00:02');

    element.querySelector<HTMLButtonElement>('.primary-action')!.click();
    await vi.advanceTimersByTimeAsync(2000);
    fixture.detectChanges();
    expect(element.querySelector('.phase-name')?.textContent).toContain('Temps de repos');
  });

  it('should play a maximum-volume five-pulse alert at the end of a work interval', async () => {
    const oscillatorNodes = Array.from({ length: 5 }, () => ({
      type: 'sine' as OscillatorType,
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }));
    const gainNodes = Array.from({ length: 5 }, () => ({
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }));
    let oscillatorIndex = 0;
    let gainIndex = 0;
    const audioContext = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      createOscillator: vi.fn(() => oscillatorNodes[oscillatorIndex++]),
      createGain: vi.fn(() => gainNodes[gainIndex++]),
    };
    vi.stubGlobal('AudioContext', function () {
      return audioContext;
    });

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    vi.useFakeTimers();
    const element = fixture.nativeElement as HTMLElement;
    const workInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Temps de travail en secondes"]',
    )!;
    const cyclesInput = element.querySelector<HTMLInputElement>(
      '[aria-label="Nombre total de cycles"]',
    )!;
    workInput.value = '1';
    workInput.dispatchEvent(new Event('change'));
    cyclesInput.value = '1';
    cyclesInput.dispatchEvent(new Event('change'));
    element.querySelector<HTMLButtonElement>('.primary-action')!.click();

    await vi.advanceTimersByTimeAsync(1000);

    expect(audioContext.createOscillator).toHaveBeenCalledTimes(5);
    expect(oscillatorNodes.map(({ type }) => type)).toEqual(Array(5).fill('square'));
    expect(
      oscillatorNodes.map(({ frequency }) => frequency.setValueAtTime.mock.calls[0][0]),
    ).toEqual([1800, 2400, 1800, 2400, 1800]);
    expect(gainNodes.map(({ gain }) => gain.exponentialRampToValueAtTime.mock.calls[0][0])).toEqual(
      Array(5).fill(1),
    );
  });
});
