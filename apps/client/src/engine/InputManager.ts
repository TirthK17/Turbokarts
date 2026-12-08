import type { ControlAction, GameSettings } from '@tka/shared';
import type { SimInput } from '@tka/simulation';

export interface TouchInputState {
  steer: number;
  throttle: number;
  drift: boolean;
  fire: boolean;
  recover: boolean;
}

export class InputManager {
  private pressedKeys = new Set<string>();
  private mouseFire = false;
  private gasPedal = false;
  private brakePedal = false;
  private recoverQueued = false;
  private touch: TouchInputState = {
    steer: 0,
    throttle: 0,
    drift: false,
    fire: false,
    recover: false,
  };
  private gameplayActive = false;
  private settings: GameSettings;
  private onAction?: (action: 'camera' | 'minimap' | 'settings' | 'fullscreen') => void;
  private onScoreboardChange?: (open: boolean) => void;
  private lastGamepadCamera = false;
  private lastGamepadSettings = false;

  constructor(
    settings: GameSettings,
    callbacks: {
      onAction?: (action: 'camera' | 'minimap' | 'settings' | 'fullscreen') => void;
      onScoreboardChange?: (open: boolean) => void;
    } = {}
  ) {
    this.settings = settings;
    this.onAction = callbacks.onAction;
    this.onScoreboardChange = callbacks.onScoreboardChange;
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
  }

  setGameplayActive(active: boolean): void {
    if (this.gameplayActive === active) return;
    this.gameplayActive = active;
    if (!active) {
      this.handleBlur();
    }
  }

  setTouchState(patch: Partial<TouchInputState>): void {
    Object.assign(this.touch, patch);
  }

  setPedal(pedal: 'gas' | 'brake', down: boolean): void {
    if (pedal === 'gas') this.gasPedal = down;
    else this.brakePedal = down;
  }

  queueRecover(): void {
    this.recoverQueued = true;
  }

  private matchesAction(code: string, action: ControlAction): boolean {
    const list = this.settings.keyBindings[action] ?? [];
    return list.includes(code);
  }

  private isActionDown(action: ControlAction): boolean {
    const list = this.settings.keyBindings[action] ?? [];
    return list.some((k) => this.pressedKeys.has(k));
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') return;

    if (this.matchesAction(e.code, 'settings') && !e.repeat) {
      e.preventDefault();
      this.onAction?.('settings');
      return;
    }

    if (this.matchesAction(e.code, 'fullscreen') && !e.repeat && this.gameplayActive) {
      e.preventDefault();
      this.onAction?.('fullscreen');
      return;
    }

    if (!this.gameplayActive) return;

    // Prevent browser scrolling or tab focus shifting during active gameplay
    if (
      e.code === 'Space' ||
      e.code === 'Tab' ||
      e.code.startsWith('Arrow') ||
      this.matchesAction(e.code, 'forward') ||
      this.matchesAction(e.code, 'back') ||
      this.matchesAction(e.code, 'left') ||
      this.matchesAction(e.code, 'right') ||
      this.matchesAction(e.code, 'fire') ||
      this.matchesAction(e.code, 'drift')
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (this.matchesAction(e.code, 'camera')) this.onAction?.('camera');
      if (this.matchesAction(e.code, 'minimap')) this.onAction?.('minimap');
      if (this.matchesAction(e.code, 'recover')) this.recoverQueued = true;
      if (this.matchesAction(e.code, 'scoreboard')) this.onScoreboardChange?.(true);
    }

    this.pressedKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.code);
    if (this.gameplayActive && this.matchesAction(e.code, 'scoreboard')) {
      this.onScoreboardChange?.(false);
    }
  };

  private handleBlur = (): void => {
    this.recoverQueued = this.gasPedal = this.brakePedal = false;
    this.pressedKeys.clear();
    this.mouseFire = false;
    this.touch = { steer: 0, throttle: 0, drift: false, fire: false, recover: false };
    this.onScoreboardChange?.(false);
  };

  setMouseFire(down: boolean): void {
    this.mouseFire = down;
  }

  bindWindowEvents(): void {
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handlePointerUp = (): void => { this.mouseFire = false; };

  dispose(): void {
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private readGamepad(): Partial<SimInput> {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return {};
    const pads = navigator.getGamepads();
    const gp = pads?.[0];
    if (!gp) return {};

    const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
    const stickX = dead(gp.axes[0] ?? 0);
    const rt = gp.buttons[7]?.value ?? 0;
    const lt = gp.buttons[6]?.value ?? 0;
    const aBtn = gp.buttons[0]?.pressed ? 1 : 0;
    const xBtn = gp.buttons[2]?.pressed ? 1 : 0;
    const drift = Boolean(gp.buttons[4]?.pressed || gp.buttons[1]?.pressed);
    const fire = Boolean(gp.buttons[5]?.pressed || gp.buttons[3]?.pressed);
    const recover = Boolean(gp.buttons[8]?.pressed);
    const cam = Boolean(gp.buttons[11]?.pressed);
    const start = Boolean(gp.buttons[9]?.pressed);

    if (cam && !this.lastGamepadCamera) this.onAction?.('camera');
    if (start && !this.lastGamepadSettings) this.onAction?.('settings');
    this.lastGamepadCamera = cam;
    this.lastGamepadSettings = start;

    return {
      throttle: Math.max(-1, Math.min(1, Math.max(rt, aBtn) - Math.max(lt, xBtn))),
      steer: -stickX,
      drift,
      fire,
      recover,
    };
  }

  sample(): SimInput {
    const keyThrottle = (this.isActionDown('forward') ? 1 : 0) - (this.isActionDown('back') ? 1 : 0);
    const keySteer = (this.isActionDown('left') ? 1 : 0) - (this.isActionDown('right') ? 1 : 0);
    const keyDrift = this.isActionDown('drift');
    const keyFire = this.isActionDown('fire') || (this.settings.mouseFire && this.mouseFire);

    const gp = this.settings.controlScheme === 'keyboard' ? {} : this.readGamepad();
    if (!this.gameplayActive) return { throttle: 0, steer: 0, drift: false, fire: false, recover: false };
    const sens = this.settings.steeringSensitivity;

    const rawSteer =
      Math.abs(this.touch.steer) > 0.05
        ? this.touch.steer
        : Math.abs(gp.steer ?? 0) > 0.05
        ? gp.steer!
        : keySteer;

    const throttle =
      Math.abs(this.touch.throttle) > 0.05
        ? this.touch.throttle
        : Math.abs(gp.throttle ?? 0) > 0.05
        ? gp.throttle!
        : keyThrottle;

    const recover = this.recoverQueued || this.touch.recover || Boolean(gp.recover);
    this.recoverQueued = false;
    this.touch.recover = false;

    return {
      throttle: this.brakePedal ? -1 : this.gasPedal ? 1 : Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, rawSteer * sens)),
      drift: keyDrift || this.touch.drift || Boolean(gp.drift),
      fire: keyFire || this.touch.fire || Boolean(gp.fire),
      recover,
    };
  }
}

export function isTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)')?.matches ?? false;
  return coarse && (noHover || window.innerWidth <= 1024);
}
